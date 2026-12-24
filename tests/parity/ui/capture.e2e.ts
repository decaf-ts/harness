/**
 * Phase 6.11 (UI-11) deterministic UI parity capture (SAA-2192 grade).
 *
 * Captures the eight named harness surfaces — chat, trajectory, workspace,
 * terminal tabs, attachments, workflow state, settings and composer — plus the
 * existing per-plugin cards and the shared demo plane. Every capture is written
 * only after `assertPageReady` proves the surface rendered and the run records
 * the capture-time text, selector and a sha256 of the PNG for the post-run
 * validator + repeat-run proof.
 *
 * The journeys are hermetic: a deterministic REST fixture is intercepted under
 * a path-prefixed base, the live SSE streams are served from in-page synthetic
 * `ReadableStream`s (so the connection stays "connected" and never reconnects),
 * and the page clock is frozen so no capture depends on wall-clock time.
 *
 * Zero console errors and zero page errors are enforced on every journey.
 *
 * Run: `PARITY_CAPTURE_RUN=1 npx playwright test -c tests/parity/ui/playwright.parity.config.ts`
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  assertNoLoadingIndicators,
  assertPageReady,
  captureRenderedText,
} from "./readiness";

const RUN = process.env.PARITY_CAPTURE_RUN ?? "1";
const OUT = join(process.cwd(), "workdocs", "parity", "evidence", "ui", `run-${RUN}`);
const SHARED = join(OUT, "shared");
const SURFACE_DIR = join(OUT, "surface");
const VIEWPORT = { width: 1440, height: 900 };

/** Frozen wall clock so no rendered timestamp depends on the real date. */
const FIXED_NOW = Date.parse("2026-01-01T00:00:00.000Z");

interface PluginFixture {
  id: string;
  package: string;
  panelId: string;
  panelComponent: string;
}

const plugins: PluginFixture[] = JSON.parse(
  readFileSync(
    join(process.cwd(), "tests", "parity", "fixtures", "plugins.json"),
    "utf8"
  )
).plugins;

interface PluginStatusFixture {
  name: string;
  version: string;
  directory: string;
  bundles: string[];
  enabled: boolean;
  trustModel: string;
}

const DEMO_PLUGIN_STATUS: PluginStatusFixture = {
  name: "@decaf-ts/harness-dummy",
  version: "0.3.0",
  directory: "/node_modules/@decaf-ts/harness-dummy",
  bundles: ["dummy"],
  enabled: true,
  trustModel: "process",
};

function pluginStatuses(includeDemoPlugin: boolean): PluginStatusFixture[] {
  const statuses = plugins.map((plugin, index) => ({
    name: plugin.package,
    version: `1.${index}.0`,
    directory: `/node_modules/${plugin.package}`,
    bundles: [plugin.id],
    enabled: true,
    trustModel: "process",
  }));
  if (includeDemoPlugin) statuses.push({ ...DEMO_PLUGIN_STATUS });
  return statuses;
}

function pluginCommandId(plugin: PluginStatusFixture): string {
  const tail = plugin.name.includes("/")
    ? plugin.name.slice(plugin.name.lastIndexOf("/") + 1)
    : plugin.name;
  return tail.replace(/^harness-/, "");
}

