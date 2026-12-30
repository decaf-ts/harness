/**
 * @module harness/tests/integration/server/updates-door.test
 * @summary The way in of the updates WebSocket over real sockets: who may enter, what a page may
 * send and how a socket ends. The access cases run on the real server; the ones that wait run on
 * the door alone, with short times.
 */
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingMessage, type Server } from "node:http";
import {
  connect as connectTcp,
  createServer as createNetServer,
  type AddressInfo,
  type Socket as NetSocket,
} from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { UpdateSourceService } from "../../../src/backend/core/updates/UpdateSourceService";
import { createSourceRules, createTokenRule } from "../../../src/backend/server/bootstrap";
import { UpdatesDoor } from "../../../src/backend/server/updates/UpdatesDoor";
import { UpdateSubscriptions } from "../../../src/backend/server/updates/UpdateSubscriptions";
import { WebSocketUpdates } from "../../../src/backend/server/updates/WebSocketUpdates";
import { UPDATES_CODE, UPDATES_LIMITS, updateTopic } from "../../../src/shared/updates";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const TOKEN = "tok-updates-door-3f9a71c2";
const LISTED = "http://localhost:4210";
const opened = new Set<WebSocket>();

interface Page {
  readonly socket: WebSocket;
  readonly closed: Promise<{ code: number; reason: string }>;
  say(frame: unknown): void;
}

function page(url: string, options: WebSocket.ClientOptions = {}, path = "/updates"): Page {
  const socket = new WebSocket(`${url.replace(/^http/, "ws")}${path}`, options);
  opened.add(socket);
  socket.on("error", () => undefined);
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    socket.on("close", (code, reason) => resolve({ code, reason: String(reason) }))
  );
  return {
    socket,
    closed,
    say: (frame) => socket.send(typeof frame === "string" ? frame : JSON.stringify(frame)),
  };
}

