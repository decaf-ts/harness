//! `harness-runtime-rs` entry point.
//!
//! Two modes:
//!
//! * `bench <workload>` — deterministic head-to-head workloads that mirror the
//!   decaf-ts TypeScript services. Prints one JSON `Stats` object per run.
//! * `serve` — a minimal JSON-RPC-over-stdio runtime implementing the subset of
//!   the Python SDK contract (`initialize`, `session/prompt`, `shutdown`) used
//!   to evaluate whether a Rust driver should replace the Python client.
//!
//! This is a scoped reference core, not the production harness. See
//! `RUST_RUNTIME.md` for the parity contract and adoption criteria.

mod bench;
mod eventbus;
mod model;
mod prompt;
mod session;
mod turn;

use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

use serde_json::{json, Value};

use crate::eventbus::{DispatchMode, EventBus};
use crate::prompt::sample_assembler;
use crate::session::{sample_payload, SessionLog, Store};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        eprintln!("usage: harness-runtime-rs <bench <workload>|serve> [options]");
        std::process::exit(2);
    }
    let result = match args[0].as_str() {
        "bench" => run_bench(&args[1..]),
        "serve" => run_serve(&args[1..]),
        other => {
            eprintln!("unknown command {other:?}");
            std::process::exit(2);
        }
    };
    if let Err(error) = result {
        eprintln!("error: {error}");
        std::process::exit(1);
    }
}

struct Options {
    values: HashMap<String, String>,
}

impl Options {
    fn parse(raw: &[String]) -> Self {
        let mut values = HashMap::new();
        let mut index = 0;
        while index < raw.len() {
            let token = &raw[index];
            if token.starts_with("--") {
                let key = token.trim_start_matches("--").to_string();
                if index + 1 < raw.len() && !raw[index + 1].starts_with("--") {
                    values.insert(key, raw[index + 1].clone());
                    index += 2;
                } else {
                    values.insert(key, "true".to_string());
                    index += 1;
                }
            } else {
                index += 1;
            }
        }
        Self { values }
    }

    fn u64(&self, key: &str, default: u64) -> u64 {
        self.values
            .get(key)
            .and_then(|value| value.parse().ok())
            .unwrap_or(default)
    }

    fn str(&self, key: &str, default: &str) -> String {
        self.values
            .get(key)
            .cloned()
            .unwrap_or_else(|| default.to_string())
    }

    fn store(&self) -> Store {
        match self.str("store", "memory").as_str() {
            "file" | "fs" => Store::File,
            _ => Store::Memory,
        }
    }

    fn dir(&self) -> PathBuf {
        PathBuf::from(self.str("dir", "runtime-rs/bench-data"))
    }
}

fn run_bench(raw: &[String]) -> Result<(), String> {
    let workload = raw.first().ok_or("bench requires a workload name")?;
    let options = Options::parse(&raw[1..]);
    let iterations = options.u64("iters", 200);
    let warmup = options.u64("warmup", 20);
    let store = options.store();
    let dir = options.dir();

    match workload.as_str() {
        "append" => bench_append(&options, iterations, warmup, store, dir),
        "history" => bench_history(&options, iterations, warmup, store, dir),
        "eventbus" => bench_eventbus(&options, iterations, warmup),
        "prompt" => bench_prompt(&options, iterations, warmup),
        "turn" => bench_turn(&options, iterations, warmup, store, dir),
        other => Err(format!("unknown workload {other:?}")),
    }
}

fn emit(stats: &bench::Stats) -> Result<(), String> {
    let line = serde_json::to_string(stats).map_err(|error| error.to_string())?;
    println!("{line}");
    Ok(())
}

