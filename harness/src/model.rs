use crate::{process::ManagedChild, repo::truncate};
use anyhow::{Context, Result, bail, ensure};
use async_trait::async_trait;
use futures_util::StreamExt;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, VecDeque},
    path::PathBuf,
    process::Stdio,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::oneshot,
};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Effort {
    Fast,
    Standard,
    Deep,
}

impl Effort {
    fn qwen(self) -> &'static str {
        match self {
            Self::Fast => "low",
            Self::Standard => "high",
            Self::Deep => "xhigh",
        }
    }
}

#[derive(Clone)]
pub struct Request {
    pub messages: Vec<Value>,
    pub tools: Vec<Value>,
    pub effort: Effort,
    pub max_tokens: u32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Call {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Default)]
pub struct Turn {
    pub text: String,
    pub reasoning: String,
    pub calls: Vec<Call>,
    pub usage: Option<Value>,
    pub first_token_ms: Option<u64>,
    pub finish: Option<String>,
}

#[async_trait]
pub trait Model: Send + Sync {
    async fn status(&self) -> Result<Value>;
    #[cfg(feature = "copilot")]
    async fn copilot_endpoint(&self, _cancel: &CancellationToken) -> Result<InferenceEndpoint> {
        anyhow::bail!("This model does not provide a local Copilot inference endpoint")
    }
    async fn generate(
        &self,
        request: Request,
        cancel: &CancellationToken,
        delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn>;
}

#[cfg(feature = "copilot")]
pub struct InferenceEndpoint {
    pub(crate) url: String,
    pub(crate) model: String,
    pub(crate) api_key: Option<String>,
}

pub struct OpenAi {
    client: Client,
    base: Url,
    api_key: Option<String>,
    model: String,
    qwen: bool,
}

impl OpenAi {
    pub fn new(base: &str, model: String, api_key: Option<String>, qwen: bool) -> Result<Self> {
        let endpoint = Url::parse(base)?;
        ensure!(
            endpoint.scheme() == "http"
                && matches!(endpoint.host_str(), Some("127.0.0.1" | "[::1]"))
                && endpoint.username().is_empty()
                && endpoint.password().is_none()
                && endpoint.query().is_none()
                && endpoint.fragment().is_none(),
            "inference URL must be an HTTP loopback IP address"
        );
        let base = Url::parse(&format!("{}/", endpoint.as_str().trim_end_matches('/')))?;
        let client = Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .connect_timeout(Duration::from_secs(8))
            .build()?;
        Ok(Self {
            client,
            base,
            api_key,
            model,
            qwen,
        })
    }

    fn authorize(&self, request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        match &self.api_key {
            Some(key) => request.bearer_auth(key),
            None => request,
        }
    }
}

#[async_trait]
impl Model for OpenAi {
    #[cfg(feature = "copilot")]
    async fn copilot_endpoint(&self, _cancel: &CancellationToken) -> Result<InferenceEndpoint> {
        Ok(InferenceEndpoint {
            url: self.base.as_str().trim_end_matches('/').to_owned(),
            model: self.model.clone(),
            api_key: self.api_key.clone(),
        })
    }

    async fn status(&self) -> Result<Value> {
        let request = self
            .authorize(self.client.get(self.base.join("models")?))
            .timeout(Duration::from_secs(8));
        let response = request.send().await?.error_for_status()?;
        let data: Value = response.json().await?;
        let ready = data["data"]
            .as_array()
            .is_some_and(|models| models.iter().any(|entry| entry["id"] == self.model));
        Ok(json!({"ready":ready,"model":self.model,"adapter":"openai_loopback"}))
    }

