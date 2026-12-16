use crate::{
    api::MAX_FRAME,
    process::{ManagedChild, resolve_executable},
    repo,
};
use anyhow::{Context, Result, ensure};
use reqwest::Url;
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{ChildStdin, ChildStdout, Command},
};
use tokio_util::sync::CancellationToken;

pub type Config = BTreeMap<String, Server>;

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Server {
    pub executable: PathBuf,
    #[serde(default)]
    pub args: Vec<String>,
}

pub async fn inspect(
    server: &Server,
    root: &Path,
    path: &str,
    line: u32,
    column: u32,
    text: &str,
    cancel: &CancellationToken,
) -> Result<Value> {
    let process = query(server, root, path, line, column, text);
    tokio::select! {
        _=cancel.cancelled()=>anyhow::bail!("LSP query cancelled"),
        result=tokio::time::timeout(Duration::from_secs(15),process)=>result.context("LSP did not respond")?,
    }
}

async fn query(
    server: &Server,
    root: &Path,
    path: &str,
    line: u32,
    column: u32,
    text: &str,
) -> Result<Value> {
    let (_child, mut channel, capabilities) = connect(server, root, path, text).await?;
    let uri = channel.uri.clone();
    channel.send(json!({"jsonrpc":"2.0","id":2,"method":"textDocument/definition","params":{"textDocument":{"uri":uri},
        "position":{"line":line,"character":column}}})).await?;
    let result = channel.response(2).await?;
    let definitions = scope_locations(root, result);
    channel.pull_diagnostics(&capabilities, 3).await?;
    Ok(json!({"definitions":definitions,"diagnostics":channel.diagnostics}))
}

async fn connect(
    server: &Server,
    root: &Path,
    path: &str,
    text: &str,
) -> Result<(ManagedChild, Channel, Value)> {
    let full = repo::resolve(root, Path::new(path), false)?;
    let uri = local_uri(&full, false)?;
    let root_uri = local_uri(root, true)?;
    let mut command = Command::new(resolve_executable(&server.executable)?);
    command
        .args(&server.args)
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    let mut child = ManagedChild::spawn(&mut command)?;
    let mut channel = Channel {
        input: child.child.stdin.take().context("LSP stdin unavailable")?,
        output: BufReader::new(
            child
                .child
                .stdout
                .take()
                .context("LSP stdout unavailable")?,
        ),
        uri: uri.to_string(),
        diagnostics: Vec::new(),
    };
    channel.send(json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "processId":std::process::id(),"rootUri":root_uri.as_str(),"capabilities":{"textDocument":{"diagnostic":{}},"workspace":{"workspaceEdit":{"documentChanges":true}}},
        "initializationOptions":{"cargo":{"buildScripts":{"enable":false}},"procMacro":{"enable":false},
            "checkOnSave":false,"disableAutomaticTypingAcquisition":true}
    }})).await?;
    let capabilities = channel.response(1).await?;
    channel
        .send(json!({"jsonrpc":"2.0","method":"initialized","params":{}}))
        .await?;
    channel.send(json!({"jsonrpc":"2.0","method":"textDocument/didOpen","params":{"textDocument":{"uri":uri.as_str(),
        "languageId":repo::language_id(path),"version":1,"text":text}}})).await?;
    Ok((child, channel, capabilities))
}

fn scope_locations(root: &Path, result: Value) -> Vec<Value> {
    let locations = match result {
        Value::Array(locations) => locations,
        Value::Null => Vec::new(),
        result => vec![result],
    };
    let mut scoped = Vec::new();
    for location in locations.into_iter().take(24) {
        let Some(uri) = location["uri"]
            .as_str()
            .or_else(|| location["targetUri"].as_str())
        else {
            continue;
        };
        let Some(path) = Url::parse(uri)
            .ok()
            .and_then(|uri| uri.to_file_path().ok())
            .and_then(|path| path.canonicalize().ok())
        else {
            continue;
        };
        let path = match repo::relative(root, &path) {
            Ok(path) => path,
            Err(_) => continue,
        };
        let range = location
            .get("range")
            .or_else(|| location.get("targetSelectionRange"))
            .cloned();
        scoped.push(json!({"path":path,"range":range}));
    }
    scoped
}

