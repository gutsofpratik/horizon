
# Horizon Code harness

A standalone Rust backend for repository work. The Windows executable runs the controller, workspace tools, verification, and SQLite state. It supervises the separately installed Strata runtime on loopback. Startup is lazy, so a protocol client can open a workspace while the GPU is idle.

## Horizon Code desktop

Build the React workspace and the Windows app from the repository root.

```powershell
npm ci --prefix harness/web
npm run build --prefix harness/web
cargo build --locked --release --manifest-path harness/desktop/Cargo.toml
& ./harness/desktop/target/release/horizon-code.exe
```

Horizon Code embeds the same Rust harness used by the CLI. It keeps its data in the Tauri application data directory, independently of the CLI. Set `HORIZON_CODE_DATA` to select a different desktop data directory. Model settings accepts an installed Strata 0.1.79 profile or a loopback OpenAI-compatible endpoint. The native shell detects the existing Strata profile on the original Windows development machine when available. `HORIZON_STRATA_ROOT` and `HORIZON_STRATA_PROFILE` override detection.

Use **Open folder** to select a workspace, then enter a request or choose an intent. Add verification commands with **Checks**. The run panel shows the live timeline, changed files, execution results, and the full tool catalog. Optional tool definitions are activated by `discover` on subsequent model turns. Terminal commands require a decision through the approval card. To configure the browser or MCP adapters, set `HORIZON_CODE_TOOL_CONFIG` to the operator configuration path before launching. Set `HORIZON_CODE_LSP_CONFIG` for language servers.

## Build the headless harness on Windows

Install Rust with the Windows MSVC toolchain and C++ build tools. Run from the repository root.

~~~powershell
cargo test --locked --manifest-path harness/Cargo.toml
cargo clippy --locked --manifest-path harness/Cargo.toml --all-targets -- -D warnings
cargo build --locked --release --manifest-path harness/Cargo.toml
~~~

The executable is harness/target/release/horizon-harness.exe. It uses %LOCALAPPDATA%/HorizonCode/harness-v1 by default. Set --data-dir to use a different, exclusive state directory outside the selected repository. Use --strata-root and --strata-profile to manage an installed Strata 0.1.79 profile. Use --url and --model to connect to an existing loopback OpenAI-compatible endpoint. --qwen yes enables Qwen effort controls for an external endpoint. An optional external bearer token comes from HORIZON_MODEL_API_KEY.

The headless evaluator is also a working protocol client. This command executes a cold, two-file coding task against the installed profile and saves the independent verifier result.

~~~powershell
New-Item -ItemType Directory -Force harness/.state | Out-Null
& 'D:/LOCAL AI/Strata/terminal/0.1.79/python/python.exe' -B harness/bench/evaluate.py run --binary harness/target/release/horizon-harness.exe --strata-root 'D:/LOCAL AI/Strata' --strata-profile 'D:/LOCAL AI/Strata/config/qwen4-35b-a3b-uncensored-gsq-rco-iq3_xxs-v1.1.json' --limit 1 --report harness/.state/cold-smoke.json
~~~

## JSON-RPC 2.0 over stdio

Send one UTF-8 JSON object per line. Standard output carries protocol responses and notifications. Close stdin to cancel active runs and shut down the managed model. A request frame may contain up to 1 MiB. Batch frames are outside protocol v1.

| Method | Parameters | Result |
| --- | --- | --- |
| protocol.info | Empty | Protocol version and frame size |
| model.status | Empty | Model readiness |
| workspace.open | root | Durable workspace ID |
| session.create | workspace_id, title | Session ID |
| session.list | workspace_id | Recent sessions |
| session.history | session_id, optional before and limit | Messages in order, with IDs for backward paging |
| run.start | session_id, prompt, optional intent, checks, skill_ids | Run ID and initial status |
| run.get | run_id | Status, response, checks, and journaled files |
| run.events | run_id, optional after and limit | Ordered events after the given sequence |
| run.cancel | run_id | Whether a live run received cancellation |
| run.approval | run_id | Pending command or null |
| run.approve | run_id, approval_id, allow | Confirmation that the decision was recorded |
| run.diff | run_id | Unified diff of journaled edits |
| memory.save / memory.list / memory.forget | workspace_id; path and text for save, id for forget | Source-bound notes and validity |
| skill.install / skill.list | workspace_id; path for install | Installed workspace Markdown skills |

Model requests start with eight tool definitions: `exec`, `read`, `write`, `patch`, `search`, `inspect`, `verify`, and `discover`. The other forty are visible through the desktop catalog or `tools.catalog`. An optional tool must be activated on a preceding turn. The core tools retain workspace intent and approval checks.

The optional intent is auto, inspect, modify, or verify. Specify modify to grant the run permission to patch files within the selected workspace. The model's `patch` tool takes `path`, `symbol`, the full `expected_hash`, `old`, `new`, and `validate` for a symbol edit. It resolves a single declaration, checks the current file hash, applies the exact replacement within that declaration, and returns diagnostics. The tool also supports exact file-level edits when the symbol is omitted. A check has executable, args, and cwd fields. Invoke the interpreter directly when approving a script. Approved programs execute using the desktop user's OS permissions. The job object manages child lifetime. The model's file tools enforce workspace-relative paths and reject reparse points.

Live run.event notifications carry run_id and sequence. Use run.events to fill a gap or replay after restart. For approval.requested, look up the exact executable, arguments, and working directory with run.approval. Approval IDs are single use. Interrupted commands require a fresh approval. A verified result means all supplied verification commands passed. The diff reflects files edited through the patch journal.

To enable language servers, pass --lsp-config with a JSON object keyed by language ID, such as {"rust":{"executable":"rust-analyzer","args":[]}}. File reads, syntax symbols, imports, and syntax diagnostics work without a configured language server.

## Evaluation and tuning

The synthetic corpus has 20 development tasks and 30 held-out tasks with separate problem families. A task starts in a fresh directory and an independent verifier checks behavior. The evaluator approves only the exact registered verifier command. Run both suites with --suite dev or --suite heldout and set --thermal cold or --thermal warm. Use --hash-weights for promotion reports. Reports include solve count, completion times, first model token and first visible text, retries, and machine-wide sampled RAM and VRAM. Warm runs do a separate preflight request. Cold runs restart the harness and model for each task.

Run evaluate.py propose DEV_REPORT NEW_DIRECTORY to derive offline tuning candidates from the development trace. Use --tuning with a versioned JSON candidate to vary context_bytes, retrieval_bytes, generation_tokens, or fast_inspection. Use development tasks to choose candidates, then run the held-out suite once per candidate under the same inference and hardware conditions. Run evaluate.py compare BASE CANDIDATE --reliability-passed after the reliability suite passes to check solve count and paired median completion time. Tuning changes enter the executable only through its launch configuration.

The installed Qwen4 profile uses MTP drafting. Speculation experiments should pin the runtime, model files, and chat template and verify the alternate decoding mode before comparing outcomes.
