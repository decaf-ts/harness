/**
 * Boots the built harness server in its own OS process for the real-SIGKILL
 * deletion tests. With DELETE_KILL_STEP set, it sends SIGKILL to itself right
 * after the named deletion step of DELETE_KILL_TARGET (the seeded conversation
 * unless it names its child). With DELETE_KILL_SEED=1 it seeds one workspace,
 * one conversation with 61 events, an attachment, a spill file and a session
 * folder, a delegated child of the same shape when DELETE_KILL_CHILD names one,
 * and a pinned bystander in another workspace when DELETE_KILL_BYSTANDER names
 * one, then prints one `READY {json}` line with the port and ids.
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
const childId = process.env.DELETE_KILL_CHILD ?? "";
const bystanderId = process.env.DELETE_KILL_BYSTANDER ?? "";
const target = process.env.DELETE_KILL_TARGET || sessionId;
const seed = process.env.DELETE_KILL_SEED === "1";
const plugins = JSON.parse(process.env.DELETE_KILL_PLUGINS ?? "[]");

if (!dataRoot || !workspacePath) {
  throw new Error("DELETE_KILL_DATA_ROOT and DELETE_KILL_WORKSPACE_PATH are required");
}

function kill() {
  process.kill(process.pid, "SIGKILL");
  throw new Error("SIGKILL was not delivered");
}

/** Whether a call is about the target: its first argument is the id, a row, or rows. */
function aboutTarget(value) {
  if (Array.isArray(value)) return true;
  return (typeof value === "object" ? value?.sessionId : value) === target;
}

function wrapMethod(obj, method, stepName, where) {
  if (!obj || typeof obj[method] !== "function") {
    throw new Error(`delete-kill fixture: missing ${method}`);
  }
  const original = obj[method].bind(obj);
  obj[method] = async (...args) => {
    const hit = step === stepName && aboutTarget(args[0]);
    if (hit && where === "before") kill();
    const value = await original(...args);
    if (hit && where === "after") kill();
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
if (step === "members") {
  // Between the workspace memberships and the row of the marks.
  const originalForget = registry.forgetSession.bind(registry);
  registry.forgetSession = async (...args) => {
    registry.persistSnapshot = async () => kill();
    return originalForget(...args);
  };
}
wrapMethod(registry, "forgetSession", "marks", "after");
if (step === "record") wrapMethod(registry, "recordDeletion", "record", "after");
if (step === "closed") wrapMethod(sessions, "closeSession", "closed", "after");

const originalSpillDelete = spill.deleteSession.bind(spill);
spill.deleteSession = async (...args) => {
  if (step === "bytes" && args[0] === target) kill();
  const value = await originalSpillDelete(...args);
  if (step === "spill" && args[0] === target) kill();
  return value;
};

const eventsRepo = sessions.events;
if (eventsRepo && typeof eventsRepo.delete === "function") {
  const originalEventsDelete = eventsRepo.delete.bind(eventsRepo);
  let deleted = 0;
  eventsRepo.delete = async (...args) => {
    const value = await originalEventsDelete(...args);
    if (String(args[0]).startsWith(`${target}:`)) deleted += 1;
    if (step === "events" && deleted === 30) kill();
    return value;
  };
}

const rowRepo = sessions.sessions;
if (rowRepo && typeof rowRepo.delete === "function") {
  const originalRowDelete = rowRepo.delete.bind(rowRepo);
  rowRepo.delete = async (...args) => {
    if (step === "beforerow" && args[0] === target) kill();
    const value = await originalRowDelete(...args);
    if (step === "row" && args[0] === target) kill();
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
  const fill = async (id, root) => {
    const attachment = await post("/attachments", {
      filename: `${id}.txt`,
      contentType: "text/plain",
      data: Buffer.from(`attachment bytes of ${id}`, "utf8").toString("base64"),
    });
    await sessions.append(id, "user/message", {
      id: "seed-0",
      role: "user",
      content: "first",
      attachments: [attachment],
    });
    for (let index = 1; index <= 60; index += 1) {
      await sessions.append(id, "user/message", {
        id: `seed-${index}`,
        role: "user",
        content: `event ${index}`,
      });
    }
    await spill.save({
      owner: { sessionId: id },
      suggestedName: "big.txt",
      content: "KILL_SPILL",
    });
    const folder = join(root, ".harness", "sessions", folderName(id));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "note.txt"), `inside ${id}`, "utf8");
  };
  await fill(sessionId, workspacePath);
  if (childId) {
    await sessions.createSession({
      sessionId: childId,
      title: "Kill child",
      origin: "subagent",
      parentSessionId: sessionId,
      workspaceId,
    });
    await fill(childId, workspacePath);
  }
  if (bystanderId) {
    const otherPath = `${workspacePath}-other`;
    mkdirSync(otherPath, { recursive: true });
    const other = await post("/workspaces", { path: otherPath, title: "Other" });
    await post("/sessions", {
      sessionId: bystanderId,
      title: "Bystander",
      workspaceId: other.workspace.workspaceId,
    });
    await fill(bystanderId, otherPath);
    await registry.pinSession(bystanderId);
  }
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
