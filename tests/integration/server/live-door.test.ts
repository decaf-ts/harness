/**
 * @module harness/tests/integration/server/live-door.test
 * @summary The way in of the live channel over real sockets: who may enter, what a page may send and
 * how a socket ends. The access cases run on the real server; the ones that wait run on the door
 * alone, with short times.
 */
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, readdirSync } from "node:fs";
import { createServer, request, type IncomingMessage, type Server } from "node:http";
import { connect as connectTcp, createServer as createNetServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { LiveService } from "../../../src/backend/core/live/LiveService";
import { LiveDoor, type LiveDoorOptions } from "../../../src/backend/server/live/LiveDoor";
import { createSourceRules, createTokenRule } from "../../../src/backend/server/bootstrap";
import { LIVE_LIMITS, type LiveLinkLike, type LiveServerFrame } from "../../../src/shared/live";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const TOKEN = "tok-live-3f9a71c2";
const LISTED = "http://localhost:4210";
const opened = new Set<WebSocket>();

interface Page {
  readonly socket: WebSocket;
  readonly frames: LiveServerFrame[];
  readonly closed: Promise<{ code: number; reason: string }>;
  say(frame: unknown): void;
  got(match: (frame: LiveServerFrame) => boolean): Promise<LiveServerFrame>;
}

function page(url: string, options: WebSocket.ClientOptions = {}): Page {
  const socket = new WebSocket(`${url.replace(/^http/, "ws")}/live`, options);
  opened.add(socket);
  const frames: LiveServerFrame[] = [];
  socket.on("message", (data) => frames.push(JSON.parse(String(data)) as LiveServerFrame));
  socket.on("error", () => undefined);
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    socket.on("close", (code, reason) => resolve({ code, reason: String(reason) }))
  );
  return {
    socket,
    frames,
    closed,
    say: (frame) => socket.send(typeof frame === "string" ? frame : JSON.stringify(frame)),
    got: async (match, timeout = 5_000) => {
      await waitFor(async () => frames.some(match), (found) => found, timeout, 5);
      return frames.find(match)!;
    },
  };
}

async function enter(url: string, token?: string, options?: WebSocket.ClientOptions): Promise<Page> {
  const tab = page(url, options);
  await new Promise((resolve, reject) => {
    tab.socket.once("open", resolve);
    tab.socket.once("error", reject);
  });
  tab.say({ t: "hello", v: 1, ...(token ? { token } : {}) });
  await tab.got(({ t }) => t === "ready");
  return tab;
}

/** The answer to an upgrade, as a program that chooses every header sees it. */
function upgrade(url: string, headers: Record<string, string>, path = "/live"): Promise<number> {
  const { port } = new URL(url);
  return new Promise((resolve, reject) => {
    const asked = request({
      host: "127.0.0.1",
      port,
      path,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
        ...headers,
      },
    });
    asked.on("upgrade", (response: IncomingMessage, socket) => {
      socket.destroy();
      resolve(response.statusCode!);
    });
    asked.on("response", (response) => {
      response.resume();
      resolve(response.statusCode!);
    });
    asked.on("error", reject);
    asked.end();
  });
}

/** One plain HTTP request that offers `h2c`, answered as a normal request. */
function plain(
  port: string,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body = ""
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const asked = request({
      host: "127.0.0.1",
      port: Number(port),
      method,
      path,
      headers: {
        Connection: "Upgrade, HTTP2-Settings",
        Upgrade: "h2c",
        "HTTP2-Settings": "AAMAAABkAAQAAP__",
        ...headers,
        ...(body ? { "Content-Length": String(Buffer.byteLength(body)) } : {}),
      },
    });
    asked.on("upgrade", (response: IncomingMessage, socket) => {
      socket.destroy();
      resolve({ status: response.statusCode!, body: "" });
    });
    asked.on("response", (response) => {
      let text = "";
      response.on("data", (part) => (text += String(part)));
      response.on("end", () => resolve({ status: response.statusCode!, body: text }));
    });
    asked.on("error", reject);
    asked.end(body);
  });
}

