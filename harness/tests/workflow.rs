use anyhow::Result;
use async_trait::async_trait;
use horizon_harness::{
    api::{CheckStatus, CommandSpec, Intent, Run, RunStatus, StartRun},
    engine::Engine,
    model::{Call, Model, Request, Turn},
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    fs,
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio_util::sync::CancellationToken;

struct Fixture(Mutex<VecDeque<Turn>>);

#[async_trait]
impl Model for Fixture {
    async fn status(&self) -> Result<Value> {
        Ok(json!({"ready":true}))
    }

    async fn generate(
        &self,
        _request: Request,
        _cancel: &CancellationToken,
        delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        let turn = self
            .0
            .lock()
            .unwrap()
            .pop_front()
            .ok_or_else(|| anyhow::anyhow!("no scripted response remaining"))?;
        if !turn.text.is_empty() {
            delta(&turn.text)?;
        }
        Ok(turn)
    }
}

struct Blocking;

#[async_trait]
impl Model for Blocking {
    async fn status(&self) -> Result<Value> {
        Ok(json!({"ready":true}))
    }

    async fn generate(
        &self,
        _request: Request,
        cancel: &CancellationToken,
        _delta: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        cancel.cancelled().await;
        anyhow::bail!("cancelled")
    }
}

fn script(turns: Vec<Turn>) -> Arc<Fixture> {
    Arc::new(Fixture(Mutex::new(turns.into())))
}

fn call(id: &str, name: &str, arguments: Value) -> Call {
    Call {
        id: id.into(),
        name: name.into(),
        arguments: arguments.to_string(),
    }
}

fn patch(id: &str, path: &str, old: &str, new: &str) -> Call {
    call(
        id,
        "patch",
        json!({"path":path,"old":old,"new":new,"expected_hash":format!("{:x}",Sha256::digest(old.as_bytes()))}),
    )
}

fn tool_turn(calls: Vec<Call>) -> Turn {
    Turn {
        calls,
        finish: Some("tool_calls".into()),
        ..Turn::default()
    }
}
fn answer(text: &str) -> Turn {
    Turn {
        text: text.into(),
        finish: Some("stop".into()),
        ..Turn::default()
    }
}

fn starting(engine: &Arc<Engine>, dir: &Path, intent: Intent, checks: Vec<CommandSpec>) -> Run {
    let workspace = engine.open_workspace(dir).unwrap();
    let session = engine
        .create_session(&workspace.id, "test session".into())
        .unwrap();
    engine
        .start(StartRun {
            session_id: session.id,
            intent,
            prompt: "Update the fixture correctly.".into(),
            checks,
            skill_ids: vec![],
        })
        .unwrap()
}

async fn completed(engine: &Arc<Engine>, run_id: &str, approve: Option<bool>) -> Run {
    tokio::time::timeout(Duration::from_secs(30), async {
        loop {
            if let Some(allowed) = approve
                && let Some(pending) = engine.approval(run_id).unwrap()
            {
                engine.approve(run_id, &pending.id, allowed).unwrap();
            }
            let run = engine.run(run_id).unwrap();
            if run.status != RunStatus::Running {
                return run;
            }
            tokio::time::sleep(Duration::from_millis(12)).await;
        }
    })
    .await
    .expect("run did not complete")
}

fn check() -> CommandSpec {
    #[cfg(windows)]
    let (executable, args) = (
        "powershell.exe",
        vec![
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "if ((Get-Content -Raw a.rs) -eq 'const A: u8 = 2;' -and (Get-Content -Raw b.rs) -eq 'const B: u8 = 3;') {exit 0}; exit 9",
        ],
    );
    #[cfg(not(windows))]
    let (executable, args) = (
        "sh",
        vec![
            "-c",
            "test \"$(cat a.rs)\" = 'const A: u8 = 2;' && test \"$(cat b.rs)\" = 'const B: u8 = 3;'",
        ],
    );
    CommandSpec {
        executable: executable.into(),
        args: args.into_iter().map(str::to_owned).collect(),
        cwd: ".".into(),
    }
}

#[tokio::test]
async fn multi_file_patch_verifies_and_replays_after_restart() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    let data = temp.path().join("state");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("a.rs"), "const A: u8 = 0;").unwrap();
    fs::write(repo.join("b.rs"), "const B: u8 = 0;").unwrap();
    fs::write(repo.join("local.txt"), "uncommitted user content").unwrap();
    let model = script(vec![
        tool_turn(vec![
            call("read_a", "read", json!({"path":"a.rs"})),
            call("read_b", "inspect", json!({"path":"b.rs"})),
        ]),
        tool_turn(vec![
            patch("patch_a", "a.rs", "const A: u8 = 0;", "const A: u8 = 2;"),
            patch("patch_b", "b.rs", "const B: u8 = 0;", "const B: u8 = 3;"),
        ]),
        answer("Updated both constants."),
    ]);
    let engine = Engine::open(&data, model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![check()]);
    let result = completed(&engine, &run.id, Some(true)).await;
    assert_eq!(result.status, RunStatus::Verified);
    let result = result.result.unwrap();
    assert_eq!(result.changed_files, ["a.rs", "b.rs"]);
    assert_eq!(result.checks[0].status, CheckStatus::Passed);
    assert_eq!(
        fs::read_to_string(repo.join("local.txt")).unwrap(),
        "uncommitted user content"
    );
    let delta = engine.diff(&run.id).unwrap();
    assert!(
        delta["diff"]
            .as_str()
            .unwrap()
            .contains("+const A: u8 = 2;")
    );
    engine.shutdown().await;
    drop(engine);
    let engine = Engine::open(&data, script(vec![]), Default::default()).unwrap();
    let initial = engine.events(&run.id, 0, 2).unwrap();
    let remaining = engine.events(&run.id, initial[1].sequence, 500).unwrap();
    assert_eq!(remaining.first().unwrap().sequence, 3);
    assert_eq!(remaining.last().unwrap().kind, "run.finished");
    assert_eq!(engine.run(&run.id).unwrap().status, RunStatus::Verified);
}

