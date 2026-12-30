/**
 * @module harness/tests/integration/server/updates.test
 * @summary The updates entry on the real server with the files plugin, driven by the real adapter of
 * the page: a page receives the folders it asked for and no other, by SSE and by WebSocket, also
 * after a server restart. Needs the built plugins (`npm run build:plugins`).
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import {
  WORKSPACE_FOLDER_UPDATES as FOLDER,
  workspaceFolderId,
} from "../../../plugins/files/src/shared/workspace-files";
import {
  CONNECTION_TYPE,
  UPDATES_LIMITS,
  UPDATE_EVENT,
  updateTopic,
  type ConnectionType,
} from "../../../src/shared/updates";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { FILES_PLUGIN } from "./files-server-support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "fake-test-token-not-a-secret";
const LISTED = "http://localhost:4210";
const { SSE, WEBSOCKET } = CONNECTION_TYPE;
const bearer = { authorization: `Bearer ${TOKEN}` };

/** Name of the source the tests of pieces register in `harness-update-sources`. */
const PIECES = "TestPieces";

const root = mkdtempSync(join(tmpdir(), "harness-updates-"));
const outside = mkdtempSync(join(tmpdir(), "harness-updates-outside-"));
const paths = { w1: join(root, "w1"), w2: join(root, "w2") };
for (const dir of [join(paths.w1, "src"), join(paths.w1, "src.d"), paths.w2]) mkdirSync(dir, { recursive: true });
symlinkSync(outside, join(paths.w1, "escape-link"), "dir");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = LISTED;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = paths.w1;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** What the server saw: every address asked, and the update connections open now. */
const seen = { urls: [] as string[], streams: 0, sockets: 0, open: new Set<unknown>(), subscribe: [] as number[] };

let server: HarnessServer;
let baseUrl = "";
let port = 0;
let files = 0;
const ids = { w1: "", w2: "" };
const adapters: Array<() => void> = [];

/** A source of the tests: it keeps the `changed` of each item, so a test sends the pieces. */
const pieces = {
  opened: 0,
  changed: new Map<string, (data?: unknown) => Promise<void>>(),
  takeBack: undefined as (() => void) | undefined,
  register(): void {
    this.takeBack?.();
    const updates = Service.get<{ register(source: unknown): () => void }>("harness-update-sources");
    this.takeBack = updates.register({
      name: PIECES,
      check: async () => undefined,
      open: async (id: string, changed: (data?: unknown) => Promise<void>) => {
        pieces.opened++;
        pieces.changed.set(id, changed);
        return () => void pieces.changed.delete(id);
      },
    });
  },
};

function piece(id: string): (data?: unknown) => Promise<void> {
  const change = pieces.changed.get(id);
  if (!change) throw new Error(`The test source has no item "${id}"`);
  return change;
}

async function boot(): Promise<void> {
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "updates", root: join(root, "data") } as any,
    port,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: [FILES_PLUGIN],
  });
  baseUrl = serverUrl(server);
  pieces.changed.clear();
  pieces.register();
  port = Number(new URL(baseUrl).port);
  server.app.getHttpServer().on("request", (incoming: IncomingMessage, response: any) => {
    seen.urls.push(incoming.url ?? "");
    if (incoming.method === "POST" && incoming.url?.startsWith("/updates/subscribe")) {
      response.on("finish", () => seen.subscribe.push(response.statusCode));
    }
    if (incoming.method !== "GET" || !incoming.url?.startsWith("/updates")) return;
    seen.streams++;
    seen.open.add(response);
    response.on("close", () => seen.open.delete(response));
  });
  server.app.getHttpServer().on("upgrade", (incoming: IncomingMessage, socket: any) => {
    seen.urls.push(incoming.url ?? "");
    seen.sockets++;
    seen.open.add(socket);
    socket.on("close", () => seen.open.delete(socket));
  });
}

/** Watched folders of every workspace. */
function watches(): number {
  const watch = Service.get<any>("harness-files-watch");
  return [...watch.streamsByWorkspace.values()].reduce((sum: number, set: any) => sum + set.size, 0);
}

function write(...parts: string[]): void {
  writeFileSync(join(...parts, `file-${++files}.txt`), "x");
}

interface Heard {
  readonly times: () => number;
  readonly stop: () => void;
  until(count: number, ms?: number): Promise<unknown>;
}

