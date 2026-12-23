#!/usr/bin/env node
/* global process */
// Boots the REAL harness server for the SAA-3699 board-routing + chat-slash
// command Playwright journey.
//
// It allowlists the in-tree board UI plugin (so `/board` passes its route
// guard) and the dummy plugin (so `dummy.echo` is a real contributed command).
// Agents, a workflow, and a board task are seeded through the public REST API so
// the UI drives real data end to end. A command handler is registered for the
// disabled `terminal` plugin so the journey can prove a disabled plugin's
// command is absent from `GET /commands`.
//
// Env:
//   HARNESS_ROUTING_PORT   real server port (default 3195)
//   HARNESS_STATIC_PORT    static client origin allowed by CORS (default 4395)
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIRS } from "./plugin-dirs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_ROUTING_PORT ?? 3195);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4395);
const BASE = `http://127.0.0.1:${PORT}`;

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
process.env.HARNESS__HOME =
  process.env.ROUTING_HARNESS_HOME ?? join(tmpdir(), `harness-routing-home-${PORT}`);

const { bootstrapHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

const server = await bootstrapHarnessServer({
  pluginDirs: PLUGIN_DIRS,
  enabledPlugins: ["@decaf-ts/harness-board", "@decaf-ts/harness-dummy"],
});

// The terminal plugin is installed but not allowlisted, so its status is
// `enabled: false`. Register a handler owned by it: `GET /commands` must omit a
// disabled plugin's command even though a handler exists.
server.loader.commands.register(
  {
    id: "terminal.hidden",
    run: () => ({ hidden: true }),
  },
  { pluginId: "terminal" }
);

await server.listen();

async function send(method, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : undefined;
  if (!response.ok) {
    throw new Error(`${method} ${path} -> ${response.status}: ${text}`);
  }
  return parsed;
}

const agent = await send("POST", "/agents", {
  name: "Routing Reviewer",
  provider: "mock",
  model: "mock-model",
  tools: [],
});
const workflow = await send("POST", "/workflows", {
  name: "Routing Notify",
  document: {
    nodes: [
      { id: "trigger", kind: "trigger", label: "Trigger" },
      { id: "notify", kind: "notify", message: "task routed" },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  },
});
// A high-priority task exercises the SAA-3709 drawer label/priority contrast
// repair (the `color-mix(... warning 58%, black)` light-theme text) under axe.
const task = await send("POST", "/tasks", {
  title: "SAA-3699 board routing e2e",
  description: "Route this task to an agent, a workflow, and a conversation.",
  priority: "high",
});
// SAA-3731: a critical-priority task drives the repaired critical-priority
// label plus the routed (agent + workflow + chat) drawer states under axe.
const criticalTask = await send("POST", "/tasks", {
  title: "SAA-3731 critical routing e2e",
  description: "Route this critical task to an agent, a workflow, and a chat.",
  priority: "critical",
});
// SAA-3731: a separate task exercises the real route-error drawer state. The
// test stubs its POST /tasks/<id>/route with the server's 422 body.
const failureTask = await send("POST", "/tasks", {
  title: "SAA-3731 route-error e2e",
  description: "Routing this task fails so the drawer shows its error state.",
  priority: "medium",
});

async function gate() {
  const [plugins, commands, board] = await Promise.all([
    send("GET", "/plugins"),
    send("GET", "/commands"),
    send("GET", "/board"),
  ]);

  const boardPlugin = plugins.find((entry) => entry.id === "board");
  const echo = commands.find((entry) => entry.id === "dummy.echo");
  const hidden = commands.find((entry) => entry.id === "terminal.hidden");
  const boardTasks = board.columns.flatMap((column) => column.tasks);
  const boardTask = boardTasks.find((entry) => entry.id === task.id);
  const criticalBoardTask = boardTasks.find(
    (entry) => entry.id === criticalTask.id
  );
  const failureBoardTask = boardTasks.find(
    (entry) => entry.id === failureTask.id
  );

  if (!boardPlugin || boardPlugin.enabled !== true) {
    throw new Error("board plugin is not enabled");
  }
  if (!echo || echo.enabled !== true || echo.available !== true || echo.pluginId !== "dummy") {
    throw new Error(`dummy.echo descriptor is not runnable: ${JSON.stringify(echo)}`);
  }
  if (hidden) {
    throw new Error("terminal.hidden from a disabled plugin leaked into GET /commands");
  }
  if (!boardTask) {
    throw new Error("seeded task is not visible on the board");
  }
  if (!criticalBoardTask || criticalBoardTask.priority !== "critical") {
    throw new Error("seeded critical-priority task is not visible on the board");
  }
  if (!failureBoardTask) {
    throw new Error("seeded route-error task is not visible on the board");
  }

  console.log(
    `ROUTING_GATE ${JSON.stringify({
      agent: agent.id,
      workflow: workflow.id,
      task: task.id,
      criticalTask: criticalTask.id,
      failureTask: failureTask.id,
      commands: commands.map((entry) => entry.id),
      board: boardTask.id,
    })}`
  );
}

await gate();
console.log(`ROUTING_HARNESS_READY ${BASE}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