#[tokio::test]
async fn recovers_from_a_failed_check() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("a.rs"), "const A: u8 = 0;").unwrap();
    fs::write(repo.join("b.rs"), "const B: u8 = 3;").unwrap();
    let model = script(vec![
        tool_turn(vec![patch(
            "wrong",
            "a.rs",
            "const A: u8 = 0;",
            "const A: u8 = 1;",
        )]),
        answer("First attempt."),
        tool_turn(vec![patch(
            "corrected",
            "a.rs",
            "const A: u8 = 1;",
            "const A: u8 = 2;",
        )]),
        answer("Corrected the value."),
    ]);
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![check()]);
    let result = completed(&engine, &run.id, Some(true)).await;
    assert_eq!(result.status, RunStatus::Verified);
    assert!(
        engine
            .events(&run.id, 0, 500)
            .unwrap()
            .iter()
            .any(|event| event.kind == "run.recovery")
    );
}

#[tokio::test]
async fn denies_commands_and_preserves_external_edits_when_the_hash_is_stale() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("a.rs"), "user's work").unwrap();
    let model = script(vec![
        tool_turn(vec![
            patch("stale", "a.rs", "const A: u8 = 0;", "const A: u8 = 2;"),
            call("bad", "read", json!({"path":"a.rs","unknown":true})),
            call("escape", "read", json!({"path":"../state/harness.sqlite"})),
        ]),
        answer("Could not modify the stale file."),
    ]);
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![check()]);
    let result = completed(&engine, &run.id, Some(false)).await;
    assert_eq!(result.status, RunStatus::Unverified);
    assert_eq!(result.result.unwrap().checks[0].status, CheckStatus::Denied);
    assert_eq!(
        fs::read_to_string(repo.join("a.rs")).unwrap(),
        "user's work"
    );
    let events = engine.events(&run.id, 0, 500).unwrap();
    assert_eq!(
        events
            .iter()
            .filter(|event| event.kind == "tool.finished" && event.data["success"] == false)
            .count(),
        3
    );
}

