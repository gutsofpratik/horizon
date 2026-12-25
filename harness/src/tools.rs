use crate::{
    api::{CommandSpec, Intent},
    model::Call,
    repo::{self, Patch},
};
use anyhow::{Context, Result, bail, ensure};
use schemars::{JsonSchema, schema_for};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
};

macro_rules! args {
    ($name:ident { $($(#[$attr:meta])* $field:ident : $ty:ty),* $(,)? }) => {
        #[derive(Debug, Deserialize, JsonSchema)]
        #[serde(deny_unknown_fields)]
        pub(crate) struct $name { $($(#[$attr])* pub(crate) $field: $ty),* }
    };
}

args!(Empty {});
args!(Read {
    path: String,
    from_line: Option<usize>,
    to_line: Option<usize>,
    #[schemars(description = "Rust, JavaScript and TypeScript only. Otherwise omit and select a line range.")]
    symbol: Option<String>,
});
args!(Write { path: String, content: String, expected_hash: Option<String>, validate: Option<bool> });
args!(Search { query: String, scope: Option<SearchScope>, #[serde(default)] regex: bool });
args!(Inspect { path: String, position: Option<Position> });
args!(Position {
    line: u32,
    column: u32
});
args!(Verify { scope: Option<CheckScope>, #[serde(default)] commands: Vec<Exec> });
args!(Discover { query: Option<String>, #[serde(default)] activate: Vec<String> });
#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
#[schemars(extend("oneOf" = [
    {"required":["executable"],"properties":{"executable":{"type":"string","minLength":1},"command":false,"shell":false}},
    {"required":["command","shell"],"properties":{"command":{"type":"string","pattern":r"\S"},"shell":{"type":"string"},"executable":false,"args":false}}
]))]
pub(crate) struct Exec {
    executable: Option<PathBuf>,
    #[serde(default)]
    args: Vec<String>,
    command: Option<String>,
    shell: Option<ShellKind>,
    cwd: Option<PathBuf>,
}
args!(SymbolQuery {
    path: String,
    position: Position
});
args!(PathArg { path: String });
args!(Rename {
    path: String,
    position: Position,
    new_name: String
});
args!(Ast {
    path: String,
    symbol: String,
    expected_hash: String,
    replacement: String
});
args!(Graph { path: Option<String>, limit: Option<usize> });
args!(Parallel { commands: Vec<Exec> });
args!(ProcessId { process_id: String });
args!(ProcessOutput { process_id: String, after: Option<u64> });
args!(Port { port: Option<u16> });
args!(GitDiff { path: Option<String>, #[serde(default)] staged: bool });
args!(History { path: Option<String>, limit: Option<usize> });
args!(Checkpoint { label: Option<String> });
args!(Rollback {
    checkpoint_id: String
});
args!(Worktree { revision: Option<String> });
args!(OpenPage { url: String });
args!(Interact { action: BrowserAction, selector: Option<String>, text: Option<String>, key: Option<String>, pixels: Option<i32> });
args!(Evaluate { expression: String });
args!(MemorySearch { query: String, limit: Option<usize> });
args!(MemoryStore {
    path: String,
    text: String
});
args!(MemoryId { id: String });
args!(SkillLoad { id: Option<String> });
args!(WebSearch { query: String });
args!(Fetch { url: String });
args!(McpDiscover { server: Option<String> });
args!(McpExecute { server: String, tool: String, #[serde(default)] arguments: serde_json::Map<String, Value> });
args!(Manage { action: TaskAction, id: Option<String>, title: Option<String>, status: Option<TaskStatus>,
    dependencies: Option<Vec<String>>, requirements: Option<String> });
args!(Delegate { specialist: Specialist, task: String, #[serde(default)] paths: Vec<String> });

macro_rules! choices {
    ($name:ident { $($item:ident),+ $(,)? }) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, JsonSchema)]
        #[serde(rename_all = "snake_case")]
        pub(crate) enum $name { $($item),+ }
    };
}
choices!(SearchScope {
    Paths,
    Content,
    Both
});
choices!(CheckScope {
    Test,
    Build,
    Lint,
    Typecheck
});
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub(crate) enum ShellKind {
    Bash,
    PowerShell,
    Cmd,
}
choices!(BrowserAction {
    Click,
    Type,
    Scroll,
    Press
});
choices!(TaskAction {
    List,
    Create,
    Update
});
choices!(TaskStatus {
    Pending,
    Running,
    Completed,
    Blocked
});
choices!(Specialist {
    Developer,
    Reviewer,
    Tester,
    Researcher
});

impl Exec {
    pub(crate) fn shell_command(shell: ShellKind, command: String) -> Self {
        Self {
            executable: None,
            args: vec![],
            command: Some(command),
            shell: Some(shell),
            cwd: None,
        }
    }

    pub(crate) fn into_command(self) -> Result<CommandSpec> {
        let cwd = self.cwd.unwrap_or_else(|| ".".into());
        if let Some(command) = self.command {
            ensure!(
                self.executable.is_none() && self.args.is_empty() && !command.trim().is_empty(),
                "provide a shell command or executable arguments"
            );
            let (executable, mut args) =
                match self.shell.context("select a shell for command text")? {
                    ShellKind::Bash => ("bash", vec!["-lc".into()]),
                    ShellKind::PowerShell => (
                        if cfg!(windows) { "powershell" } else { "pwsh" },
                        vec![
                            "-NoProfile".into(),
                            "-NonInteractive".into(),
                            "-Command".into(),
                        ],
                    ),
                    ShellKind::Cmd => ("cmd", vec!["/D".into(), "/S".into(), "/C".into()]),
                };
            args.push(command);
            return Ok(CommandSpec {
                executable: executable.into(),
                args,
                cwd,
            });
        }
        ensure!(self.shell.is_none(), "shell requires command text");
        Ok(CommandSpec {
            executable: self
                .executable
                .context("provide an executable or shell command")?,
            args: self.args,
            cwd,
        })
    }
}

#[derive(Debug, Serialize)]
pub(crate) struct ToolResult {
    pub success: bool,
    pub duration_ms: u64,
    pub changed_files: Vec<String>,
    pub diagnostics: Vec<String>,
    pub result: Value,
}

impl ToolResult {
    pub(crate) fn observe_source(
        &self,
        tool: &str,
        hashes: &mut BTreeMap<String, repo::ObservedSource>,
    ) {
        if !self.success {
            return;
        }
        let path = match tool {
            "read" => self.result["path"].as_str(),
            "write" | "patch" => self.changed_files.first().map(String::as_str),
            _ => None,
        };
        let (Some(path), Some(hash)) = (path, self.result["sha256"].as_str()) else {
            return;
        };
        let complete = match tool {
            "read" => {
                self.result["first_line"].as_u64() == Some(1)
                    && self.result["truncated"].as_bool() == Some(false)
                    && self.result["content"].as_str().is_some_and(|content| {
                        Some(content.lines().count() as u64) == self.result["total_lines"].as_u64()
                    })
            }
            "write" => true,
            _ => hashes.get(path).is_some_and(|file| file.complete),
        };
        hashes.insert(
            path.to_owned(),
            repo::ObservedSource {
                hash: hash.to_owned(),
                complete,
            },
        );
    }

    pub(crate) fn model_reply(&self) -> String {
        let mut reply = json!({"success":self.success,"result":self.result});
        if !self.changed_files.is_empty() {
            reply["changed_files"] = json!(self.changed_files);
        }
        if !self.diagnostics.is_empty() {
            reply["diagnostics"] = json!(self.diagnostics);
        }
        reply.to_string()
    }

    pub(crate) fn success(result: Value) -> Self {
        Self {
            success: true,
            duration_ms: 0,
            changed_files: Vec::new(),
            diagnostics: Vec::new(),
            result,
        }
    }
    pub(crate) fn failure(error: &str) -> Self {
        Self {
            success: false,
            duration_ms: 0,
            changed_files: Vec::new(),
            diagnostics: vec![repo::truncate(error, 1000).into()],
            result: Value::Null,
        }
    }
}

macro_rules! catalog {
    ($($variant:ident($schema:ty), $name:literal, $group:literal, $description:literal;)+) => {
        #[derive(Debug)]
        pub(crate) enum Action { $($variant($schema)),+ }
        pub(crate) const CATALOG: &[(&str, &str, &str)] = &[$(($name, $group, $description)),+];
        fn definition(name: &str) -> Value {
            match name {
                $($name => schema::<$schema>($name, $description),)+
                _ => unreachable!("validated tool name"),
            }
        }
        fn from_args(name: &str, raw: &str) -> Result<Action> {
            Ok(match name {
                $($name => Action::$variant(decode(raw)?),)+
                _ => bail!("unknown tool {name}"),
            })
        }
    };
}

catalog! {
    Exec(Exec), "exec", "core", "Run an approved workspace command. Use executable with optional args, or command text with an explicit shell. Never mix these forms. Prefer file tools for repository edits.";
    Read(Read), "read", "core", "Read a UTF-8 file or line range with its full-file SHA-256. Use symbol only for Rust, JavaScript, and TypeScript. For other files omit symbol and use from_line and to_line.";
    Write(Write), "write", "core", "Create a new file or atomically replace all content after matching the full-file SHA-256.";
    Patch(Patch), "patch", "core", "Replace exact old text using the current full-file SHA-256. Omit symbol for a file-level patch. Use symbol only for Rust, JavaScript, and TypeScript.";
    Search(Search), "search", "core", "Search repository file names or contents for a literal keyword or regular expression.";
    Inspect(Inspect), "inspect", "core", "Inspect file symbols, dependencies, syntax diagnostics, and optional LSP information at a zero-based UTF-16 position.";
    Verify(Verify), "verify", "core", "Run and record approved checks, using the configured commands or repository test, build, lint, or typecheck recipes.";
    Discover(Discover), "discover", "core", "List optional tools by name, category or purpose. Pass exact names in activate to make that selection available from the next model turn.";
    Definition(SymbolQuery), "find_definition", "code", "Locate a symbol definition through the configured language server.";
    References(SymbolQuery), "find_references", "code", "Find semantic references to a symbol through the configured language server.";
    Implementations(SymbolQuery), "find_implementations", "code", "Find semantic implementations through the configured language server.";
    Hierarchy(SymbolQuery), "call_hierarchy", "code", "Get incoming and outgoing calls for a symbol through the configured language server.";
    Graph(Graph), "dependency_graph", "code", "Return local module import edges, optionally starting from a file.";
    Diagnostics(PathArg), "diagnostics", "code", "Retrieve language server diagnostics for a file.";
    Rename(Rename), "rename_symbol", "code", "Apply a checked, workspace-scoped semantic rename using the language server.";
    Ast(Ast), "replace_ast", "code", "Replace an entire named declaration selected by the syntax tree and guarded by an expected file SHA-256.";
    Map(Graph), "repo_map", "code", "List repository files, declarations and imports from the structural index.";
    Impact(Graph), "impact_analysis", "code", "Estimate downstream impact and relevant tests from local import relationships.";
    Parallel(Parallel), "exec_parallel", "process", "Run independent terminal commands concurrently after each one is approved.";
    Start(Exec), "process_start", "process", "Start an approved managed background process and return its process ID.";
    Status(ProcessId), "process_status", "process", "Get status and exit information for a managed process in this workspace.";
    Output(ProcessOutput), "process_output", "process", "Read incremental bounded output from a managed process using a byte cursor.";
    Stop(ProcessId), "process_stop", "process", "Stop a harness-owned process and its children.";
    Environment(Empty), "environment", "process", "Report operating system, architecture, CPUs, and available development executables.";
    Port(Port), "port_status", "process", "Inspect local TCP listeners and owning process IDs.";
    GitStatus(Empty), "git_status", "git", "List staged, modified and untracked Git paths.";
    GitDiff(GitDiff), "git_diff", "git", "Return the working tree or staged diff, optionally for one file.";
    History(History), "git_history", "git", "Get recent commits, optionally for one file.";
    Checkpoint(Checkpoint), "checkpoint", "git", "Record a recoverable point in this run's agent-owned edit journal.";
    Rollback(Rollback), "rollback", "git", "Restore only unchanged agent-owned edits made after a checkpoint.";
    Worktree(Worktree), "worktree", "git", "Create an approved isolated detached worktree from a local Git revision.";
    BrowserOpen(OpenPage), "browser_open", "browser", "Open a URL in an isolated Playwright page on an authorized origin.";
    BrowserInteract(Interact), "browser_interact", "browser", "Click, type, scroll or press a key on the authorized page.";
    BrowserScreenshot(Empty), "browser_screenshot", "browser", "Write a screenshot artifact and return its path.";
    BrowserSnapshot(Empty), "browser_snapshot", "browser", "Return the current page's structured accessibility snapshot.";
    BrowserConsole(Empty), "browser_console", "browser", "Return recent page console messages and errors.";
    BrowserNetwork(Empty), "browser_network", "browser", "Return recent request, response and failure metadata for the page.";
    BrowserEvaluate(Evaluate), "browser_evaluate", "browser", "Evaluate JavaScript in the authorized Playwright page after operator approval.";
    MemorySearch(MemorySearch), "memory_search", "memory", "Search valid source-bound project memories.";
    MemoryStore(MemoryStore), "memory_store", "memory", "Save a project note attached to the current content hash of a source file.";
    MemoryInvalidate(MemoryId), "memory_invalidate", "memory", "Mark a project memory as obsolete.";
    SkillLoad(SkillLoad), "skill_load", "memory", "List workspace skill IDs or load a selected installed skill into the run.";
    WebSearch(WebSearch), "web_search", "web", "Search public documentation and webpages through the configured search service.";
    WebFetch(Fetch), "web_fetch", "web", "Retrieve bounded readable text from a public HTTP or HTTPS URL.";
    McpDiscover(McpDiscover), "mcp_discover", "web", "List configured MCP servers or inspect the authorized tool schemas of one server.";
    McpExecute(McpExecute), "mcp_execute", "web", "Call an operator-approved tool on a configured MCP server.";
    Task(Manage), "task_manage", "orchestration", "Create, list and update tasks, dependencies and completion requirements.";
    Delegate(Delegate), "delegate", "orchestration", "Ask the same model for specialist advice with isolated read-only context.";
}

fn schema<T: JsonSchema>(name: &str, description: &str) -> Value {
    let mut parameters = json!(schema_for!(T));
    if let Some(parameters) = parameters.as_object_mut() {
        parameters.remove("$schema");
        parameters.remove("title");
    }
    json!({"type":"function","function":{"name":name,"description":description,"parameters":parameters}})
}

fn decode<T: DeserializeOwned>(raw: &str) -> Result<T> {
    serde_json::from_str(raw).context("invalid tool arguments")
}

pub(crate) fn definitions(active: &BTreeSet<String>) -> Vec<Value> {
    CATALOG
        .iter()
        .filter(|(name, group, _)| *group == "core" || active.contains(*name))
        .map(|(name, _, _)| definition(name))
        .collect()
}

pub(crate) fn discover(options: Discover, active: &mut BTreeSet<String>) -> Result<ToolResult> {
    if !options.activate.is_empty() {
        let chosen = options.activate.into_iter().collect::<BTreeSet<_>>();
        ensure!(
            chosen.len() <= 8,
            "activate up to eight relevant optional tools per selection"
        );
        for name in &chosen {
            ensure!(
                CATALOG
                    .iter()
                    .any(|(key, group, _)| *key == name && *group != "core"),
                "unknown or non-optional tool {name}"
            );
        }
        *active = chosen;
    }
    let query = options
        .query
        .as_deref()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let tools = CATALOG.iter().filter(|(name, group, description)| *group != "core" &&
        (query.is_empty() || name.contains(&query) || group.contains(&query) || description.to_ascii_lowercase().contains(&query)))
        .map(|(name, group, description)| json!({"name":name,"category":group,"description":description})).collect::<Vec<_>>();
    Ok(ToolResult::success(
        json!({"available":tools,"active":active}),
    ))
}

pub(crate) fn parse(call: &Call, intent: Intent, active: &BTreeSet<String>) -> Result<Action> {
    ensure!(
        call.arguments.len() <= 256 * 1024,
        "tool arguments exceed limit"
    );
    let name = call.name.as_str();
    ensure!(
        CATALOG
            .iter()
            .any(|(key, group, _)| *key == name && (*group == "core" || active.contains(name))),
        "tool {} is unavailable; activate an optional tool with discover first",
        repo::truncate(name, 80)
    );
    let action = from_args(
        name,
        if call.arguments.is_empty() {
            "{}"
        } else {
            &call.arguments
        },
    )?;
    match action {
        Action::Write(_)
        | Action::Patch(_)
        | Action::Rename(_)
        | Action::Ast(_)
        | Action::Rollback(_)
        | Action::Worktree(_) => ensure!(
            intent == Intent::Modify,
            "this run is read-only for workspace changes"
        ),
        Action::Exec(_) | Action::Parallel(_) | Action::Start(_) | Action::Verify(_) => ensure!(
            matches!(intent, Intent::Modify | Intent::Verify),
            "this run does not permit terminal commands"
        ),
        _ => (),
    }
    Ok(action)
}

impl Action {
    pub(crate) fn may_change_workspace(&self) -> bool {
        matches!(
            self,
            Self::Write(_)
                | Self::Patch(_)
                | Self::Ast(_)
                | Self::Rename(_)
                | Self::Rollback(_)
                | Self::Exec(_)
                | Self::Parallel(_)
                | Self::Start(_)
                | Self::McpExecute(_)
                | Self::BrowserEvaluate(_)
        )
    }

    pub(crate) fn independent_read(&self) -> bool {
        matches!(
            self,
            Self::Read(_)
                | Self::Search(_)
                | Self::Inspect(_)
                | Self::Definition(_)
                | Self::References(_)
                | Self::Implementations(_)
                | Self::Hierarchy(_)
                | Self::Diagnostics(_)
        )
    }
}

pub(crate) fn read(args: Read, root: &Path) -> Result<ToolResult> {
    let text = repo::read(root, &args.path)?;
    let (first, selected) = if let Some(symbol) = args.symbol.as_deref() {
        ensure!(
            args.from_line.is_none() && args.to_line.is_none(),
            "choose a symbol or line range"
        );
        let range = repo::symbol_range(&args.path, &text, symbol)?;
        (
            text[..range.start]
                .bytes()
                .filter(|byte| *byte == b'\n')
                .count()
                + 1,
            &text[range],
        )
    } else if args.from_line.is_some() || args.to_line.is_some() {
        let first = args.from_line.unwrap_or(1);
        let last = args.to_line.unwrap_or(first.saturating_add(159));
        ensure!(
            first > 0 && last >= first,
            "provide a valid one-based inclusive line range"
        );
        let mut starts = std::iter::once(0).chain(text.match_indices('\n').map(|(i, _)| i + 1));
        let start = starts
            .nth(first - 1)
            .context("line range starts after the end of the file")?;
        let end = starts.nth(last - first).unwrap_or(text.len());
        (first, &text[start..end])
    } else {
        (1, text.as_str())
    };
    Ok(ToolResult::success(
        json!({"path":args.path,"first_line":first,"sha256":repo::hash(&text),
        "content":repo::truncate(selected,48 * 1024),"truncated":selected.len()>48*1024,"total_lines":text.lines().count()}),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn command_forms_are_explicit_in_direct_and_nested_schemas() {
        let schema = definition("exec")["function"]["parameters"].clone();
        let forms = &schema["oneOf"];
        assert_eq!(forms[0]["required"], json!(["executable"]));
        assert_eq!(forms[0]["properties"]["shell"], false);
        assert_eq!(forms[0]["properties"]["command"], false);
        assert_eq!(forms[1]["required"], json!(["command", "shell"]));
        assert_eq!(forms[1]["properties"]["executable"], false);
        assert_eq!(forms[1]["properties"]["args"], false);
        for name in ["process_start", "verify", "exec_parallel"] {
            let parameters = &definition(name)["function"]["parameters"];
            let command = if name == "process_start" {
                parameters
            } else {
                &parameters["$defs"]["Exec"]
            };
            assert_eq!(command["oneOf"], *forms, "{name}");
        }
        for input in [
            json!({"command":"echo fixture"}),
            json!({"executable":"python","shell":"bash"}),
        ] {
            assert!(
                serde_json::from_value::<Exec>(input)
                    .unwrap()
                    .into_command()
                    .is_err()
            );
        }
        for input in [
            json!({"executable":"python","args":["--version"]}),
            json!({"shell":"bash","command":"echo fixture"}),
        ] {
            assert!(
                serde_json::from_value::<Exec>(input)
                    .unwrap()
                    .into_command()
                    .is_ok()
            );
        }
    }

    #[test]
    fn unsupported_symbols_explain_the_file_level_fallback() {
        let error =
            repo::symbol_range("urls.py", "def slug(text): return text", "slug").unwrap_err();
        assert!(error.to_string().contains("omit symbol"));
        for name in ["read", "patch"] {
            let tool = definition(name);
            let description = tool["function"]["description"].as_str().unwrap();
            assert!(description.contains("Rust, JavaScript, and TypeScript"));
        }
    }

    #[test]
    fn catalog_has_eight_core_and_forty_optional_tools() {
        let mut active = BTreeSet::new();
        assert_eq!(
            CATALOG
                .iter()
                .map(|(n, _, _)| n)
                .collect::<BTreeSet<_>>()
                .len(),
            48
        );
        let names = definitions(&active)
            .iter()
            .map(|d| d["function"]["name"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>();
        assert_eq!(
            names,
            [
                "exec", "read", "write", "patch", "search", "inspect", "verify", "discover"
            ]
        );
        let call = Call {
            id: "one".into(),
            name: "git_status".into(),
            arguments: "{}".into(),
        };
        assert!(parse(&call, Intent::Inspect, &active).is_err());
        discover(
            Discover {
                query: Some("git".into()),
                activate: vec!["git_status".into()],
            },
            &mut active,
        )
        .unwrap();
        assert_eq!(definitions(&active).len(), 9);
        assert!(matches!(
            parse(&call, Intent::Inspect, &active).unwrap(),
            Action::GitStatus(_)
        ));
    }
}
