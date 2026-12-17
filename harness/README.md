# Horizon v2.0.0 Code harness

The Rust harness runs repository tools, maintains run history, and supervises model requests. Horizon bundles it in the Windows, macOS, and Linux desktop packages.

## Horizon desktop

In Horizon, create or open a project linked to one local repository, select a compatible local model, and start a Code conversation. Eligible sessions use the Copilot SDK to orchestrate model turns, stream responses, and call the eight core tools. The first model request includes the current user message, up to 200 characters, and the eight tool definitions. Later calls also receive current-turn tool results. Horizon handles approvals.

The Rust harness implements 48 tools across eight groups. The standalone harness can activate the 40 optional tools through discovery in later turns. [Tool names, groups, and descriptions](../docs/TOOL_CATALOG.md)

The [Horizon Tools MCP package](https://github.com/gutsofpratik/Horizon-Tools) exposes the same tool definitions and handlers to external MCP clients. It starts the harness in workspace-bound tool mode with `--mcp-workspace`, which accepts direct tool calls without starting a model turn.

## Build the standalone harness

Install stable Rust and the native compiler for your platform, then run these commands from the repository root.

~~~sh
cargo test --locked --manifest-path harness/Cargo.toml
cargo build --locked --release --manifest-path harness/Cargo.toml --features copilot
~~~

The binary is in Cargo’s release target directory. Run it with `--help` for options. Use `--url` and `--model` for an existing loopback OpenAI-compatible model, or `--strata-root` and `--strata-profile` for an installed Strata runtime. Use `--data-dir` for an exclusive state directory outside the repository. Tool and language-server configuration are provided through `--tool-config` and `--lsp-config`.

In standalone runs, small edits with complete source in context start with file tools. Discovery, failed edits, or an answer without an edit restore the standard tool set. The harness can reuse an observed file hash for an edit and still checks that the file has not changed.

## Standalone JSON-RPC

Send one UTF-8 JSON-RPC 2.0 object per stdin line. Standard output carries one response or notification per line. Use `protocol.info` for the protocol version and request-frame limit.

| Method | Purpose |
| --- | --- |
| `tools.catalog` | List all 48 harness tools. |
| `workspace.open` | Open a repository root and return its workspace ID. |
| `session.create`, `session.list`, `session.history` | Create and browse sessions or page through message history. |
| `run.start`, `run.get`, `run.events` | Start a run, inspect it, or replay sequenced activity. |
| `run.approval`, `run.approve` | Inspect pending command approvals and submit a decision. |
| `run.cancel`, `run.diff` | Cancel an active run or inspect its journaled edits. |
| `memory.save`, `memory.list`, `memory.forget` | Manage source-bound project memory. |
| `skill.install`, `skill.list` | Install and list workspace skills. |

For benchmark inputs and the verifier, see [the evaluation suite](bench/).

See the [six-metric Strata scorecard](../docs/benchmarks/strata-harness-scorecard.md) and the [original Windows benchmark](../docs/benchmarks/strata-harness-2026-12-16.md) for the comparison with Claude Code and OpenCode.
