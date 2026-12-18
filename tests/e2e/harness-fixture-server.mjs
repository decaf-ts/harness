#!/usr/bin/env node
/* global process, Buffer */
// Deterministic static + REST + SSE host for the mandatory UI i18n screenshot
// test. Serves the built Angular client (`dist/client/browser`) and answers the
// harness REST routes with fixed fixtures so screenshots never depend on a live
// model, network, or the vendored upstream reference app.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const PORT = Number(process.env.HARNESS_FIXTURE_PORT ?? 4280);
const ROOT = resolve(process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser");
const HOST = "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const sessions = new Map();
const streams = new Map();

const PLUGINS = [
  {
    name: "harness-fixture-plugin",
    version: "1.2.3",
    directory: "/fixtures/harness-fixture-plugin",
    bundles: ["base", "web-app"],
    enabled: true,
    approvalChannel: "interactive",
  },
  {
    name: "harness-diagram-plugin",
    version: "0.4.0",
    directory: "/fixtures/harness-diagram-plugin",
    bundles: ["diagrams"],
    enabled: false,
  },
  {
    // The redesigned `/terminal` route is guarded by `harness-terminal`; the
    // fixture host must report it enabled for the terminal screenshots.
    name: "@decaf-ts/harness-terminal",
    version: "0.1.0",
    directory: "/fixtures/harness-terminal",
    bundles: ["base", "web-app"],
    enabled: true,
  },
];

// Mirror the real `GET /commands` contract: one runnable command per enabled
// plugin, omitted for a disabled plugin. Returning an array (rather than the
// static-host HTML fallback) keeps the `/chat` boot free of the SAA-3801
// "Failed to load the plugin slash-command catalog" console error.
function pluginCommandId(plugin) {
  const name = String(plugin.name ?? "");
  const tail = name.includes("/") ? name.slice(name.lastIndexOf("/") + 1) : name;
  return tail.replace(/^harness-/, "");
}

function enabledCommandDescriptors() {
  return PLUGINS.filter((plugin) => plugin.enabled).map((plugin) => {
    const pluginId = pluginCommandId(plugin);
    return {
      id: `${pluginId}.command`,
      pluginId,
      label: `${pluginId} command`,
      title: `${pluginId} command`,
      description: `Fixture command contributed by ${pluginId}`,
      enabled: true,
      available: true,
    };
  });
}

const SKILLS = [
  {
    name: "changelog",
    description: "Keep release notes and changelog entries aligned with merged work.",
    source: "project",
    path: ".harness/skills/changelog/SKILL.md",
  },
  {
    name: "harness-release",
    description: "Walk the harness release checklist end to end.",
    source: "builtin",
  },
  {
    name: "creator-ui-contrib",
    description: "Author @panel and @page contributions the decaf way.",
    source: "creator",
    path: "with-ai://skills/harness-ui-contrib/SKILL.md",
  },
];

const CREATOR_T0 = Date.parse("2026-12-01T09:00:00.000Z");

const CREATOR_REQUESTS = [
  {
    id: "creator-fixture-preview",
    prompt: "Install the demo workspace plugin",
    action: "install",
    target: "@decaf-ts/harness-demo",
    status: "preview",
    plan: {
      version: 1,
      action: "install",
      pluginName: "@decaf-ts/harness-demo",
      sourceKind: "files",
      filesDigest: "files-digest-fixture",
      summary: "Scaffold and install the demo plugin",
      steps: [
        {
          id: "step-1",
          title: "Scaffold the plugin package",
          detail: "Create package.json and source files",
        },
        { id: "step-2", title: "Run build and tests" },
      ],
      risks: ["Runs build scripts in the sandbox"],
      secretReferences: [],
      createdAt: CREATOR_T0,
      planHash: "plan-hash-fixture",
    },
    preview: {
      pluginName: "@decaf-ts/harness-demo",
      version: "0.1.0",
      sourceKind: "files",
      baseState: "not-installed",
      files: [{ path: "index.js", size: 10, sha256: "sha-fixture" }],
      fileCount: 1,
      truncated: false,
      secretScan: { found: false, kinds: [], secretReferences: [] },
      summary: "Preview built",
      digest: "preview-digest-fixture",
      build: {
        commands: [
          {
            script: "test",
            argv: ["npm", "test"],
            exitCode: 0,
            durationMs: 42,
            stdoutTail: "tests passed",
            stderrTail: "",
            timedOut: false,
          },
        ],
        durationMs: 50,
      },
      policy: { allowed: true, violations: [], checkedFiles: 1 },
      generatedAt: CREATOR_T0,
    },
    diff: {
      base: "not-installed",
      action: "install",
      entries: [
        {
          path: "index.js",
          kind: "changed",
          beforeSha256: "before-sha-fixture",
          afterSha256: "after-sha-fixture",
        },
      ],
      added: 0,
      removed: 0,
      changed: 1,
      truncated: false,
      summary: "1 file changed",
      generatedAt: CREATOR_T0,
    },
    sourceFiles: [
      { path: "src/index.ts", size: 42, sha256: "file-sha-fixture" },
    ],
    createdAt: CREATOR_T0,
    updatedAt: CREATOR_T0,
  },
  {
    id: "creator-fixture-applied",
    prompt: "Update the demo workspace plugin",
    action: "update",
    target: "@decaf-ts/harness-demo",
    status: "applied",
    preview: {
      pluginName: "@decaf-ts/harness-demo",
      version: "0.1.0",
      sourceKind: "files",
      baseState: "installed",
      files: [{ path: "index.js", size: 12, sha256: "sha-applied" }],
      fileCount: 1,
      truncated: false,
      secretScan: { found: false, kinds: [], secretReferences: [] },
      summary: "Updated preview built",
      digest: "preview-digest-applied",
      build: {
        commands: [
          {
            script: "test",
            argv: ["npm", "test"],
            exitCode: 0,
            durationMs: 38,
            stdoutTail: "tests passed",
            stderrTail: "",
            timedOut: false,
          },
        ],
      },
      policy: { allowed: true, violations: [], checkedFiles: 1 },
      generatedAt: CREATOR_T0,
    },
    approval: {
      approved: true,
      actor: "creator-console",
      note: "Approved for the fixture",
      previewDigest: "preview-digest-fixture",
      at: CREATOR_T0,
    },
    apply: {
      status: "applied",
      action: "update",
      pluginName: "@decaf-ts/harness-demo",
      plugin: {
        name: "@decaf-ts/harness-demo",
        version: "0.1.0",
        enabled: true,
        bundles: ["base"],
      },
      appliedVersion: "0.1.0",
      noop: false,
      rollbackAvailable: true,
      idempotencyKey: "apply-fixture",
      at: CREATOR_T0,
    },
    rollbackAvailable: true,
    createdAt: CREATOR_T0,
    updatedAt: CREATOR_T0,
  },
];

const CREATOR_AUDIT = [
  {
    id: "creator-audit-1",
    requestId: "creator-fixture-preview",
    stage: "build",
    action: "install",
    outcome: "ok",
    message: "Preview and diff built",
    metadata: { digest: "preview-digest-fixture", files: 1 },
    createdAt: CREATOR_T0,
  },
];

const APPROVALS = [
  {
    id: "approval-fixture-1",
    tool: "creator.apply",
    args: {
      previewDigest: "preview-digest-fixture",
      diff: "+ added index.js",
      surfaces: ["workspace", "files"],
      command: "npm test",
    },
    sessionId: "chat-fixture",
    createdAt: CREATOR_T0,
  },
];

const TERMINAL_INTERACTIONS = new Map([
  [
    "chat-fixture",
    [
      {
        id: "terminal-question-fixture",
        sessionId: "chat-fixture",
        kind: "question",
        status: "pending",
        payload: {
          questions: [
            {
              question: "Which environment should the harness target?",
              header: "Target",
              options: [
                { label: "Staging" },
                { label: "Production" },
              ],
            },
            { question: "Any deployment notes?" },
          ],
        },
        createdAt: Date.parse("2026-11-18T10:05:00.000Z"),
        updatedAt: Date.parse("2026-11-18T10:05:00.000Z"),
        expiresAt: Date.parse("2026-11-19T10:05:00.000Z"),
      },
      {
        id: "terminal-approval-fixture",
        sessionId: "chat-fixture",
        kind: "approval",
        status: "pending",
        payload: {
          toolName: "shell",
          toolDescription: "Run a shell command in the workspace",
          arguments: { command: "npm run build" },
          reason: 'tool "shell" requires approval',
        },
        createdAt: Date.parse("2026-11-18T10:06:00.000Z"),
        updatedAt: Date.parse("2026-11-18T10:06:00.000Z"),
        expiresAt: Date.parse("2026-11-19T10:06:00.000Z"),
      },
    ],
  ],
]);

function terminalRows(sessionId) {
  const rows = TERMINAL_INTERACTIONS.get(sessionId) ?? [];
  return rows.filter((row) => row.status === "pending");
}

function findTerminalInteraction(id) {
  for (const rows of TERMINAL_INTERACTIONS.values()) {
    const row = rows.find((entry) => entry.id === id);
    if (row) return row;
  }
  return undefined;
}

function terminalSseFrame(row) {
  return {
    channel: "session/event",
    data: {
      id: `${row.sessionId}:terminal:${row.updatedAt}`,
      sessionId: row.sessionId,
      type: row.kind === "approval" ? "terminal/decision" : "terminal/answer",
      payload: { interaction: row },
      ts: row.updatedAt,
    },
  };
}

function sessionRow(sessionId, title = "New conversation") {
  const now = new Date().toISOString();
  return {
    sessionId,
    title,
    createdAt: now,
    updatedAt: now,
    model: "deepseek-chat",
    status: "idle",
  };
}

function completedTurn(sessionId) {
  return [
    { channel: "turn/start", data: { turnId: "turn-1", model: "deepseek-chat", agentId: "harness", sessionId } },
    { channel: "step/start", data: { stepId: "step-1", step: "llm", sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "reasoning-delta", text: "Checking the harness runtime..." }, sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "The harness is " }, sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "running with the mock provider and " }, sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "two plugins enabled." }, sessionId } },
    {
      channel: "assistant/message",
      data: {
        message: {
          content: [
            { type: "reasoning", text: "Checking the harness runtime..." },
            { type: "text", text: "The harness is running with the mock provider and two plugins enabled." },
          ],
        },
        sessionId,
      },
    },
    { channel: "tool/call", data: { call: { name: "harness.status" }, arguments: { scope: "runtime" }, sessionId } },
    { channel: "tool/result", data: { result: { name: "harness.status", isError: false, output: "ok" }, sessionId } },
    { channel: "step/end", data: { stepId: "step-1", step: "llm", finishReason: "stop", sessionId } },
    {
      channel: "turn/end",
      data: {
        status: "completed",
        steps: 1,
        finishReason: "stop",
        usage: { inputTokens: 12, outputTokens: 18, totalTokens: 30 },
        sessionId,
      },
    },
  ];
}