function listen(
  adapter: ConnectionAdapter,
  workspaceId: string,
  dir: string,
  options?: { hidden?: boolean }
): Heard {
  let times = 0;
  const stop = adapter.item(FOLDER, workspaceFolderId(workspaceId, dir), () => times++, options);
  adapters.push(stop);
  return {
    times: () => times,
    stop,
    until: (count, ms = 5_000) => waitFor(async () => times, (value) => value >= count, ms, 10),
  };
}

function page(type: ConnectionType, token: string | undefined = TOKEN, url = baseUrl): ConnectionAdapter {
  return new ConnectionAdapter(type, { baseUrl: url, token: () => token });
}

/**
 * A network between page and server. `cut` drops the side of the page only, so the server does not
 * notice; `drop` ends what `cut` left open on the side of the server.
 */
async function network() {
  const links = new Set<{ page: Socket; upstream: Socket; cut: boolean }>();
  const listener = createServer((page) => {
    const link = { page, upstream: connect(port, "127.0.0.1"), cut: false };
    links.add(link);
    const own = (listener.address() as AddressInfo).port;
    // The server answers only to its own Host.
    page.on("data", (chunk) => link.upstream.write(chunk.toString("latin1").replaceAll(`:${own}`, `:${port}`), "latin1"));
    link.upstream.pipe(page);
    page.on("error", () => undefined);
    link.upstream.on("error", () => undefined);
    page.on("close", () => !link.cut && link.upstream.destroy());
    link.upstream.on("close", () => page.destroy());
  });
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(listener.address() as AddressInfo).port}`,
    cut() {
      for (const link of links) {
        link.cut = true;
        link.upstream.unpipe(link.page);
        link.upstream.resume();
        link.page.destroy();
      }
    },
    drop() {
      for (const link of links) if (link.cut) link.upstream.destroy();
    },
    close() {
      for (const link of links) {
        link.page.destroy();
        link.upstream.destroy();
      }
      listener.close();
    },
  };
}

/** A WebSocket page written by hand. */
function socket(first?: unknown) {
  const ws = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/updates`);
  const messages: unknown[] = [];
  ws.onmessage = (message) => messages.push(JSON.parse(String(message.data)));
  const closed = new Promise<number>((resolve) => (ws.onclose = (event) => resolve(event.code)));
  ws.onopen = () => first !== undefined && ws.send(JSON.stringify(first));
  return { ws, messages, closed };
}

const folder = (workspaceId: string, dir: string): string => `${updateTopic(FOLDER, workspaceFolderId(workspaceId, dir))}.*`;

function post(path: string, body: unknown, headers: Record<string, string> = bearer) {
  return request<any>(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-correlation-id": "by-hand", ...headers },
    body: JSON.stringify(body),
  });
}

/** The status of one request with any header, as a browser would not let a page write it. */
function status(method: string, path: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const asked = httpRequest({ host: "127.0.0.1", port, method, path, headers: { ...bearer, ...headers } });
    asked.on("upgrade", (response, upgraded) => {
      upgraded.destroy();
      resolve(response.statusCode!);
    });
    asked.on("response", (response) => {
      resolve(response.statusCode!);
      response.destroy();
    });
    asked.on("error", reject);
    asked.end();
  });
}

const upgradeHeaders = {
  Connection: "Upgrade",
  Upgrade: "websocket",
  "Sec-WebSocket-Version": "13",
  "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
};

beforeAll(async () => {
  await boot();
  for (const key of ["w1", "w2"] as const) {
    const created = await post("/workspaces", { path: paths[key], title: key });
    expect(created.status).toBe(201);
    ids[key] = created.body.workspace?.workspaceId ?? created.body.workspaceId;
  }
});

afterEach(async () => {
  while (adapters.length) adapters.pop()!();
  await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 10_000, 20);
});

afterAll(async () => {
  await server?.close();
  await removeDir(root);
  await removeDir(outside);
  for (const name of ["AUTH__TOKEN", "HOME", "LLM__PROVIDER", "CORS__ORIGINS", "TOOLS__WORKSPACE_ROOT"]) {
    delete process.env[`HARNESS__${name}`];
  }
});

