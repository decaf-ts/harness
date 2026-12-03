//! Verification tests for the SAA-2199 Rust reference core.
//!
//! The crate is a binary-only target, so these integration tests include the
//! product modules directly instead of introducing a library target. That keeps
//! the port surface untouched while still exercising the real code.
//!
//! Contract under test: `RUST_RUNTIME.md` section 5 ("Parity contract") and the
//! decaf-ts counterparts named in each module header. Tests whose names end in
//! `_matches_decaf_ts` encode the TypeScript behaviour and are expected to be
//! authoritative; a failure there is a parity finding, reported on SAA-2201.

#[path = "../src/model.rs"]
mod model;
#[path = "../src/session.rs"]
mod session;
#[path = "../src/eventbus.rs"]
mod eventbus;
#[path = "../src/prompt.rs"]
mod prompt;
#[path = "../src/turn.rs"]
mod turn;

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

use eventbus::{DispatchMode, EventBus, Handler};
use model::SessionEvent;
use prompt::{ContextBlock, PromptAssembler, Section, ToolSchema};
use session::{derive_messages_from, SessionLog, Store};

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

fn temp_dir(tag: &str) -> PathBuf {
    let mut dir = std::env::temp_dir();
    dir.push(format!(
        "harness-rs-test-{tag}-{}-{}-{}",
        std::process::id(),
        session::now_ms(),
        TEMP_COUNTER.fetch_add(1, Ordering::SeqCst)
    ));
    dir
}

fn cleanup(dir: &PathBuf) {
    let _ = std::fs::remove_dir_all(dir);
}

fn message_payload(index: u64) -> Value {
    json!({
        "message": {
            "id": format!("m-{index}"),
            "role": "assistant",
            "content": format!("assistant reply {index}"),
        }
    })
}

fn event(seq: u64, event_type: &str, payload: Value) -> SessionEvent {
    SessionEvent {
        id: format!("s:{seq}"),
        session_id: "s".to_string(),
        seq,
        event_type: event_type.to_string(),
        payload,
        ts: 1,
    }
}

// ---------------------------------------------------------------------------
// Session log: sequence semantics, restart recovery, store parity, transcript.
// ---------------------------------------------------------------------------

#[test]
fn sequence_starts_at_zero_and_increments_per_session() {
    let dir = temp_dir("sequence");
    let mut log = SessionLog::new(Store::Memory, &dir).expect("memory store");

    let first = log
        .append("session-a", "assistant/message", message_payload(0))
        .expect("append 0");
    let second = log
        .append("session-a", "assistant/message", message_payload(1))
        .expect("append 1");
    let other = log
        .append("session-b", "assistant/message", message_payload(2))
        .expect("append other session");

    assert_eq!(first.seq, 0);
    assert_eq!(first.id, "session-a:0");
    assert_eq!(second.seq, 1);
    assert_eq!(second.id, "session-a:1");
    // A second session gets its own counter starting at zero.
    assert_eq!(other.seq, 0);
    assert_eq!(other.id, "session-b:0");

    let history = log.history("session-a").expect("history");
    assert_eq!(
        history.iter().map(|entry| entry.seq).collect::<Vec<_>>(),
        vec![0, 1]
    );
    cleanup(&dir);
}

#[test]
fn file_store_recovers_last_sequence_after_reopen() {
    let dir = temp_dir("recover");

    {
        let mut log = SessionLog::new(Store::File, &dir).expect("file store");
        for index in 0..3 {
            let event = log
                .append("session", "assistant/message", message_payload(index))
                .expect("append");
            assert_eq!(event.seq, index);
        }
    }

    {
        let mut log = SessionLog::new(Store::File, &dir).expect("reopened file store");
        let recovered = log
            .append("session", "assistant/message", message_payload(3))
            .expect("append after reopen");
        assert_eq!(recovered.seq, 3, "sequence must survive a restart");
        assert_eq!(recovered.id, "session:3");

        let history = log.history("session").expect("history");
        assert_eq!(history.len(), 4);
        assert_eq!(
            history.iter().map(|entry| entry.seq).collect::<Vec<_>>(),
            vec![0, 1, 2, 3]
        );
    }

    cleanup(&dir);
}