#[tokio::test]
async fn handles_cancellation_and_holds_one_active_run_per_workspace() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    let engine = Engine::open(
        &temp.path().join("state"),
        Arc::new(Blocking),
        Default::default(),
    )
    .unwrap();
    let run = starting(&engine, &repo, Intent::Inspect, vec![]);
    assert!(
        engine
            .start(StartRun {
                session_id: run.session_id,
                intent: Intent::Inspect,
                prompt: "Inspect".into(),
                checks: vec![],
                skill_ids: vec![]
            })
            .is_err()
    );
    assert!(engine.cancel(&run.id).unwrap());
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Cancelled
    );
}

#[tokio::test]
async fn invalidates_memory_and_falls_back_when_lsp_is_unconfigured() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("a.rs"), "fn old_name() {}").unwrap();
    let engine = Engine::open(
        &temp.path().join("state"),
        script(vec![
            tool_turn(vec![call(
                "symbols",
                "inspect",
                json!({"path":"a.rs","position":{"line":0,"column":4}}),
            )]),
            answer("I found the symbol."),
        ]),
        Default::default(),
    )
    .unwrap();
    let workspace = engine.open_workspace(&repo).unwrap();
    let memory = engine
        .save_memory(&workspace.id, "a.rs".into(), "Function is old_name".into())
        .unwrap();
    assert!(memory.valid);
    fs::write(repo.join("a.rs"), "fn new_name() {}").unwrap();
    assert!(!engine.memories(&workspace.id).unwrap()[0].valid);
    let run = starting(&engine, &repo, Intent::Inspect, vec![]);
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Unverified
    );
    assert!(
        engine
            .events(&run.id, 0, 500)
            .unwrap()
            .iter()
            .any(|event| event.kind == "tool.finished" && event.data["success"] == true)
    );
}

#[tokio::test]
async fn rejects_overlapping_workspaces_while_a_run_is_active() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("repo");
    let nested = root.join("nested");
    fs::create_dir_all(&nested).unwrap();
    let engine = Engine::open(
        &temp.path().join("state"),
        Arc::new(Blocking),
        Default::default(),
    )
    .unwrap();
    let run = starting(&engine, &root, Intent::Inspect, vec![]);
    let workspace = engine.open_workspace(&nested).unwrap();
    let session = engine
        .create_session(&workspace.id, "nested".into())
        .unwrap();
    assert!(
        engine
            .start(StartRun {
                session_id: session.id,
                intent: Intent::Modify,
                prompt: "Change a file".into(),
                checks: vec![],
                skill_ids: vec![],
            })
            .is_err()
    );
    engine.cancel(&run.id).unwrap();
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Cancelled
    );
}

#[tokio::test]
async fn rejects_a_patch_that_introduces_a_syntax_error() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    let valid = "fn test() {}";
    fs::write(repo.join("a.rs"), valid).unwrap();
    let model = script(vec![
        tool_turn(vec![patch("invalid", "a.rs", valid, "fn test( {")]),
        answer("The invalid patch was rejected."),
    ]);
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![]);
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Unverified
    );
    assert_eq!(fs::read_to_string(repo.join("a.rs")).unwrap(), valid);
    assert!(
        engine
            .events(&run.id, 0, 500)
            .unwrap()
            .iter()
            .any(|event| event.kind == "tool.finished" && event.data["success"] == false)
    );
}

#[tokio::test]
async fn completes_verified_work_when_the_model_repeats_a_tool_after_editing() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("a.rs"), "const A: u8 = 1;").unwrap();
    fs::write(repo.join("b.rs"), "const B: u8 = 3;").unwrap();
    let model = script(vec![
        tool_turn(vec![patch(
            "fix",
            "a.rs",
            "const A: u8 = 1;",
            "const A: u8 = 2;",
        )]),
        tool_turn(vec![call("search_1", "search", json!({"query":"missing"}))]),
        tool_turn(vec![call("search_2", "search", json!({"query":"missing"}))]),
    ]);
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![check()]);
    let result = completed(&engine, &run.id, Some(true)).await;
    assert_eq!(result.status, RunStatus::Verified);
    assert!(
        engine
            .events(&run.id, 0, 500)
            .unwrap()
            .iter()
            .any(|event| event.kind == "verification.recovery")
    );
}