    async fn generate(
        &self,
        request: Request,
        cancel: &CancellationToken,
        delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        let mut body = json!({"model":self.model,"messages":request.messages,"stream":true,"max_tokens":request.max_tokens,
            "stream_options":{"include_usage":true}});
        if !request.tools.is_empty() {
            body["tools"] = json!(request.tools);
            body["tool_choice"] = json!("auto");
        }
        if self.qwen {
            body["reasoning_effort"] = json!(request.effort.qwen());
        }
        let request = self
            .authorize(self.client.post(self.base.join("chat/completions")?))
            .json(&body);
        let requested = Instant::now();
        let response = tokio::select! {
            _=cancel.cancelled()=>bail!("generation cancelled"),
            result=tokio::time::timeout(Duration::from_secs(150),request.send())=>result.context("model response timed out")??,
        };
        ensure!(
            response.status().is_success(),
            "model returned HTTP {}",
            response.status()
        );
        ensure!(
            response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .is_some_and(|v| v.starts_with("text/event-stream")),
            "model response is not a stream"
        );
        let mut stream = response.bytes_stream();
        let mut codec = Sse::default();
        let mut state = Assembly::default();
        loop {
            let chunk = tokio::select! {
                _=cancel.cancelled()=>bail!("generation cancelled"),
                result=tokio::time::timeout(Duration::from_secs(150),stream.next())=>result.context("model stream stalled")?,
            };
            let Some(chunk) = chunk else {
                break;
            };
            for record in codec.feed(&chunk?)? {
                if state.record(&record, delta)? {
                    return state.finish();
                }
                if state.has_tokens() && state.turn.first_token_ms.is_none() {
                    state.turn.first_token_ms = Some(requested.elapsed().as_millis() as u64);
                }
            }
        }
        // A completed finish reason is accepted if the peer closes cleanly after it.
        ensure!(
            codec.is_empty() && state.turn.finish.is_some(),
            "model stream ended before completion"
        );
        state.finish()
    }
}

#[derive(Default)]
struct Sse {
    line: Vec<u8>,
    data: Vec<u8>,
}

impl Sse {
    fn feed(&mut self, chunk: &[u8]) -> Result<Vec<Vec<u8>>> {
        let mut records = Vec::new();
        for &byte in chunk {
            if byte != b'\n' {
                ensure!(
                    self.line.len() + self.data.len() < 512 * 1024,
                    "model event exceeds size limit"
                );
                self.line.push(byte);
                continue;
            }
            let line = self.line.strip_suffix(b"\r").unwrap_or(&self.line);
            if line.is_empty() && !self.data.is_empty() {
                self.data.pop();
                records.push(std::mem::take(&mut self.data));
            } else if let Some(value) = line.strip_prefix(b"data:") {
                self.data
                    .extend_from_slice(value.strip_prefix(b" ").unwrap_or(value));
                self.data.push(b'\n');
            }
            self.line.clear();
        }
        Ok(records)
    }

    fn is_empty(&self) -> bool {
        self.line.is_empty() && self.data.is_empty()
    }
}

#[derive(Default)]
struct Assembly {
    turn: Turn,
    calls: BTreeMap<usize, Call>,
}

impl Assembly {
    fn record(
        &mut self,
        record: &[u8],
        delta: &mut (impl FnMut(&str) -> Result<()> + ?Sized),
    ) -> Result<bool> {
        if record == b"[DONE]" {
            return Ok(true);
        }
        let value: Value = serde_json::from_slice(record).context("invalid model event JSON")?;
        ensure!(value["error"].is_null(), "model stream reported an error");
        if let Some(usage) = value.get("usage").filter(|usage| usage.is_object()) {
            self.turn.usage = Some(json!({"prompt_tokens":usage["prompt_tokens"].as_u64(),
                "completion_tokens":usage["completion_tokens"].as_u64(),"total_tokens":usage["total_tokens"].as_u64()}));
        }
        let choice = &value["choices"][0];
        let piece = &choice["delta"];
        if let Some(text) = piece["content"].as_str() {
            ensure!(
                self.turn.text.len() + text.len() <= 256 * 1024,
                "model text exceeded output budget"
            );
            self.turn.text.push_str(text);
            delta(text)?;
        }
        if let Some(text) = piece["reasoning_content"]
            .as_str()
            .or_else(|| piece["reasoning"].as_str())
        {
            let left = 256 * 1024 - self.turn.reasoning.len();
            self.turn.reasoning.push_str(truncate(text, left));
        }
        if let Some(parts) = piece["tool_calls"].as_array() {
            for part in parts {
                let index = part["index"]
                    .as_u64()
                    .context("tool fragment is missing an index")?
                    as usize;
                ensure!(index < 8, "model requested too many tools in one turn");
                let call = self.calls.entry(index).or_insert_with(|| Call {
                    id: String::new(),
                    name: String::new(),
                    arguments: String::new(),
                });
                if let Some(id) = part["id"].as_str() {
                    ensure!(
                        call.id.is_empty() || call.id == id,
                        "tool identity changed mid-stream"
                    );
                    call.id = id.into();
                }
                if let Some(name) = part["function"]["name"].as_str() {
                    call.name.push_str(name);
                }
                if let Some(args) = part["function"]["arguments"].as_str() {
                    call.arguments.push_str(args);
                }
                ensure!(
                    call.id.len() <= 200
                        && call.name.len() <= 80
                        && call.arguments.len() <= 256 * 1024,
                    "model tool call exceeds limits"
                );
            }
        }
        if let Some(finish) = choice["finish_reason"].as_str() {
            self.turn.finish = Some(finish.into());
        }
        Ok(false)
    }

