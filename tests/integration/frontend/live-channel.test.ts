/**
 * @module harness/tests/integration/frontend/live-channel.test
 * @summary The live channel over the whole real path: the server with its services and plugins, and
 * the classes of the screen over the WebSocket of Node, with `LIVE_TRANSPORT` at `"socket"`.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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
import { LIVE_LIMITS, type HarnessError, type HarnessNotice } from "@decaf-ts/harness/shared";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";
import type { AddressInfo } from "node:net";
import {
  DcfHarnessLiveService,
  LIVE_TRANSPORT,
  type LiveSink,
} from "../../../plugins/core/src/ui/services/live.service";
import { DcfHarnessLiveStream } from "../../../plugins/core/src/ui/services/live-stream";
import { DcfHarnessNoticesStream } from "../../../plugins/core/src/ui/services/notices-stream";
import { DcfHarnessTerminalStream } from "../../../plugins/terminal/src/ui/transport/stream";
import type { TerminalStreamEvent } from "../../../plugins/terminal/src/shared/live";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../src/ui/harness/api/harness-api.service";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, postJson, resetHarnessProcessState, serverUrl } from "../server/server-support";
import { bootHarnessFromLib } from "../server/terminal-server-support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const root = mkdtempSync(join(tmpdir(), "harness-live-channel-"));
const TOKEN = "live-channel-token";
const ENV: Record<string, string> = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: join(root, "home"),
  HARNESS__TOOLS__WORKSPACE_ROOT: root,
  HARNESS__AUTH__TOKEN: TOKEN,
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);

let nodePty = process.platform !== "win32";
try {
  require.resolve("node-pty");
} catch {
  nodePty = false;
}

/** The sockets the page opened. */
const sockets: WebSocket[] = [];
const NodeWebSocket = globalThis.WebSocket;

interface Tab {
  readonly injector: EnvironmentInjector;
  readonly document: EventTarget & { visibilityState: string };
}

const tabs: Tab[] = [];

/** One browser tab: its own injector, so its own live service. */
function openTab(baseUrl: string): Tab {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const injector = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
      { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
      { provide: DOCUMENT, useValue: document },
      { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
      { provide: LIVE_TRANSPORT, useValue: "socket" },
    ],
    null as never,
    "live-channel"
  );
  const tab = { injector, document };
  tabs.push(tab);
  return tab;
}

function recorder<D>() {
  const opened: boolean[] = [];
  const items: D[] = [];
  const ended: Array<HarnessError | undefined> = [];
  const sink: LiveSink<D> = {
    opened: (again) => opened.push(again),
    item: (data) => items.push(data),
    ended: (error) => ended.push(error),
  };
  return { sink, opened, items, ended };
}

const until = (what: () => boolean, ms = 10_000) => waitFor(async () => what(), (done) => done, ms, 10);

beforeAll(() => {
  Object.assign(process.env, ENV);
  vi.stubGlobal(
    "WebSocket",
    class extends NodeWebSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    }
  );
});