#[tokio::test]
async fn patch_resolves_the_symbol_and_checks_syntax_in_one_call() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir_all(repo.join("src")).unwrap();
    let before = "export function standbyMode() { return false; }\r\nexport function activeMode() { return false; }\r\n";
    let hash = format!("{:x}", Sha256::digest(before.as_bytes()));
    let path = repo.join("src/mode.ts");
    fs::write(&path, before).unwrap();
    let make_patch = |id: &str, old: &str, new: &str| {
        call(
            id,
            "patch",
            json!({
                "path": "src/mode.ts", "symbol": "activeMode", "expected_hash": &hash, "old": old,
                "new": new, "validate": true,
            }),
        )
    };
    let model = script(vec![
        tool_turn(vec![
            make_patch("outside", "function standbyMode()", "function skipped()"),
            make_patch("syntax", "return false;", "return ("),
            make_patch("target", "return false;", "return true;"),
        ]),
        answer("Updated activeMode."),
    ]);
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let run = starting(&engine, &repo, Intent::Modify, vec![]);
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Unverified
    );
    assert_eq!(
        fs::read_to_string(path).unwrap(),
        "export function standbyMode() { return false; }\r\nexport function activeMode() { return true; }\r\n"
    );
    let events = engine.events(&run.id, 0, 500).unwrap();
    let patches = events
        .iter()
        .filter(|event| event.kind == "tool.finished" && event.data["name"] == "patch")
        .map(|event| event.data["success"].as_bool().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(patches, [false, false, true]);
}

struct Scripted<F> {
    step: std::sync::atomic::AtomicUsize,
    next: F,
}

#[async_trait]
impl<F> Model for Scripted<F>
where
    F: Fn(usize, Request) -> Result<Turn> + Send + Sync,
{
    async fn status(&self) -> Result<Value> {
        Ok(json!({"ready":true}))
    }
    async fn generate(
        &self,
        request: Request,
        _: &CancellationToken,
        _: &mut (dyn for<'text> FnMut(&'text str) -> Result<()> + Send),
    ) -> Result<Turn> {
        (self.next)(
            self.step.fetch_add(1, std::sync::atomic::Ordering::Relaxed),
            request,
        )
    }
}

fn last_tool(request: &Request) -> Value {
    let message = request
        .messages
        .iter()
        .rev()
        .find(|message| message["role"] == "tool")
        .unwrap();
    serde_json::from_str(message["content"].as_str().unwrap()).unwrap()
}

#[tokio::test]
async fn edits_with_observed_hashes_still_reject_external_changes() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let repo = temp.path().join("repo");
    fs::create_dir(&repo)?;
    fs::write(repo.join("a.rs"), "const A: u8 = 0;")?;
    fs::write(repo.join("b.rs"), "const B: u8 = 0;")?;
    let external = repo.join("b.rs");
    let model = Arc::new(Scripted {
        step: Default::default(),
        next: move |step, request: Request| {
            Ok(match step {
                0 => {
                    let names = request
                        .tools
                        .iter()
                        .map(|tool| tool["function"]["name"].as_str().unwrap())
                        .collect::<Vec<_>>();
                    assert_eq!(names, ["read", "write", "patch", "discover"]);
                    assert!(request.messages.iter().any(|message| {
                        message["content"]
                            .as_str()
                            .is_some_and(|text| text.contains("b.rs (full file, sha256"))
                    }));
                    fs::write(&external, "const B: u8 = 5;")?;
                    tool_turn(vec![
                        call(
                            "edit-a",
                            "patch",
                            json!({"path":"a.rs","old":"= 0","new":"= 1"}),
                        ),
                        call(
                            "edit-b",
                            "write",
                            json!({"path":"b.rs","content":"const B: u8 = 2;"}),
                        ),
                    ])
                }
                1 => {
                    let failure = last_tool(&request);
                    assert_eq!(request.tools.len(), 8);
                    assert_eq!(failure["success"], false);
                    assert!(
                        failure["diagnostics"][0]
                            .as_str()
                            .unwrap()
                            .contains("current full-file SHA-256")
                    );
                    answer("Updated a.rs. b.rs changed after its initial read.")
                }
                _ => unreachable!(),
            })
        },
    });
    let engine = Engine::open(&temp.path().join("state"), model, Default::default())?;
    let workspace = engine.open_workspace(&repo)?;
    let session = engine.create_session(&workspace.id, "test session".into())?;
    let run = engine.start(StartRun {
        session_id: session.id,
        intent: Intent::Modify,
        prompt: "Update a.rs and b.rs.".into(),
        checks: vec![],
        skill_ids: vec![],
    })?;
    let finished = completed(&engine, &run.id, None).await;
    assert_eq!(finished.status, RunStatus::Unverified);
    assert_eq!(fs::read_to_string(repo.join("a.rs"))?, "const A: u8 = 1;");
    assert_eq!(fs::read_to_string(repo.join("b.rs"))?, "const B: u8 = 5;");
    Ok(())
}