describe.each([SSE, WEBSOCKET])("%s", (type) => {
  const opened = () => (type === SSE ? seen.streams : seen.sockets);

  it("C01 a file created in a folder asked for is told within 2 s", async () => {
    const adapter = page(type);
    const updates: unknown[][] = [];
    const heard = listen(adapter, ids.w1, ".");
    const recorder = { class: "", refresh: async (...args: unknown[]) => void updates.push(args.slice(0, 3)) };
    adapter.observe(recorder);
    await heard.until(1);
    write(paths.w1);
    await heard.until(2, 2_000);
    const id = folder(ids.w1, ".").split(".")[2];
    expect(updates.at(-1)).toEqual([FOLDER, UPDATE_EVENT, id]);
    adapter.unObserve(recorder);
  });

  it("C02 nothing else than the folder asked for is told", async () => {
    const heard = listen(page(type), ids.w1, ".");
    await heard.until(1);
    write(paths.w1, "src");
    write(paths.w2);
    await server.sessions.createSession({ title: "not an item" } as any);
    await wait(1_000);
    expect(heard.times()).toBe(1);
  });

  it("C04 takes 256 topics and refuses 257", async () => {
    const topics = Array.from({ length: 257 }, (_, index) => folder(ids.w1, `d${index}`));
    if (type === SSE) {
      const taken = await post("/updates/subscribe", { topics: topics.slice(1) });
      expect([taken.status, taken.body.topics.length]).toEqual([201, 256]);
      expect((await post("/updates/subscribe", { topics })).status).toBe(400);
      expect((await post("/updates/unsubscribe", {})).status).toBe(201);
      return;
    }
    const taken = socket({ token: TOKEN, topics: topics.slice(1) });
    await waitFor(async () => taken.messages.length, (count) => count === 256, 10_000, 20);
    taken.ws.close();
    expect(await socket({ token: TOKEN, topics }).closed).toBe(1008);
  });

  it("C05 no token and a wrong token are refused and start no watch", async () => {
    const topics = [folder(ids.w1, ".")];
    for (const token of [undefined, "wrong"]) {
      const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
      if (type === SSE) {
        expect((await request(`${baseUrl}/updates?cid=x`, { headers })).status).toBe(401);
        expect((await post("/updates/subscribe", { topics }, headers)).status).toBe(401);
        expect((await post("/updates/unsubscribe", {}, headers)).status).toBe(401);
      } else {
        expect(await socket({ ...(token ? { token } : {}), topics }).closed).toBe(4401);
      }
    }
    expect(watches()).toBe(0);
  });

  it("C07 the token is in no address and no log line", async () => {
    const written: string[] = [];
    const spies = [process.stdout, process.stderr].map((stream) =>
      vi.spyOn(stream, "write").mockImplementation(((chunk: unknown) => (written.push(String(chunk)), true)) as never)
    );
    for (const method of ["log", "info", "warn", "error", "debug", "trace"] as const) {
      spies.push(vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void written.push(args.join(" "))) as never);
    }
    try {
      const heard = listen(page(type), ids.w1, ".");
      await heard.until(1);
      write(paths.w1);
      await heard.until(2);
      heard.stop();
      await wait(200);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(seen.urls.join("\n")).not.toContain(TOKEN);
    expect(written.join("\n")).not.toContain(TOKEN);
  });

  it("C12 adds and leaves folders on the same connection", async () => {
    const adapter = page(type);
    const before = opened();
    const top = listen(adapter, ids.w1, ".");
    await top.until(1);
    expect(watches()).toBe(1);
    const src = listen(adapter, ids.w1, "src.d");
    await src.until(1);
    expect(watches()).toBe(2);
    top.stop();
    await waitFor(async () => watches(), (count) => count === 1, 5_000, 10);
    write(paths.w1);
    write(paths.w1, "src.d");
    await src.until(2);
    await wait(500);
    expect(top.times()).toBe(1);
    expect(opened() - before).toBe(1);
  });

  it("C18 three items open one connection, closed by the last one and opened again", async () => {
    const adapter = page(type);
    const before = opened();
    const items = [".", "src", "src.d"].map((dir) => listen(adapter, ids.w1, dir));
    await Promise.all(items.map((item) => item.until(1)));
    expect([opened() - before, seen.open.size]).toEqual([1, 1]);
    items[0].stop();
    items[1].stop();
    await wait(300);
    expect(seen.open.size).toBe(1);
    items[2].stop();
    await waitFor(async () => seen.open.size, (size) => size === 0, 5_000, 10);
    const again = listen(adapter, ids.w1, ".");
    await again.until(1);
    expect(opened() - before).toBe(2);
  });

  it("C32 a connection of its own receives the same item, and closing it leaves the other open", async () => {
    const before = opened();
    const one = page(type);
    const shared = listen(one, ids.w1, ".");
    await shared.until(1);
    const own = listen(page(type), ids.w1, ".");
    await own.until(1);
    expect([opened() - before, seen.open.size]).toEqual([2, 2]);
    const [first, second] = [shared.times(), own.times()];
    write(paths.w1);
    await Promise.all([shared.until(first + 1), own.until(second + 1)]);
    own.stop();
    await waitFor(async () => seen.open.size, (size) => size === 1, 5_000, 10);
    const told = shared.times();
    write(paths.w1);
    await shared.until(told + 1);
  });

  it("C19 after a drop the server did not see, each item is told again; the old connection ends alone", async () => {
    const net = await network();
    try {
      const heard = listen(page(type, TOKEN, net.url), ids.w1, ".");
      await heard.until(1);
      net.cut();
      write(paths.w1);
      await heard.until(2, 10_000);
      net.drop();
      await wait(500);
      expect(watches()).toBe(1);
      const told = heard.times();
      write(paths.w1);
      await heard.until(told + 1);
    } finally {
      net.close();
    }
  });

  it.runIf(type === WEBSOCKET)("C05 a refused token is tried again after a wait that grows", async () => {
    const before = seen.sockets;
    listen(page(type, "wrong"), ids.w1, ".");
    // At 0, 1 and 3 s; a wait that stays at 1 s gives a fourth at 3 s and a fifth at 4 s.
    await wait(4_500);
    expect(seen.sockets - before).toBeLessThanOrEqual(3);
  });

  it("C19 after a server restart each item is told again, and later changes too", async () => {
    const heard = listen(page(type), ids.w1, ".");
    await heard.until(1);
    await server.close();
    resetHarnessProcessState();
    write(paths.w1);
    await boot();
    await heard.until(2, 15_000);
    write(paths.w1);
    await heard.until(3, 15_000);
  });

  it("C33 a hidden page lets go of its SSE stream and comes back; by WebSocket nothing changes", async () => {
    const adapter = page(type);
    const before = opened();
    const heard = listen(adapter, ids.w1, ".");
    await heard.until(1);
    if (type === WEBSOCKET) {
      adapter.rest(true);
      write(paths.w1);
      await heard.until(2);
      adapter.rest(false);
      write(paths.w1);
      await heard.until(3);
      expect(opened() - before).toBe(1);
      return;
    }
    expect(watches()).toBe(1);
    adapter.rest(true);
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 5_000, 10);
    write(paths.w1);
    const resting = listen(adapter, ids.w1, "src.d");
    await wait(300);
    expect([watches(), opened() - before]).toEqual([0, 1]);
    adapter.rest(false);
    await waitFor(async () => watches(), (count) => count === 2, 5_000, 10);
    await heard.until(2);
    await resting.until(1);
    expect(opened() - before).toBe(2);
    write(paths.w1);
    await heard.until(3);
    write(paths.w1, "src.d");
    await resting.until(2);
    expect(heard.times()).toBe(3);
  });

  it("lost is told once for a refused item", async () => {
    const limits = UPDATES_LIMITS as unknown as { helloMs: number };
    const original = limits.helloMs;
    limits.helloMs = 250;
    try {
      const adapter = page(type);
      let changed = 0;
      let lost = 0;
      const stop = adapter.item(FOLDER, workspaceFolderId("unknown-workspace", "."), () => changed++, {
        lost: () => {
          lost++;
        },
      });
      adapters.push(stop);
      await waitFor(async () => lost, (count) => count >= 1, 5_000, 10);
      await wait(600);
      expect([changed, lost]).toEqual([0, 1]);
    } finally {
      limits.helloMs = original;
    }
  });

  it.runIf(type === WEBSOCKET)("lost is told once for each fall of the connection", async () => {
    const net = await network();
    try {
      const adapter = page(type, TOKEN, net.url);
      let changed = 0;
      let lost = 0;
      const stop = adapter.item(FOLDER, workspaceFolderId(ids.w1, "."), () => changed++, {
        lost: () => {
          lost++;
        },
      });
      adapters.push(stop);
      await waitFor(async () => changed, (count) => count >= 1, 5_000, 10);
      net.cut();
      await waitFor(async () => lost, (count) => count >= 1, 5_000, 10);
      await wait(100);
      expect(lost).toBe(1);
      await waitFor(async () => changed, (count) => count >= 2, 10_000, 20);
      net.cut();
      await waitFor(async () => lost, (count) => count >= 2, 5_000, 10);
      expect(lost).toBe(2);
    } finally {
      net.close();
    }
  });

  it.runIf(type === SSE)("C43 a hidden item stays while the others rest and leaves with no connection left", async () => {
    const adapter = page(SSE);
    const before = opened();
    const normal = listen(adapter, ids.w1, ".");
    const kept = listen(adapter, ids.w1, "src.d", { hidden: true });
    await Promise.all([normal.until(1), kept.until(1)]);
    expect([opened() - before, watches(), seen.open.size]).toEqual([1, 2, 1]);
    adapter.rest(true);
    await waitFor(async () => watches(), (count) => count === 1, 5_000, 10);
    await wait(300);
    expect(seen.open.size).toBe(1);
    expect(opened() - before).toBe(1);
    const toldNormal = normal.times();
    const toldKept = kept.times();
    write(paths.w1, "src.d");
    await kept.until(toldKept + 1);
    write(paths.w1);
    await wait(300);
    expect(normal.times()).toBe(toldNormal);
    kept.stop();
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 5_000, 10);
    adapter.rest(false);
    await normal.until(toldNormal + 1);
  });

  it.runIf(type === SSE)("C43 an item observed at rest that asks to stay opens the connection, and leaving closes it", async () => {
    const adapter = page(SSE);
    const before = opened();
    const normal = listen(adapter, ids.w1, ".");
    await normal.until(1);
    adapter.rest(true);
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 5_000, 10);
    const kept = listen(adapter, ids.w1, "src", { hidden: true });
    await kept.until(1, 10_000);
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => watched === 1 && open === 1, 5_000, 10);
    expect(opened() - before).toBe(2);
    const told = kept.times();
    write(paths.w1, "src");
    await kept.until(told + 1);
    kept.stop();
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 5_000, 10);
    adapter.rest(false);
    await normal.until(2);
  });

  it("C34 an update carries the piece given to changed, and changed() alone carries none", async () => {
    const adapter = page(type);
    const got: unknown[] = [];
    const stop = adapter.item(PIECES, "values", (data) => got.push(data));
    adapters.push(stop);
    await waitFor(async () => got.length, (count) => count >= 1, 5_000, 10);
    got.length = 0;
    const change = piece("values");
    const values: unknown[] = [{ a: 1 }, [1, "x"], "123", "", 0, null, {}];
    for (const value of values) await change(value);
    await change();
    await waitFor(async () => got.length, (count) => count >= values.length + 1, 5_000, 10);
    expect(got.slice(0, values.length)).toEqual(values);
    expect(got.slice(0, values.length).map((value) => typeof value)).toEqual(values.map((value) => typeof value));
    expect(got[values.length]).toBeUndefined();
  });

  it("C35 pieces arrive all and in order, paced one each 5 ms and in a burst", async () => {
    const adapter = page(type);
    const got: unknown[] = [];
    const stop = adapter.item(PIECES, "order", (data) => got.push(data));
    adapters.push(stop);
    await waitFor(async () => got.length, (count) => count >= 1, 5_000, 10);
    got.length = 0;
    const change = piece("order");
    for (let i = 0; i < 500; i++) {
      await change(i);
      await wait(5);
    }
    const burst = 5_000;
    await Promise.all(Array.from({ length: burst }, (_, i) => change(500 + i)));
    await waitFor(async () => got.length, (count) => count >= 500 + burst, 20_000, 20);
    expect(got).toEqual(Array.from({ length: 500 + burst }, (_, i) => i));
  });

  it("C36 a second page of an item: opened once, both told changed(), later pieces once to each", async () => {
    const before = pieces.opened;
    const one = page(type);
    const two = page(type);
    const first: unknown[] = [];
    const second: unknown[] = [];
    const stopOne = one.item(PIECES, "two", (data) => first.push(data));
    adapters.push(stopOne);
    await waitFor(async () => first.length, (count) => count >= 1, 5_000, 10);
    const stopTwo = two.item(PIECES, "two", (data) => second.push(data));
    adapters.push(stopTwo);
    await waitFor(async () => second.length, (count) => count >= 1, 5_000, 10);
    expect(pieces.opened - before).toBe(1);
    await wait(200);
    first.length = 0;
    second.length = 0;
    const change = piece("two");
    await change("piece");
    await waitFor(async () => [first.length, second.length], ([a, b]) => a >= 1 && b >= 1, 5_000, 10);
    await wait(200);
    expect(first).toEqual(["piece"]);
    expect(second).toEqual(["piece"]);
  });

  it("a source off and on unseen tells each page once and opens its item again", async () => {
    const one = page(type);
    const two = page(type);
    const first: unknown[] = [];
    const second: unknown[] = [];
    const stopOne = one.item(PIECES, "reborn", (data) => first.push(data));
    const stopTwo = two.item(PIECES, "reborn", (data) => second.push(data));
    adapters.push(stopOne, stopTwo);
    await waitFor(async () => [first.length, second.length], ([a, b]) => a >= 1 && b >= 1, 5_000, 10);
    first.length = 0;
    second.length = 0;

    // The source leaves while both pages still follow it.
    pieces.takeBack?.();
    await waitFor(async () => [first.length, second.length], ([a, b]) => a >= 1 && b >= 1, 5_000, 10);
    await wait(100);
    expect(first).toEqual([undefined]);
    expect(second).toEqual([undefined]);

    // It comes back: the entry opens the item once and tells both pages once.
    first.length = 0;
    second.length = 0;
    const openedBefore = pieces.opened;
    pieces.register();
    await waitFor(async () => [first.length, second.length], ([a, b]) => a >= 1 && b >= 1, 5_000, 10);
    await wait(100);
    expect(pieces.opened - openedBefore).toBe(1);
    expect(first).toEqual([undefined]);
    expect(second).toEqual([undefined]);

    // Later changes reach both pages again.
    first.length = 0;
    second.length = 0;
    await piece("reborn")("after");
    await waitFor(async () => [first.length, second.length], ([a, b]) => a >= 1 && b >= 1, 5_000, 10);
    expect(first).toEqual(["after"]);
    expect(second).toEqual(["after"]);
  });

  it("a plugin turned off ends its streams, and on again every item opens on the same connection", async () => {
    const groups = [
      { adapter: page(type), items: ["one-a", "one-b"] },
      { adapter: page(type), items: ["two-a", "two-b"] },
      { adapter: page(type), items: ["three-a"] },
    ];
    const entries: Array<{ id: string; data: unknown[] }> = [];
    for (const group of groups) {
      for (const id of group.items) {
        const entry = { id, data: [] as unknown[] };
        entries.push(entry);
        adapters.push(group.adapter.item(PIECES, id, (data) => entry.data.push(data)));
      }
    }
    await waitFor(
      async () => entries.every((entry) => entry.data.length >= 1),
      (ready) => ready,
      5_000,
      10
    );
    await wait(100);
    const connections = opened();
    for (const entry of entries) entry.data.length = 0;

    // The source leaves: every page is told once for every item it follows, on the same connection.
    pieces.takeBack?.();
    await waitFor(
      async () => entries.every((entry) => entry.data.length >= 1),
      (told) => told,
      5_000,
      10
    );
    await wait(100);
    for (const entry of entries) expect(entry.data).toEqual([undefined]);
    expect(opened()).toBe(connections);

    // It comes back: all five items open again once, every page is told, and each piece arrives.
    for (const entry of entries) entry.data.length = 0;
    const before = pieces.opened;
    pieces.register();
    await waitFor(
      async () => entries.every((entry) => entry.data.length >= 1),
      (told) => told,
      5_000,
      10
    );
    await wait(100);
    expect(pieces.opened - before).toBe(5);
    for (const entry of entries) expect(entry.data).toEqual([undefined]);
    expect(opened()).toBe(connections);

    for (const entry of entries) entry.data.length = 0;
    for (const [index, entry] of entries.entries()) await piece(entry.id)(`after-${index}`);
    await waitFor(
      async () => entries.every((entry) => entry.data.length >= 1),
      (told) => told,
      5_000,
      10
    );
    for (const [index, entry] of entries.entries()) expect(entry.data).toEqual([`after-${index}`]);
    expect(opened()).toBe(connections);
  });

  it.runIf(type === WEBSOCKET)("C37 the promise waits for a slow page, ends when a page takes nothing and drops it", async () => {
    const limit = 400;
    const limits = UPDATES_LIMITS as unknown as { stalledMs: number };
    const original = limits.stalledMs;
    limits.stalledMs = limit;
    const big = "x".repeat(900_000);
    let tick: ReturnType<typeof setInterval> | undefined;
    const clients: WebSocketClient[] = [];
    const paused = (id: string) => {
      const client = new WebSocketClient(`${baseUrl.replace(/^http/, "ws")}/updates`);
      clients.push(client);
      const control = () =>
        (client as unknown as { _socket?: { pause(): void; resume(): void } })._socket;
      const closed = new Promise<void>((resolve) => client.on("close", () => resolve()));
      client.on("open", () => {
        client.send(JSON.stringify({ token: TOKEN, topics: [`${updateTopic(PIECES, id)}.*`] }));
        control()?.pause();
      });
      return {
        client,
        closed,
        pause: () => control()?.pause(),
        resume: () => control()?.resume(),
      };
    };
    try {
      // A page that reads a little at a time: the promise waits and the page is not dropped.
      const slow = paused("slow");
      let slowClosed = false;
      void slow.closed.then(() => (slowClosed = true));
      await waitFor(async () => pieces.changed.has("slow"), (has) => has, 5_000, 10);
      tick = setInterval(() => {
        slow.resume();
        setTimeout(() => slow.pause(), 20);
      }, 100);
      const changeSlow = piece("slow");
      let longest = 0;
      for (let i = 0; i < 40; i++) {
        const begin = Date.now();
        await changeSlow(`${i}:${big}`);
        longest = Math.max(longest, Date.now() - begin);
      }
      clearInterval(tick);
      await wait(50);
      expect(longest).toBeGreaterThanOrEqual(50);
      expect(slowClosed).toBe(false);
      slow.resume();
      slow.client.close();
      await slow.closed;

      // A page that takes nothing: the promise resolves when the limit passes and that page is dropped.
      const stopped = paused("dead");
      const live = page(WEBSOCKET);
      const heard: unknown[] = [];
      const stopLive = live.item(PIECES, "dead", (data) => heard.push(data));
      adapters.push(stopLive);
      await waitFor(async () => pieces.changed.has("dead"), (has) => has, 5_000, 10);
      await waitFor(async () => heard.length, (count) => count >= 1, 5_000, 10);
      heard.length = 0;
      const changeDead = piece("dead");
      let pending: { sent: Promise<void>; began: number } | undefined;
      for (let i = 0; i < 200 && !pending; i++) {
        const began = Date.now();
        const sent = changeDead(`${i}:${big}`);
        const outcome = await Promise.race([sent.then(() => "done"), wait(limit / 2).then(() => "waiting")]);
        if (outcome === "waiting") pending = { sent, began };
      }
      expect(pending).toBeDefined();
      const finished = await pending!.sent.then(() => Date.now());
      expect(finished - pending!.began).toBeGreaterThanOrEqual(limit);
      // The server dropped the page; the paused client learns of it when it reads again.
      await waitFor(async () => seen.open.size, (open) => open === 1, 5_000, 10);
      stopped.resume();
      await stopped.closed;
      expect(stopped.client.readyState).toBe(WebSocketClient.CLOSED);
      // Another page of the item goes on.
      const told = heard.length;
      await changeDead("after");
      await waitFor(async () => heard.length, (count) => count > told, 5_000, 10);
      expect(heard.at(-1)).toBe("after");
    } finally {
      clearInterval(tick);
      for (const client of clients) client.terminate();
      limits.stalledMs = original;
    }
  });
});

