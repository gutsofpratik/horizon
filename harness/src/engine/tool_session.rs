//! A workspace-bound session for tool calls supplied by an external client.
use super::*;
use std::collections::BTreeSet;

pub struct ToolSession {
    engine: Arc<Engine>,
    run_id: String,
    state: Arc<Active>,
    in_flight: tokio::sync::Mutex<()>,
    catalog: BTreeSet<String>,
}

impl ToolSession {
    pub fn open(engine: Arc<Engine>, root: &Path) -> Result<Self> {
        let workspace = engine.open_workspace(root)?;
        let session = engine.create_session(&workspace.id, "External tool session".into())?;
        let (run, state) = engine.start_active(
            &session.id, Intent::Modify, "External tool session", Vec::new(),
        )?;
        let catalog = tools::CATALOG.iter().map(|(name, _, _)| (*name).into()).collect();
        Ok(Self { engine, run_id: run.id, state, in_flight: Default::default(), catalog })
    }

    pub fn definitions(&self) -> Vec<Value> {
        tools::definitions(&self.catalog)
    }

    pub fn run_id(&self) -> &str {
        &self.run_id
    }

    pub async fn invoke(&self, name: String, arguments: Value) -> Result<Value> {
        let _guard = self.in_flight.try_lock().context("Another workspace tool is running")?;
        ensure!(arguments.is_object(), "tool arguments must be an object");
        let call = Call { id: id(), name, arguments: serde_json::to_string(&arguments)? };
        let action = tools::parse(&call, self.state.intent, &self.catalog);
        let result = self.engine.tool(&self.run_id, &self.state, &call, action).await;
        Ok(serde_json::to_value(result)?)
    }

    pub async fn close(&self) -> Result<()> {
        self.state.cancel.cancel();
        let _guard = self.in_flight.lock().await;
        let changed_files = repo::diff(&self.engine.store, &self.run_id)?.0;
        let result = RunResult { changed_files, ..Default::default() };
        let event = self.engine.store.finish(&self.run_id, RunStatus::Unverified, &result)?;
        self.engine.active.lock().unwrap().remove(&self.run_id);
        self.engine.publish(event);
        Ok(())
    }
}