    fn has_tokens(&self) -> bool {
        !self.turn.text.is_empty()
            || !self.turn.reasoning.is_empty()
            || self.calls.values().any(|call| !call.arguments.is_empty())
    }

    fn finish(mut self) -> Result<Turn> {
        ensure!(
            self.turn.finish.is_some(),
            "model stream is missing its finish reason"
        );
        for call in self.calls.into_values() {
            ensure!(
                !call.id.is_empty() && !call.name.is_empty(),
                "incomplete tool call"
            );
            ensure!(
                !self
                    .turn
                    .calls
                    .iter()
                    .any(|previous| previous.id == call.id),
                "duplicate tool call identity"
            );
            self.turn.calls.push(call);
        }
        Ok(self.turn)
    }
}

pub struct StrataLaunch {
    pub python: PathBuf,
    pub server: PathBuf,
    pub profile: PathBuf,
    pub components: PathBuf,
    pub data_dir: PathBuf,
}

pub struct ManagedStrata {
    config: StrataLaunch,
    running: tokio::sync::Mutex<Option<RunningStrata>>,
    status: Mutex<Value>,
}

struct RunningStrata {
    process: ManagedChild,
    model: Arc<OpenAi>,
    _launch_dir: tempfile::TempDir,
}

impl ManagedStrata {
    pub fn new(config: StrataLaunch) -> Self {
        Self {
            config,
            running: tokio::sync::Mutex::new(None),
            status: Mutex::new(json!({"ready":false,"phase":"idle"})),
        }
    }

    async fn model(&self, cancel: &CancellationToken) -> Result<Arc<OpenAi>> {
        let mut running = tokio::select! {
            _=cancel.cancelled()=>bail!("model startup cancelled"),
            running=self.running.lock()=>running,
        };
        if let Some(running) = running.as_mut()
            && running.process.child.try_wait()?.is_none()
        {
            return Ok(running.model.clone());
        }
        *running = None;
        *self.status.lock().unwrap() = json!({"ready":false,"phase":"starting"});
        match self.launch(cancel).await {
            Ok(launched) => {
                let model = launched.model.clone();
                *running = Some(launched);
                *self.status.lock().unwrap() = json!({"ready":true,"phase":"ready","model":model.model,"adapter":"managed_strata"});
                Ok(model)
            }
            Err(error) => {
                *self.status.lock().unwrap() =
                    json!({"ready":false,"phase":"failed","error":error.to_string()});
                Err(error)
            }
        }
    }

