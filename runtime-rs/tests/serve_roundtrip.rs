//! JSON-RPC-over-stdio round-trip test for the `serve` mode.
//!
//! Drives the real release/debug binary Cargo builds for this integration test
//! (`CARGO_BIN_EXE_harness-runtime-rs`) and speaks the Python SDK subset:
//! `initialize` -> `session/prompt` -> `shutdown`.

use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::Value;

struct ServeOutput {
    stdout: String,
    stderr: String,
    code: Option<i32>,
}

fn run_serve(input: &str, extra_args: &[&str]) -> ServeOutput {
    let binary = env!("CARGO_BIN_EXE_harness-runtime-rs");
    let mut command = Command::new(binary);
    command.arg("serve");
    for arg in extra_args {
        command.arg(arg);
    }
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = command.spawn().expect("spawn harness-runtime-rs serve");
    child
        .stdin
        .as_mut()
        .expect("stdin")
        .write_all(input.as_bytes())
        .expect("write requests");
    drop(child.stdin.take());

    let output = child.wait_with_output().expect("wait for serve");
    ServeOutput {
        stdout: String::from_utf8(output.stdout).expect("utf8 stdout"),
        stderr: String::from_utf8(output.stderr).expect("utf8 stderr"),
        code: output.status.code(),
    }
}

fn parse_responses(stdout: &str) -> Vec<Value> {
    stdout
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| serde_json::from_str::<Value>(line).expect("valid JSON-RPC line"))
        .collect()
}

#[test]
fn serve_round_trip_initialize_prompt_shutdown() {
    let input = concat!(
        "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"sessionId\":\"serve-session\"}}\n",
        "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"session/prompt\",\"params\":{\"sessionId\":\"serve-session\",\"contentBlocks\":[{\"type\":\"text\",\"text\":\"hello serve\"}]}}\n",
        "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"shutdown\",\"params\":{}}\n"
    );

    let output = run_serve(input, &["--store", "memory"]);
    assert_eq!(
        output.code,
        Some(0),
        "serve exited non-zero; stderr:\n{}",
        output.stderr
    );

    let responses = parse_responses(&output.stdout);
    assert_eq!(responses.len(), 3, "one response per request");

    for (index, response) in responses.iter().enumerate() {
        assert_eq!(response["jsonrpc"].as_str(), Some("2.0"));
        assert_eq!(response["id"].as_i64(), Some(index as i64 + 1));
        assert!(
            response.get("error").is_none(),
            "unexpected JSON-RPC error: {response}"
        );
    }

    assert_eq!(
        responses[0]["result"]["sessionId"].as_str(),
        Some("serve-session"),
        "initialize must echo the session id"
    );

    let message_id = responses[1]["result"]["messageId"]
        .as_str()
        .expect("session/prompt must return a messageId");
    assert!(!message_id.is_empty(), "messageId must not be empty");
    assert!(
        message_id.contains("user"),
        "messageId should identify the user message, got {message_id:?}"
    );

    assert!(
        responses[2]["result"].is_object(),
        "shutdown must return an empty result object"
    );
}

#[test]
fn serve_rejects_an_unknown_method_with_jsonrpc_error() {
    let input = concat!(
        "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"does/not/exist\",\"params\":{}}\n",
        "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"shutdown\",\"params\":{}}\n"
    );

    let output = run_serve(input, &["--store", "memory"]);
    assert_eq!(output.code, Some(0), "stderr:\n{}", output.stderr);

    let responses = parse_responses(&output.stdout);
    assert_eq!(responses.len(), 2);
    assert_eq!(
        responses[0]["error"]["code"].as_i64(),
        Some(-32601),
        "unknown methods must return JSON-RPC -32601"
    );
}
