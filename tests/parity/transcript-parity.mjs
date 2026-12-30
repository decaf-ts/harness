#!/usr/bin/env node
/* global process */
/**
 * Phase-8 per-plugin transcript parity gate.
 *
 * For every first-party plugin the fixture names a vendored upstream session
 * snapshot
 * (`tests/parity/fixtures/upstream/deepseek/snapshots/web/<snapshot>/session.v4.jsonl`,
 * a tracked copy of the pinned upstream `<snapshot>/session.v4.jsonl`) that
 * exercises the plugin's surface. Vendoring keeps the gate hermetic in a clean
 * checkout; see `tests/parity/fixtures/upstream/deepseek/README.md`. The gate:
 *
 *   1. reads the upstream durable log and normalizes every message-producing
 *      event (`user/system/developer/assistant/message`, `tool/result`) into the
 *      message identity upstream uses (id from the message, else the tool call
 *      id, else the event sequence);
 *   2. replays the same events through the real decaf `SessionLogService`;
 *   3. folds both logs independently into a transcript (role + content, in
 *      order) and compares them.
 *
 * A drift in either the event contract or the decaf fold fails the plugin's
 * gate. Evidence is written to `workdocs/parity/evidence/<plugin>/transcript.json`.
 *
 * Usage:
 *   node tests/parity/transcript-parity.mjs [--negative-proof] [--plugin ID]
 *
 * Exit codes: 0 = parity, 2 = parity failures, 3 = harness error.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Adapter } from "@decaf-ts/core";
import {
  REPO_ROOT,
  createGate,
  evidenceDir,
  loadPlugins,
  mergeSummary,
  writeJson,
} from "./lib/evidence.mjs";

const MESSAGE_TYPES = {
  "user/message": { role: "user", field: null },
  "system/message": { role: "system", field: "message" },
  "developer/message": { role: "developer", field: "message" },
  "assistant/message": { role: "assistant", field: "message" },
  "tool/result": { role: "tool", field: "message" },
};

function parseArgs(raw) {
  const options = { negativeProof: false, plugin: undefined };
  for (let index = 0; index < raw.length; index += 1) {
    const token = raw[index];
    if (token === "--negative-proof") options.negativeProof = true;
    else if (token === "--plugin") {
      options.plugin = raw[index + 1];
      index += 1;
    } else throw new Error(`unknown option ${token}`);
  }
  return options;
}

function readSnapshot(file) {
  if (!existsSync(file)) throw new Error(`upstream snapshot not found: ${file}`);
  return readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const event = JSON.parse(line);
      return { ...event, seq: index };
    });
}

/** Normalize one upstream event into the decaf message identity contract. */
function normalizeEvent(event) {
  const definition = MESSAGE_TYPES[event.type];
  if (!definition) return null;
  const data = event.data ?? {};
  const candidate = definition.field === null ? data : data[definition.field];
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }
  const message = { ...candidate };
  if (typeof message.id !== "string" || message.id.length === 0) {
    message.id = message.toolCallId
      ? `tool:${message.toolCallId}`
      : `${event.type.replace("/", "-")}:${event.seq}`;
  }
  if (typeof message.role !== "string") message.role = definition.role;
  if (message.content === undefined) return null;
  const payload =
    definition.field === null
      ? message
      : { ...data, [definition.field]: message };
  return { type: event.type, message, payload };
}

function isEmptyContent(content) {
  if (content === undefined || content === null) return true;
  if (typeof content === "string") return content.trim().length === 0;
  return Array.isArray(content) && content.length === 0;
}

/**
 * The independent upstream fold: mirrors the documented upstream
 * `deriveMessages` projection (message events only; empty non-user messages
 * skipped) without calling decaf code, so it is a real reference for the decaf
 * result rather than a copy of it.
 */
function foldTranscript(normalized) {
  const transcript = [];
  for (const entry of normalized) {
    const { message, type } = entry;
    const role = message.role ?? MESSAGE_TYPES[type].role;
    if (role !== "user" && isEmptyContent(message.content)) continue;
    transcript.push({ role, content: message.content });
  }
  return transcript;
}

