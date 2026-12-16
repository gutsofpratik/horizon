use crate::{
    api::{MAX_FRAME, PROTOCOL_VERSION, StartRun},
    engine::Engine,
};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{path::PathBuf, sync::Arc};
pub struct Fault(pub i32, pub String);
impl From<anyhow::Error> for Fault {
    fn from(error: anyhow::Error) -> Self {
        Self(-32000, error.to_string())
    }
}

fn parameters<T: DeserializeOwned>(data: Value) -> std::result::Result<T, Fault> {
    serde_json::from_value(data).map_err(|error| Fault(-32602, error.to_string()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WorkspaceId {
    workspace_id: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Root {
    root: PathBuf,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewSession {
    workspace_id: String,
    #[serde(default)]
    title: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SessionId {
    session_id: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SessionHistory {
    session_id: String,
    before: Option<u64>,
    limit: Option<u32>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RunId {
    run_id: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Events {
    run_id: String,
    #[serde(default)]
    after: u64,
    limit: Option<u32>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Approval {
    run_id: String,
    approval_id: String,
    allow: bool,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewMemory {
    workspace_id: String,
    path: String,
    text: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MemoryId {
    workspace_id: String,
    id: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InstallSkill {
    workspace_id: String,
    path: String,
}

pub async fn dispatch(
    engine: &Arc<Engine>,
    method: &str,
    data: Value,
) -> std::result::Result<Value, Fault> {
    Ok(match method {
        "protocol.info" => {
            json!({"version":PROTOCOL_VERSION,"transport":"ndjson-stdio","events":"monotonic-per-run","max_frame_bytes":MAX_FRAME})
        }
        "tools.catalog" => engine.tool_catalog(),
        "model.status" => engine.model_status().await?,
        "workspace.list" => json!(engine.workspaces()?),
        "run.list" => json!(engine.session_runs(&parameters::<SessionId>(data)?.session_id)?),
        "workspace.open" => json!(engine.open_workspace(&parameters::<Root>(data)?.root)?),
        "session.create" => {
            let p = parameters::<NewSession>(data)?;
            json!(engine.create_session(&p.workspace_id, p.title)?)
        }
        "session.list" => json!(engine.sessions(&parameters::<WorkspaceId>(data)?.workspace_id)?),
        "session.history" => {
            let p = parameters::<SessionHistory>(data)?;
            json!(engine.history(&p.session_id, p.before, p.limit.unwrap_or(50))?)
        }
        "run.start" => json!(engine.start(parameters::<StartRun>(data)?)?),
        "run.get" => json!(engine.run(&parameters::<RunId>(data)?.run_id)?),
        "run.events" => {
            let p = parameters::<Events>(data)?;
            json!(engine.events(&p.run_id, p.after, p.limit.unwrap_or(100))?)
        }
        "run.diff" => engine.diff(&parameters::<RunId>(data)?.run_id)?,
        "run.cancel" => json!({"cancelled":engine.cancel(&parameters::<RunId>(data)?.run_id)?}),
        "run.approval" => json!(engine.approval(&parameters::<RunId>(data)?.run_id)?),
        "run.approve" => {
            let p = parameters::<Approval>(data)?;
            engine.approve(&p.run_id, &p.approval_id, p.allow)?;
            json!({"accepted":true})
        }
        "memory.save" => {
            let p = parameters::<NewMemory>(data)?;
            json!(engine.save_memory(&p.workspace_id, p.path, p.text)?)
        }
        "memory.list" => json!(engine.memories(&parameters::<WorkspaceId>(data)?.workspace_id)?),
        "memory.forget" => {
            let p = parameters::<MemoryId>(data)?;
            json!({"deleted":engine.forget_memory(&p.workspace_id,&p.id)?})
        }
        "skill.install" => {
            let p = parameters::<InstallSkill>(data)?;
            json!(engine.install_skill(&p.workspace_id, p.path)?)
        }
        "skill.list" => json!(engine.skills(&parameters::<WorkspaceId>(data)?.workspace_id)?),
        _ => return Err(Fault(-32601, "Method not found".into())),
    })
}
