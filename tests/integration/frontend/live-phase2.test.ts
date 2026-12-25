/**
 * @module harness/tests/integration/frontend/live-phase2.test
 * @summary Phase 2 of the one live channel: git, folders, extras, browser view and install,
 * recovery, workflow run and agentic run, on both carriers over the real server, with the
 * configured token. Socket-only proofs follow: stream limit, plugin off and on, bad parameters,
 * the 64 folders limit, and the `after` cursor over a raw socket.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import {
  NgZone,
  createEnvironmentInjector,
  type EnvironmentInjector,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";
import type { HarnessError } from "@decaf-ts/harness/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import {
  DcfHarnessLiveService,
  LIVE_TRANSPORT,
  type LiveHandle,
  type LiveSink,
} from "../../../plugins/core/src/ui/services/live.service";
import { DcfHarnessGitChangesStream } from "../../../plugins/git/src/ui/transport/stream";
import { DcfHarnessFilesChangesStream } from "../../../plugins/files/src/ui/transport/changes.stream";
import { DcfHarnessFilesExtrasStream } from "../../../plugins/files/src/ui/transport/extras.stream";
import { DcfHarnessBrowserViewStream } from "../../../plugins/browser/src/ui/transport/view.stream";
import { DcfHarnessBrowserInstallStream } from "../../../plugins/browser/src/ui/transport/install.stream";
import { DcfHarnessRecoveryStream } from "../../../src/frontend/src/app/transport/recovery.stream";
import { DcfHarnessWorkflowRunStream } from "../../../src/frontend/src/app/transport/workflow-run.stream";
import { DcfHarnessAgenticRunStream } from "../../../src/frontend/src/app/transport/agentic-run.stream";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../src/ui/harness/api/harness-api.service";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "../server/server-support";
import { bootHarnessFromLib, libService } from "../server/terminal-server-support";
import { pretendHost } from "../server/browser-plugin-support";
import { archive, archiveHost, testExtra } from "../../unit/plugins/files/extras-support";
import { createWorkspace, gitCommand } from "../server/git-server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "phase2-live-token";
const GIT_PLUGIN = "@decaf-ts/harness-git";
const FILES_PLUGIN = "@decaf-ts/harness-files";
const BROWSER_PLUGIN = "@decaf-ts/harness-browser";
const RECOVERY_PLUGIN = "@decaf-ts/harness-session-auto-resume";
const root = mkdtempSync(join(tmpdir(), "harness-live-phase2-"));
const workspaceRoot = join(root, "workspace");
const outsideRoot = join(root, "outside");
const home = join(root, "home");
const ENV: Record<string, string> = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: home,
  HARNESS__TOOLS__WORKSPACE_ROOT: workspaceRoot,
  HARNESS__AUTH__TOKEN: TOKEN,
  HARNESS__GIT__POLL_MS: "50",
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const sockets: TrackedWebSocket[] = [];
const NodeWebSocket = globalThis.WebSocket;

class TrackedWebSocket extends NodeWebSocket {
  readonly sent: Array<Record<string, unknown>> = [];
  constructor(url: string | URL) {
    super(url);
    sockets.push(this);
  }
  override send(data: string): void {
    try {
      this.sent.push(JSON.parse(data) as Record<string, unknown>);
    } catch {
      // not a JSON frame of ours
    }
    super.send(data);
  }
}

interface Tab {
  readonly injector: EnvironmentInjector;
  readonly document: EventTarget & { visibilityState: string; baseURI: string };
}

const tabs: Tab[] = [];

/** One browser tab: its own injector and live service. */
function openTab(baseUrl: string, transport: "sse" | "socket"): Tab {
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    baseURI: "https://harness.example/app/",
  });
  const injector = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
      { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
      { provide: DOCUMENT, useValue: document },
      { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
      { provide: LIVE_TRANSPORT, useValue: transport },
    ],
    null as never,
    "live-phase2"
  );
  const tab = { injector, document };
  tabs.push(tab);
  return tab;
}

