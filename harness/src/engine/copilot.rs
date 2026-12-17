use super::{Active, Engine, Execution};
use crate::{api::StartRun, model::Call, repo::ObservedSource, tools};
use anyhow::{Context, Result, bail, ensure};
use copilot_sdk::{
    Client, ClientMode, ClientOptions, CreateSessionOptions, MessageOptions, OwnedRuntimeOptions,
    RuntimeConnection, Tool, ToolInvocation, ToolResult,
    copilot_request_handler::{
        CopilotHttpRequest, CopilotHttpResponse, CopilotRequestContext, CopilotRequestError,
        CopilotRequestHandler, forward_http,
    },
    session::Session,
    session_events::{AssistantMessageData, AssistantMessageDeltaData},
    tool::ToolHandler,
    types::{CapiSessionOptions, DeferMode, NamedProviderConfig, SystemMessageConfig},
};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{Arc, Mutex as SyncMutex, Weak},
    time::Duration,
};
use tokio::sync::{Mutex, OnceCell};

#[derive(Default)]
pub(super) struct Orchestrator {
    client: OnceCell<Client>,
    outbound: Arc<OutboundMessages>,
}

impl Orchestrator {
    pub(super) async fn run(
        &self,
        engine: &Arc<Engine>,
        run_id: &str,
        state: &Arc<Active>,
        input: &StartRun,
        execution: &mut Execution,
    ) -> Result<()> {
        let _slot = tokio::select! {
            _ = state.cancel.cancelled() => bail!("run cancelled"),
            permit = engine.generation.acquire() => permit?,
        };
        let endpoint = engine.model.copilot_endpoint(&state.cancel).await?;
        let mut provider = NamedProviderConfig::new("horizon", endpoint.url)
            .with_provider_type("openai")
            .with_wire_api("completions");
        if let Some(key) = endpoint.api_key {
            provider = provider.with_bearer_token(key);
        }

        let client = self
            .client
            .get_or_try_init(|| async {
                let state = OwnedRuntimeOptions::default()
                    .with_base_directory(engine.state_root.join("copilot"));
                let runtime = RuntimeConnection::for_default(state)?;
                Client::start(
                    ClientOptions::new(ClientMode::Empty)
                        .with_runtime(runtime)
                        .with_models(|settings| {
                            settings.with_request_handler(self.outbound.clone())
                        })
                        .with_observability(|settings| {
                            settings.with_disable_client_telemetry(true)
                        }),
                )
                .await
            })
            .await
            .map_err(|error| {
                anyhow::anyhow!("Could not start the Copilot SDK runtime: {error:#}")
            })?;
        let tools = Arc::new(WorkspaceTools {
            engine: Arc::downgrade(engine),
            state: Arc::clone(state),
            run_id: run_id.to_owned(),
            observed_hashes: Mutex::new(BTreeMap::new()),
        });
        let options = CreateSessionOptions::default()
            .with_model(endpoint.model)
            .with_github(|options| options.with_capi(CapiSessionOptions::new().with_enabled(false)))
            .with_inference(|mut options| {
                options.providers = Some(vec![provider]);
                options.default_provider = Some(Some("horizon".into()));
                options
            })
            .with_events(|options| options.with_streaming(true))
            .with_permissions(|options| options.deny_all_permissions())
            .with_working_directory(&state.workspace.root)
            .with_enable_config_discovery(false)
            .with_system_message(
                SystemMessageConfig::new()
                    .with_mode("replace")
                    .with_content(""),
            )
            .with_tools(|options| {
                options
                    .with_available_tools(["custom:*"])
                    .with_definitions(tools.definitions())
            });
        let session = client
            .create_session(options)
            .await
            .context("Could not open a Copilot session")?;
        let _message = self.outbound.set(&input.prompt);
        let result = stream_answer(engine, run_id, state, &session, &input.prompt).await;
        if result.is_err() {
            let _ = tokio::time::timeout(Duration::from_secs(3), session.abort()).await;
        }
        let disconnected = tokio::time::timeout(Duration::from_secs(5), session.disconnect()).await;
        execution.result.response = result?;
        disconnected.context("Copilot session did not disconnect")??;
        execution.turns = 1;
        Ok(())
    }
}

#[derive(Default)]
struct OutboundMessages {
    current: SyncMutex<Option<String>>,
}

impl OutboundMessages {
    fn set(&self, message: &str) -> ActiveMessage<'_> {
        *self.current.lock().unwrap() = Some(message.into());
        ActiveMessage(self)
    }
}

struct ActiveMessage<'a>(&'a OutboundMessages);

impl Drop for ActiveMessage<'_> {
    fn drop(&mut self) {
        self.0.current.lock().unwrap().take();
    }
}