#[test]
fn memory_and_file_stores_produce_identical_event_shapes() {
    let memory_dir = temp_dir("shape-memory");
    let file_dir = temp_dir("shape-file");
    let mut memory = SessionLog::new(Store::Memory, &memory_dir).expect("memory store");
    let mut file = SessionLog::new(Store::File, &file_dir).expect("file store");

    for index in 0..4 {
        let from_memory = memory
            .append("session", "assistant/message", message_payload(index))
            .expect("memory append");
        let from_file = file
            .append("session", "assistant/message", message_payload(index))
            .expect("file append");

        assert_eq!(from_memory.id, from_file.id);
        assert_eq!(from_memory.session_id, from_file.session_id);
        assert_eq!(from_memory.seq, from_file.seq);
        assert_eq!(from_memory.event_type, from_file.event_type);
        assert_eq!(from_memory.payload, from_file.payload);
        assert!(from_memory.ts > 0, "memory event must carry a timestamp");
        assert!(from_file.ts > 0, "file event must carry a timestamp");
    }

    assert_eq!(
        memory.history("session").expect("memory history").len(),
        file.history("session").expect("file history").len()
    );
    cleanup(&memory_dir);
    cleanup(&file_dir);
}

#[test]
fn derive_messages_folds_roles_and_skips_empty_non_user() {
    let events = vec![
        event(
            0,
            "system/message",
            json!({"message": {"id": "sys", "role": "system", "content": "sys prompt"}}),
        ),
        event(
            1,
            "developer/message",
            json!({"message": {"id": "dev", "role": "developer", "content": "dev note"}}),
        ),
        event(
            2,
            "user/message",
            json!({"id": "user", "role": "user", "content": "hello"}),
        ),
        event(
            3,
            "assistant/message",
            json!({"message": {"id": "assistant", "role": "assistant", "content": "hi there"}}),
        ),
        event(
            4,
            "assistant/message",
            json!({"message": {"id": "empty-string", "role": "assistant", "content": "   "}}),
        ),
        event(
            5,
            "assistant/message",
            json!({"message": {"id": "empty-array", "role": "assistant", "content": []}}),
        ),
        event(6, "turn/start", json!({"turn": 1})),
        event(
            7,
            "user/message",
            json!({"id": "empty-user", "role": "user", "content": "   "}),
        ),
    ];

    let messages = derive_messages_from(&events);

    assert_eq!(
        messages
            .iter()
            .map(|message| message.role.as_str())
            .collect::<Vec<_>>(),
        vec!["system", "developer", "user", "assistant", "user"],
        "message-producing roles fold; empty non-user content is skipped and empty user content kept"
    );
    assert_eq!(messages[0].content, json!("sys prompt"));
    assert_eq!(messages[1].content, json!("dev note"));
    assert_eq!(messages[2].content, json!("hello"));
    assert_eq!(messages[3].content, json!("hi there"));
    assert_eq!(messages[4].content, json!("   "));
}

#[test]
fn turn_derives_the_user_message_from_its_own_log_matches_decaf_ts() {
    let dir = temp_dir("turn-derive");
    let mut log = SessionLog::new(Store::Memory, &dir).expect("memory store");
    let bus = EventBus::new();
    let mut prompts = PromptAssembler::new();
    prompts.sections.push(Section {
        name: "base".to_string(),
        order: 0,
        text: "You are the harness.".to_string(),
        interpolate: false,
    });

    let result = turn::run_turn(
        &mut log,
        &bus,
        &prompts,
        "turn-session",
        0,
        "hello turn",
    )
    .expect("run turn");
    assert_eq!(result.events, 7, "turn writes seven durable events");

    let messages = log.derive_messages("turn-session").expect("derive");
    let roles = messages
        .iter()
        .map(|message| message.role.as_str())
        .collect::<Vec<_>>();
    // decaf-ts writes user/message with the message object as the payload, so the
    // fold must recover user -> system -> assistant from a real turn
    // (AgentLoopService appends user/message before system/message).
    assert_eq!(
        roles,
        vec!["user", "system", "assistant"],
        "the persisted turn log must derive the user message (decaf-ts writes user/message payload directly, not under payload.message)"
    );
}

