use crate::{
    api::{Intent, RunStatus},
    engine::Engine,
    model::{Model, OpenAi},
    repo,
    store::Store,
};
use std::{fs, sync::Arc};

#[test]
fn reconciles_pending_writes_without_replaying_them() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("repo");
    let data = temp.path().join("state");
    fs::create_dir(&root).unwrap();
    fs::write(root.join("a.txt"), "after").unwrap();
    fs::write(root.join("b.txt"), "user work").unwrap();
    let root = repo::open_root(&root).unwrap();
    let store = Store::open(&data).unwrap();
    let workspace = store.workspace_open(&root).unwrap();
    let session = store
        .session_create(&workspace.id, "interrupted edit".into())
        .unwrap();
    let (run, _) = store
        .start(session.id, Intent::Modify, "change both files")
        .unwrap();
    store
        .stage_edit(&run.id, "a.txt", Some("before"), "after")
        .unwrap();
    store
        .stage_edit(&run.id, "b.txt", Some("before"), "after")
        .unwrap();
    drop(store);
    let model: Arc<dyn Model> =
        Arc::new(OpenAi::new("http://127.0.0.1:1/v1", "fixture".into(), None, false).unwrap());
    let reopened = Engine::open(&data, model, Default::default()).unwrap();
    assert_eq!(
        reopened.run(&run.id).unwrap().status,
        RunStatus::Interrupted
    );
    assert_eq!(
        reopened.run(&run.id).unwrap().result.unwrap().changed_files,
        ["a.txt"]
    );
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "user work");
}

#[tokio::test]
async fn cancels_the_approved_process_tree() {
    use crate::process::execute;
    use std::time::Duration;
    use tokio_util::sync::CancellationToken;

    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("horizon-process-fixture"), "").unwrap();
    let test_exe = std::env::current_exe().unwrap();
    let dir = temp.path().to_owned();
    let token = CancellationToken::new();
    let child_token = token.clone();
    let task = tokio::spawn(async move {
        let args = ["--exact", "recovery_tests::nested_process_fixture"].map(str::to_owned);
        execute(
            &test_exe,
            &args,
            &dir,
            &child_token,
            Duration::from_secs(20),
        )
        .await
    });
    let pid = tokio::time::timeout(Duration::from_secs(8), async {
        loop {
            if let Ok(raw) = fs::read_to_string(temp.path().join("pid"))
                && let Ok(pid) = raw.parse::<u32>()
            {
                break pid;
            }
            assert!(
                !task.is_finished(),
                "fixture exited before creating its child"
            );
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    })
    .await
    .unwrap();
    token.cancel();
    assert!(task.await.unwrap().is_err());
    #[cfg(windows)]
    tokio::time::timeout(Duration::from_secs(5), async {
        while windows_process_running(pid) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    })
    .await
    .expect("cancelled command left a running descendant");
    #[cfg(not(windows))]
    assert!(pid > 0);
}

#[test]
fn nested_process_fixture() {
    if !std::path::Path::new("horizon-process-fixture").is_file() {
        return;
    }
    let mut child = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "recovery_tests::sleeping_process_fixture"])
        .spawn()
        .unwrap();
    fs::write("pid", child.id().to_string()).unwrap();
    child.wait().unwrap();
}

#[test]
fn sleeping_process_fixture() {
    if std::path::Path::new("horizon-process-fixture").is_file() {
        std::thread::sleep(std::time::Duration::from_secs(60));
    }
}

#[cfg(windows)]
fn windows_process_running(pid: u32) -> bool {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    };
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut status = 0;
        let running = GetExitCodeProcess(handle, &mut status) != 0 && status == 259;
        CloseHandle(handle);
        running
    }
}