fn local_uri(path: &Path, directory: bool) -> Result<Url> {
    #[cfg(windows)]
    let normalized = {
        use std::path::{Component, Prefix};
        let mut parts = path.components();
        match parts.next() {
            Some(Component::Prefix(prefix)) => match prefix.kind() {
                Prefix::VerbatimDisk(letter) => PathBuf::from(format!("{}:\\", char::from(letter)))
                    .join(
                        parts
                            .as_path()
                            .strip_prefix("\\")
                            .unwrap_or(parts.as_path()),
                    ),
                Prefix::VerbatimUNC(server, share) => {
                    PathBuf::from("\\\\").join(server).join(share).join(
                        parts
                            .as_path()
                            .strip_prefix("\\")
                            .unwrap_or(parts.as_path()),
                    )
                }
                _ => path.to_owned(),
            },
            _ => path.to_owned(),
        }
    };
    #[cfg(windows)]
    let path = normalized.as_path();
    let result = if directory {
        Url::from_directory_path(path)
    } else {
        Url::from_file_path(path)
    };
    result.map_err(|_| anyhow::anyhow!("invalid workspace file URI"))
}

struct Channel {
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    uri: String,
    diagnostics: Vec<Value>,
}

impl Channel {
    async fn request(&mut self, id: u32, method: &str, params: Value) -> Result<Value> {
        self.send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))
            .await?;
        self.response(id).await
    }

    async fn pull_diagnostics(&mut self, capabilities: &Value, id: u32) -> Result<()> {
        if !capabilities["capabilities"]["diagnosticProvider"].is_null()
            && self.diagnostics.is_empty()
        {
            let uri = self.uri.clone();
            if let Ok(Ok(response)) = tokio::time::timeout(
                Duration::from_secs(4),
                self.request(
                    id,
                    "textDocument/diagnostic",
                    json!({"textDocument":{"uri":uri}}),
                ),
            )
            .await
                && let Some(items) = response["items"].as_array()
            {
                self.update_diagnostics(items);
            }
        }
        Ok(())
    }

    async fn send(&mut self, message: Value) -> Result<()> {
        let payload = serde_json::to_vec(&message)?;
        self.input
            .write_all(format!("Content-Length: {}\r\n\r\n", payload.len()).as_bytes())
            .await?;
        self.input.write_all(&payload).await?;
        self.input.flush().await?;
        Ok(())
    }

    async fn response(&mut self, id: u32) -> Result<Value> {
        for _ in 0..512 {
            let mut length = None;
            for i in 0..12 {
                let mut line = String::new();
                ensure!(
                    (&mut self.output).take(1025).read_line(&mut line).await? > 0
                        && line.len() <= 1024,
                    "invalid LSP header"
                );
                if line.trim().is_empty() {
                    break;
                }
                if let Some((name, value)) = line.split_once(':')
                    && name.eq_ignore_ascii_case("content-length")
                {
                    length = Some(value.trim().parse::<usize>()?);
                }
                ensure!(i < 11, "too many LSP headers");
            }
            let length = length
                .filter(|n| *n <= MAX_FRAME)
                .context("invalid LSP frame length")?;
            let mut bytes = vec![0; length];
            self.output.read_exact(&mut bytes).await?;
            let value: Value = serde_json::from_slice(&bytes)?;
            if value["id"] == id && value["method"].is_null() {
                ensure!(
                    value["error"].is_null(),
                    "language server rejected the request"
                );
                return Ok(value["result"].clone());
            }
            if value["method"] == "textDocument/publishDiagnostics"
                && value["params"]["uri"] == self.uri
                && let Some(items) = value["params"]["diagnostics"].as_array()
            {
                self.update_diagnostics(items);
            }
            if value["method"].is_string() && !value["id"].is_null() {
                self.send(json!({"jsonrpc":"2.0","id":value["id"],"error":{"code":-32601,"message":"Client method unavailable"}})).await?;
            }
        }
        anyhow::bail!("language server did not return the requested response")
    }

    fn update_diagnostics(&mut self, items: &[Value]) {
        self.diagnostics = items
            .iter()
            .take(20)
            .map(|item| {
                json!({"range":item["range"],"severity":item["severity"],
            "message":repo::truncate(item["message"].as_str().unwrap_or_default(),400)})
            })
            .collect();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn workspace_uri_round_trips() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        assert_eq!(
            local_uri(&root, true)
                .unwrap()
                .to_file_path()
                .unwrap()
                .canonicalize()
                .unwrap(),
            root
        );
    }
}