fn bench_append(
    options: &Options,
    iterations: u64,
    warmup: u64,
    store: Store,
    dir: PathBuf,
) -> Result<(), String> {
    let batch = options.u64("batch", 1);
    let mut log = SessionLog::new(store, dir).map_err(|error| error.to_string())?;
    let session_id = "bench-append";
    let (samples, _) = bench::measure(warmup, iterations, |index| {
        for offset in 0..batch {
            log.append(session_id, "assistant/message", sample_payload(index + offset))
                .map_err(|error| error.to_string())?;
        }
        Ok::<(), String>(())
    })?;
    let stats = bench::summarize(
        "session-append",
        iterations,
        warmup,
        samples,
        bench::peak_rss_kb(),
        json!({ "store": format!("{store:?}").to_lowercase(), "batch": batch }),
    );
    emit(&stats)
}

fn bench_history(
    options: &Options,
    iterations: u64,
    warmup: u64,
    store: Store,
    dir: PathBuf,
) -> Result<(), String> {
    let events = options.u64("events", 1000);
    let mut log = SessionLog::new(store, dir).map_err(|error| error.to_string())?;
    let session_id = "bench-history";
    for index in 0..events {
        log.append(session_id, "assistant/message", sample_payload(index))
            .map_err(|error| error.to_string())?;
    }
    let (samples, _) = bench::measure(warmup, iterations, |_| {
        let _ = log
            .derive_messages(session_id)
            .map_err(|error| error.to_string())?;
        Ok::<(), String>(())
    })?;
    let stats = bench::summarize(
        "session-history+derive",
        iterations,
        warmup,
        samples,
        bench::peak_rss_kb(),
        json!({ "store": format!("{store:?}").to_lowercase(), "events": events }),
    );
    emit(&stats)
}

fn bench_eventbus(options: &Options, iterations: u64, warmup: u64) -> Result<(), String> {
    let handlers = options.u64("handlers", 8) as usize;
    let mode = DispatchMode::parse(&options.str("mode", "serial")).ok_or("unknown mode")?;
    let payload_keys = options.u64("keys", 8) as usize;
    let mut bus = EventBus::new();
    for index in 0..handlers {
        let key = format!("k{index}");
        bus.register(
            "agent/request",
            mode,
            std::sync::Arc::new(move |payload: &Value| {
                let mut next = payload.clone();
                if let Some(map) = next.as_object_mut() {
                    map.insert(key.clone(), json!(index));
                }
                Some(next)
            }),
        );
    }
    let payload: Value = {
        let mut map = serde_json::Map::new();
        for index in 0..payload_keys {
            map.insert(format!("field{index}"), json!(format!("value-{index}")));
        }
        map.insert("model".to_string(), json!("mock-model"));
        Value::Object(map)
    };
    let (samples, _) = bench::measure(warmup, iterations, |_| {
        let _ = bus.dispatch("agent/request", payload.clone());
        Ok::<(), String>(())
    })?;
    let stats = bench::summarize(
        "eventbus-dispatch",
        iterations,
        warmup,
        samples,
        bench::peak_rss_kb(),
        json!({ "handlers": handlers, "mode": options.str("mode", "serial"), "payloadKeys": payload_keys }),
    );
    emit(&stats)
}

fn bench_prompt(options: &Options, iterations: u64, warmup: u64) -> Result<(), String> {
    let sections = options.u64("sections", 6) as usize;
    let contexts = options.u64("contexts", 4) as usize;
    let variables = options.u64("variables", 8) as usize;
    let tools = options.u64("tools", 24) as usize;
    let tool_names = options.u64("tool-names", 0) as usize;
    let assembler = sample_assembler(sections, contexts, variables, tools);
    let requested: Option<Vec<String>> = if tool_names == 0 {
        None
    } else {
        Some(
            (0..tool_names)
                .map(|index| format!("tool_{index}"))
                .collect(),
        )
    };
    let (samples, _) = bench::measure(warmup, iterations, |_| {
        let _ = assembler.assemble(requested.as_deref());
        Ok::<(), String>(())
    })?;
    let stats = bench::summarize(
        "prompt-assemble",
        iterations,
        warmup,
        samples,
        bench::peak_rss_kb(),
        json!({ "sections": sections, "contexts": contexts, "variables": variables, "tools": tools, "requestedTools": tool_names }),
    );
    emit(&stats)
}