function normalizeTranscript(transcript) {
  return transcript.map((message) => ({
    role: message.role,
    content:
      typeof message.content === "string"
        ? message.content
        : JSON.parse(JSON.stringify(message.content)),
  }));
}

function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function diffTranscripts(expected, actual) {
  const failures = [];
  const limit = Math.max(expected.length, actual.length);
  for (let index = 0; index < limit; index += 1) {
    const left = expected[index];
    const right = actual[index];
    if (!left || !right) {
      failures.push({
        index,
        reason: !left ? "decaf produced an extra message" : "decaf dropped a message",
        expected: left ?? null,
        actual: right ?? null,
      });
      continue;
    }
    if (left.role !== right.role) {
      failures.push({ index, reason: "role differs", expected: left.role, actual: right.role });
    } else if (JSON.stringify(left.content) !== JSON.stringify(right.content)) {
      failures.push({
        index,
        reason: "content differs",
        expectedDigest: digest(left.content),
        actualDigest: digest(right.content),
      });
    }
  }
  return failures;
}

async function replay(normalized) {
  const { SessionLogService } = await import(
    "../../lib/esm/backend/core/session/SessionLogService.js"
  );
  const alias = `saa-2230-parity-${randomUUID()}`;
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias });
  const sessionId = "parity";
  try {
    await sessions.createSession({ sessionId, title: "phase-8 transcript parity" });
    for (const entry of normalized) {
      await sessions.append(sessionId, entry.type, entry.payload);
    }
    return await sessions.deriveMessages(sessionId);
  } finally {
    Adapter.unregister(alias);
  }
}

async function runPlugin(plugin, options, gate) {
  const source = join(REPO_ROOT, plugin.transcript.source);
  const events = readSnapshot(source);
  const normalized = events.map(normalizeEvent).filter(Boolean);
  const expected = normalizeTranscript(foldTranscript(normalized));
  const actual = normalizeTranscript(await replay(normalized));
  const failures = diffTranscripts(expected, actual);

  let negativeProof = null;
  if (options.negativeProof) {
    const mutated = expected.map((message, index) =>
      index === 0
        ? {
            role: message.role === "assistant" ? "user" : "assistant",
            content: `deliberately regressed:${digest(message.content).slice(0, 12)}`,
          }
        : message
    );
    const mutatedFailures = diffTranscripts(mutated, actual);
    negativeProof = {
      ok: mutatedFailures.length > 0,
      mutatedMessages: mutated.length,
      detected: mutatedFailures.length,
    };
    if (!negativeProof.ok) {
      failures.push({
        index: -1,
        reason: "negative proof was not detected: a mutated transcript still compared equal",
      });
    }
  }

  const ok = failures.length === 0;
  const evidence = {
    plugin: plugin.id,
    package: plugin.package,
    gate: "transcript-parity",
    generatedAt: new Date().toISOString(),
    source: relative(REPO_ROOT, source),
    exercises: plugin.transcript.exercises,
    ok,
    events: {
      total: events.length,
      messageProducing: normalized.length,
      types: normalized.map((entry) => entry.type),
    },
    transcript: {
      messages: expected.length,
      roles: expected.map((message) => message.role),
      digests: expected.map((message) => digest(message.content)),
    },
    failures,
    negativeProof,
  };
  writeJson(join(evidenceDir(plugin.id), "transcript.json"), evidence);
  return gate.add(plugin.id, ok, {
    messages: expected.length,
    failures: failures.length,
    negativeProof: negativeProof?.ok ?? null,
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const plugins = loadPlugins().filter(
    (plugin) => !options.plugin || plugin.id === options.plugin
  );
  const gate = createGate("transcript-parity");
  for (const plugin of plugins) {
    await runPlugin(plugin, options, gate);
  }
  const record = gate.finish();
  mergeSummary("transcript-parity", record);
  process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  process.exitCode = record.ok ? 0 : 2;
}

main().catch((error) => {
  process.stderr.write(`transcript parity harness error: ${error?.stack || error}\n`);
  process.exitCode = 3;
});