#[tokio::test]
async fn a_batch_can_apply_two_hashless_patches_to_the_same_file() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let repo = temp.path().join("repo");
    fs::create_dir(&repo)?;
    fs::write(repo.join("math.py"), "first = 0\nsecond = 0\n")?;
    let model = Arc::new(Scripted {
        step: Default::default(),
        next: |step, _: Request| {
            Ok(match step {
                0 => tool_turn(vec![
                    call("first", "patch", json!({"path":"math.py","old":"first = 0","new":"first = 1"})),
                    call("second", "patch", json!({"path":"math.py","old":"second = 0","new":"second = 2"})),
                ]),
                1 => answer("Updated both values."),
                _ => unreachable!(),
            })
        },
    });
    let engine = Engine::open(&temp.path().join("state"), model, Default::default())?;
    let workspace = engine.open_workspace(&repo)?;
    let session = engine.create_session(&workspace.id, "batch edits".into())?;
    let run = engine.start(StartRun {
        session_id: session.id,
        intent: Intent::Modify,
        prompt: "Update both values in math.py.".into(),
        checks: vec![],
        skill_ids: vec![],
    })?;
    let finished = completed(&engine, &run.id, None).await;
    assert_eq!(finished.status, RunStatus::Unverified);
    assert_eq!(fs::read_to_string(repo.join("math.py"))?, "first = 1\nsecond = 2\n");
    Ok(())
}

#[tokio::test]
async fn catalog_activates_on_the_following_turn_and_rolls_back_only_owned_edits() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(repo.join("original.txt"), "user work\n").unwrap();
    let point = Mutex::new(String::new());
    let model = Arc::new(Scripted {
        step: Default::default(),
        next: move |step, request: Request| {
            Ok(match step {
                0 => {
                    assert_eq!(request.tools.len(), 8);
                    tool_turn(vec![
                        call(
                            "activate",
                            "discover",
                            json!({"activate":["checkpoint","rollback"]}),
                        ),
                        call("premature", "checkpoint", json!({})),
                    ])
                }
                1 => {
                    assert_eq!(request.tools.len(), 10);
                    assert_eq!(last_tool(&request)["success"], false);
                    tool_turn(vec![call(
                        "point",
                        "checkpoint",
                        json!({"label":"before experiment"}),
                    )])
                }
                2 => {
                    *point.lock().unwrap() = last_tool(&request)["result"]["checkpoint_id"]
                        .as_str()
                        .unwrap()
                        .to_owned();
                    tool_turn(vec![call(
                        "write",
                        "write",
                        json!({"path":"new.txt","content":"experiment\n"}),
                    )])
                }
                3 => {
                    assert_eq!(last_tool(&request)["success"], true);
                    tool_turn(vec![call(
                        "rollback",
                        "rollback",
                        json!({"checkpoint_id":point.lock().unwrap().as_str()}),
                    )])
                }
                4 => {
                    assert_eq!(
                        last_tool(&request)["result"]["restored"],
                        json!(["new.txt"])
                    );
                    answer("Experiment restored.")
                }
                _ => unreachable!(),
            })
        },
    });
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    assert_eq!(engine.tool_catalog().as_array().unwrap().len(), 48);
    let run = starting(&engine, &repo, Intent::Modify, Vec::new());
    let result = completed(&engine, &run.id, None).await;
    assert!(result.result.unwrap().changed_files.is_empty());
    assert!(!repo.join("new.txt").exists());
    assert_eq!(
        fs::read_to_string(repo.join("original.txt")).unwrap(),
        "user work\n"
    );
}