fn bench_turn(
    options: &Options,
    iterations: u64,
    warmup: u64,
    store: Store,
    dir: PathBuf,
) -> Result<(), String> {
    let sections = options.u64("sections", 6) as usize;
    let tools = options.u64("tools", 24) as usize;
    let mut log = SessionLog::new(store, dir).map_err(|error| error.to_string())?;
    let bus = EventBus::new();
    let assembler = sample_assembler(sections, 4, 8, tools);
    let counter = std::cell::Cell::new(0u64);
    let (samples, _) = bench::measure(warmup, iterations, |_| {
        let index = counter.get();
        counter.set(index + 1);
        let session_id = format!("turn-session-{index}");
        turn::run_turn(
            &mut log,
            &bus,
            &assembler,
            &session_id,
            index,
            "benchmark user input",
        )
        .map_err(|error| error.to_string())?;
        Ok::<(), String>(())
    })?;
    let stats = bench::summarize(
        "agent-turn (mock LLM)",
        iterations,
        warmup,
        samples,
        bench::peak_rss_kb(),
        json!({ "store": format!("{store:?}").to_lowercase(), "sections": sections, "tools": tools, "sessionPerTurn": true }),
    );
    emit(&stats)
}

fn run_serve(raw: &[String]) -> Result<(), String> {
    let options = Options::parse(raw);
    let store = options.store();
    let dir = options.dir();
    let mut log = SessionLog::new(store, dir).map_err(|error| error.to_string())?;
    let bus = EventBus::new();
    let assembler = sample_assembler(6, 4, 8, 24);
    let mut counter: u64 = 0;
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines() {
        let line = line.map_err(|error| error.to_string())?;
        if line.trim().is_empty() {
            continue;
        }
        let request: Value = match serde_json::from_str(&line) {
            Ok(value) => value,
            Err(error) => {
                let response = json!({ "jsonrpc": "2.0", "id": Value::Null, "error": { "code": -32700, "message": error.to_string() } });
                writeln!(stdout, "{response}").map_err(|error| error.to_string())?;
                stdout.flush().ok();
                continue;
            }
        };
        let id = request.get("id").cloned().unwrap_or(Value::Null);
        let method = request.get("method").and_then(|m| m.as_str()).unwrap_or("");
        let params = request.get("params").cloned().unwrap_or_else(|| json!({}));
        let response = match method {
            "initialize" => json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": { "sessionId": params.get("sessionId").cloned().unwrap_or(Value::Null), "capabilities": { "runtime": "rust-reference" } }
            }),
            "session/prompt" => {
                let session_id = params
                    .get("sessionId")
                    .and_then(|value| value.as_str())
                    .unwrap_or("stdio-session")
                    .to_string();
                let text = params
                    .get("contentBlocks")
                    .and_then(|value| value.as_array())
                    .and_then(|blocks| blocks.first())
                    .and_then(|block| block.get("text"))
                    .and_then(|value| value.as_str())
                    .unwrap_or("")
                    .to_string();
                counter += 1;
                match turn::run_turn(&mut log, &bus, &assembler, &session_id, counter, &text) {
                    Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": { "messageId": format!("{}:user", result.turn_id) } }),
                    Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32603, "message": error.to_string() } }),
                }
            }
            "shutdown" => {
                let response = json!({ "jsonrpc": "2.0", "id": id, "result": {} });
                writeln!(stdout, "{response}").map_err(|error| error.to_string())?;
                stdout.flush().ok();
                return Ok(());
            }
            other => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("unknown method {other:?}") } }),
        };
        writeln!(stdout, "{response}").map_err(|error| error.to_string())?;
        stdout.flush().ok();
    }
    Ok(())
}