/** The answer to an upgrade, as a program that chooses every header sees it. */
function upgrade(url: string, headers: Record<string, string>, path = "/updates"): Promise<number> {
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

/** A TCP proxy that passes the page to the server and lets the server's bytes arrive slowly. */
async function throttledProxy(
  url: string,
  bytes: number,
  everyMs: number
): Promise<{ url: string; close: () => Promise<void> }> {
  const target = new URL(url);
  const proxy = createNetServer();
  const sockets = new Set<NetSocket>();
  proxy.on("connection", (client) => {
    sockets.add(client);
    client.on("close", () => sockets.delete(client));
    const upstream = connectTcp(Number(target.port), target.hostname);
    sockets.add(upstream);
    upstream.on("close", () => {
      sockets.delete(upstream);
      client.destroy();
    });
    upstream.on("error", () => client.destroy());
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

function updatesFor(tokenAllowed: (token: string | undefined) => boolean): {
  updates: WebSocketUpdates;
  sources: UpdateSourceService;
} {
  const sources = new UpdateSourceService();
  const subscriptions = new UpdateSubscriptions(sources);
  return { updates: new WebSocketUpdates({ sources, subscriptions, tokenAllowed }), sources };
}

afterEach(() => {
  for (const socket of opened) socket.terminate();
  opened.clear();
});

describe("updates door of the real server", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-updates-door-"));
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
      persistence: { adapter: "ram", alias: "updates-door", root: join(root, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    url = serverUrl(server);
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

  it("closes with 4401 without the right token, and keeps a valid page open", async () => {
    for (const header of [
      { topics: [] },
      { token: "", topics: [] },
      { token: `${TOKEN}x`, topics: [] },
      { token: [TOKEN], topics: [] },
    ]) {
      const tab = page(url);
      tab.socket.on("open", () => tab.say(header));
      expect((await tab.closed).code).toBe(UPDATES_CODE.token);
    }
    // A token in the address or in a header is not looked at.
    const header = page(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
    header.socket.on("open", () => header.say({ topics: [] }));
    expect((await header.closed).code).toBe(UPDATES_CODE.token);
    // The right token in the first message keeps the page.
    const good = page(url);
    good.socket.on("open", () => good.say({ token: TOKEN, topics: [] }));
    await waitFor(async () => good.socket.readyState, (state) => state === WebSocket.OPEN, 3_000, 5);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(good.socket.readyState).toBe(WebSocket.OPEN);
    good.socket.close();
  });

  it("closes a bad message with 1008", async () => {
    for (const bad of [
      "{ not json",
      "[]",
      JSON.stringify({ topics: "not a list" }),
      JSON.stringify({ topics: Array.from({ length: UPDATES_LIMITS.topics + 1 }, (_, index) => `A.*.${index}`) }),
    ]) {
      const tab = page(url);
      tab.socket.on("open", () => tab.say(bad));
      expect([bad.slice(0, 40), (await tab.closed).code]).toEqual([bad.slice(0, 40), UPDATES_CODE.badMessage]);
    }
  });

  it("answers 404 to another path", async () => {
    for (const path of ["/live", "/other", "/updates/x"]) {
      expect([path, await upgrade(url, { Authorization: `Bearer ${TOKEN}` }, path)]).toEqual([path, 404]);
    }
    expect(await upgrade(url, { Authorization: `Bearer ${TOKEN}` }, "/updates/")).not.toBe(101);
    const rest = await fetch(`${url}/live`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(rest.status).toBe(404);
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

  it("keeps the token out of the log", async () => {
    const broken = page(url);
    broken.socket.on("open", () => broken.say(`{"token":"${TOKEN}"`));
    expect((await broken.closed).code).toBe(UPDATES_CODE.badMessage);
    const wrong = page(url);
    wrong.socket.on("open", () => wrong.say({ token: `wrong-${TOKEN}`, topics: [] }));
    const { reason } = await wrong.closed;
    expect(reason).not.toContain(TOKEN);
    const good = page(url);
    good.socket.on("open", () => good.say({ token: TOKEN, topics: [] }));
    await waitFor(async () => good.socket.readyState, (state) => state === WebSocket.OPEN, 3_000, 5);
    await new Promise((resolve) => setTimeout(resolve, 100));
    good.socket.close();
    expect(printed.length).toBeGreaterThan(0);
    expect(printed).not.toContain(TOKEN);
  });
});

describe("updates door alone", () => {
  const servers: Server[] = [];
  const doors: UpdatesDoor[] = [];

  async function door(host = "127.0.0.1", token = "") {
    const server = createServer((_request, response) => response.end("plain"));
    const rules = createSourceRules(host);
    const { updates, sources } = updatesFor(createTokenRule(host, token));
    const built = new UpdatesDoor({
      updates,
      hostAllowed: rules.host,
      originAllowed: rules.origin,
    });
    built.attach(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    doors.push(built);
    return { server, door: built, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sources };
  }

  afterEach(async () => {
    for (const each of doors.splice(0)) each.close();
    for (const server of servers.splice(0)) await new Promise((resolve) => server.close(resolve));
  });

  it("attaches nothing to a server without the upgrade callback", () => {
    const server = new EventEmitter() as unknown as Server & { shouldUpgradeCallback?: unknown };
    const rules = createSourceRules("127.0.0.1");
    const built = new UpdatesDoor({
      hostAllowed: rules.host,
      originAllowed: rules.origin,
    });
    built.attach(server);
    expect(server.listenerCount("upgrade")).toBe(0);
    expect(server.shouldUpgradeCallback).toBeUndefined();
    built.close();
  });

  it.skipIf(!legacyNode())("keeps REST with its body on a Node without the upgrade callback", () => {
    const node = legacyNode()!;
    const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
    const probe = join(__dirname, "updates-door-legacy-probe.ts");
    // The repository tsconfig maps the SDK subpaths to declarations; this probe loads the built SDK.
    const config = join(tmpdir(), `updates-door-legacy-${process.pid}.json`);
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
        },
        include: [probe],
      })
    );
    try {
      const out = execFileSync(node, [tsx, "--tsconfig", config, probe], {
        encoding: "utf8",
        timeout: 60_000,
        env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
      });
      expect(out).toContain("ok");
    } finally {
      unlinkSync(config);
    }
  });

  it("closes without a first message in 5 s", async () => {
    const { url } = await door();
    const tab = page(url);
    const from = Date.now();
    expect((await tab.closed).code).toBe(UPDATES_CODE.badMessage);
    expect(Date.now() - from).toBeGreaterThan(4_800);
    expect(Date.now() - from).toBeLessThan(6_500);
  });

  it("accepts nobody without a token beyond this computer", async () => {
    const { url } = await door("0.0.0.0");
    for (const hello of [{ topics: [] }, { token: "any", topics: [] }]) {
      const tab = page(url);
      tab.socket.on("open", () => tab.say(hello));
      expect((await tab.closed).code).toBe(UPDATES_CODE.token);
    }
  });

  it("delivers a 1 MiB item at 20 KiB/s without ending the socket", async () => {
    const { url, sources } = await door();
    let changed: ((data?: unknown) => Promise<void>) | undefined;
    sources.register({
      name: "Big",
      check: async () => undefined,
      open: async (_id, given) => {
        changed = given;
        return () => undefined;
      },
    });
    const slow = await throttledProxy(url, 1024, 50);
    const tab = page(slow.url);
    try {
      await new Promise<void>((resolve, reject) => {
        tab.socket.once("open", resolve);
        tab.socket.once("error", reject);
      });
      const received = new Promise<unknown>((resolve) => {
        tab.socket.on("message", (data) => {
          const frame = JSON.parse(String(data)) as [string, string, string, { data?: unknown }?];
          if (
            frame[0] === "Big" &&
            frame[1] === "update" &&
            frame[2] === "one" &&
            frame[3] !== undefined &&
            "data" in frame[3]
          ) {
            resolve(frame[3].data);
          }
        });
      });
      tab.say({ topics: [`${updateTopic("Big", "one")}.*`] });
      await waitFor(async () => changed, (value) => Boolean(value), 5_000, 10);
      const payload = "x".repeat(1024 * 1024);
      const from = Date.now();
      void changed!(payload);
      const data = await Promise.race([
        received,
        tab.closed.then(({ code }) => {
          throw new Error(`the socket ended with ${code} before the item arrived`);
        }),
      ]);
      expect(Date.now() - from).toBeGreaterThan(45_000);
      expect(data).toBe(payload);
      expect(tab.socket.readyState).toBe(WebSocket.OPEN);
    } finally {
      await slow.close();
      tab.socket.terminate();
    }
  }, 90_000);

  it("ends a socket that answers no ping, and only that one", async () => {
    const limits = UPDATES_LIMITS as unknown as { heartbeatMs: number };
    const original = limits.heartbeatMs;
    limits.heartbeatMs = 100;
    const { url } = await door();
    const healthy = page(url);
    const dead = page(url, { autoPong: false } as WebSocket.ClientOptions);
    try {
      await waitFor(
        async () => [healthy.socket.readyState, dead.socket.readyState],
        ([a, b]) => a === WebSocket.OPEN && b === WebSocket.OPEN,
        3_000,
        5
      );
      healthy.say({ topics: [] });
      dead.say({ topics: [] });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const from = Date.now();
      const code = await Promise.race([
        dead.closed.then(({ code: closed }) => closed),
        new Promise<number>((_, reject) =>
          setTimeout(() => reject(new Error("the page that answers no ping stayed open")), 3_000)
        ),
      ]);
      expect(code).toBe(1006);
      expect(Date.now() - from).toBeLessThan(3_000);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(healthy.socket.readyState).toBe(WebSocket.OPEN);
    } finally {
      limits.heartbeatMs = original;
      healthy.socket.close();
      dead.socket.terminate();
    }
  }, 15_000);

  it("stops in less than 5 s with 8 sockets open", async () => {
    const { server, door: built, url } = await door();
    const tabs = await Promise.all(Array.from({ length: 8 }, () => page(url)));
    await Promise.all(tabs.map((tab) => new Promise<void>((resolve, reject) => {
      tab.socket.once("open", resolve);
      tab.socket.once("error", reject);
    })));
    for (const tab of tabs) tab.say({ topics: [] });
    await new Promise((resolve) => setTimeout(resolve, 100));
    // One page that is there and answers nothing any more.
    const mute = connectTcp(Number(new URL(url).port), "127.0.0.1");
    mute.on("error", () => undefined);
    mute.write(
      "GET /updates HTTP/1.1\r\nHost: 127.0.0.1:" + new URL(url).port +
        "\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
    );
    await new Promise((resolve) => mute.once("data", resolve));
    const from = Date.now();
    built.close();
    expect(await upgrade(url, {})).toBe(503);
    await new Promise((resolve) => server.close(resolve));
    expect(Date.now() - from).toBeLessThan(5_000);
    for (const tab of tabs) {
      expect((await tab.closed).code).toBe(UPDATES_CODE.stopping);
    }
    mute.destroy();
  });
});