// ---------------------------------------------------------------------------
// Event bus: the five dispatch modes.
// ---------------------------------------------------------------------------

fn recording_handler(
    calls: Arc<Mutex<Vec<String>>>,
    name: &'static str,
    result: Value,
) -> Handler {
    Arc::new(move |_payload: &Value| {
        calls.lock().unwrap().push(name.to_string());
        Some(result.clone())
    })
}

#[test]
fn emit_runs_every_handler_and_returns_the_original_payload() {
    let mut bus = EventBus::new();
    let calls = Arc::new(Mutex::new(Vec::new()));
    bus.register(
        "emit/event",
        DispatchMode::Emit,
        recording_handler(calls.clone(), "first", json!({"replaced": true})),
    );
    bus.register(
        "emit/event",
        DispatchMode::Emit,
        recording_handler(calls.clone(), "second", json!({"also": true})),
    );

    let payload = json!({"value": 1});
    let result = bus.dispatch("emit/event", payload.clone());

    assert_eq!(calls.lock().unwrap().len(), 2);
    assert_eq!(result, payload, "emit ignores handler return values");
    assert_eq!(bus.handler_count("emit/event"), 2);
}

#[test]
fn parallel_runs_every_handler_and_returns_the_original_payload() {
    let mut bus = EventBus::new();
    let calls = Arc::new(Mutex::new(Vec::new()));
    bus.register(
        "parallel/event",
        DispatchMode::Parallel,
        recording_handler(calls.clone(), "first", json!({"first": true})),
    );
    bus.register(
        "parallel/event",
        DispatchMode::Parallel,
        recording_handler(calls.clone(), "second", json!({"second": true})),
    );

    let payload = json!({"value": 1});
    let result = bus.dispatch("parallel/event", payload.clone());

    assert_eq!(calls.lock().unwrap().len(), 2);
    assert_eq!(
        result, payload,
        "parallel observes the payload and ignores handler return values"
    );
}

#[test]
fn serial_runs_handlers_in_order_and_folds_rewrites() {
    let mut bus = EventBus::new();
    let order = Arc::new(Mutex::new(Vec::new()));

    let first_order = order.clone();
    bus.register(
        "serial/event",
        DispatchMode::Serial,
        Arc::new(move |payload: &Value| {
            first_order.lock().unwrap().push("first".to_string());
            let mut next = payload.clone();
            if let Some(map) = next.as_object_mut() {
                map.insert("count".to_string(), json!(2));
            }
            Some(next)
        }),
    );
    let second_order = order.clone();
    bus.register(
        "serial/event",
        DispatchMode::Serial,
        Arc::new(move |_payload: &Value| {
            second_order.lock().unwrap().push("second".to_string());
            None
        }),
    );
    let third_order = order.clone();
    bus.register(
        "serial/event",
        DispatchMode::Serial,
        Arc::new(move |payload: &Value| {
            third_order.lock().unwrap().push("third".to_string());
            let count = payload
                .get("count")
                .and_then(Value::as_i64)
                .unwrap_or_default();
            Some(json!({"count": count * 10}))
        }),
    );

    let result = bus.dispatch("serial/event", json!({"count": 1}));

    assert_eq!(
        *order.lock().unwrap(),
        vec!["first".to_string(), "second".to_string(), "third".to_string()]
    );
    assert_eq!(result, json!({"count": 20}));
}

#[test]
fn bail_returns_the_first_decision_and_skips_later_handlers() {
    let mut bus = EventBus::new();
    let calls = Arc::new(Mutex::new(Vec::new()));

    let first_calls = calls.clone();
    bus.register(
        "bail/event",
        DispatchMode::Bail,
        Arc::new(move |payload: &Value| {
            first_calls.lock().unwrap().push("first".to_string());
            Some(payload.clone())
        }),
    );
    let second_calls = calls.clone();
    bus.register(
        "bail/event",
        DispatchMode::Bail,
        Arc::new(move |_payload: &Value| {
            second_calls.lock().unwrap().push("second".to_string());
            Some(json!({"decided": true}))
        }),
    );
    let third_calls = calls.clone();
    bus.register(
        "bail/event",
        DispatchMode::Bail,
        Arc::new(move |_payload: &Value| {
            third_calls.lock().unwrap().push("third".to_string());
            Some(json!({"tooLate": true}))
        }),
    );

    let result = bus.dispatch("bail/event", json!({"value": 1}));

    assert_eq!(
        *calls.lock().unwrap(),
        vec!["first".to_string(), "second".to_string()]
    );
    assert_eq!(result, json!({"decided": true}));
}

