/**
 * SAA-2201 parity test: Rust runtime core vs the decaf-ts `lib/esm` services.
 *
 * Same session-append/history workload on both runtimes:
 *
 *  1. Drive the real Rust binary in `serve` mode over JSON-RPC stdio
 *     (`initialize` -> two `session/prompt` turns -> `shutdown`) against a file
 *     store, then read the durable JSONL event log it wrote.
 *  2. Replay the same logical events through the compiled decaf-ts
 *     `SessionLogService` (`lib/esm`, RAM adapter), deriving the transcript with
 *     `deriveMessages`.
 *  3. Assert:
 *       - every event has the same `id`, `sessionId`, `seq`, `type`, and a
 *         numeric `ts` on both sides;
 *       - the decaf-ts fold (`deriveMessageFromEvent`) applied to the Rust log
 *         yields the same role/content transcript as `SessionLogService`.
 *
 * Usage:
 *   node bench/parity-session.mjs [--rust-bin PATH] [--build] [--keep]
 *
 * Exit codes: 0 = parity, 2 = parity failures found, 3 = harness error.
 * This script is intentionally standalone (not a Vitest test) so the existing
 * Node suites stay runnable on machines without a Rust toolchain; the Rust
 * core is not part of the Node build graph.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Adapter } from "@decaf-ts/core";
import { SessionLogService } from "../lib/esm/backend/core/session/SessionLogService.js";
import { deriveMessageFromEvent } from "../lib/esm/backend/core/session/models.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SESSION_ID = "parity-session";
const REQUEST_TIMEOUT_MS = 120_000;

function parseOptions(raw) {
  const options = { keep: false, build: false };
  for (let index = 0; index < raw.length; index += 1) {
    const token = raw[index];
    if (token === "--keep") {
      options.keep = true;
    } else if (token === "--build") {
      options.build = true;
    } else if (token === "--rust-bin") {
      options.rustBin = raw[index + 1];
      index += 1;
    } else {
      throw new Error(`unknown option ${token}`);
    }
  }
  return options;
}

function rustEnv() {
  const home = process.env.HOME || "";
  const env = { ...process.env };
  env.PATH = `${join(home, ".cargo", "bin")}:${env.PATH || ""}`;
  env.CC = env.CC || "clang-18";
  env.CXX = env.CXX || "clang++-18";
  env.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER =
    env.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER || "clang-18";
  return env;
}

function buildRust(options) {
  const result = spawnSync("cargo", ["build", "--release"], {
    cwd: join(ROOT, "runtime-rs"),
    env: rustEnv(),
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `cargo build --release failed:\n${result.stdout || ""}\n${result.stderr || ""}`
    );
  }
  options.rustBin = join(
    ROOT,
    "runtime-rs",
    "target",
    "release",
    "harness-runtime-rs"
  );
}

function ensureRustBinary(options) {
  const binary = options.rustBin
    ? resolve(options.rustBin)
    : join(ROOT, "runtime-rs", "target", "release", "harness-runtime-rs");
  if (existsSync(binary) && !options.build) return binary;
  buildRust(options);
  return resolve(options.rustBin);
}

function buildRequests() {
  return [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { sessionId: SESSION_ID },
    },
    {
      jsonrpc: "2.0",
      id: 2,
      method: "session/prompt",
      params: {
        sessionId: SESSION_ID,
        contentBlocks: [{ type: "text", text: "hello parity" }],
      },
    },
    {
      jsonrpc: "2.0",
      id: 3,
      method: "session/prompt",
      params: {
        sessionId: SESSION_ID,
        contentBlocks: [{ type: "text", text: "second parity turn" }],
      },
    },
    {
      jsonrpc: "2.0",
      id: 4,
      method: "shutdown",
      params: {},
    },
  ];
}

function driveRust(binary, dir) {
  const requests = buildRequests();
  const result = spawnSync(
    binary,
    ["serve", "--store", "file", "--dir", dir],
    {
      input: `${requests.map((request) => JSON.stringify(request)).join("\n")}\n`,
      encoding: "utf8",
      timeout: REQUEST_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Rust serve exited ${result.status}:\n${result.stdout || ""}\n${result.stderr || ""}`
    );
  }
  const responses = (result.stdout || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  if (responses.length !== requests.length) {
    throw new Error(
      `expected ${requests.length} JSON-RPC responses, got ${responses.length}`
    );
  }
  for (const [index, response] of responses.entries()) {
    if (response.jsonrpc !== "2.0" || response.id !== index + 1) {
      throw new Error(`invalid JSON-RPC envelope: ${JSON.stringify(response)}`);
    }
    if (response.error) {
      throw new Error(
        `Rust ${requests[index].method} failed: ${JSON.stringify(response.error)}`
      );
    }
  }
  return responses;
}

function readRustEvents(dir) {
  const path = join(dir, `${SESSION_ID}.jsonl`);
  if (!existsSync(path)) {
    throw new Error(`Rust file store did not write ${path}`);
  }
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function normalizeMessage(message) {
  return {
    role: message.role,
    content:
      typeof message.content === "string"
        ? message.content
        : JSON.stringify(message.content),
  };
}

function compareEventShapes(rustEvents, tsEvents, failures) {
  if (rustEvents.length !== tsEvents.length) {
    failures.push(
      `event count differs: rust=${rustEvents.length} ts=${tsEvents.length}`
    );
  }
  const limit = Math.min(rustEvents.length, tsEvents.length);
  for (let index = 0; index < limit; index += 1) {
    const rust = rustEvents[index];
    const ts = tsEvents[index];
    for (const field of ["id", "sessionId", "seq", "type"]) {
      if (rust[field] !== ts[field]) {
        failures.push(
          `event[${index}].${field} differs: rust=${JSON.stringify(
            rust[field]
          )} ts=${JSON.stringify(ts[field])}`
        );
      }
    }
    if (typeof rust.ts !== "number" || typeof ts.ts !== "number") {
      failures.push(
        `event[${index}] timestamp is not numeric on both sides: rust=${JSON.stringify(
          rust.ts
        )} ts=${JSON.stringify(ts.ts)}`
      );
    }
  }
}

function checkRustEventContract(rustEvents, failures) {
  const expectedTypes = [
    "turn/start",
    "step/start",
    "user/message",
    "system/message",
    "assistant/message",
    "step/end",
    "turn/end",
  ];
  rustEvents.forEach((event, index) => {
    if (event.id !== `${SESSION_ID}:${event.seq}`) {
      failures.push(
        `event[${index}] id ${JSON.stringify(event.id)} does not match session:seq`
      );
    }
    if (event.seq !== index) {
      failures.push(
        `event[${index}] seq ${event.seq} is not the expected monotonic ${index}`
      );
    }
    if (event.sessionId !== SESSION_ID) {
      failures.push(
        `event[${index}] sessionId ${JSON.stringify(event.sessionId)} != ${SESSION_ID}`
      );
    }
    const expectedType = expectedTypes[index % expectedTypes.length];
    if (event.type !== expectedType) {
      failures.push(
        `event[${index}] type ${JSON.stringify(event.type)} != ${expectedType}`
      );
    }
    if (event.type === "user/message") {
      const payload = event.payload || {};
      if (payload.role !== "user" || payload.content === undefined) {
        failures.push(
          `Rust user/message seq ${event.seq} payload is not the decaf-ts message shape ` +
            `(expected top-level role/content, got ${JSON.stringify(payload)})`
        );
      }
    }
  });
}

async function replayWithTs(rustEvents) {
  const alias = `saa2201-parity-${randomUUID()}`;
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias });
  try {
    await sessions.createSession({ sessionId: SESSION_ID, title: "parity" });
    for (const rustEvent of rustEvents) {
      // decaf-ts writes user/message with the message object itself as the
      // payload; the Rust log currently wraps it under `message`. Normalise to
      // the documented shape so the comparison is about the fold, not replay.
      const payload =
        rustEvent.type === "user/message" && rustEvent.payload?.message
          ? rustEvent.payload.message
          : rustEvent.payload;
      await sessions.append(SESSION_ID, rustEvent.type, payload);
    }
    const tsEvents = await sessions.history(SESSION_ID);
    const tsTranscript = await sessions.deriveMessages(SESSION_ID);
    return { tsEvents, tsTranscript };
  } finally {
    Adapter.unregister(alias);
  }
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const binary = ensureRustBinary(options);
  const dir = mkdtempSync(join(tmpdir(), "saa2201-parity-"));
  const failures = [];

  try {
    driveRust(binary, dir);
    const rustEvents = readRustEvents(dir);
    checkRustEventContract(rustEvents, failures);

    const { tsEvents, tsTranscript } = await replayWithTs(rustEvents);
    compareEventShapes(rustEvents, tsEvents, failures);

    const rustTranscript = rustEvents
      .map((event) => deriveMessageFromEvent(event))
      .filter(Boolean);

    const rustMessages = rustTranscript.map(normalizeMessage);
    const tsMessages = tsTranscript.map(normalizeMessage);
    if (JSON.stringify(rustMessages) !== JSON.stringify(tsMessages)) {
      failures.push(
        "derived transcript differs:\n" +
          `  rust (decaf-ts fold over Rust log): ${JSON.stringify(rustMessages)}\n` +
          `  ts   (SessionLogService.deriveMessages): ${JSON.stringify(tsMessages)}`
      );
    }

    const summary = {
      verdict: failures.length === 0 ? "PASS" : "FAIL",
      rustBin: binary,
      events: { rust: rustEvents.length, ts: tsEvents.length },
      transcript: {
        rustRoles: rustMessages.map((message) => message.role),
        tsRoles: tsMessages.map((message) => message.role),
      },
      failures,
    };
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    process.exitCode = failures.length === 0 ? 0 : 2;
  } finally {
    if (options.keep) {
      process.stdout.write(`kept Rust store at ${dir}\n`);
    } else {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  process.stderr.write(`parity harness error: ${error?.stack || error}\n`);
  process.exitCode = 3;
});
