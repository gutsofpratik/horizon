use crate::{api::MAX_FRAME, process, repo::truncate};
use anyhow::{Context, Result, bail, ensure};
use futures_util::StreamExt;
use reqwest::{Client, Url};
use scraper::{Html, Selector};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap},
    net::{IpAddr, SocketAddr},
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, ChildStdout},
    sync::Mutex,
};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct ToolConfig {
    pub browser: Option<BrowserConfig>,
    pub search_endpoint: Option<String>,
    pub mcp_servers: BTreeMap<String, McpServer>,
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BrowserConfig {
    pub playwright_module: PathBuf,
    pub executable: Option<PathBuf>,
    pub allowed_origins: Vec<String>,
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct McpServer {
    pub executable: PathBuf,
    #[serde(default)]
    pub args: Vec<String>,
    pub allowed_tools: Vec<String>,
}

#[derive(Default)]
pub(crate) struct BrowserHub {
    sessions: Mutex<HashMap<String, Pipe>>,
}

impl BrowserHub {
    pub(crate) async fn close(&self) {
        self.sessions.lock().await.clear();
    }

    pub(crate) async fn request(
        &self,
        workspace: &str,
        state: &Path,
        config: Option<&BrowserConfig>,
        method: &str,
        mut params: Value,
        cancel: &CancellationToken,
    ) -> Result<Value> {
        let config = config
            .context("browser integration needs Playwright and allowed_origins in --tool-config")?;
        let mut sessions = self.sessions.lock().await;
        if !sessions.contains_key(workspace) {
            ensure!(method == "browser_open", "open an authorized page first");
            ensure!(
                !config.allowed_origins.is_empty(),
                "configure at least one authorized browser origin"
            );
            for origin in &config.allowed_origins {
                let url = Url::parse(origin)?;
                ensure!(
                    matches!(url.scheme(), "http" | "https")
                        && url.origin().ascii_serialization() == *origin,
                    "browser allowlist entries must be HTTP(S) origins"
                );
            }
            let worker = state.join("playwright-worker.cjs");
            tokio::fs::write(&worker, include_str!("playwright-worker.cjs")).await?;
            let node = process::resolve_executable(Path::new("node"))?;
            let module = config.playwright_module.canonicalize()?;
            let mut pipe = Pipe::spawn(
                &node,
                &[
                    worker.to_string_lossy().into_owned(),
                    module.to_string_lossy().into_owned(),
                ],
                state,
            )?;
            pipe.call(
                "configure",
                json!({"allowed_origins":config.allowed_origins,"executable":config.executable}),
                cancel,
            )
            .await?;
            sessions.insert(workspace.into(), pipe);
        }
        if method == "browser_screenshot" {
            let folder = state.join("artifacts");
            tokio::fs::create_dir_all(&folder).await?;
            params["path"] = json!(folder.join(format!("browser-{}.png", uuid::Uuid::new_v4())));
        }
        let result = sessions
            .get_mut(workspace)
            .unwrap()
            .call(method, params, cancel)
            .await;
        if result.is_err() {
            sessions.remove(workspace);
        }
        result
    }
}

struct Pipe {
    _process: process::ManagedChild,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next_id: u64,
}

impl Pipe {
    fn spawn(exe: &Path, args: &[String], cwd: &Path) -> Result<Self> {
        let mut command = process::command(exe, args, cwd);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = process::ManagedChild::spawn(&mut command)?;
        let input = child
            .child
            .stdin
            .take()
            .context("tool server stdin unavailable")?;
        let output = BufReader::new(
            child
                .child
                .stdout
                .take()
                .context("tool server stdout unavailable")?,
        );
        Ok(Self {
            _process: child,
            input,
            output,
            next_id: 0,
        })
    }

    async fn send(&mut self, value: Value) -> Result<()> {
        let mut frame = serde_json::to_vec(&value)?;
        ensure!(
            frame.len() < MAX_FRAME,
            "tool server message exceeds the frame budget"
        );
        frame.push(b'\n');
        self.input.write_all(&frame).await?;
        self.input.flush().await?;
        Ok(())
    }

    async fn call(
        &mut self,
        method: &str,
        params: Value,
        cancel: &CancellationToken,
    ) -> Result<Value> {
        tokio::select! {
            biased;
            _=cancel.cancelled()=>bail!("tool server request cancelled"),
            outcome=tokio::time::timeout(Duration::from_secs(30),self.request(method,params))=>
                outcome.context("tool server did not respond before the deadline")?,
        }
    }

    async fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.next_id += 1;
        let id = self.next_id;
        self.send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))
            .await?;
        for _ in 0..128 {
            let mut frame = Vec::new();
            let read = (&mut self.output)
                .take((MAX_FRAME + 1) as u64)
                .read_until(b'\n', &mut frame)
                .await?;
            ensure!(
                (1..=MAX_FRAME).contains(&read) && frame.last() == Some(&b'\n'),
                "tool server closed its stream or exceeded the frame budget"
            );
            let value: Value =
                serde_json::from_slice(&frame).context("invalid tool server JSON-RPC")?;
            if value["id"] == id && value["method"].is_null() {
                if !value["error"].is_null() {
                    bail!(
                        "{}",
                        truncate(
                            value["error"]["message"]
                                .as_str()
                                .unwrap_or("tool server rejected the call"),
                            600
                        )
                    );
                }
                return Ok(value["result"].clone());
            }
            if value["method"].is_string() && !value["id"].is_null() {
                let response = if value["method"] == "ping" {
                    json!({"jsonrpc":"2.0","id":value["id"],"result":{}})
                } else {
                    json!({"jsonrpc":"2.0","id":value["id"],"error":{"code":-32601,"message":"Client does not expose this method"}})
                };
                self.send(response).await?;
            }
        }
        bail!("tool server produced too many unrelated frames")
    }
}