#[test]
fn bail_returns_the_original_payload_when_no_handler_decides() {
    let mut bus = EventBus::new();
    let calls = Arc::new(Mutex::new(Vec::new()));
    let first_calls = calls.clone();
    bus.register(
        "bail/none",
        DispatchMode::Bail,
        Arc::new(move |payload: &Value| {
            first_calls.lock().unwrap().push("first".to_string());
            Some(payload.clone())
        }),
    );
    let second_calls = calls.clone();
    bus.register(
        "bail/none",
        DispatchMode::Bail,
        Arc::new(move |_payload: &Value| {
            second_calls.lock().unwrap().push("second".to_string());
            None
        }),
    );

    let payload = json!({"value": 1});
    let result = bus.dispatch("bail/none", payload.clone());

    assert_eq!(calls.lock().unwrap().len(), 2);
    assert_eq!(result, payload);
}

#[test]
fn dispatch_of_an_unbound_event_returns_the_payload_unchanged() {
    let bus = EventBus::new();
    let payload = json!({"value": 1});
    assert_eq!(bus.dispatch("unbound/event", payload.clone()), payload);
}

#[test]
fn waterfall_short_circuits_when_a_handler_omits_next_matches_decaf_ts() {
    // decaf-ts `waterfall` is around-middleware: a handler that does not call
    // next() ends the chain. The Rust Handler signature has no `next`, so this
    // test encodes the documented decaf-ts behaviour and exposes the gap.
    let mut bus = EventBus::new();
    let calls = Arc::new(Mutex::new(Vec::new()));

    let first_calls = calls.clone();
    bus.register(
        "waterfall/short",
        DispatchMode::Waterfall,
        Arc::new(move |payload: &Value| {
            first_calls.lock().unwrap().push("first".to_string());
            let mut next = payload.clone();
            if let Some(map) = next.as_object_mut() {
                map.insert("stopped".to_string(), json!(true));
            }
            Some(next)
        }),
    );
    let second_calls = calls.clone();
    bus.register(
        "waterfall/short",
        DispatchMode::Waterfall,
        Arc::new(move |_payload: &Value| {
            second_calls.lock().unwrap().push("second".to_string());
            Some(json!({"second": true}))
        }),
    );

    let result = bus.dispatch("waterfall/short", json!({"value": 1}));

    assert_eq!(
        *calls.lock().unwrap(),
        vec!["first".to_string()],
        "decaf-ts stops a waterfall chain after a handler omits next(); Rust runs every handler like serial"
    );
    assert_eq!(result, json!({"value": 1, "stopped": true}));
}

// ---------------------------------------------------------------------------
// Prompt assembly: ordering, interpolation, tool filtering and order.
// ---------------------------------------------------------------------------

fn section(name: &str, order: i64, text: &str, interpolate: bool) -> Section {
    Section {
        name: name.to_string(),
        order,
        text: text.to_string(),
        interpolate,
    }
}

fn context(name: &str, order: i64, text: &str, interpolate: bool) -> ContextBlock {
    ContextBlock {
        name: name.to_string(),
        order,
        text: text.to_string(),
        interpolate,
    }
}

fn tool(name: &str) -> ToolSchema {
    ToolSchema {
        name: name.to_string(),
        description: format!("tool {name}"),
        parameters: json!({"type": "object"}),
    }
}

fn tool_names(assembly: &prompt::PromptAssembly) -> Vec<String> {
    assembly
        .tools
        .iter()
        .map(|schema| {
            schema["function"]["name"]
                .as_str()
                .expect("tool name")
                .to_string()
        })
        .collect()
}