#[async_trait::async_trait]
impl CopilotRequestHandler for OutboundMessages {
    async fn send_request(
        &self,
        mut request: CopilotHttpRequest,
        _context: &CopilotRequestContext,
    ) -> Result<CopilotHttpResponse, CopilotRequestError> {
        let target = reqwest::Url::parse(&request.url)
            .map_err(|_| CopilotRequestError::message("Invalid local model URL"))?;
        if target.scheme() != "http" || !matches!(target.host_str(), Some("127.0.0.1" | "[::1]")) {
            return Err(CopilotRequestError::message(
                "Inference must use a local endpoint",
            ));
        }
        match (request.method.as_str(), target.path()) {
            ("GET", path) if path.ends_with("/models") => {}
            ("POST", path) if path.ends_with("/chat/completions") => {
                let prompt = self
                    .current
                    .lock()
                    .unwrap()
                    .clone()
                    .ok_or_else(|| CopilotRequestError::message("No active Horizon message"))?;
                request.body = exact_payload(&request.body, &prompt)?;
            }
            _ => return Err(CopilotRequestError::message("Unexpected model request")),
        }
        forward_http(request).await
    }
}

fn exact_payload(body: &[u8], prompt: &str) -> Result<Vec<u8>, CopilotRequestError> {
    let invalid = || CopilotRequestError::message("Unexpected Copilot message or tool payload");
    let mut payload: Value = serde_json::from_slice(body).map_err(|_| invalid())?;
    let mut expected = tools::CATALOG
        .iter()
        .filter_map(|(name, group, _)| (*group == "core").then_some(*name))
        .collect::<Vec<_>>();
    let mut actual = payload["tools"]
        .as_array()
        .ok_or_else(invalid)?
        .iter()
        .map(|tool| tool["function"]["name"].as_str().unwrap_or_default())
        .collect::<Vec<_>>();
    expected.sort_unstable();
    actual.sort_unstable();
    if actual != expected {
        return Err(invalid());
    }
    let messages = payload["messages"].as_array_mut().ok_or_else(invalid)?;
    // The SDK prefixes its own date to the user message. Send Horizon's exact
    // input and keep only the tool protocol traffic needed for later rounds.
    messages.retain(|message| match message["role"].as_str() {
        Some("assistant") => message["tool_calls"]
            .as_array()
            .is_some_and(|calls| !calls.is_empty()),
        Some("tool") => true,
        _ => false,
    });
    messages.insert(0, json!({"role":"user","content":prompt}));
    serde_json::to_vec(&payload).map_err(|_| invalid())
}

async fn stream_answer(
    engine: &Engine,
    run_id: &str,
    state: &Active,
    session: &Session,
    prompt: &str,
) -> Result<String> {
    let mut events = session.subscribe();
    let completion = session
        .send_and_wait(MessageOptions::from(prompt).with_wait_timeout(Duration::from_secs(900)));
    tokio::pin!(completion);
    loop {
        tokio::select! {
            _ = state.cancel.cancelled() => bail!("run cancelled"),
            result = &mut completion => {
                let event = result?.context("Copilot finished without a response")?;
                if event.event_type == "assistant.message" {
                    let message: AssistantMessageData = serde_json::from_value(event.data)?;
                    ensure!(!message.content.trim().is_empty(), "Copilot returned an empty response");
                    return Ok(message.content);
                }
                bail!("Copilot finished without an assistant message");
            }
            event = events.recv() => {
                let event = event?;
                if event.event_type == "assistant.message_delta" {
                    let delta: AssistantMessageDeltaData = serde_json::from_value(event.data)?;
                    engine.emit(run_id, "model.delta", json!({"text":delta.delta_content}))?;
                }
            }
        }
    }
}

struct WorkspaceTools {
    engine: Weak<Engine>,
    state: Arc<Active>,
    run_id: String,
    observed_hashes: Mutex<BTreeMap<String, ObservedSource>>,
}

impl WorkspaceTools {
    fn definitions(self: &Arc<Self>) -> Vec<Tool> {
        tools::definitions(&BTreeSet::new())
            .into_iter()
            .map(|entry| {
                let function = &entry["function"];
                let name = function["name"].as_str().expect("registered tool name");
                let description = function["description"]
                    .as_str()
                    .expect("registered tool description");
                let description = match name {
                    "discover" => "List the eight tools available in this session.".to_owned(),
                    "patch" => format!("{description} You may omit expected_hash after reading the target."),
                    "write" => format!("{description} You may omit expected_hash after reading the entire target."),
                    _ => description.to_owned(),
                };
                Tool::new(name)
                    .with_description(description)
                    .with_parameters(function["parameters"].clone())
                    .with_overrides_built_in_tool(true)
                    .with_skip_permission(true)
                    .with_defer(DeferMode::Never)
                    .with_handler(Arc::new(WorkspaceTool(Arc::clone(self))))
            })
            .collect()
    }
}

struct WorkspaceTool(Arc<WorkspaceTools>);

#[async_trait::async_trait]
impl ToolHandler for WorkspaceTool {
    async fn call(&self, invocation: ToolInvocation) -> Result<ToolResult, copilot_sdk::Error> {
        let scope = &self.0;
        let mut hashes = scope.observed_hashes.lock().await;
        let Some(engine) = scope.engine.upgrade() else {
            return Ok(ToolResult::Text("The Horizon run has ended.".into()));
        };
        let call = Call {
            id: invocation.tool_call_id,
            name: invocation.tool_name,
            arguments: invocation.arguments.to_string(),
        };
        let mut results = engine
            .dispatch(&scope.run_id, &scope.state, std::slice::from_ref(&call), &hashes)
            .await;
        let result = results.pop().expect("one result for one tool call");
        result.observe_source(&call.name, &mut hashes);
        Ok(ToolResult::Text(result.model_reply()))
    }
}