/** Mirror the fixture host's `GET /commands` contract: one command per enabled plugin. */
function commandDescriptors(statuses: PluginStatusFixture[]) {
  return statuses
    .filter((plugin) => plugin.enabled)
    .map((plugin) => {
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

interface CaptureEntry {
  id: string;
  plugin: string;
  route: string;
  selector: string;
  file: string;
  captured: boolean;
  capturedAt: string;
  renderedText: string;
  sha256: string;
  consoleErrors: string[];
  pageErrors: string[];
  notes?: string;
}

const entries: CaptureEntry[] = [];
let manifestWritten = false;

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function writeManifest(): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, "manifest.json"),
    `${JSON.stringify(
      {
        gate: "ui-capture",
        run: Number(RUN),
        generatedAt: new Date().toISOString(),
        viewport: VIEWPORT,
        clock: new Date(FIXED_NOW).toISOString(),
        entries,
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  manifestWritten = true;
}

const FILES_SETTINGS = {
  id: "files",
  enabled: true,
  ignoreFiles: ["Thumbs.db"],
  ignoreFilesConfigured: true,
  workspaceIgnoreFiles: [],
  ignorePastedMentions: false,
};

const WORKFLOW_SETTINGS = {
  id: "workflow",
  potetoDefault: true,
  budget: "500k",
  updatedAt: Date.parse("2026-01-01T00:00:00.000Z"),
};

const EMPTY_CATALOG = {
  catalogRevision: 1,
  panels: [],
  pages: [],
  flow: [],
  theme: [],
  locales: [],
};

const SESSION = {
  sessionId: "chat-fixture",
  title: "Harness parity fixture",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  model: "deepseek-chat",
  status: "idle",
};

const WORKSPACE = {
  workspaceId: "workspace-parity",
  path: "/workspace/parity",
  title: "Parity workspace",
  sessionIds: ["chat-fixture"],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const WORKSPACE_BASELINE = {
  items: [WORKSPACE],
  workspaceIds: [WORKSPACE.workspaceId],
  archivedSessionIds: [],
  pinnedSessionIds: [],
  activeWorkspaceId: WORKSPACE.workspaceId,
};

const WORKSPACE_ROOT = {
  path: ".",
  depth: 1,
  truncated: false,
  entries: [
    { name: "src", path: "src", type: "directory" },
    { name: "README.md", path: "README.md", type: "file" },
    { name: "package.json", path: "package.json", type: "file" },
  ],
};

const WORKSPACE_FILE_TEXT = {
  path: "README.md",
  offset: 0,
  limit: 2000,
  lines: 2,
  text: "# Parity workspace\nDeterministic fixture text.\n",
  eof: true,
  truncated: false,
  totalLines: 2,
  totalBytes: 44,
};

const PTY_INFO = {
  sessionId: "pty-parity",
  type: "shell",
  name: "Parity shell",
  status: { kind: "running", state: "running" },
};

const PTY_SNAPSHOT = {
  type: "snapshot",
  sequence: 1,
  screen: "harness@parity:~$ npm run parity\n✓ parity chain ready",
  lines: ["harness@parity:~$ npm run parity", "✓ parity chain ready"],
  totalLines: 2,
  info: PTY_INFO,
  writable: true,
};

const JOBS = [
  {
    id: "job-parity-1",
    kind: "index",
    label: "Parity workspace indexing",
    status: "running",
    progress: "42%",
    detail: "src + docs",
    startedAt: Date.parse("2026-01-01T00:00:00.000Z"),
  },
];

const INTERACTIONS = [
  {
    id: "approval-parity-1",
    sessionId: "chat-fixture",
    kind: "approval",
    status: "pending",
    payload: {
      toolName: "shell",
      toolDescription: "Run a shell command in the workspace",
      reason: 'tool "shell" requires approval',
      arguments: { command: "npm run parity" },
    },
    createdAt: Date.parse("2026-01-01T00:00:00.000Z"),
    updatedAt: Date.parse("2026-01-01T00:00:00.000Z"),
    expiresAt: Date.parse("2026-02-01T00:00:00.000Z"),
  },
];

const ATTACHMENT = {
  id: "attachment-parity-1",
  filename: "parity-attachment.txt",
  contentType: "text/plain",
  size: 24,
  sha256: "0".repeat(64),
  createdAt: Date.parse("2026-01-01T00:00:00.000Z"),
  url: "/harness-api/attachments/attachment-parity-1/content",
};

const SETTINGS = {
  id: "harness-settings",
  values: {
    model: "deepseek-chat",
    provider: "deepseek",
    guard: "ask",
    theme: "system",
    language: "en",
    selfUpdate: true,
  },
  updatedAt: "2026-01-01T00:00:00.000Z",
};

/**
 * Durable session log. It feeds the trajectory/session panel cold read, the
 * workflow projection and the deliverables projection. Timestamps are fixed.
 */
const DURABLE_EVENTS = [
  {
    id: "chat-fixture:0",
    sessionId: "chat-fixture",
    seq: 0,
    type: "turn/start",
    payload: { turnId: "turn-1", model: "deepseek-chat" },
    ts: Date.parse("2026-01-01T00:00:01.000Z"),
  },
  {
    id: "chat-fixture:1",
    sessionId: "chat-fixture",
    seq: 1,
    type: "step/start",
    payload: { stepId: "step-1", step: 1 },
    ts: Date.parse("2026-01-01T00:00:01.100Z"),
  },
  {
    id: "chat-fixture:2",
    sessionId: "chat-fixture",
    seq: 2,
    type: "user/message",
    payload: { id: "m-1", role: "user", content: "Summarise the harness status." },
    ts: Date.parse("2026-01-01T00:00:01.200Z"),
  },
  {
    id: "chat-fixture:3",
    sessionId: "chat-fixture",
    seq: 3,
    type: "tool/call",
    payload: {
      call: { id: "call-1", name: "harness.status", args: { scope: "runtime" } },
      arguments: { scope: "runtime" },
    },
    ts: Date.parse("2026-01-01T00:00:01.400Z"),
  },
  {
    id: "chat-fixture:4",
    sessionId: "chat-fixture",
    seq: 4,
    type: "tool/result",
    payload: {
      callId: "call-1",
      result: {
        name: "harness.status",
        isError: false,
        output: "ok",
        meta: {
          deliverable: {
            id: "deliverable-parity-1",
            reference: "deliverable-parity-1",
            kind: "file",
            title: "Parity status report",
            path: "reports/parity-status.md",
            status: "present",
            sessionId: "chat-fixture",
            createdAt: Date.parse("2026-01-01T00:00:01.500Z"),
            updatedAt: Date.parse("2026-01-01T00:00:01.500Z"),
            mimeType: "text/markdown",
            size: 128,
          },
        },
      },
    },
    ts: Date.parse("2026-01-01T00:00:01.500Z"),
  },
  {
    id: "chat-fixture:5",
    sessionId: "chat-fixture",
    seq: 5,
    type: "assistant/message",
    payload: {
      message: {
        id: "m-2",
        role: "assistant",
        content: [
          { type: "text", text: "The harness is running with the mock provider." },
        ],
      },
      usage: { inputTokens: 12, outputTokens: 18, totalTokens: 30 },
      finishReason: "stop",
    },
    ts: Date.parse("2026-01-01T00:00:01.800Z"),
  },
  {
    id: "chat-fixture:6",
    sessionId: "chat-fixture",
    seq: 6,
    type: "step/end",
    payload: { stepId: "step-1", step: 1, finishReason: "stop" },
    ts: Date.parse("2026-01-01T00:00:02.000Z"),
  },
  {
    id: "chat-fixture:7",
    sessionId: "chat-fixture",
    seq: 7,
    type: "turn/end",
    payload: {
      status: "completed",
      steps: 1,
      finishReason: "stop",
      usage: { inputTokens: 12, outputTokens: 18, totalTokens: 30 },
    },
    ts: Date.parse("2026-01-01T00:00:02.100Z"),
  },
];

/** One completed chat turn, streamed on POST /sessions/:id/messages. */
const CHAT_FRAMES: Array<{ channel: string; data: Record<string, unknown> }> = [
  {
    channel: "turn/start",
    data: { turnId: "turn-live", model: "deepseek-chat", agentId: "harness", sessionId: "chat-fixture", ts: Date.parse("2026-01-01T00:00:03.000Z") },
  },
  { channel: "step/start", data: { stepId: "step-live", step: "llm", sessionId: "chat-fixture", ts: Date.parse("2026-01-01T00:00:03.100Z") } },
  { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "The harness is " }, sessionId: "chat-fixture", ts: Date.parse("2026-01-01T00:00:03.200Z") } },
  { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "running with the mock provider." }, sessionId: "chat-fixture", ts: Date.parse("2026-01-01T00:00:03.300Z") } },
  {
    channel: "assistant/message",
    data: {
      message: {
        id: "m-live",
        role: "assistant",
        content: [{ type: "text", text: "The harness is running with the mock provider." }],
      },
      sessionId: "chat-fixture",
      ts: Date.parse("2026-01-01T00:00:03.400Z"),
    },
  },
  { channel: "step/end", data: { stepId: "step-live", step: "llm", finishReason: "stop", sessionId: "chat-fixture", ts: Date.parse("2026-01-01T00:00:03.500Z") } },
  {
    channel: "turn/end",
    data: {
      status: "completed",
      steps: 1,
      finishReason: "stop",
      usage: { inputTokens: 12, outputTokens: 18, totalTokens: 30 },
      sessionId: "chat-fixture",
      ts: Date.parse("2026-01-01T00:00:03.600Z"),
    },
  },
];

function chatSse(): string {
  return CHAT_FRAMES.map(
    (frame) => `event: ${frame.channel}\ndata: ${JSON.stringify(frame.data)}\n\n`
  ).join("");
}

async function fulfilJson(route: Route, body: unknown, status = 200): Promise<void> {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { "cache-control": "no-store" },
    body: JSON.stringify(body),
  });
}

/**
 * Install the deterministic API fixture, the frozen clock, a caret-free style
 * and synthetic long-lived SSE streams for the two stream endpoints the
 * surfaces consume (`/events/stream` for a live chat turn and
 * `/sessions/:id/stream` for the trajectory/session panel cold read).
 */
interface MockHarnessOptions {
  includeDemoPlugin?: boolean;
  sessionSettings?: boolean;
  workflowInvolved?: boolean;
}

async function mockHarness(
  page: Page,
  options: MockHarnessOptions = {}
): Promise<void> {
  const base = `http://127.0.0.1:${process.env.HARNESS_FIXTURE_PORT ?? 4280}`;
  const sse = chatSse();
  const statuses = pluginStatuses(options.includeDemoPlugin === true);
  const session = options.sessionSettings
    ? {
        ...SESSION,
        settings: {
          label: "Harness parity fixture",
          model: "deepseek-chat",
        },
      }
    : SESSION;
  const graphInvolved = options.workflowInvolved === true;

  await page.addInitScript(
    (payload: {
      apiBase: string;
      fixedNow: number;
      durableEvents: typeof DURABLE_EVENTS;
      chatSse: string;
    }) => {
      const scope = globalThis as unknown as Record<string, unknown>;
      scope["HARNESS_API_BASE_URL"] = payload.apiBase;

      // Freeze the wall clock so rendered timestamps are byte-stable.
      const RealDate = Date;
      class FixedDate extends RealDate {
        constructor(...args: unknown[]) {
          if (args.length === 0) super(payload.fixedNow);
          else super(...(args as [number]));
        }
        static now(): number {
          return payload.fixedNow;
        }
      }
      (FixedDate as unknown as { parse: typeof Date.parse }).parse =
        RealDate.parse.bind(RealDate);
      (FixedDate as unknown as { UTC: typeof Date.UTC }).UTC =
        RealDate.UTC.bind(RealDate);
      scope["Date"] = FixedDate as unknown as DateConstructor;

      // Neutralize the text caret (it is not a CSS animation and would vary).
      const style = document.createElement("style");
      style.textContent =
        "*, *::before, *::after { caret-color: transparent !important; }";
      const attachStyle = (): void => {
        if (document.head && !document.getElementById("parity-caret-style")) {
          style.id = "parity-caret-style";
          document.head.appendChild(style);
        }
      };
      if (document.head) attachStyle();
      document.addEventListener("DOMContentLoaded", attachStyle, { once: true });

      const encoder = new TextEncoder();
      const originalFetch = (globalThis as unknown as { fetch: typeof fetch }).fetch.bind(
        globalThis
      ) as typeof fetch;
      const sseFrame = (channel: string, data: unknown): string =>
        `event: ${channel}\ndata: ${JSON.stringify(data)}\n\n`;

      const liveStream = (
        initial: string
      ): { response: Response; controller: ReadableStreamDefaultController<Uint8Array> } => {
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const body = new ReadableStream<Uint8Array>({
          start(next) {
            controller = next;
            if (initial.length) next.enqueue(encoder.encode(initial));
          },
          cancel() {
            /* consumer aborted; nothing to release */
          },
        });
        return {
          response: new Response(body, {
            status: 200,
            headers: {
              "content-type": "text/event-stream",
              "cache-control": "no-store",
            },
          }),
          controller,
        };
      };

      scope["__parityChatController"] = null;
      scope["__parityPushChat"] = (text: string): void => {
        const controller = scope["__parityChatController"] as
          | ReadableStreamDefaultController<Uint8Array>
          | null;
        if (controller) controller.enqueue(encoder.encode(text));
      };

      const streamPattern = new RegExp(
        `^${payload.apiBase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/sessions/([^/]+)/stream(?:\\?.*)?$`
      );

      scope["fetch"] = async (input: RequestInfo | URL, init?: RequestInit) => {
        const raw =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        if (raw.startsWith(`${payload.apiBase}/events/stream`)) {
          const { response, controller } = liveStream("");
          scope["__parityChatController"] = controller;
          const signal = init?.signal;
          if (signal) {
            signal.addEventListener(
              "abort",
              () => {
                try {
                  controller.error(new DOMException("aborted", "AbortError"));
                } catch {
                  /* already closed */
                }
              },
              { once: true }
            );
          }
          return response;
        }
        const match = streamPattern.exec(raw);
        if (match) {
          const sessionId = decodeURIComponent(match[1]);
          const initial = payload.durableEvents
            .map((event) =>
              sseFrame("session/event", { ...event, sessionId })
            )
            .join("");
          const { response, controller } = liveStream(initial);
          const signal = init?.signal;
          if (signal) {
            signal.addEventListener(
              "abort",
              () => {
                try {
                  controller.error(new DOMException("aborted", "AbortError"));
                } catch {
                  /* already closed */
                }
              },
              { once: true }
            );
          }
          return response;
        }
        return originalFetch(input, init);
      };
    },
    {
      apiBase: `${base}/harness-api`,
      fixedNow: FIXED_NOW,
      durableEvents: DURABLE_EVENTS,
      chatSse: sse,
    }
  );

  // Fonts + favicon are not part of the app under test; keep the run offline.
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" })
  );
  await page.route("https://fonts.gstatic.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "font/woff2", body: "" })
  );
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204, body: "" }));

  await page.route("**/harness-api/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/harness-api/, "");
    const method = route.request().method();

    if (path === "/plugins" && method === "GET") {
      return fulfilJson(route, statuses);
    }
    if (path === "/commands" && method === "GET") {
      return fulfilJson(route, commandDescriptors(statuses));
    }
    if (path === "/plugins/ui-contributions") return fulfilJson(route, EMPTY_CATALOG);
    if (path === "/creator/status") {
      return fulfilJson(route, {
        unlocked: true,
        provider: "with-ai",
        skills: 0,
        revision: 1,
        source: "env",
      });
    }
    if (path === "/skills") return fulfilJson(route, []);
    if (path === "/files/settings") return fulfilJson(route, FILES_SETTINGS);
    if (path === "/files/search") {
      return fulfilJson(route, {
        files: [
          { path: "/workspace/parity/README.md", relative: "README.md", kind: "file" },
          { path: "/workspace/parity/src", relative: "src", kind: "dir" },
          { path: "/workspace/parity/package.json", relative: "package.json", kind: "file" },
        ],
        truncated: false,
      });
    }
    if (path === "/workflow/settings") return fulfilJson(route, WORKFLOW_SETTINGS);
    if (path === "/settings") return fulfilJson(route, SETTINGS);
    if (path === "/projects" && method === "GET") return fulfilJson(route, []);
    if (path === "/sessions" && method === "GET") return fulfilJson(route, [session]);
    if (/^\/sessions\/[^/]+\/events$/.test(path)) return fulfilJson(route, DURABLE_EVENTS);
    if (/^\/sessions\/[^/]+\/graph$/.test(path) && method === "GET") {
      const sessionId = decodeURIComponent(path.split("/")[2] ?? "chat-fixture");
      return fulfilJson(route, {
        sessionId,
        involved: graphInvolved,
        workflows: graphInvolved,
        agentTeams: false,
        tasks: false,
        reasons: graphInvolved ? ["fixture workflow involvement"] : [],
        taskIds: [],
        workflowIds: graphInvolved ? ["workflow-parity"] : [],
        teamIds: [],
      });
    }
    if (/^\/sessions\/[^/]+\/messages$/.test(path) && method === "POST") {
      await fulfilJson(route, { accepted: true }, 201);
      await page.evaluate((text) => {
        const push = (globalThis as unknown as { __parityPushChat?: (value: string) => void })
          .__parityPushChat;
        push?.(text);
      }, sse);
      return;
    }
    if (/^\/sessions\/[^/]+$/.test(path) && method === "GET") {
      return fulfilJson(route, session);
    }
    if (path === "/terminal/interactions" && method === "GET") {
      const sessionId = url.searchParams.get("sessionId");
      const rows = sessionId
        ? INTERACTIONS.filter((row) => row.sessionId === sessionId)
        : INTERACTIONS;
      return fulfilJson(route, rows);
    }
    if (/^\/terminal\/interactions\/[^/]+\/(answer|cancel)$/.test(path) && method === "POST") {
      return fulfilJson(route, INTERACTIONS[0], 201);
    }
    if (path === "/jobs" && method === "GET") return fulfilJson(route, JOBS);
    if (path === "/workspaces/baseline" && method === "GET") {
      return fulfilJson(route, WORKSPACE_BASELINE);
    }
    if (path === "/workspaces" && method === "GET") return fulfilJson(route, [WORKSPACE]);
    if (/^\/workspaces\/[^/]+\/files\/list$/.test(path) && method === "GET") {
      return fulfilJson(route, WORKSPACE_ROOT);
    }
    if (/^\/workspaces\/[^/]+\/files\/read$/.test(path) && method === "GET") {
      return fulfilJson(route, WORKSPACE_FILE_TEXT);
    }
    if (/^\/workspaces\/[^/]+\/files\/meta$/.test(path) && method === "GET") {
      return fulfilJson(route, {
        path: "README.md",
        type: "file",
        size: WORKSPACE_FILE_TEXT.totalBytes,
        mtimeMs: FIXED_NOW,
      });
    }
    if (/^\/workspaces\/[^/]+\/select$/.test(path) && method === "POST") {
      return fulfilJson(route, { workspace: WORKSPACE });
    }
    if (/^\/workspaces\/[^/]+\/sessions$/.test(path) && method === "POST") {
      return fulfilJson(route, { workspace: WORKSPACE });
    }
    if (path === "/attachments" && method === "POST") {
      return fulfilJson(route, ATTACHMENT, 201);
    }
    if (/^\/attachments\/[^/]+$/.test(path) && method === "DELETE") {
      return route.fulfill({ status: 204, body: "" });
    }
    if (/^\/attachments\/[^/]+\/content$/.test(path) && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "text/plain",
        body: "parity attachment fixture\n",
      });
    }
    if (/^\/terminal\/pty\/sessions$/.test(path)) {
      if (method === "GET") {
        const owner = url.searchParams.get("owner");
        return fulfilJson(route, owner ? [PTY_INFO] : []);
      }
      if (method === "POST") return fulfilJson(route, PTY_SNAPSHOT, 201);
    }
    const ptySession = /^\/terminal\/pty\/sessions\/([^/]+)(?:\/(read|input|resize|close))?$/.exec(
      path
    );
    if (ptySession && method === "GET" && !ptySession[2]) {
      return fulfilJson(route, PTY_SNAPSHOT);
    }
    if (ptySession && ptySession[2] === "read" && method === "GET") {
      return fulfilJson(route, {
        type: "output",
        sequence: 1,
        screen: PTY_SNAPSHOT.screen,
        totalLines: PTY_SNAPSHOT.totalLines,
      });
    }
    if (
      path === "/events/stream" ||
      path === "/sse/notices/stream" ||
      path === "/sse/events/stream"
    ) {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "cache-control": "no-store" },
        body: "",
      });
    }
    return fulfilJson(route, { message: `unmocked ${path}` }, 404);
  });
}

