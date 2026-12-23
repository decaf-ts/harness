/**
 * TypeScript/decaf-ts side of the SAA-2199 head-to-head benchmark.
 *
 * Imports the compiled decaf-ts harness modules (`lib/esm`) so decorator
 * metadata is applied exactly as the shipped runtime applies it. Runs the same
 * workloads and parameters as the Rust reference core in `runtime-rs/` and
 * prints one JSON `Stats` line per run.
 *
 * Usage: node bench/ts-bench.mjs <workload> [--iters N] [--warmup W] ...
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../lib/esm/backend/core/events/EventBus.js";
import { SessionLogService } from "../lib/esm/backend/core/session/SessionLogService.js";
import { SystemPromptService, TOOL_ORDER_REST } from "../lib/esm/backend/core/prompt/SystemPromptService.js";
import { AgentLoopService } from "../lib/esm/backend/core/agent/AgentLoopService.js";
import { ToolRegistry } from "../lib/esm/backend/core/tools/ToolRegistry.js";
import { LlmSelector } from "../lib/esm/backend/core/llm/LlmSelector.js";
import { MockLlmService } from "../lib/esm/backend/core/llm/MockLlmService.js";

function parseOptions(raw) {
  const options = {};
  for (let index = 0; index < raw.length; index += 1) {
    const token = raw[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = raw[index + 1];
    if (next && !next.startsWith("--")) {
      options[key] = next;
      index += 1;
    } else {
      options[key] = true;
    }
  }
  return options;
}

function num(options, key, fallback) {
  const value = options[key];
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function text(options, key, fallback) {
  const value = options[key];
  return typeof value === "string" ? value : fallback;
}

function samplePayload(index) {
  return {
    message: {
      id: `msg-${index}`,
      role: "assistant",
      content: `assistant reply number ${index} with a short body`,
    },
    usage: { promptTokens: 32, completionTokens: 16, totalTokens: 48 },
    finishReason: "stop",
  };
}

function percentile(sorted, pct) {
  if (sorted.length === 0) return 0;
  const rank = Math.round((pct / 100) * (sorted.length - 1));
  return sorted[rank];
}

function summarize(workload, iterations, warmup, samples, config) {
  const sorted = [...samples].sort((a, b) => a - b);
  const totalMs = samples.reduce((sum, value) => sum + value, 0);
  const totalSec = totalMs / 1000;
  return {
    workload,
    runtime: "typescript",
    iterations,
    warmup,
    operations: iterations,
    total_ms: Math.round(totalMs * 1000) / 1000,
    ops_per_sec: totalSec > 0 ? Math.round((iterations / totalSec) * 1000) / 1000 : 0,
    mean_ms: samples.length ? totalMs / samples.length : 0,
    p50_ms: percentile(sorted, 50),
    p95_ms: percentile(sorted, 95),
    p99_ms: percentile(sorted, 99),
    min_ms: sorted[0] ?? 0,
    max_ms: sorted[sorted.length - 1] ?? 0,
    rss_kb: Math.round(process.memoryUsage().rss / 1024),
    config,
  };
}

async function measure(warmup, iterations, op) {
  for (let index = 0; index < warmup; index += 1) {
    await op(index);
  }
  const samples = [];
  for (let index = 0; index < iterations; index += 1) {
    const start = performance.now();
    await op(index);
    samples.push(performance.now() - start);
  }
  return samples;
}

function emit(stats) {
  process.stdout.write(JSON.stringify(stats) + "\n");
}

async function makeSessions(options) {
  const adapter = text(options, "adapter", "ram");
  const alias = `saa2199-bench-${adapter}-${randomUUID()}`;
  const sessions = new SessionLogService();
  if (adapter === "fs" || adapter === "file") {
    const root = text(options, "dir", mkdtempSync(join(tmpdir(), "saa2199-bench-")));
    await sessions.initialize({ adapter: "fs", root, alias });
  } else {
    await sessions.initialize({ adapter: "ram", alias });
  }
  return sessions;
}

async function benchAppend(options, iterations, warmup) {
  const sessions = await makeSessions(options);
  const session = await sessions.createSession({ title: "append" });
  const batch = num(options, "batch", 1);
  const samples = await measure(warmup, iterations, async (index) => {
    for (let offset = 0; offset < batch; offset += 1) {
      await sessions.append(session.sessionId, "assistant/message", samplePayload(index + offset));
    }
  });
  emit(
    summarize("session-append", iterations, warmup, samples, {
      store: text(options, "adapter", "ram"),
      batch,
    })
  );
  Adapter.unregister(sessions.adapterAlias);
}

async function benchHistory(options, iterations, warmup) {
  const sessions = await makeSessions(options);
  const eventCount = num(options, "events", 1000);
  const session = await sessions.createSession({ title: "history" });
  for (let index = 0; index < eventCount; index += 1) {
    await sessions.append(session.sessionId, "assistant/message", samplePayload(index));
  }
  const samples = await measure(warmup, iterations, async () => {
    await sessions.deriveMessages(session.sessionId);
  });
  emit(
    summarize("session-history+derive", iterations, warmup, samples, {
      store: text(options, "adapter", "ram"),
      events: eventCount,
    })
  );
  Adapter.unregister(sessions.adapterAlias);
}

async function benchEventbus(options, iterations, warmup) {
  const bus = new EventBus();
  bus.clear();
  const handlers = num(options, "handlers", 8);
  const mode = text(options, "mode", "serial");
  const payloadKeys = num(options, "keys", 8);
  for (let index = 0; index < handlers; index += 1) {
    const key = `k${index}`;
    bus.register("agent/request", mode, (payload) => ({ ...payload, [key]: index }));
  }
  const payload = { model: "mock-model" };
  for (let index = 0; index < payloadKeys; index += 1) {
    payload[`field${index}`] = `value-${index}`;
  }
  const samples = await measure(warmup, iterations, async () => {
    await bus.dispatch("agent/request", payload);
  });
  emit(summarize("eventbus-dispatch", iterations, warmup, samples, { handlers, mode, payloadKeys }));
  bus.clear();
}

async function benchPrompt(options, iterations, warmup) {
  const prompts = new SystemPromptService();
  const sections = num(options, "sections", 6);
  const contexts = num(options, "contexts", 4);
  const variables = num(options, "variables", 8);
  const tools = num(options, "tools", 24);
  const requestedTools = num(options, "tool-names", 0);
  for (let index = 0; index < sections; index += 1) {
    prompts.section({
      name: `section-${index}`,
      order: index,
      text: `Section ${index}. You are the harness system prompt. Workspace {{workspace}}; locale {{locale}}.`,
      interpolate: true,
    });
  }
  for (let index = 0; index < contexts; index += 1) {
    prompts.addContext({
      name: `context-${index}`,
      order: index,
      text: `Context ${index} references {{workspace}} and stays deterministic.`,
      interpolate: true,
    });
  }
  for (let index = 0; index < variables; index += 1) {
    prompts.variable(`var${index}`, () => `value-${index}`);
  }
  prompts.variable("workspace", () => "/workspace");
  prompts.variable("locale", () => "en");
  const schemas = [];
  for (let index = 0; index < tools; index += 1) {
    schemas.push({
      name: `tool_${index}`,
      description: `Benchmark tool ${index}`,
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "query text" },
          limit: { type: "integer", minimum: 1 },
        },
        required: ["query"],
      },
    });
  }
  prompts.tools(() => ({ schemas }));
  prompts.setToolOrder([...schemas.map((schema) => schema.name)].reverse().concat(TOOL_ORDER_REST));
  const toolNames =
    requestedTools === 0
      ? undefined
      : Array.from({ length: requestedTools }, (_, index) => `tool_${index}`);
  const samples = await measure(warmup, iterations, async () => {
    await prompts.assemble({ toolNames });
  });
  emit(
    summarize("prompt-assemble", iterations, warmup, samples, {
      sections,
      contexts,
      variables,
      tools,
      requestedTools,
    })
  );
}

async function benchTurn(options, iterations, warmup) {
  const sessions = await makeSessions(options);
  const prompts = new SystemPromptService();
  prompts.section({ name: "base", order: 0, text: "You are the harness." });
  const tools = new ToolRegistry();
  tools.configure({ guardMode: "auto", workspaceRoot: process.cwd(), maxConcurrent: 1 });
  new LlmSelector();
  const mock = new MockLlmService();
  await mock.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model", responses: [] });
  const loop = new AgentLoopService();
  loop.configure({ maxSteps: 1 });
  const bus = new EventBus();
  bus.clear();
  const samples = await measure(warmup, iterations, async () => {
    const session = await sessions.createSession({
      sessionId: `turn-session-${randomUUID()}`,
      title: "turn",
      model: "mock-model",
    });
    await loop.runTurn(session.sessionId, "benchmark user input", { maxSteps: 1, llm: mock, model: "mock-model" });
  });
  emit(
    summarize("agent-turn (mock LLM)", iterations, warmup, samples, {
      store: text(options, "adapter", "ram"),
      sections: 1,
      tools: 0,
      sessionPerTurn: true,
    })
  );
  bus.clear();
  Adapter.unregister(sessions.adapterAlias);
}

async function main() {
  const raw = process.argv.slice(2);
  const workload = raw[0];
  const options = parseOptions(raw.slice(1));
  const iterations = num(options, "iters", 200);
  const warmup = num(options, "warmup", 20);
  switch (workload) {
    case "append":
      await benchAppend(options, iterations, warmup);
      break;
    case "history":
      await benchHistory(options, iterations, warmup);
      break;
    case "eventbus":
      await benchEventbus(options, iterations, warmup);
      break;
    case "prompt":
      await benchPrompt(options, iterations, warmup);
      break;
    case "turn":
      await benchTurn(options, iterations, warmup);
      break;
    default:
      throw new Error(`unknown workload ${workload}`);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