#[derive(Clone, Copy)]
pub(crate) enum Semantic {
    Definition,
    References,
    Implementations,
    Hierarchy,
    Diagnostics,
    Rename,
}

pub(crate) async fn semantic(
    server: &Server,
    root: &Path,
    request: &crate::tools::SymbolQuery,
    text: &str,
    operation: Semantic,
    new_name: Option<&str>,
    cancel: &CancellationToken,
) -> Result<Value> {
    let query = async {
        let (_child, mut channel, capabilities) =
            connect(server, root, &request.path, text).await?;
        let uri = channel.uri.clone();
        let mut params = json!({"textDocument":{"uri":uri},"position":{"line":request.position.line,"character":request.position.column}});
        match operation {
            Semantic::Diagnostics => {
                channel.pull_diagnostics(&capabilities, 2).await?;
                Ok(json!({"diagnostics":channel.diagnostics}))
            }
            Semantic::Rename => {
                params["newName"] = json!(new_name.context("new symbol name is required")?);
                channel.request(2, "textDocument/rename", params).await
            }
            Semantic::Hierarchy => {
                let prepared = channel
                    .request(2, "textDocument/prepareCallHierarchy", params)
                    .await?;
                let mut rows = Vec::new();
                if let Some(items) = prepared.as_array() {
                    for (index, item) in items.iter().take(4).enumerate() {
                        let id = 3 + index as u32 * 2;
                        let incoming = channel
                            .request(id, "callHierarchy/incomingCalls", json!({"item":item}))
                            .await?;
                        let outgoing = channel
                            .request(id + 1, "callHierarchy/outgoingCalls", json!({"item":item}))
                            .await?;
                        let scope = |result: Value, direction: &str| {
                            result.as_array().into_iter().flatten().take(24).filter_map(|call|{
                                let other=&call[direction];
                                let loc=scope_locations(root,other.clone()).into_iter().next()?;
                                Some(json!({"name":other["name"],"location":loc,"call_sites":call["fromRanges"]}))
                            }).collect::<Vec<_>>()
                        };
                        rows.push(json!({"name":item["name"],"incoming":scope(incoming,"from"),"outgoing":scope(outgoing,"to")}));
                    }
                }
                Ok(json!({"hierarchy":rows}))
            }
            method => {
                let method = match method {
                    Semantic::Definition => "textDocument/definition",
                    Semantic::References => {
                        params["context"] = json!({"includeDeclaration":true});
                        "textDocument/references"
                    }
                    Semantic::Implementations => "textDocument/implementation",
                    _ => unreachable!(),
                };
                let result = channel.request(2, method, params).await?;
                Ok(json!({"locations":scope_locations(root,result)}))
            }
        }
    };
    tokio::select! {
        _=cancel.cancelled()=>anyhow::bail!("LSP query cancelled"),
        result=tokio::time::timeout(Duration::from_secs(20),query)=>result.context("LSP did not respond")?,
    }
}

