# Horizon v2.0.0 coding tool catalog

The Rust harness implements 48 tools. Horizon desktop Code sessions send the eight core tools to the Copilot SDK. The standalone harness can activate the other 40 tools for later turns. Availability depends on the workspace, configuration, and approvals.

## Core tools (8)

| Tool | Purpose |
| --- | --- |
| `exec` | Run an approved executable or Bash, PowerShell, or CMD command in the workspace. |
| `read` | Read a UTF-8 file, line range, or named declaration and obtain its full-file SHA-256. |
| `write` | Create a new file or atomically replace all content after matching the full-file SHA-256. |
| `patch` | Resolve a named declaration, check the full-file SHA-256, apply an exact edit within its scope, and validate syntax. Omit symbol for an exact file-level edit. |
| `search` | Search repository file names or contents for a literal keyword or regular expression. |
| `inspect` | Inspect file symbols, dependencies, syntax diagnostics, and optional LSP information at a zero-based UTF-16 position. |
| `verify` | Run and record approved checks, using the configured commands or repository test, build, lint, or typecheck recipes. |
| `discover` | List the eight session tools in desktop Code. In the standalone harness, find and activate optional tools for later turns. |

## Code intelligence (10)

| Tool | Purpose |
| --- | --- |
| `find_definition` | Locate a symbol definition through the configured language server. |
| `find_references` | Find semantic references to a symbol through the configured language server. |
| `find_implementations` | Find semantic implementations through the configured language server. |
| `call_hierarchy` | Get incoming and outgoing calls for a symbol through the configured language server. |
| `dependency_graph` | Return local module import edges, optionally starting from a file. |
| `diagnostics` | Retrieve language server diagnostics for a file. |
| `rename_symbol` | Apply a checked, workspace-scoped semantic rename using the language server. |
| `replace_ast` | Replace an entire named declaration selected by the syntax tree and guarded by an expected file SHA-256. |
| `repo_map` | List repository files, declarations and imports from the structural index. |
| `impact_analysis` | Estimate downstream impact and relevant tests from local import relationships. |

## Terminal and processes (7)

| Tool | Purpose |
| --- | --- |
| `exec_parallel` | Run independent terminal commands concurrently after each one is approved. |
| `process_start` | Start an approved managed background process and return its process ID. |
| `process_status` | Get status and exit information for a managed process in this workspace. |
| `process_output` | Read incremental bounded output from a managed process using a byte cursor. |
| `process_stop` | Stop a harness-owned process and its children. |
| `environment` | Report operating system, architecture, CPUs, and available development executables. |
| `port_status` | Inspect local TCP listeners and owning process IDs. |

## Git and edit recovery (6)

| Tool | Purpose |
| --- | --- |
| `git_status` | List staged, modified and untracked Git paths. |
| `git_diff` | Return the working tree or staged diff, optionally for one file. |
| `git_history` | Get recent commits, optionally for one file. |
| `checkpoint` | Record a recoverable point in this run's agent-owned edit journal. |
| `rollback` | Restore only unchanged agent-owned edits made after a checkpoint. |
| `worktree` | Create an approved isolated detached worktree from a local Git revision. |

## Browser (7)

| Tool | Purpose |
| --- | --- |
| `browser_open` | Open a URL in an isolated Playwright page on an authorized origin. |
| `browser_interact` | Click, type, scroll or press a key on the authorized page. |
| `browser_screenshot` | Write a screenshot artifact and return its path. |
| `browser_snapshot` | Return the current page's structured accessibility snapshot. |
| `browser_console` | Return recent page console messages and errors. |
| `browser_network` | Return recent request, response and failure metadata for the page. |
| `browser_evaluate` | Evaluate JavaScript in the authorized Playwright page after operator approval. |

## Project memory and skills (4)

| Tool | Purpose |
| --- | --- |
| `memory_search` | Search valid source-bound project memories. |
| `memory_store` | Save a project note attached to the current content hash of a source file. |
| `memory_invalidate` | Mark a project memory as obsolete. |
| `skill_load` | List workspace skill IDs or load a selected installed skill into the run. |

## Web and MCP (4)

| Tool | Purpose |
| --- | --- |
| `web_search` | Search public documentation and webpages through the configured search service. |
| `web_fetch` | Retrieve bounded readable text from a public HTTP or HTTPS URL. |
| `mcp_discover` | List configured MCP servers or inspect the authorized tool schemas of one server. |
| `mcp_execute` | Call an operator-approved tool on a configured MCP server. |

## Task orchestration (2)

| Tool | Purpose |
| --- | --- |
| `task_manage` | Create, list and update tasks, dependencies and completion requirements. |
| `delegate` | Ask the same model for specialist advice with isolated read-only context. |

[Rust tool definitions](../harness/src/tools.rs) · [Desktop Copilot tool registration](../harness/src/engine/copilot.rs)
