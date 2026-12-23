//! Append-only durable session log.
//!
//! The decaf-ts implementation persists through the decaf model stack and
//! recomputes the next sequence with a `ORDER BY seq DESC LIMIT 1` query on
//! every append. This core keeps the last sequence in an in-memory map and
//! appends JSONL directly, which is the main measurable difference the
//! benchmark reports. Event shape and fold semantics match
//! `src/backend/core/session/SessionLogService.ts`.

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::model::{LlmMessage, SessionEvent};

/// Where the log keeps durable events.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Store {
    /// In-process vectors, equivalent to the decaf-ts RAM adapter.
    Memory,
    /// One JSONL file per session, equivalent to the decaf-ts fs adapter.
    File,
}

/// Append-only session log for one store.
pub struct SessionLog {
    store: Store,
    root: PathBuf,
    last_seq: HashMap<String, u64>,
    memory: HashMap<String, Vec<SessionEvent>>,
}

impl SessionLog {
    pub fn new(store: Store, root: impl Into<PathBuf>) -> std::io::Result<Self> {
        let root = root.into();
        if store == Store::File {
            fs::create_dir_all(&root)?;
        }
        Ok(Self {
            store,
            root,
            last_seq: HashMap::new(),
            memory: HashMap::new(),
        })
    }

    fn path_for(&self, session_id: &str) -> PathBuf {
        // Session ids are benchmark-generated UUID-ish strings; keep the
        // filename safe without pulling in a sanitizer dependency.
        let safe: String = session_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        self.root.join(format!("{safe}.jsonl"))
    }

    /// Append one event and return it. Equivalent to `SessionLogService.append`.
    pub fn append(
        &mut self,
        session_id: &str,
        event_type: &str,
        payload: Value,
    ) -> std::io::Result<SessionEvent> {
        let next = match self.last_seq.get(session_id) {
            Some(seq) => seq + 1,
            None => {
                let recovered = self.recover_last_seq(session_id)?;
                recovered.map(|seq| seq + 1).unwrap_or(0)
            }
        };
        self.last_seq.insert(session_id.to_string(), next);
        let event = SessionEvent {
            id: format!("{session_id}:{next}"),
            session_id: session_id.to_string(),
            seq: next,
            event_type: event_type.to_string(),
            payload,
            ts: now_ms(),
        };
        match self.store {
            Store::Memory => {
                self.memory
                    .entry(session_id.to_string())
                    .or_default()
                    .push(event.clone());
            }
            Store::File => {
                let mut file = OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(self.path_for(session_id))?;
                let line = serde_json::to_string(&event)
                    .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error))?;
                file.write_all(line.as_bytes())?;
                file.write_all(b"\n")?;
            }
        }
        Ok(event)
    }

    fn recover_last_seq(&mut self, session_id: &str) -> std::io::Result<Option<u64>> {
        match self.store {
            Store::Memory => {
                let last = self
                    .memory
                    .get(session_id)
                    .and_then(|events| events.last())
                    .map(|event| event.seq);
                Ok(last)
            }
            Store::File => {
                let path = self.path_for(session_id);
                if !path.exists() {
                    return Ok(None);
                }
                let file = File::open(path)?;
                let reader = BufReader::new(file);
                let mut last = None;
                for line in reader.lines() {
                    let line = line?;
                    if line.trim().is_empty() {
                        continue;
                    }
                    if let Ok(event) = serde_json::from_str::<SessionEvent>(&line) {
                        last = Some(event.seq);
                    }
                }
                Ok(last)
            }
        }
    }

    /// Read every event for a session in ascending sequence order.
    pub fn history(&self, session_id: &str) -> std::io::Result<Vec<SessionEvent>> {
        match self.store {
            Store::Memory => Ok(self
                .memory
                .get(session_id)
                .cloned()
                .unwrap_or_default()),
            Store::File => {
                let path = self.path_for(session_id);
                if !path.exists() {
                    return Ok(Vec::new());
                }
                let file = File::open(path)?;
                let reader = BufReader::new(file);
                let mut events = Vec::new();
                for line in reader.lines() {
                    let line = line?;
                    if line.trim().is_empty() {
                        continue;
                    }
                    if let Ok(event) = serde_json::from_str::<SessionEvent>(&line) {
                        events.push(event);
                    }
                }
                events.sort_by_key(|event| event.seq);
                Ok(events)
            }
        }
    }

    /// Fold the durable log into an LLM transcript, matching
    /// `deriveMessageFromEvent` for the built-in message event types.
    pub fn derive_messages(&self, session_id: &str) -> std::io::Result<Vec<LlmMessage>> {
        let events = self.history(session_id)?;
        Ok(derive_messages_from(&events))
    }
}

/// Pure fold used by both the log and the benchmark harness.
///
/// Mirrors `deriveMessageFromEvent` in `src/backend/core/session/models.ts`: the event
/// type registry decides the role and which payload field holds the message.
/// `user/message` carries the message at the payload top level; every other
/// message-producing event wraps it under `payload.message`.
pub fn derive_messages_from(events: &[SessionEvent]) -> Vec<LlmMessage> {
    let mut messages = Vec::new();
    for event in events {
        let (role, field): (&str, Option<&str>) = match event.event_type.as_str() {
            "user/message" => ("user", None),
            "system/message" => ("system", Some("message")),
            "assistant/message" => ("assistant", Some("message")),
            "developer/message" => ("developer", Some("message")),
            "tool/result" => ("tool", Some("message")),
            "skills/catalog-update" => ("user", Some("message")),
            _ => continue,
        };
        let candidate = match field {
            None => Some(&event.payload),
            Some(name) => event.payload.get(name),
        };
        let Some(value) = candidate else { continue };
        let message = as_message(value, role);
        let Some(message) = message else { continue };
        if role != "user" && message.is_empty_content() {
            continue;
        }
        messages.push(message);
    }
    messages
}

/// Coerce a payload into an {@link LlmMessage}, requiring the same invariants as
/// decaf-ts `asLlmMessage`: an object with a non-empty string `id` and a
/// present `content`, plus a role (falling back to the event type's role).
fn as_message(value: &Value, fallback_role: &str) -> Option<LlmMessage> {
    let map = value.as_object()?;
    let id = map.get("id").and_then(Value::as_str)?;
    if id.is_empty() {
        return None;
    }
    let content = map.get("content").cloned()?;
    let role = map
        .get("role")
        .and_then(Value::as_str)
        .unwrap_or(fallback_role);
    Some(LlmMessage {
        role: role.to_string(),
        content,
    })
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// A representative event payload used by the benchmark harness.
pub fn sample_payload(index: u64) -> Value {
    json!({
        "message": {
            "id": format!("msg-{index}"),
            "role": "assistant",
            "content": format!("assistant reply number {index} with a short body"),
        },
        "usage": { "promptTokens": 32, "completionTokens": 16, "totalTokens": 48 },
        "finishReason": "stop",
    })
}
