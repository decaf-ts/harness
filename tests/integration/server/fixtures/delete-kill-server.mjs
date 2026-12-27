/**
 * Boots the built harness server in its own OS process for the real-SIGKILL
 * deletion tests. With DELETE_KILL_STEP set, it sends SIGKILL to itself right
 * after the named deletion step. With DELETE_KILL_SEED=1 it seeds one
 * workspace, one conversation with 61 events, an attachment, a spill file and
 * a session folder, then prints one `READY {json}` line with the port and ids.
 */
import "reflect-metadata";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Service } from "../../../../node_modules/@decaf-ts/core/lib/esm/index.js";
import { bootstrapHarnessServer } from "../../../../lib/esm/backend/server/bootstrap.js";

const step = process.env.DELETE_KILL_STEP ?? "";
const dataRoot = process.env.DELETE_KILL_DATA_ROOT;
const workspacePath = process.env.DELETE_KILL_WORKSPACE_PATH;
const sessionId = process.env.DELETE_KILL_SESSION ?? "";
const seed = process.env.DELETE_KILL_SEED === "1";
const plugins = JSON.parse(process.env.DELETE_KILL_PLUGINS ?? "[]");

if (!dataRoot || !workspacePath) {
  throw new Error("DELETE_KILL_DATA_ROOT and DELETE_KILL_WORKSPACE_PATH are required");
}

function kill() {
  process.kill(process.pid, "SIGKILL");
  throw new Error("SIGKILL was not delivered");
}

function wrapMethod(obj, method, stepName, where) {
  if (!obj || typeof obj[method] !== "function") {
    throw new Error(`delete-kill fixture: missing ${method}`);
  }
  const original = obj[method].bind(obj);
  obj[method] = async (...args) => {
    if (step === stepName && where === "before") kill();
    const value = await original(...args);
    if (step === stepName && where === "after") kill();
    return value;
  };
}

function folderName(id) {
  return id.replace(/[^a-zA-Z0-9._-]/g, "_");
}

const server = await bootstrapHarnessServer({
  persistence: {
    adapter: "fs",
    alias: "conversation-delete-kill",
    root: dataRoot,
  },
  port: 0,
  host: "127.0.0.1",
  profile: "web",
  patchPath: false,
  pluginRoots: [join(process.cwd(), "node_modules")],
  enabledPlugins: plugins,
});
await server.listen();
const address = server.app.getHttpServer().address();
const port =
  address && typeof address === "object" ? address.port : server.port;
const base = `http://127.0.0.1:${port}`;

const deletion = Service.get("harness-session-deletion");
const registry = Service.get("harness-workspace-registry");
const spill = Service.get("harness-spill-store");
const sessions = Service.get("harness-sessions");
if (!deletion || !registry || !spill || !sessions) {
  throw new Error("delete-kill fixture: core services are unavailable");
}

wrapMethod(registry, "archiveSession", "archive", "after");
wrapMethod(deletion, "dispatchDeletedOwners", "plugins", "after");
wrapMethod(deletion, "removeSessionFolder", "folder", "after");
wrapMethod(registry, "forgetSession", "marks", "after");

const originalSpillDelete = spill.deleteSession.bind(spill);
spill.deleteSession = async (...args) => {
  if (step === "bytes") kill();
  const value = await originalSpillDelete(...args);
  if (step === "spill") kill();
  return value;
};

const eventsRepo = sessions.events;
if (eventsRepo && typeof eventsRepo.delete === "function") {
  const originalEventsDelete = eventsRepo.delete.bind(eventsRepo);
  let deleted = 0;
  eventsRepo.delete = async (...args) => {
    const value = await originalEventsDelete(...args);
    deleted += 1;
    if (step === "events" && deleted === 30) kill();
    return value;
  };
}

const rowRepo = sessions.sessions;
if (rowRepo && typeof rowRepo.delete === "function") {
  const originalRowDelete = rowRepo.delete.bind(rowRepo);
  rowRepo.delete = async (...args) => {
    if (step === "beforerow") kill();
    const value = await originalRowDelete(...args);
    if (step === "row") kill();
    return value;
  };
}

let workspaceId;
if (seed) {
  const token = process.env.HARNESS__AUTH__TOKEN ?? "";
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    "x-harness-owner": "alice",
  };
  const post = async (path, body, extra = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`seed POST ${path} failed: ${response.status} ${text}`);
    }
    return text ? JSON.parse(text) : {};
  };
  const opened = await post("/workspaces", { path: workspacePath, title: "Kill" });
  workspaceId = opened.workspace.workspaceId;
  await post("/sessions", {
    sessionId,
    title: "Kill target",
    workspaceId,
  });
  const attachment = await post("/attachments", {
    filename: "seed.txt",
    contentType: "text/plain",
    data: Buffer.from("seed attachment bytes", "utf8").toString("base64"),
  });
  await sessions.append(sessionId, "user/message", {
    id: "seed-0",
    role: "user",
    content: "first",
    attachments: [attachment],
  });
  for (let index = 1; index <= 60; index += 1) {
    await sessions.append(sessionId, "user/message", {
      id: `seed-${index}`,
      role: "user",
      content: `event ${index}`,
    });
  }
  await spill.save({
    owner: { sessionId },
    suggestedName: "big.txt",
    content: "KILL_SPILL",
  });
  const folder = join(
    workspacePath,
    ".harness",
    "sessions",
    folderName(sessionId)
  );
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "note.txt"), `inside ${sessionId}`, "utf8");
}

process.stdout.write(
  `READY ${JSON.stringify({ port, sessionId, workspaceId })}\n`
);

const stop = async () => {
  try {
    await server.close();
  } finally {
    process.exit(0);
  }
};
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
