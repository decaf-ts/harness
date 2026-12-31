#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness server for the SAA-3803 P9-V live UI e2e.
//
// Boots from the compiled `lib/esm` tree (the production shape) with every
// first-party workspace plugin enabled, RAM persistence, and the LIVE DeepSeek
// provider read from `harness/.provider` + `harness/.apiKey` (never logged).
// When those files are absent it falls back to the deterministic mock so the
// suite can still run offline; the spec records `llmLive` accordingly.
//
// Env:
//   P9V_PLUGINS          comma-separated plugin package names (default all 23)
//   HARNESS_REAL_PORT    real API port (default 3195)
//   HARNESS_STATIC_PORT  static client origin allowed by CORS (default 4318)
//   P9V_HARNESS_HOME     isolated harness home (default a tmp dir)
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIRS } from "./plugin-dirs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_REAL_PORT ?? 3195);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4318);
const BASE = `http://127.0.0.1:${PORT}`;

const DEFAULT_PLUGINS = [
  "@decaf-ts/harness-audit",
  "@decaf-ts/harness-board",
  "@decaf-ts/harness-board-github",
  "@decaf-ts/harness-board-gitlab",
  "@decaf-ts/harness-board-jira",
  "@decaf-ts/harness-board-linear",
  "@decaf-ts/harness-board-zendesk",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-dummy",
  "@decaf-ts/harness-evals",
  "@decaf-ts/harness-extensions-marketplace",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-inbox",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-office",
  "@decaf-ts/harness-projects",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-runners",
  "@decaf-ts/harness-agents",
  "@decaf-ts/harness-studio-workflows",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-workflow",
  "@decaf-ts/harness-workspaces",
];

const PLUGINS = (process.env.P9V_PLUGINS ?? DEFAULT_PLUGINS.join(","))
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

function readSecret(relative) {
  const path = join(ROOT, relative);
  if (!existsSync(path)) return undefined;
  try {
    const value = readFileSync(path, "utf8").trim();
    return value.length ? value : undefined;
  } catch {
    return undefined;
  }
}

const PROVIDER_URL = readSecret(".provider");
const API_KEY = readSecret(".apiKey");
const WITH_AI_KEY = readSecret(".with-ai");
const LLM_LIVE = Boolean(PROVIDER_URL && API_KEY);

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
process.env.HARNESS__HOME =
  process.env.P9V_HARNESS_HOME ?? join(tmpdir(), `p9v-harness-home-${PORT}`);

// A small, deterministic workspace for the @-file and workspace surfaces.
const WORKSPACE_ROOT =
  process.env.P9V_WORKSPACE_ROOT ?? join(tmpdir(), `p9v-workspace-${PORT}`);
mkdirSync(join(WORKSPACE_ROOT, "docs"), { recursive: true });
writeFileSync(
  join(WORKSPACE_ROOT, "README.md"),
  "SAA-3803 live workspace readme\n",
  "utf8",
);
writeFileSync(
  join(WORKSPACE_ROOT, "docs", "guide.md"),
  "SAA-3803 live workspace guide text\n",
  "utf8",
);
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE_ROOT;

if (LLM_LIVE) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = PROVIDER_URL;
  process.env.HARNESS__LLM__API_KEY = API_KEY;
  process.env.HARNESS__LLM__MODEL = "DeepSeek-V4.1-Flash";
  process.env.BASE_URL = PROVIDER_URL;
  process.env.DEEPSEEK_API_KEY = API_KEY;
} else {
  process.env.HARNESS__LLM__PROVIDER = "mock";
}
if (WITH_AI_KEY) process.env.CREATOR__WITH_AI__KEY = WITH_AI_KEY;

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

// Pass the allowlist explicitly: the array-shaped `PLUGINS__ENABLED__N` env
// proxy reports `length: 0`, so the option is the reliable channel.
const server = await startHarnessServer({
  enabledPlugins: PLUGINS,
  pluginDirs: PLUGIN_DIRS,
  pluginRoots: [join(ROOT, "node_modules")],
  persistence: { adapter: "ram", alias: "saa-3803-live-ui" },
});

async function gate() {
  const response = await fetch(`${BASE}/plugins`);
  if (!response.ok) {
    console.error(`p9v-server: GET /plugins gate failed (status=${response.status})`);
    return false;
  }
  const statuses = await response.json();
  const enabled = statuses.filter((entry) => entry.enabled).map((entry) => entry.name);
  const errors = statuses.filter((entry) => entry.error).map((entry) => entry.name);
  console.log(
    `P9V_PLUGIN_SERVER_READY ${JSON.stringify({
      plugins: enabled,
      errors,
      llmLive: LLM_LIVE,
    })}`
  );
  if (errors.length) {
    console.error(`p9v-server: plugins failed to boot: ${errors.join(", ")}`);
    return false;
  }
  return true;
}

if (!(await gate())) {
  await server.close();
  process.exit(1);
}

// Deterministic deliverable producer for the UI-27 live spec.
//
// The real `present` tool is registered on the real `harness-tools` registry by
// the base bundle. This loopback-only control server invokes that exact tool
// through `ToolRegistry.execute`, so the deliverable row and the durable
// `tool/result` session event the UI projects are produced by the production
// path — never a synthetic fixture event — while staying independent of whether
// the live LLM chooses to call `present` in time.
const CONTROL_PORT = Number(process.env.P9V_CONTROL_PORT ?? PORT + 1);
const CONTROL_BASE = `http://127.0.0.1:${CONTROL_PORT}`;
let controlServer;

async function startControlServer() {
  const { Service } = await import("@decaf-ts/core");
  const tools = Service.get("harness-tools");
  controlServer = createServer((req, res) => {
    const url = new URL(req.url ?? "/", CONTROL_BASE);
    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/present") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", async () => {
        try {
          const parsed = body ? JSON.parse(body) : {};
          const sessionId = parsed.sessionId;
          if (typeof sessionId !== "string" || !sessionId.trim()) {
            throw new Error("sessionId is required");
          }
          const args = { ...(parsed.args ?? {}) };
          if (typeof parsed.path === "string") args.path = parsed.path;
          if (typeof parsed.title === "string") args.title = parsed.title;
          const callId =
            typeof parsed.callId === "string"
              ? parsed.callId
              : `present-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const results = await tools.execute(sessionId, [
            { id: callId, name: "present", args },
          ]);
          const result = results[0];
          res.writeHead(result?.isError ? 422 : 200, {
            "content-type": "application/json",
          });
          res.end(JSON.stringify(result ?? null));
        } catch (error) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              error: error instanceof Error ? error.message : String(error),
            })
          );
        }
      });
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  });
  await new Promise((resolve, reject) => {
    controlServer.once("error", reject);
    controlServer.listen(CONTROL_PORT, "127.0.0.1", resolve);
  });
  console.log(`P9V_CONTROL_READY ${CONTROL_BASE}`);
}

try {
  await startControlServer();
} catch (error) {
  console.error(
    `p9v-server: control endpoint failed to start: ${
      error instanceof Error ? error.message : String(error)
    }`
  );
  await server.close();
  process.exit(1);
}

console.log(`P9V_HARNESS_READY ${BASE}`);

const shutdown = async () => {
  try {
    if (controlServer) {
      await new Promise((resolve) => controlServer.close(() => resolve()));
    }
  } catch {
    // best-effort teardown
  }
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