async fn mcp_session(server: &McpServer, root: &Path, cancel: &CancellationToken) -> Result<Pipe> {
    let executable = process::resolve_executable(&server.executable)?;
    let mut pipe = Pipe::spawn(&executable, &server.args, root)?;
    let info = pipe
        .call(
            "initialize",
            json!({"protocolVersion":"2025-11-25","capabilities":{},
        "clientInfo":{"name":"horizon-harness","version":env!("CARGO_PKG_VERSION")}}),
            cancel,
        )
        .await?;
    ensure!(
        matches!(
            info["protocolVersion"].as_str(),
            Some("2025-11-25" | "2025-06-18" | "2025-03-26" | "2024-11-05")
        ),
        "MCP server negotiated an unsupported protocol version"
    );
    ensure!(
        info["capabilities"]["tools"].is_object(),
        "MCP server does not advertise tools"
    );
    pipe.send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
        .await?;
    Ok(pipe)
}

pub(crate) async fn mcp_discover(
    config: &ToolConfig,
    server: Option<&str>,
    root: &Path,
    cancel: &CancellationToken,
) -> Result<Value> {
    let Some(name) = server else {
        return Ok(
            json!({"servers":config.mcp_servers.iter().map(|(name,server)|
            json!({"name":name,"allowed_tools":server.allowed_tools})).collect::<Vec<_>>()}),
        );
    };
    let entry = config
        .mcp_servers
        .get(name)
        .context("MCP server is not configured")?;
    let mut pipe = mcp_session(entry, root, cancel).await?;
    let mut result = Vec::new();
    let mut cursor = Value::Null;
    for _ in 0..8 {
        let params = if cursor.is_null() {
            json!({})
        } else {
            json!({"cursor":cursor})
        };
        let page = pipe.call("tools/list", params, cancel).await?;
        let tools = page["tools"]
            .as_array()
            .context("MCP tools/list returned no list")?;
        result.extend(
            tools
                .iter()
                .filter(|tool| {
                    tool["name"].as_str().is_some_and(|name| {
                        entry.allowed_tools.iter().any(|allowed| allowed == name)
                    })
                })
                .take(48 - result.len())
                .cloned(),
        );
        cursor = page["nextCursor"].clone();
        if cursor.is_null() || result.len() >= 48 {
            break;
        }
    }
    Ok(json!({"server":name,"tools":result,"next_cursor":cursor}))
}

pub(crate) async fn mcp_execute(
    config: &ToolConfig,
    server: &str,
    tool: &str,
    args: Value,
    root: &Path,
    cancel: &CancellationToken,
) -> Result<Value> {
    let entry = config
        .mcp_servers
        .get(server)
        .context("MCP server is not configured")?;
    ensure!(
        entry.allowed_tools.iter().any(|name| name == tool),
        "MCP tool is outside the operator allowlist"
    );
    let mut pipe = mcp_session(entry, root, cancel).await?;
    pipe.call("tools/call", json!({"name":tool,"arguments":args}), cancel)
        .await
}