interface ErrorSink {
  consoleErrors: string[];
  pageErrors: string[];
}

function collectErrors(page: Page): ErrorSink {
  const sink: ErrorSink = { consoleErrors: [], pageErrors: [] };
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const location = message.location();
    sink.consoleErrors.push(
      location?.url ? `${message.text()} [${location.url}]` : message.text()
    );
  });
  page.on("pageerror", (error) => sink.pageErrors.push(`${error.name}: ${error.message}`));
  return sink;
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    const active = document.activeElement as HTMLElement | null;
    active?.blur?.();
  });
  await page.waitForTimeout(150);
  await page.evaluate(async () => {
    const readScrollTops = (): number[] =>
      Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter(
          (element) =>
            element.scrollHeight > element.clientHeight &&
            ["auto", "scroll"].includes(getComputedStyle(element).overflowY)
        )
        .map((element) => element.scrollTop);
    let previous = readScrollTops();
    let stableSamples = 0;
    const deadline = Date.now() + 2000;
    while (stableSamples < 3 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const current = readScrollTops();
      const unchanged =
        current.length === previous.length &&
        current.every((value, index) => value === previous[index]);
      stableSamples = unchanged ? stableSamples + 1 : 0;
      previous = current;
    }
  });
}

interface SurfaceCapture {
  id: string;
  route: string;
  selector: string;
  label: string;
  minTextLength?: number;
  setup?: (page: Page) => Promise<void>;
  directory?: string;
  notes?: string;
}