afterEach(() => {
  for (const { injector } of tabs.splice(0)) injector.destroy();
  sockets.length = 0;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await removeDir(root);
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("live channel, over a real server", () => {
  type Server = Awaited<ReturnType<typeof bootHarness>>;
  let server: Server;
  let baseUrl = "";
  const PLUGIN = "harness-live-fixture";

  class TickStream extends DcfHarnessLiveStream<{ every: number }, number> {
    protected readonly name = "tick";
    protected openSse(): void {
      throw new Error("the socket carries it");
    }
  }

  const boot = (port: number): Promise<Server> =>
    bootHarness({
      persistence: { adapter: "fs", alias: "live-channel", root: join(root, "data") } as never,
      port,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      pluginDirs: [join(root, PLUGIN)],
      enabledPlugins: [PLUGIN],
    });

  beforeAll(async () => {
    // A plugin written by someone else: plain ESM, the capability every live stream needs, no base class of ours.
    mkdirSync(join(root, PLUGIN));
    writeFileSync(
      join(root, PLUGIN, "package.json"),
      JSON.stringify({
        name: PLUGIN,
        version: "1.0.0",
        type: "module",
        decaf: { plugin: { apiVersion: 2, id: "live-fixture", capabilities: ["controllers"], entry: "./index.mjs" } },
      })
    );
    writeFileSync(
      join(root, PLUGIN, "index.mjs"),
      `class Tick {
  name = "tick";
  params(raw) {
    if (!(raw?.every > 0)) throw Object.assign(new Error("every is required"), { code: 400 });
    return raw;
  }
  connect({ every }, link) {
    let n = 0;
    const timer = setInterval(() => link.send(++n), every);
    return () => clearInterval(timer);
  }
}
export const bundles = [{ name: "tick", register: (ctx) => ctx.effect(ctx.registerLive(new Tick())) }];
`
    );
    server = await boot(0);
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
  });

  async function newSession(title: string): Promise<string> {
    const created = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      { title },
      { Authorization: `Bearer ${TOKEN}` }
    );
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  const names = (notices: HarnessNotice[], sessionId: string) =>
    notices.filter((notice) => "sessionId" in notice && notice.sessionId === sessionId).map(({ type }) => type);

  it("a hidden tab keeps its socket and still receives notices", async () => {
    const tab = openTab(baseUrl);
    const seen = recorder<HarnessNotice>();
    await tab.injector.get(DcfHarnessNoticesStream).open(undefined, seen.sink).ready;
    tab.document.visibilityState = "hidden";
    tab.document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 600));
    const sessionId = await newSession("while hidden");
    await until(() => names(seen.items, sessionId).includes("session-created"));
    expect(sockets).toHaveLength(1);
    expect(sockets[0].readyState).toBe(1);
    expect(seen.opened).toEqual([false]);
  });

  it("eight tabs hold one socket each and all hear the same notice", async () => {
    const all = Array.from({ length: 8 }, () => {
      const seen = recorder<HarnessNotice>();
      return { seen, handle: openTab(baseUrl).injector.get(DcfHarnessNoticesStream).open(undefined, seen.sink) };
    });
    await Promise.all(all.map(({ handle }) => handle.ready));
    const sessionId = await newSession("eight");
    await until(() => all.every(({ seen }) => names(seen.items, sessionId).includes("session-created")));
    expect(sockets).toHaveLength(8);
  });

  it("the refusal of one stream reaches its screen and leaves the others", async () => {
    const live = openTab(baseUrl).injector.get(DcfHarnessLiveService);
    const [bad, good] = [recorder<number>(), recorder<number>()];
    const refused = new TickStream(live).open({ every: 0 }, bad.sink);
    new TickStream(live).open({ every: 20 }, good.sink);
    await expect(refused.ready).rejects.toMatchObject({ code: 400 });
    expect(bad.ended[0]?.message).toContain("every is required");
    await until(() => good.items.length > 3);
    expect(good.items.slice(0, 4)).toEqual([1, 2, 3, 4]);
  });

  it("a plugin turned off ends its streams, and on again they open on the same socket", async () => {
    const live = openTab(baseUrl).injector.get(DcfHarnessLiveService);
    const tick = new TickStream(live);
    const [first, second] = [recorder<number>(), recorder<number>()];
    await tick.open({ every: 20 }, first.sink).ready;
    await server.loader.disable(PLUGIN);
    await until(() => first.ended.length === 1);
    expect(first.ended[0]?.code).toBe(404);
    const count = first.items.length;
    const off = recorder<number>();
    await expect(tick.open({ every: 20 }, off.sink).ready).rejects.toMatchObject({ code: 404 });
    await server.loader.enable(PLUGIN);
    await tick.open({ every: 20 }, second.sink).ready;
    await until(() => second.items.length > 1);
    expect(first.items).toHaveLength(count);
    expect(sockets).toHaveLength(1);
  });

  it("opens every stream again after the server restarts", async () => {
    const tab = openTab(baseUrl);
    const [notices, ticks] = [recorder<HarnessNotice>(), recorder<number>()];
    await tab.injector.get(DcfHarnessNoticesStream).open(undefined, notices.sink).ready;
    await new TickStream(tab.injector.get(DcfHarnessLiveService)).open({ every: 20 }, ticks.sink).ready;
    const { port } = new URL(baseUrl);
    await server.close();
    expect(ticks.ended).toEqual([]);
    resetHarnessProcessState();
    server = await boot(Number(port));
    await until(() => notices.opened.length === 2 && ticks.opened.length === 2, 20_000);
    expect([notices.opened, ticks.opened]).toEqual([[false, true], [false, true]]);
    expect([notices.ended, ticks.ended]).toEqual([[], []]);
    const sessionId = await newSession("after the restart");
    await until(() => names(notices.items, sessionId).includes("session-created"));
    expect(names(notices.items, sessionId).filter((type) => type === "session-created")).toHaveLength(1);
  });

  it("a page that leaves takes its subscription with it", async () => {
    const tab = openTab(baseUrl);
    const seen = recorder<HarnessNotice>();
    const handle = tab.injector.get(DcfHarnessNoticesStream).open(undefined, seen.sink);
    await handle.ready;
    handle.close();
    const sessionId = await newSession("after the close");
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(names(seen.items, sessionId)).toEqual([]);
    expect(sockets[0].readyState).toBe(1);
  });
});