pub(crate) async fn web_search(
    config: &ToolConfig,
    query: &str,
    cancel: &CancellationToken,
) -> Result<Value> {
    ensure!(
        !query.trim().is_empty() && query.len() <= 500,
        "provide a search query of at most 500 bytes"
    );
    let endpoint = config
        .search_endpoint
        .as_deref()
        .unwrap_or("https://html.duckduckgo.com/html/");
    let mut url = Url::parse(endpoint)?;
    url.query_pairs_mut().append_pair("q", query);
    if config.search_endpoint.is_some() {
        url.query_pairs_mut().append_pair("format", "json");
    }
    let (url, kind, body) = if config.search_endpoint.is_some() {
        tokio::select! {
            _=cancel.cancelled()=>bail!("web search cancelled"),
            result=tokio::time::timeout(Duration::from_secs(25),configured_search(url))=>result.context("search request timed out")?,
        }?
    } else {
        public_get(url, cancel).await?
    };
    if kind.contains("json") {
        let value: Value = serde_json::from_str(&body)?;
        let results = value["results"]
            .as_array()
            .context("search provider returned no results list")?
            .iter()
            .filter_map(|item| {
                let url = Url::parse(item["url"].as_str()?).ok()?;
                matches!(url.scheme(), "http" | "https").then(
                    || json!({"url":url.as_str(),"title":item["title"],"snippet":item["content"]}),
                )
            })
            .take(12)
            .collect::<Vec<_>>();
        return Ok(json!({"results":results}));
    }
    let document = Html::parse_document(&body);
    let result = Selector::parse(".result").unwrap();
    let anchor = Selector::parse("a.result__a").unwrap();
    let snippet = Selector::parse(".result__snippet").unwrap();
    let entries = document
        .select(&result)
        .filter_map(|row| {
            let link = row.select(&anchor).next()?;
            let target = url.join(link.value().attr("href")?).ok()?;
            let result = target
                .query_pairs()
                .find(|(key, _)| key == "uddg")
                .and_then(|(_, value)| Url::parse(&value).ok())
                .unwrap_or(target);
            if !matches!(result.scheme(), "http" | "https") {
                return None;
            }
            let title = link.text().collect::<Vec<_>>().join(" ");
            let snippet = row
                .select(&snippet)
                .next()
                .map(|node| node.text().collect::<Vec<_>>().join(" "));
            Some(json!({"url":result.as_str(),"title":title,"snippet":snippet}))
        })
        .take(12)
        .collect::<Vec<_>>();
    Ok(json!({"results":entries}))
}

