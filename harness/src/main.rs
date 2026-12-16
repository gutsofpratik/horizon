use anyhow::{Context, Result, bail, ensure};
use horizon_harness::rpc::dispatch;
use horizon_harness::{
    api::MAX_FRAME,
    engine::{Engine, Tuning, tool_session::ToolSession},
    integrations::ToolConfig,
    lsp,
    model::{ManagedStrata, Model, OpenAi, Request, StrataLaunch, Turn},
};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    io::{self, BufRead, Read, Write},
    path::PathBuf,
    sync::Arc,
};
use tokio::sync::mpsc;

const USAGE: &str = "horizon-harness [--data-dir PATH] [--lsp-config PATH] [--tuning PATH] [--tool-config PATH]\n\
    --strata-root PATH --strata-profile PATH\n\
    or --url http://127.0.0.1:PORT/v1 --model ID [--qwen yes]\n\
    Add --mcp-workspace PATH for direct tool calls on one repository. A model is optional in tool mode.\n\
    Stdin/stdout use newline-delimited JSON-RPC 2.0. See harness/README.md.";

struct ExternalClient;

#[async_trait::async_trait]
impl Model for ExternalClient {
    async fn status(&self) -> Result<Value> {
        Ok(json!({"status":"external_client"}))
    }

    async fn generate(
        &self,
        _request: Request,
        _cancel: &tokio_util::sync::CancellationToken,
        _delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        bail!("This operation requires a model configured by the host operator")
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    if args.iter().any(|arg| arg == "--help" || arg == "-h") {
        println!("{USAGE}");
        return Ok(());
    }
    let options = options(args)?;
    let tool_root = options.get("--mcp-workspace").map(PathBuf::from);
    let data = match options.get("--data-dir") {
        Some(path) => PathBuf::from(path),
        None => default_data()?,
    };
    let model: Arc<dyn Model> = match (
        options.get("--strata-root"),
        options.get("--strata-profile"),
        options.get("--url"),
        options.get("--model"),
    ) {
        (Some(root), Some(profile), None, None) => {
            let root = PathBuf::from(root).canonicalize()?;
            let runtime = root.join("terminal").join("0.1.79");
            #[cfg(windows)]
            let python = runtime.join("python").join("python.exe");
            #[cfg(not(windows))]
            let python = runtime.join("python").join("bin").join("python3");
            Arc::new(ManagedStrata::new(StrataLaunch {
                python,
                server: runtime.join("serve").join("server.py"),
                profile: PathBuf::from(profile).canonicalize()?,
                components: root.join("components"),
                data_dir: data.clone(),
            }))
        }
        (None, None, Some(url), Some(model)) => Arc::new(OpenAi::new(
            url,
            model.clone(),
            std::env::var("HORIZON_MODEL_API_KEY").ok(),
            options.get("--qwen").is_some_and(|value| value == "yes"),
        )?),
        (None, None, None, None) if tool_root.is_some() => Arc::new(ExternalClient),
        _ => bail!("{USAGE}"),
    };
    let lsp: lsp::Config = match options.get("--lsp-config") {
        Some(file) => serde_json::from_slice(
            &std::fs::read(file).context("could not open language server config")?,
        )?,
        None => Default::default(),
    };
    let tuning = match options.get("--tuning") {
        Some(path) => serde_json::from_slice::<Tuning>(
            &std::fs::read(path).context("could not open tuning config")?,
        )?,
        None => Tuning::default(),
    };
    let config = match options.get("--tool-config") {
        Some(path) => serde_json::from_slice::<ToolConfig>(
            &std::fs::read(path).context("could not read tool configuration")?,
        )?,
        None => ToolConfig::default(),
    };
    let engine = Engine::open_with_config(&data, model, lsp, tuning, config)?;
    let tools = tool_root.map(|root| ToolSession::open(engine.clone(), &root).map(Arc::new)).transpose()?;
    serve(engine, tools).await
}

fn options(args: Vec<String>) -> Result<BTreeMap<String, String>> {
    let mut options = BTreeMap::new();
    let mut args = args.into_iter();
    while let Some(key) = args.next() {
        ensure!(
            matches!(
                key.as_str(),
                "--data-dir"
                    | "--strata-root"
                    | "--strata-profile"
                    | "--url"
                    | "--model"
                    | "--qwen"
                    | "--lsp-config"
                    | "--tuning"
                    | "--tool-config"
                    | "--mcp-workspace"
            ),
            "unknown option {key}"
        );
        let value = args
            .next()
            .filter(|value| !value.starts_with("--"))
            .with_context(|| format!("missing value for {key}"))?;
        ensure!(
            options.insert(key.clone(), value).is_none(),
            "duplicate option {key}"
        );
    }
    Ok(options)
}

fn default_data() -> Result<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("XDG_DATA_HOME"))
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local").join("share"))
        })
        .context("provide --data-dir; no per-user state directory was found")?;
    Ok(base.join("HorizonCode").join("harness-v1"))
}