describe("live channel, a probe with frames still arriving", () => {
  let server: WebSocketServer;
  let url = "";

  beforeAll(async () => {
    server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    await new Promise<void>((resolve) => server.once("listening", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    server.on("connection", (socket) => {
      socket.on("message", (raw) => {
        const frame = JSON.parse(String(raw)) as { t: string; id?: number };
        if (frame.t === "hello") socket.send(JSON.stringify({ t: "ready", v: 1 }));
        if (frame.t === "open") socket.send(JSON.stringify({ t: "opened", id: frame.id }));
      });
      const timer = setInterval(() => socket.send(JSON.stringify({ t: "item", id: 1, data: 1 })), 50);
      socket.on("close", () => clearInterval(timer));
      socket.on("error", () => undefined);
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("keeps the socket when items arrive while it waits for alive", async () => {
    const tab = openTab(url);
    const live = tab.injector.get(DcfHarnessLiveService);
    const seen = recorder<number>();
    await live.open("tick", {}, seen.sink).ready;
    tab.document.visibilityState = "hidden";
    tab.document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    tab.document.visibilityState = "visible";
    tab.document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, LIVE_LIMITS.probeMs + 400));
    expect(sockets).toHaveLength(1);
    expect(seen.ended).toEqual([]);
    expect(seen.items.length).toBeGreaterThan(50);
  });
});

describe.skipIf(!nodePty)("terminals on the live channel, with the built server and plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const PLUGIN = "@decaf-ts/harness-terminal";

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "live-terminal" } as never,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [PLUGIN],
    });
    baseUrl = serverUrl(server);
  });
  afterAll(() => server?.close());

  const command = (client: string, name: string, body: object) =>
    postJson(`${baseUrl}/terminal/live/${client}/${name}`, body, { Authorization: `Bearer ${TOKEN}` });

  const text = (events: TerminalStreamEvent[], id: string) =>
    events.map((event) => ((event.type === "data" || event.type === "replay") && event.id === id ? event.data : "")).join("");

  it("a shell answers on the socket while the keys go by HTTP, and leaves with the plugin", async () => {
    const terminals = openTab(baseUrl).injector.get(DcfHarnessTerminalStream);
    const seen = recorder<TerminalStreamEvent>();
    await terminals.open({ client: "page-1" }, seen.sink).ready;
    await until(() => seen.items.some(({ type }) => type === "list"));
    expect(seen.items[0]).toEqual({ type: "ready", client: "page-1" });
    expect((await command("page-1", "attach", { id: "t1", cols: 80, rows: 24 })).status).toBeLessThan(300);
    await command("page-1", "input", { id: "t1", data: "echo li''ve-$((40+2))\r" });
    await until(() => text(seen.items, "t1").includes("live-42"));

    // Another opening of the same page gets what the shell wrote.
    const back = recorder<TerminalStreamEvent>();
    await terminals.open({ client: "page-1" }, back.sink).ready;
    await until(() => text(back.items, "t1").includes("live-42"));
    expect(back.items.some(({ type }) => type === "replay")).toBe(true);
    // The one it replaced is told once, and the two do not take turns for ever.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect([seen.opened, seen.ended]).toEqual([[false], [undefined]]);
    expect([back.opened, back.ended]).toEqual([[false], []]);

    await server.loader.disable(PLUGIN);
    await until(() => back.ended.length === 1);
    expect(back.ended[0]?.code).toBe(404);
    expect(sockets).toHaveLength(1);
  });
});