pub(crate) async fn web_fetch(url: &str, cancel: &CancellationToken) -> Result<Value> {
    let (url, kind, body) = public_get(Url::parse(url)?, cancel).await?;
    let text = if kind.contains("html") {
        let document = Html::parse_document(&body);
        let selector = Selector::parse("title,h1,h2,h3,h4,p,li,pre,td").unwrap();
        document
            .select(&selector)
            .take(600)
            .map(|node| {
                node.text()
                    .filter_map(|text| {
                        let text = text.trim();
                        (!text.is_empty()).then_some(text)
                    })
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        body
    };
    Ok(json!({"url":url.as_str(),"content":truncate(&text,18000),"truncated":text.len()>18000}))
}

async fn public_get(url: Url, cancel: &CancellationToken) -> Result<(Url, String, String)> {
    tokio::select! {
        biased;
        _=cancel.cancelled()=>bail!("web request cancelled"),
        response=tokio::time::timeout(Duration::from_secs(25),fetch_public(url))=>response.context("web request timed out")?,
    }
}

async fn configured_search(url: Url) -> Result<(Url, String, String)> {
    ensure!(
        matches!(url.scheme(), "http" | "https")
            && url.username().is_empty()
            && url.password().is_none(),
        "configured search endpoint must be HTTP(S) without embedded credentials"
    );
    let client = Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let response = client
        .get(url.clone())
        .header("Accept", "application/json")
        .send()
        .await?;
    ensure!(
        response.status().is_success(),
        "configured search endpoint returned HTTP {}",
        response.status()
    );
    let (kind, body) = text_response(response).await?;
    Ok((url, kind, body))
}

async fn fetch_public(mut url: Url) -> Result<(Url, String, String)> {
    for _ in 0..6 {
        ensure!(
            matches!(url.scheme(), "http" | "https")
                && url.username().is_empty()
                && url.password().is_none(),
            "web tools require a public HTTP(S) URL without credentials"
        );
        let host = url
            .host_str()
            .context("URL has no host")?
            .trim_matches(['[', ']']);
        let port = url.port_or_known_default().context("missing port")?;
        let addresses = tokio::net::lookup_host((host, port))
            .await?
            .collect::<Vec<SocketAddr>>();
        ensure!(
            !addresses.is_empty() && addresses.iter().all(|addr| public_ip(addr.ip())),
            "web destination must resolve only to public addresses"
        );
        let client = Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .resolve_to_addrs(host, &addresses)
            .user_agent("Horizon-Harness/1")
            .build()?;
        let response = client
            .get(url.clone())
            .header("Accept", "text/html,text/plain,application/json")
            .send()
            .await?;
        if response.status().is_redirection() {
            let target = response
                .headers()
                .get(reqwest::header::LOCATION)
                .context("web redirect has no destination")?
                .to_str()?;
            url = url.join(target)?;
            continue;
        }
        let (kind, body) = text_response(response.error_for_status()?).await?;
        return Ok((url, kind, body));
    }
    bail!("too many web redirects")
}

async fn text_response(response: reqwest::Response) -> Result<(String, String)> {
    let kind = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("text/plain")
        .to_owned();
    ensure!(
        kind.starts_with("text/") || kind.contains("json") || kind.contains("xml"),
        "web fetch expects a text response"
    );
    let mut stream = response.bytes_stream();
    let mut bytes = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        let count = chunk.len().min(512 * 1024 - bytes.len());
        bytes.extend_from_slice(&chunk[..count]);
        if bytes.len() == 512 * 1024 {
            break;
        }
    }
    Ok((kind, String::from_utf8_lossy(&bytes).into_owned()))
}

fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            a != 0
                && a != 10
                && a != 127
                && a < 224
                && !(a == 100 && (64..128).contains(&b))
                && !(a == 169 && b == 254)
                && !(a == 172 && (16..32).contains(&b))
                && !(a == 192 && (b == 168 || b == 0 || (b == 88 && c == 99)))
                && !(a == 198 && (b == 18 || b == 19 || (b == 51 && c == 100)))
                && !(a == 203 && b == 0 && c == 113)
        }
        IpAddr::V6(ip) => {
            if let Some(mapped) = ip.to_ipv4_mapped() {
                return public_ip(IpAddr::V4(mapped));
            }
            let [first, second, ..] = ip.segments();
            first & 0xe000 == 0x2000
                && first != 0x2002
                && !(first == 0x2001 && (second <= 0x1ff || second == 0x0db8))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn web_addresses_exclude_local_and_special_purpose_networks() {
        for addr in [
            "127.0.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "::1",
            "::ffff:10.0.0.1",
            "2001:db8::2",
            "2002:7f00:1::",
        ] {
            assert!(!public_ip(addr.parse().unwrap()));
        }
        assert!(public_ip("1.1.1.1".parse().unwrap()));
    }
}

#[cfg(test)]
mod adapter_tests {
    use super::*;
    use tokio::net::TcpListener;