#[tokio::test]
async fn discovered_memory_and_task_tools_preserve_workspace_state() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    fs::create_dir(&repo).unwrap();
    fs::write(
        repo.join("README.md"),
        "The invoice module uses integer cents.\n",
    )
    .unwrap();
    let id = Mutex::new(String::new());
    let model = Arc::new(Scripted {
        step: Default::default(),
        next: move |step, request: Request| {
            Ok(match step {
                0 => tool_turn(vec![call(
                    "activate",
                    "discover",
                    json!({"activate":["memory_store","memory_search","memory_invalidate","task_manage"]}),
                )]),
                1 => tool_turn(vec![call(
                    "store",
                    "memory_store",
                    json!({"path":"README.md","text":"Store invoice amounts as integer cents."}),
                )]),
                2 => {
                    *id.lock().unwrap() = last_tool(&request)["result"]["id"]
                        .as_str()
                        .unwrap()
                        .to_owned();
                    tool_turn(vec![
                        call("search", "memory_search", json!({"query":"invoice"})),
                        call(
                            "task",
                            "task_manage",
                            json!({"action":"create","title":"Verify rounding","requirements":"test passes"}),
                        ),
                    ])
                }
                3 => {
                    let task = last_tool(&request)["result"]["id"]
                        .as_str()
                        .unwrap()
                        .to_owned();
                    assert!(
                        request
                            .messages
                            .iter()
                            .any(|message| message["role"] == "tool"
                                && message["content"]
                                    .as_str()
                                    .is_some_and(|body| body.contains("memories")
                                        && body.contains("integer cents")))
                    );
                    tool_turn(vec![
                        call(
                            "obsolete",
                            "memory_invalidate",
                            json!({"id":id.lock().unwrap().as_str()}),
                        ),
                        call(
                            "complete",
                            "task_manage",
                            json!({"action":"update","id":task,"status":"completed"}),
                        ),
                    ])
                }
                4 => {
                    assert_eq!(last_tool(&request)["result"]["status"], "completed");
                    answer("Saved the task.")
                }
                _ => unreachable!(),
            })
        },
    });
    let engine = Engine::open(&temp.path().join("state"), model, Default::default()).unwrap();
    let workspace = engine.open_workspace(&repo).unwrap();
    let run = starting(&engine, &repo, Intent::Inspect, Vec::new());
    assert_eq!(
        completed(&engine, &run.id, None).await.status,
        RunStatus::Unverified
    );
    assert!(!engine.memories(&workspace.id).unwrap()[0].valid);
}