/** A TCP proxy that passes the page to the server and lets the server's bytes arrive slowly. */
async function throttledProxy(
  url: string,
  bytes: number,
  everyMs: number
): Promise<{ url: string; close: () => Promise<void> }> {
  const target = new URL(url);
  const proxy = createNetServer();
  const sockets = new Set<Socket>();
  proxy.on("connection", (client) => {
    sockets.add(client);
    client.on("close", () => sockets.delete(client));
    const upstream = connectTcp(Number(target.port), target.hostname);
    sockets.add(upstream);
    upstream.on("close", () => sockets.delete(upstream));
    const queue: Buffer[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pump = (): void => {
      if (!queue.length) {
        timer = undefined;
        return;
      }
      const head = queue[0];
      const take = Math.min(bytes, head.length);
      let chunk: Buffer;
      if (take === head.length) chunk = queue.shift()!;
      else {
        chunk = head.subarray(0, take);
        queue[0] = head.subarray(take);
      }
      client.write(chunk);
      timer = setTimeout(pump, everyMs);
    };
    upstream.on("data", (part: Buffer) => {
      queue.push(part);
      timer ??= setTimeout(pump, 0);
    });
    upstream.on("close", () => client.destroy());
    upstream.on("error", () => client.destroy());
    let head = Buffer.alloc(0);
    let opened = false;
    client.on("data", (part: Buffer) => {
      if (opened) {
        upstream.write(part);
        return;
      }
      head = Buffer.concat([head, part]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      // The door judges the Host of the server it listens on, which is not the port of this proxy.
      const text = head
        .subarray(0, end)
        .toString("utf8")
        .replace(/(Host:\s*[^:\r\n]+:)\d+/i, `$1${target.port}`);
      upstream.write(Buffer.concat([Buffer.from(text, "utf8"), head.subarray(end)]));
      opened = true;
    });
    client.on("close", () => {
      clearTimeout(timer);
      upstream.destroy();
    });
    client.on("error", () => upstream.destroy());
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const port = (proxy.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        proxy.close(() => resolve());
      }),
  };
}

/** A Node on this machine whose HTTP server has no `shouldUpgradeCallback`, if there is one. */
function legacyNode(): string | undefined {
  const home = process.env.HOME ?? "";
  const candidates = [process.execPath];
  try {
    for (const version of readdirSync(join(home, ".nvm", "versions", "node"))) {
      candidates.push(join(home, ".nvm", "versions", "node", version, "bin", "node"));
    }
  } catch {
    // no nvm on this machine
  }
  return candidates.find((node) => {
    try {
      const out = execFileSync(
        node,
        [
          "-e",
          "const s=require('http').createServer();process.stdout.write(process.versions.node + ':' + typeof s.shouldUpgradeCallback)",
        ],
        { encoding: "utf8", timeout: 5_000 }
      );
      const [version, callback] = out.split(":");
      return Number(version.split(".")[0]) >= 22 && callback !== "function";
    } catch {
      return false;
    }
  });
}

afterEach(() => {
  for (const socket of opened) socket.terminate();
  opened.clear();
});

describe("live channel of the real server", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-live-door-"));
  const ENV: Record<string, string> = {
    HARNESS__LLM__PROVIDER: "mock",
    HARNESS__HOME: join(root, "home"),
    HARNESS__TOOLS__WORKSPACE_ROOT: root,
    HARNESS__AUTH__TOKEN: TOKEN,
    HARNESS__CORS__ORIGINS__0: LISTED,
    LOGGING__LEVEL: "debug",
  };
  const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let url = "";
  const links: LiveLinkLike[] = [];
  let printed = "";
  const restore: Array<() => void> = [];

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    for (const name of ["log", "debug", "info", "warn", "error", "trace"] as const) {
      const spy = vi.spyOn(console, name).mockImplementation((...args) => void (printed += `${args.map(String).join(" ")}\n`));
      restore.push(() => spy.mockRestore());
    }
    for (const stream of [process.stdout, process.stderr]) {
      const write = stream.write.bind(stream);
      stream.write = ((chunk: unknown, ...rest: unknown[]) => {
        printed += String(chunk);
        return (write as (...args: unknown[]) => boolean)(chunk, ...rest);
      }) as typeof stream.write;
      restore.push(() => (stream.write = write as typeof stream.write));
    }
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "live-door", root: join(root, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    url = serverUrl(server);
    Service.get<LiveService>("harness-live").register({
      name: "probe-stream",
      params: () => undefined,
      connect: (_params, link) => void links.push(link),
    });
  });

  afterAll(async () => {
    await server?.close();
    for (const undo of restore) undo();
    await resetHarnessProcessState();
    await removeDir(root);
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it("judges the Origin of every upgrade", async () => {
    const answers = {
      "https://evil.example": 403,
      null: 403,
      "http://localhost:4211": 403,
      "http://127.0.0.1:1": 403,
      "file://": 403,
      [LISTED]: 101,
      [url]: 101,
    };
    for (const [origin, status] of Object.entries(answers)) {
      expect([origin, await upgrade(url, { Origin: origin })]).toEqual([origin, status]);
    }
    expect(await upgrade(url, {})).toBe(101);
  });

  it("refuses a Host that REST refuses", async () => {
    const { port } = new URL(url);
    for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1:1", "127.0.0.1"]) {
      expect([host, await upgrade(url, { Host: host })]).toEqual([host, 403]);
      expect([host, await upgrade(url, { Host: host, Origin: `http://${host}` })]).toEqual([host, 403]);
    }
    expect(await upgrade(url, { Host: `localhost:${port}` })).toBe(101);
  });

  it("closes with 4401 without the right token, and sends no frame", async () => {
    for (const hello of [
      { t: "hello", v: 1 },
      { t: "hello", v: 1, token: "" },
      { t: "hello", v: 1, token: `${TOKEN}x` },
      { t: "hello", v: 1, token: [TOKEN] },
    ]) {
      const tab = page(url);
      tab.socket.on("open", () => {
        tab.say(hello);
        tab.say({ t: "open", id: 1, name: "notices" });
      });
      expect((await tab.closed).code).toBe(4401);
      expect(tab.frames).toEqual([]);
    }
    // A token in the address or in a header is not looked at.
    const tab = page(`${url}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    tab.socket.on("open", () => tab.say({ t: "hello", v: 1 }));
    expect((await tab.closed).code).toBe(4401);
  });

  it("closes with 4406 for another version", async () => {
    const tab = page(url);
    tab.socket.on("open", () => tab.say({ t: "hello", v: 2, token: TOKEN }));
    expect((await tab.closed).code).toBe(4406);
    expect(tab.frames).toEqual([]);
  });

  it("closes a bad frame with 1008", async () => {
    for (const bad of [
      "{ not json",
      '{"t":"item","id":1}',
      '{"t":"open","id":"1","name":"notices"}',
      { t: "hello", v: 1, token: TOKEN },
      Buffer.from('{"t":"probe"}'),
    ]) {
      const tab = await enter(url, TOKEN);
      if (Buffer.isBuffer(bad)) tab.socket.send(bad, { binary: true });
      else tab.say(bad);
      expect([String(bad), (await tab.closed).code]).toEqual([String(bad), 1008]);
    }
    const early = page(url);
    early.socket.on("open", () => early.say({ t: "open", id: 1, name: "notices" }));
    expect((await early.closed).code).toBe(1008);
    const twice = await enter(url, TOKEN);
    twice.say({ t: "open", id: 1, name: "probe-stream" });
    twice.say({ t: "open", id: 1, name: "probe-stream" });
    expect((await twice.closed).code).toBe(1008);
  });

  it("closes on a frame over 64 KiB", async () => {
    const fits = await enter(url, TOKEN);
    const frame = (size: number) => {
      const text = JSON.stringify({ t: "open", id: 9, name: "probe-stream", params: "" });
      return text.replace('""', `"${"x".repeat(size - text.length)}"`);
    };
    fits.say(frame(LIVE_LIMITS.frameBytes));
    await fits.got((got) => got.t === "opened");
    fits.say(frame(LIVE_LIMITS.frameBytes + 1));
    expect((await fits.closed).code).toBe(1009);
    // The server is still there for the next one.
    await enter(url, TOKEN);
  });

  it("answers 404 for a stream nobody has, and keeps the others", async () => {
    const tab = await enter(url, TOKEN);
    tab.say({ t: "open", id: 1, name: "probe-stream" });
    await tab.got((frame) => frame.t === "opened");
    tab.say({ t: "open", id: 2, name: "nobody" });
    expect(await tab.got((frame) => frame.t === "error")).toMatchObject({ id: 2, code: 404 });
    links.at(-1)!.send("still here");
    expect(await tab.got((frame) => frame.t === "item")).toMatchObject({ id: 1, data: "still here" });
    tab.say({ t: "probe" });
    await tab.got((frame) => frame.t === "alive");
  });

  it("refuses the 65th stream of a socket", async () => {
    const tab = await enter(url, TOKEN);
    for (let id = 1; id <= 65; id++) tab.say({ t: "open", id, name: "probe-stream" });
    expect(await tab.got((frame) => frame.t === "error")).toMatchObject({ id: 65, code: 429 });
    expect(tab.frames.filter(({ t }) => t === "opened")).toHaveLength(64);
    tab.say({ t: "cancel", id: 1 });
    tab.say({ t: "open", id: 66, name: "probe-stream" });
    await tab.got((frame) => frame.t === "opened" && frame.id === 66);
  });

  it("answers a plain request that offers an upgrade elsewhere", async () => {
    const status = await upgrade(url, { Upgrade: "h2c", Authorization: `Bearer ${TOKEN}` }, "/plugins");
    expect(status).toBe(200);
    expect(await upgrade(url, { Upgrade: "h2c" }, "/plugins")).toBe(401);
    // Not under another spelling of the path either.
    expect(await upgrade(url, { Authorization: `Bearer ${TOKEN}` }, "/live/x")).not.toBe(101);
  });

  it("serves REST with its body when a program offers h2c", async () => {
    const { port } = new URL(url);
    const auth = { Authorization: `Bearer ${TOKEN}` };
    const listed = await plain(port, "GET", "/plugins", auth);
    expect(listed.status).toBe(200);
    const created = await plain(
      port,
      "POST",
      "/sessions",
      { ...auth, "Content-Type": "application/json" },
      JSON.stringify({ title: "h2c body" })
    );
    expect(created.status).toBe(201);
    const { sessionId } = JSON.parse(created.body) as { sessionId: string };
    const read = await plain(port, "GET", `/sessions/${sessionId}`, auth);
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body)).toMatchObject({ title: "h2c body" });
  });

  it("cuts the stream name it repeats in a refusal, and keeps the socket", async () => {
    const tab = await enter(url, TOKEN);
    tab.say({ t: "open", id: 1, name: "n".repeat(60_000) });
    const refused = (await tab.got((frame) => frame.t === "error")) as { code: number; message: string };
    expect(refused.code).toBe(404);
    expect(refused.message.length).toBeLessThan(256);
    expect(refused.message).toContain("nnn");
    tab.say({ t: "probe" });
    await tab.got((frame) => frame.t === "alive");
  });

  it("keeps the token out of the log", async () => {
    const broken = page(url);
    broken.socket.on("open", () => broken.say(`{"t":"hello","v":1,"token":"${TOKEN}"`));
    expect((await broken.closed).code).toBe(1008);
    const wrong = page(url);
    wrong.socket.on("open", () => wrong.say({ t: "hello", v: 1, token: `wrong-${TOKEN}` }));
    const { reason } = await wrong.closed;
    expect(reason).not.toContain(TOKEN);
    await enter(url, TOKEN);
    expect(printed.length).toBeGreaterThan(0);
    expect(printed).not.toContain(TOKEN);
  });
});

describe("live door alone", () => {
  const servers: Server[] = [];
  const doors: LiveDoor[] = [];

  async function door(limits: LiveDoorOptions["limits"] = {}, host = "127.0.0.1", token = "") {
    const live = new LiveService();
    const server = createServer((_request, response) => response.end("plain"));
    const rules = createSourceRules(host);
    const built = new LiveDoor({
      live,
      hostAllowed: rules.host,
      originAllowed: rules.origin,
      tokenAllowed: createTokenRule(host, token),
      limits,
    });
    built.attach(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    doors.push(built);
    return { live, server, door: built, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  }

  afterEach(async () => {
    for (const each of doors.splice(0)) each.close();
    for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
  });

  it("attaches nothing to a server without the upgrade callback", () => {
    const live = new LiveService();
    const server = new EventEmitter() as unknown as Server & { shouldUpgradeCallback?: unknown };
    const rules = createSourceRules("127.0.0.1");
    const built = new LiveDoor({
      live,
      hostAllowed: rules.host,
      originAllowed: rules.origin,
      tokenAllowed: createTokenRule("127.0.0.1", ""),
    });
    built.attach(server);
    expect(server.listenerCount("upgrade")).toBe(0);
    expect(server.shouldUpgradeCallback).toBeUndefined();
    built.close();
  });

  it.skipIf(!legacyNode())("keeps REST with its body on a Node without the upgrade callback", () => {
    const node = legacyNode()!;
    const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const probe = join(__dirname, "live-door-legacy-probe.ts");
    const out = execFileSync(node, [tsx, probe], {
      encoding: "utf8",
      timeout: 60_000,
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
    });
    expect(out).toContain("ok");
  });

  it("delivers a 1 MiB item at 20 KiB/s without ending the socket", async () => {
    const { url, live } = await door();
    let link!: LiveLinkLike;
    live.register({ name: "big", params: () => undefined, connect: (_params, given) => void (link = given) });
    const slow = await throttledProxy(url, 1024, 50);
    try {
      const tab = page(slow.url);
      await new Promise<void>((resolve, reject) => {
        tab.socket.once("open", resolve);
        tab.socket.once("error", reject);
      });
      tab.say({ t: "hello", v: 1 });
      await tab.got((frame) => frame.t === "ready");
      tab.say({ t: "open", id: 1, name: "big" });
      await tab.got((frame) => frame.t === "opened");
      const payload = "x".repeat(1024 * 1024);
      const from = Date.now();
      expect(link.send(payload)).toBe(true);
      const item = await Promise.race([
        tab.got((frame) => frame.t === "item" && frame.id === 1, 80_000),
        tab.closed.then(({ code }) => {
          throw new Error(`the socket ended with ${code} before the item arrived`);
        }),
      ]);
      expect(Date.now() - from).toBeGreaterThan(45_000);
      expect((item as { data: string }).data).toBe(payload);
      expect(tab.socket.readyState).toBe(WebSocket.OPEN);
    } finally {
      await slow.close();
    }
  }, 90_000);

  it("closes without hello in 5 s", async () => {
    const { url } = await door();
    const tab = page(url);
    const from = Date.now();
    expect((await tab.closed).code).toBe(1008);
    expect(Date.now() - from).toBeGreaterThan(4_800);
    expect(Date.now() - from).toBeLessThan(6_500);
    expect(tab.frames).toEqual([]);
  });

  it("accepts nobody without a token beyond this computer", async () => {
    const { url } = await door({}, "0.0.0.0");
    for (const hello of [{ t: "hello", v: 1 }, { t: "hello", v: 1, token: "any" }]) {
      const tab = page(url);
      tab.socket.on("open", () => tab.say(hello));
      expect((await tab.closed).code).toBe(4401);
    }
  });

  it("keeps a socket with writes waiting past two pings, then ends it within the grace", async () => {
    const { url, live } = await door({ heartbeatMs: 100, sendingGraceMs: 800 });
    let link!: LiveLinkLike;
    let gone = false;
    live.register({
      name: "flood",
      params: () => undefined,
      connect: (_params, given) => {
        link = given;
        given.onPageGone(() => (gone = true));
      },
    });
    const tab = await enter(url);
    tab.say({ t: "open", id: 1, name: "flood" });
    await tab.got((frame) => frame.t === "opened");
    tab.socket.pause();
    const from = Date.now();
    const chunk = "x".repeat(32 * 1024);
    for (let n = 0; n < 100; n++) link.send(chunk);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(tab.socket.readyState).toBe(WebSocket.OPEN);
    expect(gone).toBe(false);
    await waitFor(async () => gone, (ended) => ended, 3_000, 20);
    expect(Date.now() - from).toBeGreaterThanOrEqual(700);
    expect(Date.now() - from).toBeLessThan(3_000);
  });

  it("ends a socket that answers no ping, and only that one", async () => {
    const { url, live } = await door({ heartbeatMs: 100, sendingGraceMs: 800 });
    let link!: LiveLinkLike;
    let gone = false;
    live.register({
      name: "a",
      params: () => undefined,
      connect: (_params, given) => {
        link = given;
        given.onPageGone(() => (gone = true));
      },
    });
    const healthy = await enter(url);
    const dead = await enter(url, undefined, { autoPong: false } as WebSocket.ClientOptions);
    dead.say({ t: "open", id: 1, name: "a" });
    await dead.got(({ t }) => t === "opened");
    const from = Date.now();
    expect((await dead.closed).code).toBe(1006);
    expect(Date.now() - from).toBeGreaterThan(700);
    expect(Date.now() - from).toBeLessThan(2_500);
    expect(gone).toBe(true);
    expect(link.send("late")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(healthy.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("ends at the grace a page that answers no ping and keeps receiving small items", async () => {
    const { url, live } = await door({ heartbeatMs: 100, sendingGraceMs: 800 });
    let link!: LiveLinkLike;
    live.register({
      name: "a",
      params: () => undefined,
      connect: (_params, given) => void (link = given),
    });
    const dead = await enter(url, undefined, { autoPong: false } as WebSocket.ClientOptions);
    dead.say({ t: "open", id: 1, name: "a" });
    await dead.got(({ t }) => t === "opened");
    const from = Date.now();
    const items = setInterval(() => void link.send("n"), 300);
    try {
      expect((await dead.closed).code).toBe(1006);
      expect(Date.now() - from).toBeGreaterThan(700);
      expect(Date.now() - from).toBeLessThan(2_500);
    } finally {
      clearInterval(items);
    }
  });

  it("a page that stops reading holds back only its flood, and a stall is seen", async () => {
    const { url, live } = await door({ heartbeatMs: 60_000 });
    const links = new Map<string, LiveLinkLike>();
    for (const name of ["flood", "notices"]) {
      live.register({ name, params: () => undefined, connect: (_params, link) => void links.set(name, link) });
    }
    const tab = await enter(url);
    tab.say({ t: "open", id: 1, name: "flood" });
    tab.say({ t: "open", id: 2, name: "notices" });
    await tab.got((frame) => frame.t === "opened" && frame.id === 2);
    const flood = links.get("flood")!;
    let drained = 0;
    let stalled = 0;
    flood.onDrain(() => (drained += 1));
    tab.socket.pause();
    const chunk = "x".repeat(32 * 1024);
    let sent = 0;
    for (let behind = 0; behind < 20 && sent < 4000; sent++) {
      behind = flood.send(chunk) ? 0 : behind + 1;
      if (sent % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(sent).toBeLessThan(4000);
    const stop = flood.watchStall(150, () => (stalled += 1));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(stalled).toBe(1);
    stop();
    links.get("notices")!.send("notice");
    tab.socket.resume();
    await tab.got((frame) => frame.t === "item" && frame.id === 2);
    await waitFor(async () => tab.frames.filter((frame) => frame.t === "item" && frame.id === 1).length, (got) => got === sent, 5_000, 5);
    // The notice, asked last, passed what the flood still had in its queue.
    const items = tab.frames.filter((frame) => frame.t === "item");
    expect(items.findIndex((frame) => frame.t === "item" && frame.id === 2)).toBeLessThan(sent - 20);
    expect(drained).toBeGreaterThan(0);
  });

  it("stops in less than 5 s with 8 sockets open", async () => {
    const { url, server, door: built, live } = await door();
    live.register({ name: "a", params: () => undefined, connect: () => undefined });
    const tabs = await Promise.all(Array.from({ length: 8 }, () => enter(url)));
    for (const tab of tabs) tab.say({ t: "open", id: 1, name: "a" });
    await Promise.all(tabs.map((tab) => tab.got(({ t }) => t === "opened")));
    // One page that is there and answers nothing any more.
    const mute = connectTcp(Number(new URL(url).port), "127.0.0.1");
    mute.on("error", () => undefined);
    mute.write(
      "GET /live HTTP/1.1\r\nHost: 127.0.0.1:" + new URL(url).port +
        "\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
    );
    await new Promise((resolve) => mute.once("data", resolve));
    const from = Date.now();
    built.close();
    expect(await upgrade(url, {})).toBe(503);
    await new Promise((resolve) => server.close(resolve));
    expect(Date.now() - from).toBeLessThan(5_000);
    for (const tab of tabs) {
      expect((await tab.closed).code).toBe(1001);
      expect(tab.frames.map(({ t }) => t)).toEqual(["ready", "opened"]);
    }
    mute.destroy();
  });
});