#[test]
fn sections_and_contexts_render_in_order_then_name() {
    let mut assembler = PromptAssembler::new();
    assembler
        .sections
        .push(section("beta", 10, "Beta", false));
    assembler
        .sections
        .push(section("alpha", 10, "Alpha", false));
    assembler
        .sections
        .push(section("early", -500, "Early", false));
    assembler
        .contexts
        .push(context("ctx-b", 2, "Context B", false));
    assembler
        .contexts
        .push(context("ctx-a", 2, "Context A", false));
    assembler
        .contexts
        .push(context("ctx-early", 1, "Context Early", false));

    let assembly = assembler.assemble(None);

    assert_eq!(
        assembly.system,
        "Early\n\nAlpha\n\nBeta\n\n## ctx-early\nContext Early\n\n## ctx-a\nContext A\n\n## ctx-b\nContext B"
    );
}

#[test]
fn interpolation_replaces_known_variables_and_respects_the_flag() {
    let mut assembler = PromptAssembler::new();
    assembler
        .sections
        .push(section("hello", 0, "Hello {{name}}", true));
    assembler
        .sections
        .push(section("keep", 1, "Keep {{name}}", false));
    assembler
        .sections
        .push(section("unknown", 2, "Unknown {{missing}}", true));
    assembler
        .variables
        .insert("name".to_string(), "Ada".to_string());

    let assembly = assembler.assemble(None);

    assert_eq!(
        assembly.system,
        "Hello Ada\n\nKeep {{name}}\n\nUnknown {{missing}}"
    );
}

#[test]
fn sample_assembler_keeps_double_brace_placeholders_matches_decaf_ts() {
    // `sample_assembler` is the fixture both benchmark runners use. It must keep
    // the `{{variable}}` tokens so assembly actually exercises interpolation;
    // `format!` collapses `{{` to a single brace unless escaped deliberately.
    let assembler = prompt::sample_assembler(1, 1, 1, 1);
    assert_eq!(
        assembler.sections[0].text,
        "Section 0. You are the harness system prompt. Workspace {{workspace}}; locale {{locale}}."
    );

    let assembly = assembler.assemble(None);
    assert!(
        assembly
            .system
            .contains("Workspace /workspace; locale en."),
        "sample workload must interpolate workspace/locale; got {:?}",
        assembly.system
    );
}

#[test]
fn tool_names_filter_and_admission_both_apply() {
    let mut assembler = PromptAssembler::new();
    for index in 0..4 {
        assembler.tools.push(tool(&format!("tool_{index}")));
    }
    assembler.admitted = Some(vec![
        "tool_0".to_string(),
        "tool_1".to_string(),
        "tool_2".to_string(),
    ]);
    let requested = vec![
        "tool_0".to_string(),
        "tool_2".to_string(),
        "tool_3".to_string(),
    ];

    let assembly = assembler.assemble(Some(&requested));

    // tool_3 is admitted by neither list; the remainder keeps the default
    // alphabetical order.
    assert_eq!(tool_names(&assembly), vec!["tool_0", "tool_2"]);
}

#[test]
fn tool_order_puts_named_tools_first_and_unlisted_tools_after() {
    let mut assembler = PromptAssembler::new();
    for index in 0..4 {
        assembler.tools.push(tool(&format!("tool_{index}")));
    }
    assembler.tool_order = vec!["tool_2".to_string(), "tool_0".to_string()];

    let assembly = assembler.assemble(None);

    assert_eq!(
        tool_names(&assembly),
        vec!["tool_2", "tool_0", "tool_1", "tool_3"]
    );
}

#[test]
fn tool_order_honours_the_unlisted_tools_rest_marker_matches_decaf_ts() {
    // decaf-ts inserts every unnamed tool at the `<unlisted-tools>` marker;
    // tools listed after the marker render after the rest.
    let mut assembler = PromptAssembler::new();
    for index in 0..4 {
        assembler.tools.push(tool(&format!("tool_{index}")));
    }
    assembler.tool_order = vec![
        "tool_0".to_string(),
        "<unlisted-tools>".to_string(),
        "tool_2".to_string(),
    ];

    let assembly = assembler.assemble(None);

    assert_eq!(
        tool_names(&assembly),
        vec!["tool_0", "tool_1", "tool_3", "tool_2"]
    );
}