#[tokio::test]
async fn repairs_a_failed_check_after_editing_quoted_paths_in_a_large_repository() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let root = temp.path().join("repo");
    let source_path = "z billing/monthly ledger.ts";
    let rules_path = "z billing/shared rules.ts";
    fs::create_dir_all(root.join("a fixtures"))?;
    fs::create_dir_all(root.join("z billing"))?;
    for number in 0..8200 {
        fs::write(
            root.join("a fixtures").join(format!("{number:05}.txt")),
            "fixture",
        )?;
    }
    fs::write(root.join("a fixtures/ledger.ts"), "unrelated ledger")?;
    let untouched = (0..100)
        .map(|index| format!("const unrelated_{index:03} = 'preserve source';\r\n"))
        .collect::<String>();
    let source = format!("{untouched}export function monthlyTotal() {{ return 0; }}\r\n");
    fs::write(root.join(source_path), &source)?;
    fs::write(root.join(rules_path), "export const rounding = 0;\n")?;

    let model = Arc::new(Scripted {
        step: Default::default(),
        next: move |step, request: Request| {
            let context = request
                .messages
                .iter()
                .filter_map(|item| item["content"].as_str())
                .collect::<Vec<_>>()
                .join("\n");
            Ok(match step {
                0 => {
                    anyhow::ensure!(
                        context.contains("z billing/monthly ledger.ts (preview,"),
                        "the named ledger was not retrieved"
                    );
                    anyhow::ensure!(
                        context.contains("z billing/shared rules.ts (full file,"),
                        "the second named file was not retrieved"
                    );
                    anyhow::ensure!(
                        context.contains("monthlyTotal() { return 0; }"),
                        "the preview omitted the requested function"
                    );
                    anyhow::ensure!(
                        !context.contains("unrelated ledger"),
                        "retrieval included the unrelated ledger"
                    );
                    tool_turn(vec![
                        call(
                            "initial",
                            "patch",
                            json!({"path":source_path,"symbol":"monthlyTotal","old":"return 0;","new":"return 40;"}),
                        ),
                        call(
                            "rules",
                            "patch",
                            json!({"path":rules_path,"old":"rounding = 0","new":"rounding = 2"}),
                        ),
                    ])
                }
                1 => {
                    let responses = request
                        .messages
                        .iter()
                        .filter(|item| item["role"] == "tool")
                        .filter_map(|item| item["content"].as_str())
                        .map(serde_json::from_str::<Value>)
                        .collect::<serde_json::Result<Vec<_>>>()?;
                    anyhow::ensure!(
                        responses.len() == 2
                            && responses.iter().all(|item| item["success"] == true),
                        "initial patches failed: {responses:?}"
                    );
                    answer("First attempt.")
                }
                2 => {
                    anyhow::ensure!(
                        context.contains("ledger check requires 42"),
                        "the configured check failure did not reach the repair turn"
                    );
                    tool_turn(vec![call(
                        "repair",
                        "patch",
                        json!({"path":source_path,"symbol":"monthlyTotal","old":"return 40;","new":"return 42;"}),
                    )])
                }
                3 => answer("Updated the ledger and shared rounding."),
                _ => anyhow::bail!("unexpected model round: {step}"),
            })
        },
    });
    #[cfg(windows)]
    let (executable, args) = (
        "powershell.exe",
        vec![
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "if ((Select-String -LiteralPath 'z billing/monthly ledger.ts' -SimpleMatch 'return 42;') -and (Select-String -LiteralPath 'z billing/shared rules.ts' -SimpleMatch 'rounding = 2')) {exit 0}; Write-Output 'ledger check requires 42'; exit 1",
        ],
    );
    #[cfg(not(windows))]
    let (executable, args) = (
        "sh",
        vec![
            "-c",
            "grep -Fq 'return 42;' 'z billing/monthly ledger.ts' && grep -Fq 'rounding = 2' 'z billing/shared rules.ts' || { echo 'ledger check requires 42'; exit 1; }",
        ],
    );
    let check = CommandSpec {
        executable: executable.into(),
        args: args.into_iter().map(str::to_owned).collect(),
        cwd: ".".into(),
    };
    let engine = Engine::open(&temp.path().join("state"), model, Default::default())?;
    let open = engine.open_workspace(&root)?;
    let session = engine.create_session(&open.id, "large repository".into())?;
    let run = engine.start(StartRun {
        session_id: session.id,
        intent: Intent::Modify,
        prompt: "Fix monthlyTotal in \u{0060}z billing\\monthly ledger.ts\u{0060} and update \"z billing/shared rules.ts\".".into(),
        checks: vec![check],
        skill_ids: vec![],
    })?;
    let result = completed(&engine, &run.id, Some(true)).await;
    assert_eq!(result.status, RunStatus::Verified, "{:?}", result.result);
    assert_eq!(
        fs::read_to_string(root.join(source_path))?,
        source.replace("return 0;", "return 42;")
    );
    assert_eq!(
        fs::read_to_string(root.join(rules_path))?,
        "export const rounding = 2;\n"
    );
    assert_eq!(
        fs::read_to_string(root.join("a fixtures/ledger.ts"))?,
        "unrelated ledger"
    );
    let check_statuses = engine
        .events(&run.id, 0, 500)?
        .into_iter()
        .filter(|event| event.kind == "verification.finished")
        .map(|event| event.data["status"].clone())
        .collect::<Vec<_>>();
    assert_eq!(check_statuses, [json!("failed"), json!("passed")]);
    Ok(())
}
