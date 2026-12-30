//! Cordis-compatible event dispatch core.
//!
//! Mirrors the five modes in `src/backend/core/events/EventBus.ts`. The decaf-ts bus is
//! async because handlers may return promises and `parallel` awaits them; this
//! core is synchronous, which is the language-level advantage the benchmark
//! isolates. Handler semantics for `emit`, `parallel`, `serial`, and `bail` are
//! identical. `waterfall` is a synchronous around-middleware chain: a
//! [`WaterfallHandler`] may call `next(...)` to continue through the remaining
//! handlers, and a handler that omits `next` ends the chain. A plain [`Handler`]
//! registered on a waterfall channel cannot call `next`, so it is terminal,
//! which is the same result as a decaf-ts handler that never invokes `next()`.

use std::cell::Cell;
use std::collections::HashMap;
use std::sync::Arc;

use serde_json::Value;

/// Live event channel published whenever a session event is appended.
pub const SESSION_EVENT_CHANNEL: &str = "session/event";

pub type Handler = Arc<dyn Fn(&Value) -> Option<Value> + Send + Sync>;
/// Around-middleware handler used by waterfall channels. Calls `next(&value)` to
/// continue the chain; the value passed to `next` replaces the current payload.
pub type WaterfallHandler =
    Arc<dyn Fn(&Value, &dyn Fn(&Value) -> Value) -> Option<Value> + Send + Sync>;
pub type Observer = Arc<dyn Fn(&Value) + Send + Sync>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DispatchMode {
    Emit,
    Parallel,
    Serial,
    Waterfall,
    Bail,
}

impl DispatchMode {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "emit" => Some(Self::Emit),
            "parallel" => Some(Self::Parallel),
            "serial" => Some(Self::Serial),
            "waterfall" => Some(Self::Waterfall),
            "bail" => Some(Self::Bail),
            _ => None,
        }
    }
}

struct Channel {
    mode: DispatchMode,
    handlers: Vec<Handler>,
    waterfall: Vec<WaterfallHandler>,
}

#[derive(Default)]
pub struct EventBus {
    channels: HashMap<String, Channel>,
    observers: HashMap<String, Vec<Observer>>,
}

impl EventBus {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register a handler. Returns an id so it can be removed like the
    /// decaf-ts disposer.
    pub fn register(&mut self, event: &str, mode: DispatchMode, handler: Handler) -> usize {
        let channel = self
            .channels
            .entry(event.to_string())
            .or_insert_with(|| Channel {
                mode,
                handlers: Vec::new(),
                waterfall: Vec::new(),
            });
        channel.handlers.push(handler);
        channel.handlers.len() - 1
    }

    /// Register an around-middleware handler on a waterfall channel. Prefer this
    /// over [`EventBus::register`] whenever a handler needs to call `next()` and
    /// continue the chain (for example the `system-prompt/assemble` hook).
    #[allow(dead_code)]
    pub fn register_waterfall(
        &mut self,
        event: &str,
        handler: WaterfallHandler,
    ) -> usize {
        let channel = self
            .channels
            .entry(event.to_string())
            .or_insert_with(|| Channel {
                mode: DispatchMode::Waterfall,
                handlers: Vec::new(),
                waterfall: Vec::new(),
            });
        channel.waterfall.push(handler);
        channel.waterfall.len() - 1
    }

    #[allow(dead_code)]
    pub fn observe(&mut self, event: &str, observer: Observer) {
        self.observers
            .entry(event.to_string())
            .or_default()
            .push(observer);
    }

    #[allow(dead_code)]
    pub fn handler_count(&self, event: &str) -> usize {
        self.channels
            .get(event)
            .map(|channel| channel.handlers.len())
            .unwrap_or(0)
    }

    /// Dispatch one event exactly like `EventBus.dispatch`.
    pub fn dispatch(&self, event: &str, payload: Value) -> Value {
        if let Some(observers) = self.observers.get(event) {
            for observer in observers {
                observer(&payload);
            }
        }
        let Some(channel) = self.channels.get(event) else {
            return payload;
        };
        if channel.handlers.is_empty() {
            return payload;
        }
        match channel.mode {
            DispatchMode::Emit | DispatchMode::Parallel => {
                for handler in &channel.handlers {
                    let _ = handler(&payload);
                }
                payload
            }
            DispatchMode::Serial => {
                let mut current = payload;
                for handler in &channel.handlers {
                    if let Some(next) = handler(&current) {
                        current = next;
                    }
                }
                current
            }
            DispatchMode::Waterfall => {
                if !channel.waterfall.is_empty() {
                    run_waterfall(&channel.waterfall, 0, payload)
                } else if let Some(handler) = channel.handlers.first() {
                    // A plain handler cannot call `next()`, so it is terminal:
                    // the chain stops after it, matching decaf-ts around-middleware.
                    handler(&payload).unwrap_or(payload)
                } else {
                    payload
                }
            }
            DispatchMode::Bail => {
                for handler in &channel.handlers {
                    if let Some(decision) = handler(&payload) {
                        if decision != payload {
                            return decision;
                        }
                    }
                }
                payload
            }
        }
    }
}

/// Run an around-middleware chain. Each handler may call `next` exactly once to
/// continue; a handler that never calls it ends the chain and its return value
/// (or the incoming value when it returns `None`) is the result.
fn run_waterfall(handlers: &[WaterfallHandler], index: usize, value: Value) -> Value {
    if index >= handlers.len() {
        return value;
    }
    let handler = &handlers[index];
    let continued = Cell::new(false);
    let next = |next_value: &Value| -> Value {
        if continued.replace(true) {
            panic!("waterfall handler called next() more than once");
        }
        run_waterfall(handlers, index + 1, next_value.clone())
    };
    handler(&value, &next).unwrap_or(value)
}