function runningTurn(sessionId) {
  return [
    { channel: "turn/start", data: { turnId: "turn-running", model: "deepseek-chat", agentId: "harness", sessionId } },
    { channel: "step/start", data: { stepId: "step-1", step: "llm", sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "Working on it" }, sessionId } },
  ];
}

function durableEvents(sessionId) {
  return [
    {
      id: `${sessionId}:0`,
      sessionId,
      seq: 0,
      type: "turn/start",
      payload: { turnId: "turn-history", model: "deepseek-chat" },
      ts: Date.parse("2026-11-18T10:00:00.000Z"),
    },
    {
      id: `${sessionId}:1`,
      sessionId,
      seq: 1,
      type: "user/message",
      payload: { message: { content: "Summarise the harness status." } },
      ts: Date.parse("2026-11-18T10:00:01.000Z"),
    },
    {
      id: `${sessionId}:2`,
      sessionId,
      seq: 2,
      type: "assistant/message",
      payload: {
        message: {
          content: [{ type: "text", text: "The harness is running with the mock provider." }],
        },
      },
      ts: Date.parse("2026-11-18T10:00:02.000Z"),
    },
    {
      id: `${sessionId}:3`,
      sessionId,
      seq: 3,
      type: "turn/end",
      payload: { status: "completed", steps: 1, finishReason: "stop" },
      ts: Date.parse("2026-11-18T10:00:03.000Z"),
    },
  ];
}

