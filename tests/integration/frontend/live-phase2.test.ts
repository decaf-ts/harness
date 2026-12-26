/**
 * @module harness/tests/integration/frontend/live-phase2.test
 * @summary Phase 2 of the one live channel, browser side: browser view and install on both
 * carriers over the real server, with the configured token.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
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
import {
  DcfHarnessLiveService,
  LIVE_TRANSPORT,
  type LiveHandle,
  type LiveSink,
} from "../../../plugins/core/src/ui/services/live.service";
import { DcfHarnessBrowserViewStream } from "../../../plugins/browser/src/ui/transport/view.stream";
import { DcfHarnessBrowserInstallStream } from "../../../plugins/browser/src/ui/transport/install.stream";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../src/ui/harness/api/harness-api.service";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, serverUrl } from "../server/server-support";
import { bootHarnessFromLib, libService } from "../server/terminal-server-support";
import { pretendHost } from "../server/browser-plugin-support";
import { createWorkspace, gitCommand } from "../server/git-server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "phase2-live-token";
const BROWSER_PLUGIN = "@decaf-ts/harness-browser";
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

describe("phase 2 browser live streams, both carriers, with a configured token", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    seedRepo();
    Object.assign(process.env, ENV);
    vi.stubGlobal("WebSocket", TrackedWebSocket);
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "live-phase2" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [BROWSER_PLUGIN],
    });
    baseUrl = serverUrl(server);
    await createWorkspace(baseUrl, workspaceRoot, TOKEN, "Phase 2 workspace");
    await pretendHost(join(home, "externals"), ["/usr/bin/google-chrome"]);
    const views = (await libService("harness-browser-views")) as { registry: { options: { createManager: unknown } } };
    views.registry.options.createManager = pretendedManager;
  });

  afterAll(async () => {
    await server?.close();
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
  });

  it("refuses bad parameters with the route's error", async () => {
    const tab = openTab(baseUrl, "socket");
    const rec = recorder<unknown>();
    const stream = tab.injector.get(DcfHarnessBrowserViewStream);
    const handle = stream.open({ viewId: "v".repeat(129) }, rec.sink);
    await expect(handle.ready).rejects.toMatchObject({ code: 410 });
    expect(rec.ended).toHaveLength(1);
    expect(rec.ended[0]?.code).toBe(410);
  });

  it("lists the two browser streams with descriptions, read from the server catalogue", async () => {
    const live = await libService<{ find(name: string): { description?: string } | undefined }>("harness-live");
    for (const name of ["browser.view", "browser.install"]) {
      const stream = live.find(name);
      expect(stream, name).toBeDefined();
      expect(stream?.description?.trim().length ?? 0, name).toBeGreaterThan(8);
      expect(stream?.description).not.toContain("No description provided");
    }
  });

  it("keeps one socket for the two browser streams of one tab", async () => {
    const viewId = `view-multi-${Date.now()}`;
    const tab = openTab(baseUrl, "socket");
    const handles: LiveHandle[] = [];
    const rec = recorder<unknown>();
    const entries: Array<[{ open(p: unknown, s: LiveSink<any>): LiveHandle }, unknown]> = [
      [tab.injector.get(DcfHarnessBrowserViewStream), { viewId }],
      [tab.injector.get(DcfHarnessBrowserInstallStream), undefined],
    ];
    try {
      for (const [stream, params] of entries) handles.push(stream.open(params, rec.sink));
      await Promise.all(handles.map((handle) => handle.ready));
      expect(tab.injector.get(DcfHarnessLiveService).transport).toBe("socket");
      expect(sockets).toHaveLength(1);
      expect(sockets[0].sent.filter((frame) => frame.t === "open")).toHaveLength(2);
    } finally {
      for (const handle of handles) handle.close();
    }
  });
});