    async fn launch(&self, cancel: &CancellationToken) -> Result<RunningStrata> {
        let config = &self.config;
        let original = tokio::fs::read(&config.profile)
            .await
            .context("cannot read the selected Strata profile")?;
        ensure!(original.len() <= 512 * 1024, "Strata profile too large");
        let mut profile: Value = serde_json::from_slice(&original)?;
        let model = profile["model_name"]
            .as_str()
            .context("Strata profile needs model_name")?
            .to_owned();
        let args = profile["args"]
            .as_array()
            .context("Strata profile needs args")?;
        for path in args
            .iter()
            .filter_map(Value::as_str)
            .filter(|value| value.to_ascii_lowercase().ends_with(".gguf"))
        {
            ensure!(
                PathBuf::from(path).is_file(),
                "missing Strata model file {path}"
            );
        }
        let launch_dir = tempfile::tempdir_in(config.data_dir.canonicalize()?)?;
        let profile_path = launch_dir.path().join("profile.json");
        profile["host"] = json!("127.0.0.1");
        profile["port"] = json!(0);
        profile["parallel"] = json!(1);
        profile["open_browser"] = json!(false);
        profile["log"] = json!(launch_dir.path().join("engine.log"));
        tokio::fs::write(&profile_path, serde_json::to_vec(&profile)?).await?;
        let api_key = uuid::Uuid::new_v4().simple().to_string();
        let server = config
            .server
            .canonicalize()
            .context("Strata server entry point is missing")?;
        let mut command = Command::new(
            config
                .python
                .canonicalize()
                .context("Strata Python is missing")?,
        );
        command
            .args(["-u"])
            .arg(&server)
            .args(["--engine", "strata", "--config"])
            .arg(&profile_path)
            .args(["--host", "127.0.0.1", "--port", "0", "--parallel", "1"])
            .current_dir(
                server
                    .parent()
                    .and_then(|p| p.parent())
                    .context("invalid Strata server location")?,
            )
            .env("STRATA_COMPONENTS_DIR", &config.components)
            .env("STRATA_DATA_DIR", &config.data_dir)
            .env("STRATA_API_KEY", &api_key)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut process = ManagedChild::spawn(&mut command)?;
        let stdout = process
            .child
            .stdout
            .take()
            .context("Strata stdout unavailable")?;
        let stderr = process
            .child
            .stderr
            .take()
            .context("Strata stderr unavailable")?;
        let (port_send, port_recv) = oneshot::channel();
        let startup = Arc::new(Mutex::new(VecDeque::<String>::new()));
        let errors = startup.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let mut errors = errors.lock().unwrap();
                if errors.len() == 6 {
                    errors.pop_front();
                }
                errors.push_back(truncate(&line, 400).to_owned());
            }
        });
        tokio::spawn(async move {
            let mut sender = Some(port_send);
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(port) = ready_port(&line)
                    && let Some(sender) = sender.take()
                {
                    let _ = sender.send(port);
                }
            }
        });
        let port = tokio::select! {
            _=cancel.cancelled()=>bail!("model startup cancelled"),
            port=tokio::time::timeout(Duration::from_secs(240),port_recv)=>{
                match port {
                    Ok(Ok(port))=>port,
                    _=>{
                        let errors=startup.lock().unwrap().iter().map(|line|line.replace(&api_key,"[redacted]")).collect::<Vec<_>>().join("\n");
                        bail!("Strata did not report readiness. {errors}");
                    }
                }
            }
        };
        let model = Arc::new(OpenAi::new(
            &format!("http://127.0.0.1:{port}/v1"),
            model,
            Some(api_key),
            true,
        )?);
        ensure!(
            model.status().await?["ready"] == true,
            "Strata started but the selected model is not available"
        );
        Ok(RunningStrata {
            process,
            model,
            _launch_dir: launch_dir,
        })
    }
}

fn ready_port(line: &str) -> Option<u16> {
    let value = line
        .strip_prefix("ready: http://127.0.0.1:")?
        .split('/')
        .next()?;
    value.parse::<u16>().ok().filter(|port| *port > 0)
}

#[async_trait]
impl Model for ManagedStrata {
    #[cfg(feature = "copilot")]
    async fn copilot_endpoint(&self, cancel: &CancellationToken) -> Result<InferenceEndpoint> {
        self.model(cancel).await?.copilot_endpoint(cancel).await
    }

    async fn status(&self) -> Result<Value> {
        let Some(mut running) = self.running.try_lock().ok() else {
            return Ok(self.status.lock().unwrap().clone());
        };
        if let Some(running) = running.as_mut()
            && running.process.child.try_wait()?.is_some()
        {
            *self.status.lock().unwrap() = json!({"ready":false,"phase":"stopped"});
        }
        Ok(self.status.lock().unwrap().clone())
    }

    async fn generate(
        &self,
        request: Request,
        cancel: &CancellationToken,
        delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        let model = self.model(cancel).await?;
        model.generate(request, cancel, delta).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fragmented_stream_keeps_unicode_and_tool_arguments() {
        let frames = concat!(
            "data: {\"choices\":[{\"delta\":{\"content\":\"✓\",\"tool_calls\":[{\"index\":0,\"id\":\"a\",\"function\":{\"name\":\"read\",\"arguments\":\"{\\\"path\\\":\"}}]}}]}\r\n\r\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"\\\"src.rs\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\n",
            "data: [DONE]\n\n"
        );
        let mut sse = Sse::default();
        let mut assembly = Assembly::default();
        for chunk in frames.as_bytes().chunks(2) {
            for record in sse.feed(chunk).unwrap() {
                assembly.record(&record, &mut |_| Ok(())).unwrap();
            }
        }
        let turn = assembly.finish().unwrap();
        assert_eq!(turn.text, "✓");
        assert_eq!(turn.calls[0].arguments, r#"{"path":"src.rs"}"#);
    }

    #[test]
    fn pending_tool_calls_require_a_finish_reason() {
        assert!(Assembly::default().finish().is_err());
        assert!(Sse::default().feed(&vec![b'x'; 512 * 1024 + 1]).is_err());
    }
}