function recorder<D>() {
  const opened: Array<[boolean, number | undefined]> = [];
  const items: Array<{ data: D; meta: { event?: string; seq?: number } }> = [];
  const ended: Array<HarnessError | undefined> = [];
  const order: string[] = [];
  const sink: LiveSink<D> = {
    opened: (again, seq) => {
      opened.push([again, seq]);
      order.push("opened");
    },
    item: (data, meta) => {
      items.push({ data, meta });
      order.push("item");
    },
    ended: (error) => {
      ended.push(error);
      order.push("ended");
    },
  };
  return { sink, opened, items, ended, order, values: () => items.map(({ data }) => data) };
}

const until = (what: () => boolean, ms = 12_000) => waitFor(async () => what(), (done) => done, ms, 20);
const auth = () => ({ authorization: `Bearer ${TOKEN}` });

/** Enough of a browser manager for a view: frames, tabs and navigation are pretended. */
function pretendedManager() {
  let counter = 0;
  const createSession = () => {
    const handlers = new Map<string, ((payload: unknown) => void)[]>();
    return {
      on: (event: string, handler: (payload: unknown) => void) =>
        handlers.set(event, [...(handlers.get(event) ?? []), handler]),
      off: () => undefined,
      detach: async () => undefined,
      send: async (method: string) => {
        if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main" } } };
        if (method === "Page.captureScreenshot") return { data: "/9j/still" };
        if (method === "Page.getNavigationHistory") return { currentIndex: 0, entries: [{}] };
        return {};
      },
    };
  };
  const map = new Map<string, any>();
  return {
    newTab: async () => {
      let url = "about:blank";
      const id = `tab${counter++}`;
      const page = {
        url: () => url,
        title: async () => "Pretended page",
        goto: async (next: string) => void (url = next),
        mainFrame: () => page,
        on: () => undefined,
        off: () => undefined,
      };
      const tab = { id, page, cdpSession: createSession() };
      map.set(id, tab);
      return tab;
    },
    closeTab: async (id: string) => void map.delete(id),
    cleanup: async () => map.clear(),
  };
}

function seedRepo(): void {
  mkdirSync(join(workspaceRoot, "src"), { recursive: true });
  mkdirSync(outsideRoot, { recursive: true });
  symlinkSync(outsideRoot, join(workspaceRoot, "escape-link"), "dir");
  gitCommand(workspaceRoot, "init", "-q", "-b", "main");
  gitCommand(workspaceRoot, "config", "user.name", "Test User");
  gitCommand(workspaceRoot, "config", "user.email", "test@example.com");
  writeFileSync(join(workspaceRoot, "a.txt"), "a\n");
  writeFileSync(join(workspaceRoot, "src", "main.ts"), "export const a = 1;\n");
  gitCommand(workspaceRoot, "add", ".");
  gitCommand(workspaceRoot, "commit", "-q", "-m", "initial");
}

/** Creates a run that pauses at its human gate, after a trigger only. */
async function seedWorkflow(baseUrl: string): Promise<string> {
  const created = await postJson<Record<string, any>>(
    `${baseUrl}/workflows`,
    {
      name: "Phase 2 gate",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger", label: "Start" },
          { id: "human", kind: "human", label: "Approve", options: ["approve", "reject"] },
          { id: "notify", kind: "notify", label: "Notify", message: "done" },
        ],
        edges: [
          { from: "trigger", to: "human" },
          { from: "human", to: "notify" },
        ],
        entry: "trigger",
      },
    },
    auth()
  );
  expect(created.status).toBe(201);
  return created.body.id as string;
}