#[derive(Deserialize)]
struct TextEdit {
    range: TextRange,
    #[serde(rename = "newText")]
    new_text: String,
}
#[derive(Deserialize)]
struct TextRange {
    start: TextPosition,
    end: TextPosition,
}
#[derive(Deserialize)]
struct TextPosition {
    line: usize,
    character: usize,
}

fn byte_offset(text: &str, position: &TextPosition) -> Result<usize> {
    let start = std::iter::once(0)
        .chain(text.match_indices('\n').map(|(index, _)| index + 1))
        .nth(position.line)
        .context("LSP edit line is outside the file")?;
    let line = text[start..]
        .split('\n')
        .next()
        .unwrap_or_default()
        .trim_end_matches('\r');
    let mut units = 0;
    for (index, ch) in line.char_indices() {
        if units == position.character {
            return Ok(start + index);
        }
        units += ch.len_utf16();
    }
    ensure!(
        units == position.character,
        "LSP edit is outside a valid UTF-16 boundary"
    );
    Ok(start + line.len())
}

pub(crate) fn checked_rename(
    root: &Path,
    edit: Value,
    snapshot: &BTreeMap<String, String>,
) -> Result<Vec<crate::tools::Write>> {
    ensure!(edit.is_object(), "language server returned no rename edits");
    let mut by_uri = BTreeMap::<String, Vec<TextEdit>>::new();
    if let Some(changes) = edit["changes"].as_object() {
        for (uri, edits) in changes {
            by_uri
                .entry(uri.clone())
                .or_default()
                .extend(serde_json::from_value::<Vec<TextEdit>>(edits.clone())?);
        }
    }
    if let Some(changes) = edit["documentChanges"].as_array() {
        for change in changes {
            let uri = change["textDocument"]["uri"]
                .as_str()
                .context("rename attempted a non-text file operation")?;
            by_uri
                .entry(uri.into())
                .or_default()
                .extend(serde_json::from_value::<Vec<TextEdit>>(
                    change["edits"].clone(),
                )?);
        }
    }
    ensure!(
        !by_uri.is_empty() && by_uri.len() <= 64,
        "rename must modify between one and 64 text files"
    );
    let mut writes = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for (uri, edits) in by_uri {
        let full = Url::parse(&uri)?
            .to_file_path()
            .map_err(|_| anyhow::anyhow!("rename targeted a non-file URI"))?
            .canonicalize()?;
        let path = repo::relative(root, &full)?;
        ensure!(
            seen.insert(path.clone()),
            "rename contains duplicate file aliases"
        );
        let before = repo::read(root, &path)?;
        let hash = repo::hash(&before);
        ensure!(
            snapshot.get(&path) == Some(&hash),
            "rename target changed or is outside the captured repository snapshot: {path}"
        );
        let mut offsets = Vec::new();
        for edit in edits {
            let start = byte_offset(&before, &edit.range.start)?;
            let end = byte_offset(&before, &edit.range.end)?;
            ensure!(start <= end, "rename contains an invalid edit range");
            offsets.push((start, end, edit.new_text));
        }
        offsets.sort_by_key(|edit| std::cmp::Reverse((edit.0, edit.1)));
        let mut limit = before.len();
        let mut after = before.clone();
        for (start, end, replacement) in offsets {
            ensure!(end <= limit, "rename contains overlapping edits");
            after.replace_range(start..end, &replacement);
            limit = start;
        }
        if after != before {
            let before_errors = repo::syntax(&path, &before).diagnostics.len();
            ensure!(
                repo::syntax(&path, &after).diagnostics.len() <= before_errors,
                "rename introduces a syntax error in {path}"
            );
            writes.push(crate::tools::Write {
                path,
                content: after,
                expected_hash: Some(hash),
                validate: Some(true),
            });
        }
    }
    ensure!(!writes.is_empty(), "rename contains no effective changes");
    Ok(writes)
}