async fn serve(engine: Arc<Engine>, tools: Option<Arc<ToolSession>>) -> Result<()> {
    let (input, mut requests) = mpsc::channel::<Vec<u8>>(32);
    let (responses, mut output) = mpsc::channel::<Value>(128);
    std::thread::spawn(move || {
        let stdin = io::stdin();
        let mut lines = stdin.lock();
        loop {
            let mut line = Vec::new();
            match (&mut lines)
                .take((MAX_FRAME + 1) as u64)
                .read_until(b'\n', &mut line)
            {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if input.blocking_send(line).is_err() || n > MAX_FRAME {
                        break;
                    }
                }
            }
        }
    });
    let writer = std::thread::spawn(move || -> Result<()> {
        let stdout = io::stdout();
        let mut out = stdout.lock();
        while let Some(message) = output.blocking_recv() {
            serde_json::to_writer(&mut out, &message)?;
            out.write_all(b"\n")?;
            out.flush()?;
        }
        Ok(())
    });
    let mut events = engine.subscribe();
    let notifications = responses.clone();
    let notifier = tokio::spawn(async move {
        loop {
            match events.recv().await {
                Ok(event) => {
                    if notifications
                        .send(json!({"jsonrpc":"2.0","method":"run.event","params":event}))
                        .await
                        .is_err()
                    {
                        return;
                    }
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(dropped)) => {
                    if notifications.send(json!({"jsonrpc":"2.0","method":"run.gap","params":{"dropped":dropped}})).await.is_err(){return;}
                }
                Err(_) => return,
            }
        }
    });
    loop {
        let frame = tokio::select! {
            _=tokio::signal::ctrl_c()=>None,
            frame=requests.recv()=>frame,
        };
        let Some(frame) = frame else {
            break;
        };
        if frame.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        // Tool calls may wait for an operator decision on this same connection.
        if tools.is_some() && serde_json::from_slice::<Value>(&frame).is_ok_and(|value| value["method"] == "tools.invoke") {
            let engine = engine.clone();
            let tools = tools.clone();
            let responses = responses.clone();
            tokio::spawn(async move {
                if let Some(message) = rpc(&engine, tools.as_deref(), &frame).await {
                    let _ = responses.send(message).await;
                }
            });
            continue;
        }
        if let Some(message) = rpc(&engine, tools.as_deref(), &frame).await
            && responses.send(message).await.is_err()
        {
            break;
        }
    }
    if let Some(tools) = tools {
        tools.close().await?;
    }
    engine.shutdown().await;
    drop(engine);
    notifier.abort();
    let _ = notifier.await;
    drop(responses);
    writer
        .join()
        .map_err(|_| anyhow::anyhow!("protocol writer failed"))?
}

async fn rpc(engine: &Arc<Engine>, tools: Option<&ToolSession>, frame: &[u8]) -> Option<Value> {
    let error = |id: Value, code: i32, message: &str| json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}});
    if frame.len() > MAX_FRAME {
        return Some(error(
            Value::Null,
            -32700,
            "Frame exceeds protocol size limit",
        ));
    }
    let value: Value = match serde_json::from_slice(frame) {
        Ok(value) => value,
        Err(_) => return Some(error(Value::Null, -32700, "Invalid JSON")),
    };
    let id = value.get("id").cloned();
    if value["jsonrpc"] != "2.0"
        || !value["method"].is_string()
        || id
            .as_ref()
            .is_some_and(|id| !id.is_null() && !id.is_number() && !id.is_string())
    {
        return Some(error(Value::Null, -32600, "Invalid JSON-RPC request"));
    }
    let method = value["method"].as_str()?;
    let params = value.get("params").cloned().unwrap_or_else(|| json!({}));
    let result = match (method, tools) {
        ("tools.schemas", Some(tools)) => Ok(json!({"run_id":tools.run_id(),"tools":tools.definitions()})),
        ("tools.invoke", Some(tools)) => {
            match params["name"].as_str() {
                Some(name) => tools.invoke(name.to_owned(), params["arguments"].clone()).await.map_err(Into::into),
                None => Err(horizon_harness::rpc::Fault(-32602, "A tool name is required".into())),
            }
        }
        _ => dispatch(engine, method, params).await,
    };
    let id = id?;
    Some(match result {
        Ok(value) => json!({"jsonrpc":"2.0","id":id,"result":value}),
        Err(fault) => error(id, fault.0, &fault.1),
    })
}
