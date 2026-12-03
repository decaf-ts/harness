//! Minimal agent turn loop.
//!
//! Reproduces the durable-event and live-dispatch sequence of
//! `AgentLoopService.runTurn` for the no-tool, single-step path driven by a
//! deterministic mock LLM:
//!
//! ```text
//! turn/start -> step/start -> user/message -> system/message
//!   -> assistant/message -> step/end -> turn/end
//! ```
//!
//! Real model I/O is intentionally out of scope: the benchmark measures the
//! harness-owned hot path (event append + event-bus dispatch + prompt assembly),
//! not network latency. Both runtimes use the same mock.

use serde_json::{json, Value};

use crate::eventbus::{EventBus, SESSION_EVENT_CHANNEL};
use crate::prompt::PromptAssembler;
use crate::session::SessionLog;

#[allow(dead_code)]
pub struct TurnResult {
    pub turn_id: String,
    pub steps: usize,
    pub events: usize,
    pub messages: usize,
}

/// Run one deterministic turn on `session_id`.
pub fn run_turn(
    log: &mut SessionLog,
    bus: &EventBus,
    prompts: &PromptAssembler,
    session_id: &str,
    turn_index: u64,
    input: &str,
) -> std::io::Result<TurnResult> {
    let turn_id = format!("turn-{turn_index}");
    let agent_id = "agent-1";
    let model = "mock-model";
    let mut events = 0usize;

    let mut append = |event_type: &str, payload: Value| -> std::io::Result<()> {
        let event = log.append(session_id, event_type, payload)?;
        bus.dispatch(SESSION_EVENT_CHANNEL, serde_json::to_value(&event).unwrap_or(Value::Null));
        events += 1;
        Ok(())
    };

    append(
        "turn/start",
        json!({ "turnId": turn_id, "agentId": agent_id, "sessionId": session_id, "model": model, "inputId": format!("input-{turn_index}") }),
    )?;
    bus.dispatch(
        "turn/start",
        json!({ "turnId": turn_id, "agentId": agent_id, "sessionId": session_id, "model": model }),
    );

    let step = 0usize;
    let step_id = format!("{turn_id}:{step}");
    append(
        "step/start",
        json!({ "turnId": turn_id, "step": step, "stepId": step_id, "agentId": agent_id, "sessionId": session_id, "model": model }),
    )?;

    let assembly = prompts.assemble(None);
    let _tool_count = assembly.tools.len();

    // `user/message` is the one message event whose payload *is* the message
    // object (decaf-ts `messageField: null`); every other message event wraps it
    // under `payload.message`.
    append(
        "user/message",
        json!({ "id": format!("user-{turn_index}"), "role": "user", "content": input }),
    )?;
    if !assembly.system.is_empty() {
        append(
            "system/message",
            json!({ "message": { "id": format!("system-{turn_id}"), "role": "system", "content": assembly.system } }),
        )?;
    }

    let assistant = json!({
        "id": format!("assistant-{turn_index}"),
        "role": "assistant",
        "content": format!("mock reply to turn {turn_index}"),
    });
    append(
        "assistant/message",
        json!({ "message": assistant, "usage": { "promptTokens": 32, "completionTokens": 16, "totalTokens": 48 }, "finishReason": "stop", "stepId": step_id }),
    )?;

    append(
        "step/end",
        json!({ "turnId": turn_id, "step": step, "stepId": step_id, "finishReason": "stop", "toolCalls": [], "toolResults": [] }),
    )?;
    let turn_end = json!({
        "turnId": turn_id,
        "agentId": agent_id,
        "sessionId": session_id,
        "status": "done",
        "steps": 1,
        "finishReason": "stop",
    });
    append("turn/end", turn_end.clone())?;
    bus.dispatch("turn/end", turn_end);

    let messages = log.derive_messages(session_id)?.len();
    Ok(TurnResult {
        turn_id,
        steps: 1,
        events,
        messages,
    })
}