describe("access, both types and the plugin", () => {
  it("C03 only what has a source that takes the item is accepted", async () => {
    const good = folder(ids.w1, ".");
    const answer = await post("/updates/subscribe", {
      topics: [
        good,
        folder("unknown-workspace", "."),
        folder(ids.w1, "../x"),
        folder(ids.w1, "/etc"),
        folder(ids.w1, "escape-link"),
        "Session.*.x.*",
        `${FOLDER}.*`,
        "not a topic",
      ],
    });
    expect([answer.status, answer.body.topics]).toEqual([201, [good]]);
    await post("/updates/unsubscribe", {});
  });

  it("C06 a foreign Host or Origin is refused", async () => {
    const foreign = "evil.example";
    expect(await status("GET", "/updates", { host: `${foreign}:${port}` })).toBe(403);
    for (const path of ["/updates/subscribe", "/updates/unsubscribe"]) {
      expect(await status("POST", path, { origin: `http://${foreign}` })).toBe(403);
    }
    expect(await status("GET", "/updates", { ...upgradeHeaders, host: `${foreign}:${port}` })).toBe(403);
    expect(await status("GET", "/updates", { ...upgradeHeaders, origin: `http://${foreign}` })).toBe(403);
    expect(await status("GET", "/updates", upgradeHeaders)).toBe(101);
  });

  it("C09 a listed origin may send credentials, another one is not allowed", async () => {
    const preflight = (origin: string) =>
      fetch(`${baseUrl}/updates/subscribe`, {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "POST" },
      });
    const listed = await preflight(LISTED);
    expect(listed.headers.get("access-control-allow-origin")).toBe(LISTED);
    expect(listed.headers.get("access-control-allow-credentials")).toBe("true");
    expect((await preflight("http://evil.example")).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("C13 two pages of both types share one watch, ended by the last one", async () => {
    const one = listen(page(SSE), ids.w1, ".");
    await one.until(1);
    const two = listen(page(WEBSOCKET), ids.w1, ".");
    await two.until(1);
    expect(watches()).toBe(1);
    const [first, second] = [one.times(), two.times()];
    write(paths.w1);
    await Promise.all([one.until(first + 1), two.until(second + 1)]);
    one.stop();
    await wait(500);
    expect(watches()).toBe(1);
    two.stop();
    await waitFor(async () => watches(), (count) => count === 0, 5_000, 10);
  });

  it("C14 a page that asks and never connects starts no watch", async () => {
    expect((await post("/updates/subscribe", { topics: [folder(ids.w1, ".")] })).status).toBe(201);
    await wait(300);
    expect(watches()).toBe(0);
    await post("/updates/unsubscribe", {});
  });

  it("C27 the route of the old stream is gone", async () => {
    const old = await request(`${baseUrl}/workspaces/${ids.w1}/files/changes?dir=.`, { headers: bearer });
    expect(old.status).toBe(404);
  });

  it("C15 turning the files plugin off ends its watches and keeps the connection", async () => {
    const tab = socket({ token: TOKEN, topics: [folder(ids.w1, ".")] });
    await waitFor(async () => tab.messages.length, (count) => count === 1, 5_000, 10);
    expect(watches()).toBe(1);
    await server.loader.disable(FILES_PLUGIN);
    expect(watches()).toBe(0);
    await wait(200);
    expect(tab.ws.readyState).toBe(WebSocket.OPEN);
    tab.ws.close();
    await server.loader.enable(FILES_PLUGIN);
  });

  it("hiding an SSE page with two items sends no subscribe without the token", async () => {
    const adapter = page(SSE);
    const one = listen(adapter, ids.w1, ".");
    const two = listen(adapter, ids.w1, "src.d");
    await Promise.all([one.until(1), two.until(1)]);
    const before = seen.subscribe.length;
    adapter.rest(true);
    await waitFor(async () => [watches(), seen.open.size], ([watched, open]) => !watched && !open, 5_000, 10);
    await wait(300);
    expect(seen.subscribe.slice(before)).toEqual([]);
    adapter.rest(false);
    await waitFor(async () => watches(), (count) => count === 2, 5_000, 10);
  });

  it("hiding an SSE page that keeps one item sends one subscribe with the token", async () => {
    const adapter = page(SSE);
    const resting = listen(adapter, ids.w1, ".");
    const kept = listen(adapter, ids.w1, "src.d", { hidden: true });
    await Promise.all([resting.until(1), kept.until(1)]);
    const before = seen.subscribe.length;
    adapter.rest(true);
    await waitFor(async () => watches(), (count) => count === 1, 5_000, 10);
    await wait(300);
    expect(seen.subscribe.slice(before)).toEqual([201]);
    expect(seen.open.size).toBe(1);
    adapter.rest(false);
    await waitFor(async () => watches(), (count) => count === 2, 5_000, 10);
    await resting.until(2);
  });
});