async function captureSurface(
  page: Page,
  errors: ErrorSink,
  options: SurfaceCapture
): Promise<void> {
  await page.goto(options.route, { waitUntil: "domcontentloaded" });
  await assertPageReady(page, {
    label: options.label,
    selector: options.selector,
    minTextLength: options.minTextLength ?? 10,
  });
  await assertNoLoadingIndicators(page, options.label);
  if (options.setup) {
    await options.setup(page);
    await assertPageReady(page, {
      label: options.label,
      selector: options.selector,
      minTextLength: options.minTextLength ?? 10,
    });
    await assertNoLoadingIndicators(page, options.label);
  }
  await settle(page);

  const renderedText = (await captureRenderedText(page.locator(options.selector))).slice(0, 400);
  const dir = options.directory ?? SURFACE_DIR;
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${options.id}.png`);
  const buffer = await page.screenshot({ fullPage: false, animations: "disabled" });
  writeFileSync(file, buffer);

  entries.push({
    id: options.id,
    plugin: "surface",
    route: options.route,
    selector: options.selector,
    file: relative(OUT, file),
    captured: true,
    capturedAt: new Date().toISOString(),
    renderedText,
    sha256: sha256(buffer),
    consoleErrors: [...errors.consoleErrors],
    pageErrors: [...errors.pageErrors],
    ...(options.notes ? { notes: options.notes } : {}),
  });
  writeManifest();
}

async function capture(
  page: Page,
  errors: ErrorSink,
  options: {
    id: string;
    plugin: string;
    route: string;
    label: string;
    selector: string;
    directory?: string;
  }
): Promise<void> {
  await captureSurface(page, errors, {
    id: options.id,
    route: options.route,
    selector: options.selector,
    label: options.label,
    directory: options.directory,
  });
}

function assertNoErrors(errors: ErrorSink, label: string): void {
  expect(
    errors.pageErrors,
    `${label} page errors:\n${errors.pageErrors.map((entry) => `- ${entry}`).join("\n")}`
  ).toEqual([]);
  expect(
    errors.consoleErrors,
    `${label} console errors:\n${errors.consoleErrors.map((entry) => `- ${entry}`).join("\n")}`
  ).toEqual([]);
}

const DEMO_PLUGIN_TEST = "captures the shared plugin contribution demo plane";
const TRAJECTORY_TEST = "captures surface: trajectory / session panel";
const WORKFLOW_TEST = "captures surface: workflow state";

function mockOptionsFor(title: string): MockHarnessOptions {
  if (title === DEMO_PLUGIN_TEST) return { includeDemoPlugin: true };
  if (title === TRAJECTORY_TEST) return { sessionSettings: true };
  if (title === WORKFLOW_TEST) return { workflowInvolved: true };
  return {};
}

test.describe("phase-8 parity screenshots", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await mockHarness(page, mockOptionsFor(testInfo.title));
  });

  for (const plugin of plugins) {
    test(`captures the ${plugin.id} plugin card after readiness`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto("/plugins", { waitUntil: "domcontentloaded" });
      await assertPageReady(page, {
        label: `plugins:${plugin.id}`,
        selector: "article.harness-card",
        minTextLength: 20,
      });

      const card = page.locator(
        `article.harness-card[data-plugin-name="${plugin.package}"]`
      );
      await expect(card).toBeVisible();
      await expect(card.locator(".harness-plugins-page__pkg")).toHaveText(
        plugin.package
      );

      const dir = join(OUT, plugin.id);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `plugins-${plugin.id}.png`);
      const buffer = await card.screenshot({ path: file, animations: "disabled" });

      entries.push({
        id: `plugins-${plugin.id}`,
        plugin: plugin.id,
        route: "/plugins",
        selector: "article.harness-card",
        file: relative(OUT, file),
        captured: true,
        capturedAt: new Date().toISOString(),
        renderedText: (await captureRenderedText(card)).slice(0, 300),
        sha256: sha256(buffer),
        consoleErrors: [...errors.consoleErrors],
        pageErrors: [...errors.pageErrors],
      });
      writeManifest();
      assertNoErrors(errors, `plugins:${plugin.id}`);
    });
  }

  test(DEMO_PLUGIN_TEST, async ({ page }) => {
    const errors = collectErrors(page);
    await capture(page, errors, {
      id: "plugin-demo",
      plugin: "shared",
      route: "/plugin-demo",
      label: "plugin-demo",
      selector: ".harness-plugin-demo",
      directory: SHARED,
    });
    assertNoErrors(errors, "plugin-demo");
  });

  test("captures the terminal plugin surface", async ({ page }) => {
    const errors = collectErrors(page);
    await capture(page, errors, {
      id: "terminal",
      plugin: "terminal",
      route: "/terminal/chat-fixture",
      label: "terminal",
      selector: ".terminal-surface",
      directory: join(OUT, "terminal"),
    });
    assertNoErrors(errors, "terminal");
  });

  test("captures the shared chat surface (files composer)", async ({ page }) => {
    const errors = collectErrors(page);
    await capture(page, errors, {
      id: "chat-shared",
      plugin: "shared",
      route: "/chat/chat-fixture",
      label: "chat-shared",
      selector: "[data-testid='chat-composer-input'] textarea",
      directory: SHARED,
    });
    assertNoErrors(errors, "chat-shared");
  });

  test("captures surface: chat conversation", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "chat",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__conversation",
      label: "chat",
      setup: async (target) => {
        const input = target.locator("[data-testid='chat-composer-input'] textarea:visible").first();
        await input.fill("Summarise the harness status.");
        await target.locator('[data-action="send"]:visible').first().click();
        await target.waitForSelector(".agent-chat__message--assistant", { timeout: 30_000 });
        await expect(
          target.locator(".agent-chat__message--assistant").first()
        ).toContainText("mock provider", { timeout: 30_000 });
        await target.waitForFunction(
          () => !document.querySelector("[data-testid='chat-composer'][data-running='true']"),
          undefined,
          { timeout: 30_000 }
        );
      },
    });
    assertNoErrors(errors, "chat");
  });

  test(TRAJECTORY_TEST, async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "trajectory",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__conversation",
      label: "trajectory",
      setup: async (target) => {
        const toggle = target.locator(".harness-session-panel__toggle");
        await expect(toggle).toBeVisible({ timeout: 30_000 });
        await toggle.click();
        const panel = target.locator(".harness-session-panel");
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await expect(panel.locator(".harness-trajectory")).toBeVisible({ timeout: 20_000 });
        await expect(panel.locator(".harness-trajectory__row").first()).toBeVisible({
          timeout: 20_000,
        });
        expect(await panel.locator(".harness-trajectory__row").count()).toBeGreaterThanOrEqual(3);
        await expect(panel.locator('[data-stat="turns"] .harness-session-panel__stat-value')).toHaveText("1", { timeout: 20_000 });
        const steps = await panel
          .locator('[data-stat="steps"] .harness-session-panel__stat-value')
          .innerText();
        expect(Number(steps)).toBeGreaterThanOrEqual(1);
        const tokens = await panel
          .locator('[data-stat="tokens"] .harness-session-panel__stat-value')
          .innerText();
        expect(tokens).toMatch(/^\d+ \/ \d+$/);
        await target.locator(`#${await toggle.getAttribute("aria-controls")}`).waitFor({
          state: "visible",
        });
      },
    });
    assertNoErrors(errors, "trajectory");
  });

  test("captures surface: workspace sidebar and file tree", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "workspace",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__conversation",
      label: "workspace",
      setup: async (target) => {
        const toggle = target.locator(".harness-chat-page__sidebar-toggle");
        await expect(toggle).toBeVisible({ timeout: 30_000 });
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        const sidebar = target.locator("#harness-chat-sidebar");
        await expect(sidebar).toBeVisible({ timeout: 20_000 });
        await expect(sidebar.locator(".harness-chat-sidebar__workspace")).toBeVisible();
        await expect(sidebar.locator(".harness-workspace-picker")).toBeVisible();
        await expect(
          sidebar.locator('.harness-file-tree__main[title="README.md"]')
        ).toBeVisible({ timeout: 20_000 });
        await expect(sidebar.locator('.harness-file-tree__main[title="src"]')).toBeVisible();
      },
    });
    assertNoErrors(errors, "workspace");
  });

  test("captures surface: terminal tabs", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "terminal-tabs",
      route: "/terminal/chat-fixture",
      selector: ".harness-terminal-tabs",
      label: "terminal-tabs",
      setup: async (target) => {
        const tabs = target.locator(".harness-terminal-tabs__tab");
        await expect(tabs.first()).toBeVisible({ timeout: 30_000 });
        await expect(tabs).toHaveCount(1);
        await expect(target.locator(".harness-terminal-tabs__screen")).toContainText(
          "npm run parity",
          { timeout: 20_000 }
        );
      },
    });
    assertNoErrors(errors, "terminal-tabs");
  });

  test("captures surface: attachments intake", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "attachments",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__conversation",
      label: "attachments",
      setup: async (target) => {
        // SAA-2818 mounts the dedicated `ngx-harness-composer-attachments` rail
        // inside the files composer and `ngx-harness-deliverable-list` above the
        // composer. Stage the fixture through the rail's own file input and let
        // the mocked POST /attachments resolve the upload into a ready card.
        const rail = target.locator(".harness-composer-attachments");
        await expect(rail).toBeVisible({ timeout: 30_000 });
        const fileInput = rail.locator('input[type="file"]');
        await expect(fileInput).toHaveCount(1);
        await fileInput.setInputFiles({
          name: "parity-attachment.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("deterministic parity attachment\n", "utf8"),
        });
        const card = rail.locator(".harness-composer-attachments__card");
        await expect(card.first()).toBeVisible({ timeout: 20_000 });
        await expect(card.first()).toContainText("parity-attachment.txt");

        // The deliverables panel reads `/sessions/chat-fixture/events`; the
        // durable log carries the `deliverable` meta for `turn-1`.
        const deliverables = target.locator(".harness-deliverables");
        await expect(deliverables).toBeVisible({ timeout: 20_000 });
        await expect(deliverables).toContainText("Parity status report");
        await expect(deliverables).toContainText("reports/parity-status.md");
      },
      notes:
        "mounted .harness-composer-attachments rail (staged parity-attachment.txt) + .harness-deliverables panel (Parity status report)",
    });
    assertNoErrors(errors, "attachments");
  });

  test(WORKFLOW_TEST, async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "workflow",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__conversation",
      label: "workflow",
      setup: async (target) => {
        const toggle = target.locator(".harness-workflow__toggle");
        await expect(toggle).toBeVisible({ timeout: 30_000 });
        await toggle.click();
        const panel = target.locator(".harness-workflow");
        await expect(panel).toBeVisible({ timeout: 20_000 });
        const tabs = panel.locator(".harness-workflow__tab");
        await expect(tabs).toHaveCount(6);
        for (const label of ["Plan", "Goal", "Schedule", "Permission", "Jobs", "Team"]) {
          await expect(tabs.filter({ hasText: label })).toHaveCount(1);
        }
        await tabs.filter({ hasText: "Jobs" }).click();
        await expect(
          panel.locator(".harness-workflow__job", { hasText: "Parity workspace indexing" })
        ).toBeVisible({ timeout: 20_000 });
      },
    });
    assertNoErrors(errors, "workflow");
  });

  test("captures surface: settings", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "settings",
      route: "/settings",
      selector: ".harness-settings-page",
      label: "settings",
      setup: async (target) => {
        await expect(target.locator(".harness-settings-page__save")).toBeVisible({
          timeout: 30_000,
        });
        await expect(
          target.locator(".harness-settings-page__current-value")
        ).toHaveText("deepseek-chat", { timeout: 20_000 });
        expect(
          await target.locator(".harness-settings-page__section").count()
        ).toBeGreaterThan(0);
      },
    });
    assertNoErrors(errors, "settings");
  });

  test("captures surface: composer", async ({ page }) => {
    const errors = collectErrors(page);
    await captureSurface(page, errors, {
      id: "composer",
      route: "/chat/chat-fixture",
      selector: ".harness-chat-page__composer",
      label: "composer",
      setup: async (target) => {
        const input = target.locator(".harness-chat-page__composer [data-testid='chat-composer-input'] textarea");
        await expect(input).toBeVisible({ timeout: 30_000 });
        await input.fill("parity composer text");
        await expect(input).toHaveValue("parity composer text");
      },
    });
    assertNoErrors(errors, "composer");
  });

  test("negative proof: readiness catches a deliberately regressed widget", async ({
    page,
  }) => {
    await page.goto("/plugins", { waitUntil: "domcontentloaded" });
    await assertPageReady(page, {
      label: "plugins:baseline",
      selector: "article.harness-card",
      minTextLength: 20,
    });

    await page.evaluate(() => {
      const stuck = document.createElement("div");
      stuck.setAttribute("aria-busy", "true");
      stuck.setAttribute("data-testid", "parity-regression");
      stuck.setAttribute("style", "width:24px;height:24px;display:block");
      stuck.textContent = "Loading…";
      document.body.appendChild(stuck);
    });

    await expect(
      assertPageReady(page, {
        label: "plugins:regressed",
        selector: "article.harness-card",
        minTextLength: 20,
        timeoutMs: 5_000,
      })
    ).rejects.toThrow(/loading\/error marker|loading\/progress element/);

    const file = join(OUT, "shared", "negative-readiness.png");
    mkdirSync(join(OUT, "shared"), { recursive: true });
    await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
    writeFileSync(
      join(OUT, "shared", "negative-readiness.json"),
      `${JSON.stringify(
        { ok: true, detected: "loading/error marker visible", at: new Date().toISOString() },
        null,
        2
      )}\n`,
      "utf8"
    );
  });

  test.afterAll(() => {
    if (!manifestWritten) writeManifest();
  });
});