    async fn fixture(
        body: &'static str,
        media: &'static str,
    ) -> (String, tokio::task::JoinHandle<()>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                tokio::spawn(async move {
                    let mut request = [0; 4096];
                    if stream.read(&mut request).await.unwrap_or(0) == 0 {
                        return;
                    }
                    let (body, media) =
                        if String::from_utf8_lossy(&request).starts_with("GET /event ") {
                            ("{\"status\":\"clicked\"}", "application/json")
                        } else {
                            (body, media)
                        };
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nContent-Type: {media}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    let _ = stream.write_all(response.as_bytes()).await;
                });
            }
        });
        (origin, task)
    }

    #[tokio::test]
    async fn configured_search_and_public_fetch_have_distinct_network_bounds() {
        let (origin,server)=fixture(r#"{"results":[{"url":"https://example.com/guide","title":"Guide","content":"Relevant documentation"}]}"#,"application/json").await;
        let config = ToolConfig {
            search_endpoint: Some(format!("{origin}/search")),
            ..Default::default()
        };
        let cancel = CancellationToken::new();
        assert_eq!(
            web_search(&config, "documentation", &cancel).await.unwrap()["results"][0]["title"],
            "Guide"
        );
        assert!(web_fetch(&origin, &cancel).await.is_err());
        server.abort();
    }

    #[tokio::test]
    async fn browser_worker_checks_origin_and_returns_accessibility_console_network_and_image() {
        let Some(module) = std::env::var_os("HORIZON_TEST_PLAYWRIGHT_MODULE") else {
            return;
        };
        let state = tempfile::tempdir().unwrap();
        let (origin,server)=fixture(r#"<!doctype html><title>Fixture page</title><button onclick="console.log('clicked');fetch('/event');this.textContent='Done'">Start</button>"#,"text/html").await;
        let browser = BrowserHub::default();
        let config = BrowserConfig {
            playwright_module: module.into(),
            executable: std::env::var_os("HORIZON_TEST_CHROME").map(PathBuf::from),
            allowed_origins: vec![origin.clone()],
        };
        let cancel = CancellationToken::new();
        let ask = |method, params| {
            browser.request(
                "fixture",
                state.path(),
                Some(&config),
                method,
                params,
                &cancel,
            )
        };
        assert_eq!(
            ask("browser_open", json!({"url":origin})).await.unwrap()["title"],
            "Fixture page"
        );
        assert!(
            ask("browser_snapshot", json!({})).await.unwrap()["snapshot"]
                .as_str()
                .unwrap()
                .contains("Start")
        );
        ask(
            "browser_interact",
            json!({"action":"click","selector":"button"}),
        )
        .await
        .unwrap();
        assert_eq!(
            ask(
                "browser_evaluate",
                json!({"expression":"document.querySelector('button').textContent"})
            )
            .await
            .unwrap()["value"],
            "Done"
        );
        assert!(
            ask("browser_console", json!({})).await.unwrap()["messages"]
                .to_string()
                .contains("clicked")
        );
        let file = ask("browser_screenshot", json!({})).await.unwrap()["path"]
            .as_str()
            .unwrap()
            .to_owned();
        assert!(std::fs::read(file).unwrap().starts_with(b"\x89PNG"));
        assert!(
            ask("browser_network", json!({})).await.unwrap()["requests"]
                .to_string()
                .contains("/event")
        );
        assert!(
            ask("browser_open", json!({"url":"http://127.0.0.1:1/"}))
                .await
                .is_err()
        );
        browser.close().await;
        server.abort();
    }

    #[tokio::test]
    async fn stdio_mcp_discovers_and_calls_only_allowlisted_tools() {
        let Ok(node) = process::resolve_executable(Path::new("node")) else {
            return;
        };
        let folder = tempfile::tempdir().unwrap();
        let script = folder.path().join("fixture.cjs");
        std::fs::write(&script,r#"
const rl=require('node:readline').createInterface({input:process.stdin});
rl.on('line',line=>{
  const m=JSON.parse(line);
  if(m.id===undefined)return;
  const result=m.method==='initialize'?{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}}:
    m.method==='tools/list'?{tools:[{name:'echo',inputSchema:{type:'object'}},{name:'private',inputSchema:{type:'object'}}]}:
    {content:[{type:'text',text:m.params.arguments.value}]};
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\n');
});"#).unwrap();
        let config = ToolConfig {
            mcp_servers: BTreeMap::from([(
                "fixture".into(),
                McpServer {
                    executable: node,
                    args: vec![script.to_string_lossy().into_owned()],
                    allowed_tools: vec!["echo".into()],
                },
            )]),
            ..Default::default()
        };
        let cancel = CancellationToken::new();
        let list = mcp_discover(&config, Some("fixture"), folder.path(), &cancel)
            .await
            .unwrap();
        assert_eq!(list["tools"].as_array().unwrap().len(), 1);
        assert_eq!(
            mcp_execute(
                &config,
                "fixture",
                "echo",
                json!({"value":"ok"}),
                folder.path(),
                &cancel
            )
            .await
            .unwrap()["content"][0]["text"],
            "ok"
        );
        assert!(
            mcp_execute(
                &config,
                "fixture",
                "private",
                json!({}),
                folder.path(),
                &cancel
            )
            .await
            .is_err()
        );
    }
}