async function startWorkflowRun(baseUrl: string, workflowId: string): Promise<string> {
  const run = await postJson<Record<string, any>>(
    `${baseUrl}/workflows/${workflowId}/run`,
    { wait: false },
    auth()
  );
  expect(run.status).toBe(201);
  const runId = (run.body.id ?? run.body.runId) as string;
  expect(typeof runId).toBe("string");
  for (let n = 0; n < 100; n++) {
    const read = await request<Record<string, any>>(`${baseUrl}/workflows/runs/${runId}`, { headers: auth() });
    if (read.body.status === "awaiting_human") return runId;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The workflow run did not reach its gate");
}

describe("phase 2 live streams, both carriers, with a configured token", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  let workflowId = "";
  let agentProfileId = "";
  let extraHost: Awaited<ReturnType<typeof archiveHost>>;
  const good = archive({ "package/dist/a.js": "export default 1;" });

  beforeAll(async () => {
    seedRepo();
    Object.assign(process.env, ENV);
    vi.stubGlobal("WebSocket", TrackedWebSocket);
    extraHost = await archiveHost({ "/pdf": (response) => response.end(good) });
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "live-phase2" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [GIT_PLUGIN, FILES_PLUGIN, BROWSER_PLUGIN, RECOVERY_PLUGIN],
    });
    baseUrl = serverUrl(server);
    workspaceId = await createWorkspace(baseUrl, workspaceRoot, TOKEN, "Phase 2 workspace");
    await pretendHost(join(home, "externals"), ["/usr/bin/google-chrome"]);
    const views = (await libService("harness-browser-views")) as { registry: { options: { createManager: unknown } } };
    views.registry.options.createManager = pretendedManager;
    workflowId = await seedWorkflow(baseUrl);
    const agent = await postJson<Record<string, any>>(
      `${baseUrl}/agents`,
      { name: "Phase 2 Agent", persona: "Answer briefly.", provider: "mock", model: "mock-model", tools: [] },
      auth()
    );
    expect(agent.status).toBe(201);
    agentProfileId = agent.body.id as string;
  });

  afterAll(async () => {
    await server?.close();
    await extraHost?.close();
    vi.unstubAllGlobals();
    await removeDir(root);
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  afterEach(() => {
    for (const { injector } of tabs.splice(0)) injector.destroy();
    sockets.length = 0;
  });

  describe.each(["sse", "socket"] as const)("on %s", (transport) => {
    it("delivers git changes and says opened, and again after a cut on the socket", async () => {
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessGitChangesStream);
      const rec = recorder<{ path: string; status: unknown }>();
      const handle = stream.open({ workspaceId }, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.opened.length >= 1);
        expect(rec.opened[0][0]).toBe(false);
        // Let the shared poll loop send its first state before the change.
        await until(() => rec.items.length >= 1, 10_000);
        const firstBranch = `phase2-${transport}`;
        gitCommand(workspaceRoot, "checkout", "-q", "-b", firstBranch);
        await until(
          () =>
            rec.items.some(
              ({ data }) =>
                data.path === workspaceRoot &&
                (data.status as { branch?: string } | null)?.branch === firstBranch
            ),
          10_000
        );
        if (transport === "socket") {
          sockets[0].close();
          await until(() => rec.opened.length >= 2 && rec.opened.at(-1)?.[0] === true, 10_000);
          const secondBranch = `phase2-${transport}-2`;
          gitCommand(workspaceRoot, "checkout", "-q", "-b", secondBranch);
          await until(
            () =>
              rec.items.some(
                ({ data }) =>
                  data.path === workspaceRoot &&
                  (data.status as { branch?: string } | null)?.branch === secondBranch
              ),
            10_000
          );
        }
      } finally {
        handle.close();
      }
    });

    it("delivers folder changes and says opened", async () => {
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessFilesChangesStream);
      const rec = recorder<{ dirs: string[] }>();
      const handle = stream.open({ workspaceId, dirs: ["src"] }, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.opened.length >= 1);
        expect(rec.opened[0][0]).toBe(false);
        writeFileSync(join(workspaceRoot, "src", `change-${transport}.ts`), "1\n");
        await until(() => rec.items.some(({ data }) => data.dirs.includes("src")), 10_000);
      } finally {
        handle.close();
      }
    });

    it("starts the files extras with the present state, then sends the job", async () => {
      const dir = join(home, "externals", "files");
      rmSync(dir, { recursive: true, force: true });
      (await libService("harness-files-extras")).configure({
        directory: dir,
        extras: [testExtra(`${extraHost.url}/pdf`, good, "pdf")],
      });
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessFilesExtrasStream);
      const rec = recorder<Record<string, any>>();
      const handle = stream.open(undefined, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.items.length >= 1);
        expect(rec.items[0].data).toMatchObject({ id: null, state: "idle" });
        const started = await request(`${baseUrl}/files/extras/pdf/install`, {
          method: "POST",
          headers: auth(),
        });
        expect([200, 202]).toContain(started.status);
        await until(() => rec.items.some(({ data }) => data.id === "pdf"), 10_000);
      } finally {
        handle.close();
      }
    });

    it("streams a browser view: its present state, tabs and frames", async () => {
      const viewId = `view-${transport}-${Date.now()}`;
      const views = (await libService("harness-browser-views")) as {
        snapshot(): Array<{ viewId: string }>;
        close(viewId: string): Promise<void>;
      };
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessBrowserViewStream);
      const rec = recorder<Record<string, any>>();
      const handle = stream.open({ viewId }, rec.sink);
      try {
        await handle.ready;
        const answer = await postJson(
          `${baseUrl}/browser/view/${encodeURIComponent(viewId)}/open`,
          { t: "open", url: "http://127.0.0.1:9/", w: 800, h: 600, dpr: 1 },
          auth()
        );
        expect(answer.status).toBe(200);
        await until(() => rec.items.some(({ data }) => data.t === "state"), 10_000);
        await until(() => rec.items.some(({ data }) => data.t === "tabs"), 10_000);
        await until(() => rec.items.some(({ data }) => data.t === "frame"), 10_000);
        const state = rec.items.find(({ data }) => data.t === "state")!.data;
        expect(state).toMatchObject({ t: "state", title: "Pretended page" });
      } finally {
        handle.close();
        for (const entry of views.snapshot()) if (entry.viewId === viewId) await views.close(viewId);
      }
    });

    it("starts the browser install stream with the present state", async () => {
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessBrowserInstallStream);
      const rec = recorder<Record<string, any>>();
      const handle = stream.open(undefined, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.items.length >= 1);
        expect(rec.items[0].data).toMatchObject({ t: "install", state: "idle" });
      } finally {
        handle.close();
      }
    });

    it("opens recovery, reads the view on opened, and follows whole views", async () => {
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessRecoveryStream);
      const rec = recorder<Record<string, any>>();
      const events: string[] = [];
      let read: Record<string, any> | undefined;
      const sink: LiveSink<Record<string, any>> = {
        opened: (again) => {
          rec.sink.opened?.(again);
          events.push("opened");
          if (!again) {
            void request<Record<string, any>>(`${baseUrl}/session-auto-resume`, { headers: auth() }).then(
              (answer) => (read = answer.body)
            );
          }
        },
        item: (data, meta) => {
          events.push("item");
          rec.sink.item(data, meta);
        },
        ended: (error) => {
          events.push("ended");
          rec.sink.ended?.(error);
        },
      };
      const handle = stream.open(undefined, sink);
      try {
        await handle.ready;
        await until(() => read !== undefined, 10_000);
        expect(read?.policy).toBe("ask");
        const decided = await postJson<Record<string, any>>(`${baseUrl}/session-auto-resume/decide`, {}, auth());
        expect(decided.status).toBe(201);
        await until(() => rec.items.length >= 1, 10_000);
        expect(rec.items[0].data).toEqual(decided.body);
        expect(events[0]).toBe("opened");
        expect(events.indexOf("opened")).toBeLessThan(events.indexOf("item"));
      } finally {
        handle.close();
      }
    });

    it("streams a workflow run through its gate and end, each order once", async () => {
      const runId = await startWorkflowRun(baseUrl, workflowId);
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessWorkflowRunStream);
      const rec = recorder<Record<string, any>>();
      const handle = stream.open({ runId }, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.items.some(({ data }) => data.type === "workflow/gate"), 12_000);
        if (transport === "socket") {
          const last = Math.max(...rec.items.map(({ data }) => Number(data.seq)));
          sockets[0].close();
          await until(() => rec.opened.length >= 2 && rec.opened.at(-1)?.[0] === true, 10_000);
          await until(
            () => sockets.some((socket) => socket.sent.some((frame) => frame.t === "open" && frame.after === last)),
            10_000
          );
        }
        const resumed = await postJson(`${baseUrl}/workflows/runs/${runId}/resume`, { decision: "approve" }, auth());
        expect(resumed.status).toBe(201);
        await until(() => rec.items.some(({ data }) => data.type === "workflow/run-end"), 12_000);
        const seqs = rec.items.map(({ data }) => Number(data.seq));
        expect(new Set(seqs).size).toBe(seqs.length);
        expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
      } finally {
        handle.close();
      }
    });

    it("streams an agentic run transcript and end, each order once", async () => {
      const task = await postJson<Record<string, any>>(
        `${baseUrl}/tasks`,
        { title: `agentic ${transport}` },
        auth()
      );
      expect(task.status).toBe(201);
      const routed = await postJson<Record<string, any>>(
        `${baseUrl}/tasks/${task.body.id}/route`,
        { target: "agent", agentProfileId, wait: true },
        auth()
      );
      expect(routed.status).toBe(201);
      const runId = routed.body.runId as string;
      expect(typeof runId).toBe("string");
      const tab = openTab(baseUrl, transport);
      const stream = tab.injector.get(DcfHarnessAgenticRunStream);
      const rec = recorder<Record<string, any>>();
      const handle = stream.open({ runId }, rec.sink);
      try {
        await handle.ready;
        await until(() => rec.ended.length >= 1, 12_000);
        const items = rec.items.map(({ data }) => data);
        expect(items.some((item) => item.type === "agentic/state")).toBe(true);
        expect(items.some((item) => item.type === "agentic/run-end")).toBe(true);
        const seqs = items.map((item) => item.seq).filter((seq): seq is number => typeof seq === "number");
        expect(new Set(seqs).size).toBe(seqs.length);
        const service = await libService<{
          streamFrom(
            runId: string,
            after: number | undefined
          ): {
            subscribe(observer: {
              next: (frame: Record<string, any>) => void;
              error: (error: unknown) => void;
              complete: () => void;
            }): { unsubscribe(): void };
          };
        }>("harness-agentic-runs");
        const cursor = Math.min(...seqs);
        const replayed: Array<Record<string, any>> = [];
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("agentic streamFrom did not complete")), 5_000);
          service.streamFrom(runId, cursor).subscribe({
            next: (frame) => replayed.push(frame),
            error: (error) => {
              clearTimeout(timer);
              reject(error);
            },
            complete: () => {
              clearTimeout(timer);
              resolve();
            },
          });
        });
        expect(replayed[0]?.type).toBe("agentic/state");
        expect(
          replayed
            .filter((frame) => typeof frame.seq === "number")
            .every((frame) => Number(frame.seq) > cursor),
          "the agentic source replays only orders after its cursor"
        ).toBe(true);
        expect(replayed.some((frame) => frame.type === "agentic/run-end")).toBe(true);
      } finally {
        handle.close();
      }
    });
  });

  it("closes hello without the configured token with 4401", async () => {
    const socket = new WebSocketClient(`${baseUrl.replace(/^http/, "ws")}/live`);
    const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)));
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    socket.send(JSON.stringify({ t: "hello", v: 1 }));
    expect(await closed).toBe(4401);
  });

  it("a workspace holds 64 folder change streams and refuses the 65th on the socket", async () => {
    const first = openTab(baseUrl, "socket");
    const second = openTab(baseUrl, "socket");
    const firstStream = first.injector.get(DcfHarnessFilesChangesStream);
    const secondStream = second.injector.get(DcfHarnessFilesChangesStream);
    const handles: LiveHandle[] = [];
    try {
      for (let n = 0; n < 63; n++) {
        const rec = recorder<{ dirs: string[] }>();
        const handle = firstStream.open({ workspaceId, dirs: ["src"] }, rec.sink);
        handles.push(handle);
        await handle.ready;
      }
      const last = recorder<{ dirs: string[] }>();
      const lastHandle = secondStream.open({ workspaceId, dirs: ["src"] }, last.sink);
      handles.push(lastHandle);
      await lastHandle.ready;
      const over = recorder<{ dirs: string[] }>();
      const overHandle = secondStream.open({ workspaceId, dirs: ["src"] }, over.sink);
      handles.push(overHandle);
      await expect(overHandle.ready).rejects.toMatchObject({ code: 429 });
      expect(over.ended.at(-1)?.code).toBe(429);
    } finally {
      for (const handle of handles) handle.close();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  });

  it("a plugin turned off ends its streams with 404, and on again reopens on the same socket", async () => {
    const tab = openTab(baseUrl, "socket");
    const stream = tab.injector.get(DcfHarnessGitChangesStream);
    const first = recorder<{ path: string; status: unknown }>();
    const firstHandle = stream.open({ workspaceId }, first.sink);
    await firstHandle.ready;
    try {
      const disabled = await request(`${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/disable`, {
        method: "POST",
        headers: auth(),
      });
      expect(disabled.status).toBe(201);
      await until(() => first.ended.length === 1, 10_000);
      expect(first.ended[0]?.code).toBe(404);
      const enabled = await request(`${baseUrl}/plugins/${encodeURIComponent(GIT_PLUGIN)}/enable`, {
        method: "POST",
        headers: auth(),
      });
      expect(enabled.status).toBe(201);
      const second = recorder<{ path: string; status: unknown }>();
      const secondHandle = stream.open({ workspaceId }, second.sink);
      try {
        await secondHandle.ready;
        expect(sockets).toHaveLength(1);
      } finally {
        secondHandle.close();
      }
    } finally {
      firstHandle.close();
    }
  });

  it("refuses bad parameters with the route's error", async () => {
    const tab = openTab(baseUrl, "socket");
    const codeOf = async (stream: { open(params: unknown, sink: LiveSink<any>): LiveHandle }, params: unknown, code: number) => {
      const rec = recorder<unknown>();
      const handle = stream.open(params, rec.sink);
      await expect(handle.ready).rejects.toMatchObject({ code });
      expect(rec.ended).toHaveLength(1);
      expect(rec.ended[0]?.code).toBe(code);
    };
    const git = tab.injector.get(DcfHarnessGitChangesStream);
    await codeOf(git, { workspaceId: "missing-workspace" }, 404);
    await codeOf(git, {}, 400);
    const files = tab.injector.get(DcfHarnessFilesChangesStream);
    await codeOf(files, { workspaceId, dirs: ["../x"] }, 400);
    await codeOf(files, { workspaceId, dirs: ["escape-link"] }, 403);
    const view = tab.injector.get(DcfHarnessBrowserViewStream);
    await codeOf(view, { viewId: "v".repeat(129) }, 410);
    const workflow = tab.injector.get(DcfHarnessWorkflowRunStream);
    await codeOf(workflow, {}, 400);
    await codeOf(workflow, { runId: "missing-workflow-run" }, 404);
    const agentic = tab.injector.get(DcfHarnessAgenticRunStream);
    await codeOf(agentic, { runId: "missing-agentic-run" }, 404);
  });

  it("a reopened workflow run and agentic run follow from after, each order once", async () => {
    const workflowRunId = await startWorkflowRun(baseUrl, workflowId);
    await postJson(`${baseUrl}/workflows/runs/${workflowRunId}/resume`, { decision: "approve" }, auth());
    for (let n = 0; n < 100; n++) {
      const read = await request<Record<string, any>>(`${baseUrl}/workflows/runs/${workflowRunId}`, {
        headers: auth(),
      });
      if (["succeeded", "failed", "cancelled"].includes(read.body.status)) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const task = await postJson<Record<string, any>>(
      `${baseUrl}/tasks`,
      { title: "agentic after" },
      auth()
    );
    const routed = await postJson<Record<string, any>>(
      `${baseUrl}/tasks/${task.body.id}/route`,
      { target: "agent", agentProfileId, wait: true },
      auth()
    );
    expect(routed.status).toBe(201);
    const agenticRunId = routed.body.runId as string;

    const collectAfter = (name: string, params: Record<string, unknown>, after: number) =>
      new Promise<{ seqs: number[]; done: boolean }>((resolve, reject) => {
        const socket = new WebSocketClient(`${baseUrl.replace(/^http/, "ws")}/live`);
        const seqs: number[] = [];
        const timer = setTimeout(() => {
          socket.terminate();
          reject(new Error(`The "${name}" stream did not end`));
        }, 15_000);
        socket.on("error", reject);
        socket.on("open", () => socket.send(JSON.stringify({ t: "hello", v: 1, token: TOKEN })));
        socket.on("message", (raw) => {
          const frame = JSON.parse(String(raw)) as Record<string, any>;
          if (frame.t === "ready") {
            socket.send(JSON.stringify({ t: "open", id: 1, name, params, after }));
          } else if (frame.t === "item") {
            if (typeof frame.seq === "number") seqs.push(frame.seq);
          } else if (frame.t === "end") {
            clearTimeout(timer);
            socket.close();
            resolve({ seqs, done: true });
          } else if (frame.t === "error") {
            clearTimeout(timer);
            socket.close();
            reject(new Error(`The "${name}" stream failed: ${frame.code} ${frame.message}`));
          }
        });
      });

    const workflow = await collectAfter("workflow.run", { runId: workflowRunId }, 1);
    expect(workflow.done).toBe(true);
    expect(workflow.seqs.length).toBeGreaterThan(0);
    expect(workflow.seqs.every((seq) => seq > 1)).toBe(true);
    expect(new Set(workflow.seqs).size).toBe(workflow.seqs.length);

    const agentic = await collectAfter("agentic.run", { runId: agenticRunId }, 1);
    expect(agentic.done).toBe(true);
    expect(agentic.seqs.length).toBeGreaterThan(0);
    expect(agentic.seqs.every((seq) => seq > 1)).toBe(true);
    expect(new Set(agentic.seqs).size).toBe(agentic.seqs.length);
  });

  it("lists the eight phase 2 streams with descriptions, read from the server catalogue", async () => {
    const live = await libService<{ find(name: string): { description?: string } | undefined }>("harness-live");
    const names = [
      "git.changes",
      "files.changes",
      "files.extras",
      "browser.view",
      "browser.install",
      "recovery",
      "workflow.run",
      "agentic.run",
    ];
    for (const name of names) {
      const stream = live.find(name);
      expect(stream, name).toBeDefined();
      expect(stream?.description?.trim().length ?? 0, name).toBeGreaterThan(8);
      expect(stream?.description).not.toContain("No description provided");
    }
  });

  it("keeps one socket for the eight phase 2 streams of one tab", async () => {
    const workflowRunId = await startWorkflowRun(baseUrl, workflowId);
    const task = await postJson<Record<string, any>>(
      `${baseUrl}/tasks`,
      { title: "agentic one socket" },
      auth()
    );
    const routed = await postJson<Record<string, any>>(
      `${baseUrl}/tasks/${task.body.id}/route`,
      { target: "agent", agentProfileId, wait: true },
      auth()
    );
    expect(routed.status).toBe(201);
    const viewId = `view-multi-${Date.now()}`;
    const tab = openTab(baseUrl, "socket");
    const handles: LiveHandle[] = [];
    const rec = recorder<unknown>();
    const entries: Array<[{ open(p: unknown, s: LiveSink<any>): LiveHandle }, unknown]> = [
      [tab.injector.get(DcfHarnessGitChangesStream), { workspaceId }],
      [tab.injector.get(DcfHarnessFilesChangesStream), { workspaceId, dirs: ["src"] }],
      [tab.injector.get(DcfHarnessFilesExtrasStream), undefined],
      [tab.injector.get(DcfHarnessBrowserViewStream), { viewId }],
      [tab.injector.get(DcfHarnessBrowserInstallStream), undefined],
      [tab.injector.get(DcfHarnessRecoveryStream), undefined],
      [tab.injector.get(DcfHarnessWorkflowRunStream), { runId: workflowRunId }],
      [tab.injector.get(DcfHarnessAgenticRunStream), { runId: routed.body.runId }],
    ];
    try {
      for (const [stream, params] of entries) handles.push(stream.open(params, rec.sink));
      await Promise.all(handles.map((handle) => handle.ready));
      expect(tab.injector.get(DcfHarnessLiveService).transport).toBe("socket");
      expect(sockets).toHaveLength(1);
      expect(sockets[0].sent.filter((frame) => frame.t === "open")).toHaveLength(8);
    } finally {
      for (const handle of handles) handle.close();
    }
  });
});
