//! Durable session and message shapes shared by the runtime core and the
//! benchmark harness. Field names match the decaf-ts implementation in
//! `src/backend/core/session/models.ts` so the two runtimes can be compared directly.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// One append-only session event. `id` is `${session_id}:${seq}`; `seq` is a
/// monotonically increasing per-session counter starting at zero.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SessionEvent {
    pub id: String,
    #[serde(rename = "sessionId")]
    pub session_id: String,
    pub seq: u64,
    #[serde(rename = "type")]
    pub event_type: String,
    pub payload: Value,
    pub ts: u64,
}

/// LLM transcript message produced by folding durable events.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LlmMessage {
    pub role: String,
    pub content: Value,
}

impl LlmMessage {
    /// Build a text message. Kept as a convenience constructor for callers that
    /// create transcripts directly; the durable fold always goes through
    /// `asLlmMessage`'s object validation.
    #[allow(dead_code)]
    pub fn text(role: &str, content: &str) -> Self {
        Self {
            role: role.to_string(),
            content: Value::String(content.to_string()),
        }
    }

    /// A message is empty when its content is an empty string or empty array.
    pub fn is_empty_content(&self) -> bool {
        match &self.content {
            Value::String(value) => value.trim().is_empty(),
            Value::Array(items) => items.is_empty(),
            Value::Null => true,
            _ => false,
        }
    }
}
