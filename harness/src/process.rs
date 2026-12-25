use anyhow::{Context, Result, ensure};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncRead, AsyncReadExt},
    process::{Child, Command},
};
use tokio_util::sync::CancellationToken;

pub struct ManagedChild {
    pub child: Child,
    group: ProcessGroup,
}

impl ManagedChild {
    pub fn spawn(command: &mut Command) -> Result<Self> {
        command.kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        #[cfg(unix)]
        command.process_group(0);
        let mut child = command.spawn().context("cannot start child process")?;
        match ProcessGroup::attach(&child) {
            Ok(group) => Ok(Self { child, group }),
            Err(error) => {
                let _ = child.start_kill();
                Err(error)
            }
        }
    }

    pub fn terminate_tree(&self) {
        self.group.terminate();
    }
}

#[cfg(windows)]
struct ProcessGroup(windows_sys::Win32::Foundation::HANDLE);
#[cfg(windows)]
unsafe impl Send for ProcessGroup {}
#[cfg(windows)]
unsafe impl Sync for ProcessGroup {}

#[cfg(windows)]
impl ProcessGroup {
    fn attach(child: &Child) -> Result<Self> {
        use std::{io, mem, ptr};
        use windows_sys::Win32::System::JobObjects::*;
        // The job handle is private to this owner and remains valid until Drop.
        unsafe {
            let handle = CreateJobObjectW(ptr::null(), ptr::null());
            if handle.is_null() {
                return Err(io::Error::last_os_error().into());
            }
            let job = Self(handle);
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                mem::size_of_val(&limits) as u32,
            ) == 0
                || AssignProcessToJobObject(
                    handle,
                    child.raw_handle().context("child has already exited")? as _,
                ) == 0
            {
                return Err(io::Error::last_os_error().into());
            }
            Ok(job)
        }
    }

    fn terminate(&self) {
        unsafe {
            windows_sys::Win32::System::JobObjects::TerminateJobObject(self.0, 1);
        }
    }
}

#[cfg(windows)]
impl Drop for ProcessGroup {
    fn drop(&mut self) {
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

#[cfg(unix)]
struct ProcessGroup(i32);
#[cfg(unix)]
impl ProcessGroup {
    fn attach(child: &Child) -> Result<Self> {
        Ok(Self(child.id().context("child has already exited")? as i32))
    }
    fn terminate(&self) {
        unsafe {
            libc::kill(-self.0, libc::SIGKILL);
        }
    }
}
#[cfg(unix)]
impl Drop for ProcessGroup {
    fn drop(&mut self) {
        self.terminate();
    }
}

pub fn resolve_executable(path: &Path) -> Result<PathBuf> {
    if path.is_absolute() {
        let resolved = canonical_executable(path).context(
            "executable is not installed or cannot be resolved; use a concrete interpreter path",
        )?;
        ensure!(resolved.is_file(), "expected an executable file");
        validate_binary_path(&resolved)?;
        return Ok(resolved);
    }
    let name = path.to_str().context("executable name must be Unicode")?;
    ensure!(
        !name.is_empty()
            && name.len() <= 100
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c)),
        "use an executable name on PATH or an absolute executable path"
    );
    let search = std::env::var_os("PATH").unwrap_or_default();
    find_executable(name, std::env::split_paths(&search))
}

fn find_executable(name: &str, paths: impl Iterator<Item = PathBuf>) -> Result<PathBuf> {
    #[cfg(windows)]
    let mut skipped_alias = false;
    for dir in paths.filter(|dir| dir.is_absolute()) {
        #[cfg(windows)]
        let candidate = if name.ends_with(".exe") {
            dir.join(name)
        } else {
            dir.join(format!("{name}.exe"))
        };
        #[cfg(not(windows))]
        let candidate = dir.join(name);
        #[cfg(windows)]
        if is_execution_alias(&candidate) {
            skipped_alias = true;
            continue;
        }
        if candidate.is_file() {
            let resolved = candidate.canonicalize()?;
            validate_binary_path(&resolved)?;
            return Ok(resolved);
        }
    }
    #[cfg(windows)]
    if skipped_alias {
        anyhow::bail!(
            "Windows App Execution Alias for {name} cannot be verified. Supply the absolute path to the installed interpreter .exe or add its directory to PATH."
        );
    }
    anyhow::bail!("executable {name} was not found on PATH")
}

