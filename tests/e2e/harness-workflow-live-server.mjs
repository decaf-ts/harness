#!/usr/bin/env node
/* global process */
// Boots the REAL harness server for the SAA-3631 workflow live-run e2e.
//
// Nothing is fixtured: the Nest workflow controller, the WorkflowService
// executor, the persisted run-event log, and the `/workflows/runs/:runId/stream`
// SSE bridge are production code. Persistence is RAM so each run starts clean.
//
// The product's offline mock LLM provider (a first-class provider, not a test
// double) is the only seam this script touches: it prefixes the mock client's
// `stream` so a workflow block whose prompt carries a marker can hold the run
// in-flight (`__DELAY_<ms>__`) or fail deterministically (`__FAIL__`). That is
// what lets the UI spec observe `running`, click Cancel mid-run, and reach
// `failed` without depending on network timing.
//
// Env is applied before the server module is imported because the decaf
// environment is accumulated at import time.
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_WORKFLOW_PORT ?? 3093);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4313);

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Isolate plugin enable/disable state from the shared `~/.decaf-harness` patch
// written by other runs, which would otherwise override the allowlist below.
process.env.HARNESS__HOME =
  process.env.HARNESS_WORKFLOW_HOME ??
  join(tmpdir(), `harness-workflow-live-home-${PORT}`);
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";

const { bootstrapHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);
const { Service } = await import("@decaf-ts/core");

const server = await bootstrapHarnessServer({
  enabledPlugins: ["@decaf-ts/harness-studio-workflows"],
});

// Patch the booted offline provider so a workflow LLM block can pace its own
// execution from its prompt. The executor resolves the `harness-llm` selector,
// which delegates `stream` to this provider client.
const llm = Service.get("harness-llm");
const provider = llm.client;
const originalStream = provider.stream.bind(provider);
provider.stream = async (request, onChunk, ...rest) => {
  const messages = Array.isArray(request?.messages) ? request.messages : [];
  const text = messages
    .map((message) => String(message?.content ?? ""))
    .join("\n");
  const delay = /__DELAY_(\d+)__/u.exec(text);
  if (delay) {
    const milliseconds = Number(delay[1]);
    await new Promise((resolveDelay, rejectDelay) => {
      const signal = request?.signal;
      if (signal?.aborted) {
        rejectDelay(new Error("Mock LLM request was aborted"));
        return;
      }
      const timer = setTimeout(resolveDelay, milliseconds);
      signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          rejectDelay(new Error("Mock LLM request was aborted"));
        },
        { once: true }
      );
    });
  }
  if (text.includes("__FAIL__")) {
    throw new Error("workflow block failed on purpose");
  }
  return originalStream(request, onChunk, ...rest);
};

await server.listen();
console.log(`HARNESS_WORKFLOW_READY http://127.0.0.1:${PORT}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