function writeJson(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

async function readJson(request) {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  if (!chunks.length) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

async function emit(sessionId, frames) {
  const response = streams.get(sessionId);
  if (!response) return;
  for (const frame of frames) {
    await delay(35);
    if (response.destroyed || response.writableEnded) return;
    response.write(`event: ${frame.channel}\ndata: ${JSON.stringify(frame.data)}\n\n`);
  }
  if (sessionId.startsWith("running")) return;
  await delay(60);
  if (!response.writableEnded) response.end();
}

function delay(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function isDocumentRequest(request) {
  const destination = String(request.headers["sec-fetch-dest"] ?? "");
  if (destination === "document") return true;
  const accept = String(request.headers.accept ?? "");
  return accept.includes("text/html") && !accept.includes("application/json");
}

function openStream(sessionId, response) {
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-store",
    connection: "keep-alive",
  });
  response.flushHeaders?.();
  response.write(": connected\n\n");
  streams.set(sessionId, response);
  response.on("close", () => {
    if (streams.get(sessionId) === response) streams.delete(sessionId);
  });
}

async function handleApi(request, response, url) {
  if (isDocumentRequest(request)) return false;
  const body = await readJson(request);
  const path = url.pathname;

  if (request.method === "GET" && path === "/events/stream") {
    openStream(url.searchParams.get("sessionId") ?? "anonymous", response);
    return true;
  }

  if (request.method === "GET" && path === "/sessions") {
    const rows = [...sessions.values()];
    writeJson(response, 200, rows.length ? rows : [sessionRow("chat-fixture", "Harness runtime overview")]);
    return true;
  }

  if (request.method === "POST" && path === "/sessions") {
    const input = body ?? {};
    const sessionId = String(input.sessionId ?? `session-${Date.now()}`);
    const row = sessionRow(sessionId, input.title);
    sessions.set(sessionId, row);
    writeJson(response, 201, row);
    return true;
  }

  if (request.method === "GET" && path === "/terminal/interactions") {
    const sessionId = url.searchParams.get("sessionId");
    const rows = sessionId ? terminalRows(sessionId) : [];
    writeJson(response, 200, rows);
    return true;
  }

  const terminalMatch = /^\/terminal\/interactions\/([^/]+)(\/[^/]+)?$/.exec(
    path
  );
  if (terminalMatch) {
    const interactionId = decodeURIComponent(terminalMatch[1]);
    const suffix = terminalMatch[2];
    const row = findTerminalInteraction(interactionId);
    if (request.method === "GET" && !suffix) {
      if (!row) {
        writeJson(response, 404, { message: "interaction not found" });
        return true;
      }
      writeJson(response, 200, row);
      return true;
    }
    if (request.method === "POST" && suffix === "/answer") {
      if (!body || typeof body !== "object" || !body.answer || typeof body.answer !== "object") {
        writeJson(response, 400, { message: "answer object required" });
        return true;
      }
      if (!row) {
        writeJson(response, 404, { message: "interaction not found" });
        return true;
      }
      if (row.status !== "pending") {
        writeJson(response, 409, { message: `interaction is ${row.status}` });
        return true;
      }
      row.answer = body.answer;
      if (body.reason) row.reason = body.reason;
      if (row.kind === "approval") {
        row.status = body.answer.approved ? "approved" : "rejected";
      } else {
        row.status = "answered";
      }
      row.updatedAt = Date.now();
      writeJson(response, 201, row);
      void emit(row.sessionId, [terminalSseFrame(row)]);
      return true;
    }
    if (request.method === "POST" && suffix === "/cancel") {
      if (!row) {
        writeJson(response, 404, { message: "interaction not found" });
        return true;
      }
      if (row.status === "pending") {
        row.status = "cancelled";
        row.reason = body?.reason ?? "cancelled";
        row.updatedAt = Date.now();
        void emit(row.sessionId, [terminalSseFrame(row)]);
      }
      writeJson(response, 201, row);
      return true;
    }
  }

  const match = /^\/sessions\/([^/]+)(\/[^/]+)?$/.exec(path);
  if (match) {
    const sessionId = decodeURIComponent(match[1]);
    const suffix = match[2];
    if (request.method === "GET" && suffix === "/events") {
      writeJson(response, 200, durableEvents(sessionId));
      return true;
    }
    if (request.method === "POST" && suffix === "/messages") {
      writeJson(response, 201, { accepted: true });
      const frames = sessionId.startsWith("running") ? runningTurn(sessionId) : completedTurn(sessionId);
      void emit(sessionId, frames);
      return true;
    }
    if (request.method === "GET" && !suffix) {
      const row = sessions.get(sessionId) ?? sessionRow(sessionId, "Harness runtime overview");
      sessions.set(sessionId, row);
      writeJson(response, 200, row);
      return true;
    }
  }

  if (path === "/settings") {
    const values = {
      model: "deepseek-chat",
      guard: "ask",
      theme: "system",
      language: "en",
      selfUpdate: true,
      ...(body?.values ?? {}),
    };
    writeJson(response, 200, {
      id: "harness-settings",
      values,
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  if (request.method === "GET" && path === "/ai/cost/totals") {
    // The redesigned shell topbar polls aggregate cost totals on boot. An empty
    // fixture keeps the live-cost widget hidden without logging a 404.
    writeJson(response, 200, {
      totalCost: 0,
      currency: "USD",
      inputTokens: 0,
      outputTokens: 0,
      calls: 0,
    });
    return true;
  }

  if (request.method === "GET" && path === "/files/settings") {
    writeJson(response, 200, {
      enabled: true,
      ignoreFiles: [],
      ignoreFilesConfigured: false,
      workspaceIgnoreFiles: ["node_modules", ".git"],
      ignorePastedMentions: true,
    });
    return true;
  }

  if (request.method === "GET" && path === "/creator/requests") {
    writeJson(response, 200, CREATOR_REQUESTS);
    return true;
  }

  const creatorAudit = /^\/creator\/requests\/([^/]+)\/audit$/.exec(path);
  if (request.method === "GET" && creatorAudit) {
    writeJson(response, 200, CREATOR_AUDIT);
    return true;
  }

  if (request.method === "GET" && path === "/approvals") {
    writeJson(response, 200, APPROVALS);
    return true;
  }

  if (request.method === "GET" && path === "/sse/approvals/stream") {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    response.flushHeaders?.();
    response.write(": connected\n\n");
    return true;
  }

  const approvalMatch = /^\/approvals\/([^/]+)$/.exec(path);
  if (approvalMatch) {
    const id = decodeURIComponent(approvalMatch[1]);
    const index = APPROVALS.findIndex((entry) => entry.id === id);
    const row = index >= 0 ? APPROVALS[index] : undefined;
    if (!row) {
      writeJson(response, 404, { message: `Approval request "${id}" was not found` });
      return true;
    }
    if (request.method === "GET") {
      writeJson(response, 200, {
        id,
        status: "pending",
        request: row,
        tool: { name: row.tool },
      });
      return true;
    }
    if (request.method === "POST") {
      if (!body || typeof body.approved !== "boolean") {
        writeJson(response, 400, {
          code: "ApprovalValidationError",
          message: "Approval responses require an explicit boolean approved flag",
        });
        return true;
      }
      APPROVALS.splice(index, 1);
      writeJson(response, 200, {
        id,
        status: body.approved ? "approved" : "rejected",
        request: row,
        tool: { name: row.tool },
        decision: {
          id,
          approved: body.approved,
          actor: typeof body.actor === "string" ? body.actor : "web-human",
          ...(typeof body.reason === "string" ? { reason: body.reason } : {}),
          at: Date.now(),
        },
      });
      return true;
    }
  }

  if (request.method === "GET" && path === "/plugins") {
    writeJson(response, 200, PLUGINS);
    return true;
  }

  const pluginMatch = /^\/plugins\/([^/]+)\/(enable|disable)$/.exec(path);
  if (request.method === "POST" && pluginMatch) {
    const id = decodeURIComponent(pluginMatch[1]);
    const enabled = pluginMatch[2] === "enable";
    const plugin = PLUGINS.find((entry) => entry.name === id);
    if (plugin) plugin.enabled = enabled;
    writeJson(response, 200, plugin ?? PLUGINS[0]);
    return true;
  }

  if (request.method === "GET" && path === "/skills") {
    writeJson(response, 200, SKILLS);
    return true;
  }

  if (request.method === "GET" && path === "/commands") {
    writeJson(response, 200, enabledCommandDescriptors());
    return true;
  }

  return false;
}

async function serveStatic(response, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  let file = join(ROOT, pathname);
  if (!file.startsWith(ROOT)) {
    response.writeHead(403).end();
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
  } catch {
    file = join(ROOT, "index.html");
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${HOST}`);
  try {
    if (request.method === "GET" && url.pathname === "/health") {
      writeJson(response, 200, { ok: true });
      return;
    }
    const handled = await handleApi(request, response, url);
    if (!handled) await serveStatic(response, url);
  } catch (error) {
    writeJson(response, 500, { message: String(error) });
  }
});

if (!existsSync(join(ROOT, "index.html"))) {
  console.error(`Client build not found at ${ROOT}. Build src/client first.`);
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`Harness fixture host listening on http://${HOST}:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const stream of streams.values()) {
      try {
        stream.end();
      } catch {
        // Client already disconnected.
      }
    }
    server.close(() => process.exit(0));
  });
}