// App execution links redirect at launch. Approving their placeholder would
// not identify the executable that Windows eventually runs.
#[cfg(windows)]
fn is_execution_alias(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    let Some(dir) = path.parent() else {
        return false;
    };
    dir.file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("WindowsApps"))
        && path.symlink_metadata().is_ok_and(|metadata| {
            metadata.file_attributes() & 0x400 != 0 // FILE_ATTRIBUTE_REPARSE_POINT
        })
}

fn canonical_executable(path: &Path) -> Result<PathBuf> {
    #[cfg(windows)]
    ensure!(
        !is_execution_alias(path),
        "Windows App Execution Alias cannot be verified. Use the absolute path to the installed interpreter .exe."
    );
    Ok(path.canonicalize()?)
}

fn validate_binary_path(path: &Path) -> Result<()> {
    #[cfg(windows)]
    ensure!(
        path.extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe")),
        "Windows commands must name an executable; provide script arguments to its interpreter explicitly"
    );
    #[cfg(not(windows))]
    let _ = path;
    Ok(())
}

pub struct Output {
    pub exit_code: Option<i32>,
    pub success: bool,
    pub diagnostic: String,
}

pub(crate) fn command(executable: &Path, args: &[String], cwd: &Path) -> Command {
    let mut command = Command::new(executable);
    command
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_clear();
    for name in [
        "PATH",
        "PATHEXT",
        "SYSTEMROOT",
        "WINDIR",
        "COMSPEC",
        "HOME",
        "USERPROFILE",
        "LOCALAPPDATA",
        "APPDATA",
        "TMP",
        "TEMP",
        "TMPDIR",
        "CARGO_HOME",
        "RUSTUP_HOME",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "SystemDrive",
        "LIB",
        "LIBPATH",
        "INCLUDE",
        "VCINSTALLDIR",
        "VCToolsInstallDir",
        "VSINSTALLDIR",
        "WindowsSdkDir",
        "WindowsSDKVersion",
        "UniversalCRTSdkDir",
        "UCRTVersion",
        "VSCMD_ARG_TGT_ARCH",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    command
}

pub async fn execute(
    executable: &Path,
    args: &[String],
    cwd: &Path,
    cancel: &CancellationToken,
    deadline: Duration,
) -> Result<Output> {
    ensure!(!cancel.is_cancelled(), "command cancelled");
    let mut process = ManagedChild::spawn(&mut command(executable, args, cwd))?;
    let stdout = tokio::spawn(capture(
        process.child.stdout.take().context("stdout unavailable")?,
    ));
    let stderr = tokio::spawn(capture(
        process.child.stderr.take().context("stderr unavailable")?,
    ));
    let status = tokio::select! {
        biased;
        _=cancel.cancelled()=>Err(anyhow::anyhow!("command cancelled")),
        _=tokio::time::sleep(deadline)=>Err(anyhow::anyhow!("command timed out")),
        status=process.child.wait()=>Ok(status?),
    };
    process.terminate_tree();
    let _ = process.child.wait().await;
    let stdout = stdout.await??;
    let stderr = stderr.await??;
    let status = status?;
    let diagnostic = if stderr.is_empty() {
        stdout
    } else if stdout.is_empty() {
        stderr
    } else {
        format!("{stderr}\n{stdout}")
    };
    Ok(Output {
        exit_code: status.code(),
        success: status.success(),
        diagnostic,
    })
}

async fn capture(mut pipe: impl AsyncRead + Unpin) -> Result<String> {
    const LIMIT: usize = 4096;
    let mut head = Vec::new();
    let mut tail = Vec::new();
    let mut buffer = [0; 4096];
    let mut length = 0;
    loop {
        let count = pipe.read(&mut buffer).await?;
        if count == 0 {
            break;
        }
        length += count;
        let prefix = count.min(LIMIT - head.len());
        head.extend_from_slice(&buffer[..prefix]);
        tail.extend_from_slice(&buffer[prefix..count]);
        if tail.len() > LIMIT {
            tail.drain(..tail.len() - LIMIT);
        }
    }
    if length <= LIMIT {
        return Ok(String::from_utf8_lossy(&head).trim().into());
    }
    let omitted = length - head.len() - tail.len();
    let marker = if omitted > 0 {
        format!("\n[omitted {omitted} bytes]\n")
    } else {
        String::new()
    };
    Ok(format!(
        "{}{marker}{}",
        String::from_utf8_lossy(&head),
        String::from_utf8_lossy(&tail)
    )
    .trim()
    .into())
}

#[derive(Clone, Default)]
pub(crate) struct Processes(Arc<Mutex<HashMap<String, Arc<Background>>>>);

struct Background {
    workspace: String,
    pid: u32,
    cancel: CancellationToken,
    status: Mutex<JobStatus>,
    log: Mutex<Log>,
}

#[derive(Clone, Default, serde::Serialize)]
struct JobStatus {
    done: bool,
    exit_code: Option<i32>,
    stopped: bool,
    error: Option<String>,
}

#[derive(Default)]
struct Log {
    offset: u64,
    bytes: Vec<u8>,
}

impl Processes {
    pub(crate) fn start(
        &self,
        workspace: &str,
        executable: &Path,
        args: &[String],
        cwd: &Path,
    ) -> Result<serde_json::Value> {
        let mut jobs = self.0.lock().unwrap();
        if jobs.len() >= 64 {
            jobs.retain(|_, job| !job.status.lock().unwrap().done);
        }
        ensure!(jobs.len() < 64, "managed process table is full");
        let mut process = ManagedChild::spawn(&mut command(executable, args, cwd))?;
        let pid = process.child.id().context("child exited at launch")?;
        let job = Arc::new(Background {
            workspace: workspace.into(),
            pid,
            cancel: CancellationToken::new(),
            status: Mutex::default(),
            log: Mutex::default(),
        });
        let id = crate::store::id();
        let output = tokio::spawn(drain(
            process.child.stdout.take().context("stdout unavailable")?,
            job.clone(),
        ));
        let errors = tokio::spawn(drain(
            process.child.stderr.take().context("stderr unavailable")?,
            job.clone(),
        ));
        jobs.insert(id.clone(), job.clone());
        tokio::spawn(async move {
            let (code, stopped, error) = tokio::select! {
                _=job.cancel.cancelled()=>(None,true,None),
                status=process.child.wait()=>match status {
                    Ok(status)=>(status.code(),false,None),
                    Err(error)=>(None,false,Some(error.to_string())),
                },
            };
            process.terminate_tree();
            let _ = process.child.wait().await;
            let _ = output.await;
            let _ = errors.await;
            *job.status.lock().unwrap() = JobStatus {
                done: true,
                exit_code: code,
                stopped,
                error,
            };
        });
        Ok(serde_json::json!({"process_id":id,"pid":pid,"running":true}))
    }

    pub(crate) fn status(&self, workspace: &str, id: &str) -> Result<serde_json::Value> {
        let job = self.get(workspace, id)?;
        let status = job.status.lock().unwrap().clone();
        Ok(
            serde_json::json!({"process_id":id,"pid":job.pid,"running":!status.done,"status":status}),
        )
    }

    pub(crate) fn output(
        &self,
        workspace: &str,
        id: &str,
        after: u64,
    ) -> Result<serde_json::Value> {
        let job = self.get(workspace, id)?;
        let log = job.log.lock().unwrap();
        let start = after.saturating_sub(log.offset).min(log.bytes.len() as u64) as usize;
        let end = (start + 8192).min(log.bytes.len());
        Ok(
            serde_json::json!({"text":String::from_utf8_lossy(&log.bytes[start..end]),"next":log.offset+end as u64,
            "lost":after<log.offset,"has_more":end<log.bytes.len(),"encoding":"utf-8-lossy"}),
        )
    }

    pub(crate) fn stop(&self, workspace: &str, id: &str) -> Result<serde_json::Value> {
        let job = self.get(workspace, id)?;
        let running = !job.status.lock().unwrap().done;
        job.cancel.cancel();
        Ok(serde_json::json!({"process_id":id,"stop_requested":running}))
    }

    pub(crate) fn stop_all(&self) {
        for job in self.0.lock().unwrap().values() {
            job.cancel.cancel();
        }
    }

    fn get(&self, workspace: &str, id: &str) -> Result<Arc<Background>> {
        self.0
            .lock()
            .unwrap()
            .get(id)
            .filter(|job| job.workspace == workspace)
            .cloned()
            .context("managed process not found in this workspace")
    }
}

async fn drain(mut pipe: impl AsyncRead + Unpin, job: Arc<Background>) {
    let mut data = [0; 4096];
    while let Ok(count) = pipe.read(&mut data).await {
        if count == 0 {
            break;
        }
        let mut log = job.log.lock().unwrap();
        log.bytes.extend_from_slice(&data[..count]);
        let extra = log.bytes.len().saturating_sub(64 * 1024);
        log.bytes.drain(..extra);
        log.offset += extra as u64;
    }
}

pub(crate) fn environment() -> serde_json::Value {
    let executables = [
        "rg",
        "fd",
        "git",
        "node",
        "npm",
        "python",
        "python3",
        "cargo",
        "rustc",
        "go",
        "java",
        "dotnet",
        "bash",
        "powershell",
        "pwsh",
        "cmd",
        "docker",
        "wsl",
        "nvidia-smi",
    ]
    .into_iter()
    .filter(|name| resolve_executable(Path::new(name)).is_ok())
    .collect::<Vec<_>>();
    serde_json::json!({"os":std::env::consts::OS,"arch":std::env::consts::ARCH,
        "logical_cpus":std::thread::available_parallelism().ok().map(usize::from),"executables":executables})
}

pub(crate) async fn ports(
    root: &Path,
    port: Option<u16>,
    cancel: &CancellationToken,
) -> Result<serde_json::Value> {
    #[cfg(windows)]
    let (exe, args) = ("netstat", ["-ano", "-p", "TCP"].as_slice());
    #[cfg(not(windows))]
    let (exe, args) = ("ss", ["-H", "-lntp"].as_slice());
    let exe = resolve_executable(Path::new(exe))?;
    let args = args.iter().map(|arg| (*arg).to_owned()).collect::<Vec<_>>();
    let output = execute(&exe, &args, root, cancel, Duration::from_secs(10)).await?;
    ensure!(output.success, "could not enumerate local TCP listeners");
    let entries = output
        .diagnostic
        .lines()
        .filter_map(|line| {
            let fields = line.split_whitespace().collect::<Vec<_>>();
            #[cfg(windows)]
            let (address, pid) = {
                if fields.len() < 5 || !fields[3].eq_ignore_ascii_case("LISTENING") {
                    return None;
                }
                (fields[1], fields[4].parse::<u32>().ok())
            };
            #[cfg(not(windows))]
            let (address, pid) = {
                if fields.len() < 5 || fields[0] != "LISTEN" {
                    return None;
                }
                (
                    fields[3],
                    line.split_once("pid=")
                        .and_then(|(_, tail)| tail.split(',').next())
                        .and_then(|n| n.parse::<u32>().ok()),
                )
            };
            let number = address.rsplit(':').next()?.parse::<u16>().ok()?;
            port.is_none_or(|expected| expected == number)
                .then(|| serde_json::json!({"address":address,"port":number,"pid":pid}))
        })
        .take(100)
        .collect::<Vec<_>>();
    Ok(serde_json::json!({"listeners":entries}))
}

#[cfg(test)]
#[tokio::test]
async fn managed_output_uses_cursors_and_stop_is_workspace_scoped() {
    let temp = tempfile::tempdir().unwrap();
    #[cfg(windows)]
    let (program, args) = (
        "powershell",
        vec![
            "-NoProfile",
            "-Command",
            "Write-Output ready; Start-Sleep -Seconds 15",
        ],
    );
    #[cfg(not(windows))]
    let (program, args) = ("sh", vec!["-c", "printf ready; sleep 15"]);
    let exe = resolve_executable(Path::new(program)).unwrap();
    let args = args.into_iter().map(str::to_owned).collect::<Vec<_>>();
    let jobs = Processes::default();
    let started = jobs.start("workspace", &exe, &args, temp.path()).unwrap();
    let id = started["process_id"].as_str().unwrap();
    assert!(jobs.stop("other", id).is_err());
    let first = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let output = jobs.output("workspace", id, 0).unwrap();
            if output["text"].as_str().unwrap().contains("ready") {
                break output;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .unwrap();
    assert_eq!(
        jobs.output("workspace", id, first["next"].as_u64().unwrap())
            .unwrap()["text"],
        ""
    );
    assert_eq!(jobs.stop("workspace", id).unwrap()["stop_requested"], true);
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let status = jobs.status("workspace", id).unwrap();
            if status["running"] == false {
                assert_eq!(status["status"]["stopped"], true);
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .unwrap();
}

#[cfg(windows)]
#[test]
fn path_search_can_skip_unverifiable_windows_aliases() {
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {
        return;
    };
    let aliases = PathBuf::from(local).join("Microsoft/WindowsApps");
    let alias = aliases.join("python.exe");
    if !is_execution_alias(&alias) {
        return;
    }
    let error = find_executable("python", [aliases.clone()].into_iter()).unwrap_err();
    assert!(error.to_string().contains("absolute path"));
    assert!(resolve_executable(&alias).is_err());
    let dir = tempfile::tempdir().unwrap();
    let python = dir.path().join("python.exe");
    std::fs::write(&python, b"fixture").unwrap();
    assert_eq!(
        find_executable("python", [aliases, dir.path().to_owned()].into_iter()).unwrap(),
        python.canonicalize().unwrap()
    );
}
