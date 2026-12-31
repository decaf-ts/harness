/**
 * @module harness/tests/integration/server/account-door.test
 * @summary The account door over real sockets: open door, account and no session, session and
 * bearer, exemptions, remote devices, unreadable account, sign-out, password change and the
 * first account closing anonymous streams.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { markRemoteEntry, withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { UPDATES_CODE } from "../../../src/shared/updates";
import {
  bootHarness,
  PLUGIN_FIXTURES_ROOT,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const FIXTURE_PLUGIN = "harness-http-lifecycle-fixture";
const RUNTIME_PLUGIN = "harness-feature-backend-fixture";
const RUNTIME_PLUGIN_ID = "feature.split.backend";
const RUNTIME_ROUTE = "/feature-split/backend";
const BOOT_ROUTE = "/http-lifecycle/controller";
const TOKEN = "tok-account-door-7b2c91";
const USERNAME = "owner";
const PASSWORD = "correct-horse-9";

interface Booted {
  server: HarnessServer;
  base: string;
  dir: string;
}

function freshDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `harness-account-door-${label}-`));
}

function setEnv(token?: string, home?: string): void {
  const workspace = freshDir("ws");
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
  process.env.HARNESS__HOME = home ?? freshDir("home");
  delete process.env.HARNESS__APPROVAL__TOKEN;
  delete process.env.HARNESS__HOST__TOKEN;
  delete process.env.HARNESS__AUTH__SESSION_DAYS;
  if (token) process.env.HARNESS__AUTH__TOKEN = token;
  else delete process.env.HARNESS__AUTH__TOKEN;
}

async function boot(options: { token?: string; host?: string; plugins?: string[]; dir?: string } = {}): Promise<Booted> {
  resetHarnessProcessState();
  setEnv(options.token);
  const dir = options.dir ?? freshDir("data");
  const server = await bootHarness({
    persistence: { adapter: "fs", alias: "account-door", root: dir } as any,
    port: 0,
    host: options.host ?? "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [PLUGIN_FIXTURES_ROOT],
    enabledPlugins: options.plugins ?? [FIXTURE_PLUGIN],
  });
  return { server, base: serverUrl(server), dir };
}

function cookieOf(response: Response): string {
  const raw = response.headers.get("set-cookie");
  if (!raw) throw new Error("missing set-cookie");
  return raw.split(";")[0];
}

function cookieHeader(cookie: string): Record<string, string> {
  return { cookie };
}

function bearerHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function createAccount(base: string, headers: Record<string, string> = {}): Promise<{ cookie: string; status: number; setCookie: string }> {
  const res = await fetch(`${base}/auth/account`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
  const setCookie = res.headers.get("set-cookie") ?? "";
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  void body;
  return { cookie: res.headers.get("set-cookie") ? cookieOf(res) : "", status: res.status, setCookie };
}

async function login(base: string, password = PASSWORD, username = USERNAME): Promise<{ cookie: string; status: number; response: Response }> {
  const response = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const cookie = response.headers.get("set-cookie") ? cookieOf(response) : "";
  return { cookie, status: response.status, response };
}

async function openSse(url: string, headers: Record<string, string> = {}): Promise<{ status: number; ended: Promise<void>; close(): void }> {
  const controller = new AbortController();
  const response = await fetch(url, { headers: { accept: "text/event-stream", ...headers }, signal: controller.signal });
  if (response.status !== 200 || !response.body) {
    return { status: response.status, ended: Promise.resolve(), close: () => controller.abort() };
  }
  let finish!: () => void;
  const ended = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const reader = response.body.getReader();
  void (async () => {
    try {
      for (;;) {
        const { done } = await reader.read();
        if (done) break;
      }
    } catch {
      // aborted
    }
    finish();
  })();
  return { status: response.status, ended, close: () => controller.abort() };
}

interface WsProbe {
  status?: number;
  closed?: Promise<number>;
  close(): void;
}

function openWs(base: string, options: { headers?: Record<string, string>; hello?: unknown } = {}): WsProbe {
  const socket = new WebSocket(`${base.replace(/^http/, "ws")}/updates`, { headers: options.headers ?? {} });
  socket.on("error", () => undefined);
  const probe: WsProbe = {
    closed: new Promise<number>((resolve) => socket.on("close", (code) => resolve(code))),
    close: () => {
      try {
        socket.terminate();
      } catch {
        // gone
      }
    },
  };
  void new Promise<number | undefined>((resolve) => {
    socket.on("unexpected-response", (_req, res) => {
      probe.status = res.statusCode;
      res.resume();
      resolve(res.statusCode);
    });
    socket.on("open", () => {
      probe.status = 101;
      socket.send(JSON.stringify(options.hello ?? { topics: [] }));
      resolve(101);
    });
  });
  return probe;
}

async function staysOpen(probe: WsProbe, ms = 350): Promise<boolean> {
  return Promise.race([
    (probe.closed ?? Promise.resolve(0)).then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(true), ms)),
  ]);
}

async function waitEnded(ended: Promise<void>, ms = 2000): Promise<boolean> {
  return Promise.race([
    ended.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

async function waitClosed(probe: WsProbe, ms = 2000): Promise<number | undefined> {
  if (!probe.closed) return probe.status;
  return Promise.race([
    probe.closed,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms)),
  ]);
}

const PREVIEW_TICKET = "a".repeat(43);

/** Wraps the booted express application behind a listener that marks remote-entry headers. */
async function startEntryWrapper(server: HarnessServer): Promise<{ port: number; close(): Promise<void> }> {
  const expressApp = server.app.getHttpAdapter().getInstance() as unknown as (req: IncomingMessage, res: ServerResponse) => void;
  const http = createHttpServer((req, res) => {
    const mode = String(req.headers["x-test-device"] ?? "entry");
    if (mode === "full") {
      withRemoteVisitor(req.headers as object, { id: "dev-full", label: "Full", terminal: true, access: "full" } as RemoteVisitor);
    } else if (mode === "limited") {
      withRemoteVisitor(req.headers as object, { id: "dev-limited", label: "Limited", terminal: false, access: "limited" } as RemoteVisitor);
    }
    markRemoteEntry(req.headers as object);
    expressApp(req, res);
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", () => resolve()));
  const port = (http.address() as AddressInfo).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => http.close(() => resolve())),
  };
}

function wrapperFetch(port: number, method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<Response> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          host: `127.0.0.1:${port}`,
          ...(payload !== undefined ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve(new Response(text, { status: res.statusCode ?? 0, headers: res.headers as any }));
        });
      }
    );
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

describe("account door: open door (C1)", () => {
  test("[C1] with no account every entry answers as before", async () => {
    // Loopback without token admits every entry.
    const open = await boot();
    try {
      expect((await request(`${open.base}/sessions`)).status).toBe(200);
    expect((await request(`${open.base}${BOOT_ROUTE}`)).status).toBe(200);
    expect((await request(`${open.base}/http-lifecycle/plain`)).status).toBe(200);
    const upload = await request(`${open.base}/attachments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: "a.txt", contentType: "text/plain", data: Buffer.from("hi").toString("base64") }),
    });
    expect(upload.status).toBe(201);
    expect((await request(`${open.base}/host/apps`)).status).toBe(200);
    const stream = await openSse(`${open.base}/events/stream?sessionId=stream-1`);
    expect(stream.status).toBe(200);
    stream.close();
    const updates = await openSse(`${open.base}/updates`);
    expect(updates.status).toBe(200);
    updates.close();
    const socket = openWs(open.base);
    expect(await staysOpen(socket)).toBe(true);
    socket.close();
    } finally {
      await open.server.close();
      resetHarnessProcessState();
      await removeDir(open.dir);
    }

    // Non-loopback without token refuses every entry.
    const remote = await boot({ host: "0.0.0.0" });
    try {
      expect((await request(`${remote.base}/sessions`)).status).toBe(401);
      expect((await request(`${remote.base}${BOOT_ROUTE}`)).status).toBe(401);
      expect(
        (
          await request(`${remote.base}/attachments`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ filename: "a.txt", contentType: "text/plain", data: "aGk=" }),
          })
        ).status
      ).toBe(401);
      const refusedStream = await openSse(`${remote.base}/events/stream?sessionId=stream-1`);
      expect(refusedStream.status).toBe(401);
      const refusedUpdates = await openSse(`${remote.base}/updates`);
      expect(refusedUpdates.status).toBe(401);
      const refusedWs = openWs(remote.base);
      const wsResult = await waitClosed(refusedWs, 2000);
      expect(refusedWs.status === 401 || wsResult === 4401).toBe(true);
    } finally {
      await remote.server.close();
      resetHarnessProcessState();
      await removeDir(remote.dir);
    }

    // With a token configured only the bearer passes.
    const token = await boot({ token: TOKEN });
    try {
      expect((await request(`${token.base}/sessions`)).status).toBe(401);
      expect((await request(`${token.base}/sessions`, { headers: bearerHeader(TOKEN) })).status).toBe(200);
      expect((await request(`${token.base}${BOOT_ROUTE}`)).status).toBe(401);
      expect((await request(`${token.base}${BOOT_ROUTE}`, { headers: bearerHeader(TOKEN) })).status).toBe(200);
      expect((await openSse(`${token.base}/events/stream?sessionId=s-1`)).status).toBe(401);
      const tokenStream = await openSse(`${token.base}/events/stream?sessionId=s-1`, bearerHeader(TOKEN));
      expect(tokenStream.status).toBe(200);
      tokenStream.close();
      expect((await openSse(`${token.base}/updates`)).status).toBe(401);
      const tokenUpdates = await openSse(`${token.base}/updates`, bearerHeader(TOKEN));
      expect(tokenUpdates.status).toBe(200);
      tokenUpdates.close();
      const refusedWs = openWs(token.base);
      const wsResult = await waitClosed(refusedWs, 2000);
      expect(refusedWs.status === 401 || wsResult === 4401).toBe(true);
      const tokenWs = openWs(token.base, { hello: { topics: [], token: TOKEN } });
      expect(await staysOpen(tokenWs)).toBe(true);
      tokenWs.close();
    } finally {
      await token.server.close();
      resetHarnessProcessState();
      await removeDir(token.dir);
    }
  });

});



describe("account door [C3]", () => {
  test("[C3] a session cookie and the bearer token each open every entry of C2", async () => {
    const token = await boot({ token: TOKEN });
    try {
      const base = token.base;
      const created = await createAccount(base, bearerHeader(TOKEN));
      expect(created.status).toBe(201);
      const cookie = created.cookie;
      expect(cookie.startsWith("harness_session_")).toBe(true);

      for (const headers of [cookieHeader(cookie), bearerHeader(TOKEN)]) {
        expect((await request(`${base}/sessions`, { headers })).status).toBe(200);
        expect((await request(`${base}${BOOT_ROUTE}`, { headers })).status).toBe(200);
      }

      const enabled = await request(`${base}/plugins/${encodeURIComponent(RUNTIME_PLUGIN_ID)}/enable`, {
        method: "POST",
        headers: cookieHeader(cookie),
      });
      expect(enabled.status).toBe(201);
      expect((await request(`${base}${RUNTIME_ROUTE}`, { headers: cookieHeader(cookie) })).status).toBe(200);
      expect((await request(`${base}${RUNTIME_ROUTE}`, { headers: bearerHeader(TOKEN) })).status).toBe(200);

      // A session stream needs no sessionId; the bearer still asks for one.
      const cookieStream = await openSse(`${base}/events/stream`, cookieHeader(cookie));
      expect(cookieStream.status).toBe(200);
      cookieStream.close();
      const bearerStream = await openSse(`${base}/events/stream?sessionId=s-1`, bearerHeader(TOKEN));
      expect(bearerStream.status).toBe(200);
      bearerStream.close();
      expect((await openSse(`${base}/events/stream`, bearerHeader(TOKEN))).status).toBe(400);

      for (const headers of [cookieHeader(cookie), bearerHeader(TOKEN)]) {
        const updates = await openSse(`${base}/updates`, headers);
        expect(updates.status).toBe(200);
        updates.close();
      }
      const cookieWs = openWs(base, { headers: cookieHeader(cookie) });
      expect(await staysOpen(cookieWs)).toBe(true);
      cookieWs.close();
      const bearerWs = openWs(base, { hello: { topics: [], token: TOKEN } });
      expect(await staysOpen(bearerWs)).toBe(true);
      bearerWs.close();

      for (const headers of [cookieHeader(cookie), bearerHeader(TOKEN)]) {
        const upload = await request(`${base}/attachments`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify({ filename: "a.txt", contentType: "text/plain", data: "aGk=" }),
        });
        expect(upload.status).toBe(201);
        expect((await request(`${base}/host/apps`, { headers })).status).toBe(200);
      }

      const session = await request<Record<string, unknown>>(`${base}/auth/session`, { headers: cookieHeader(cookie) });
      expect(session.status).toBe(200);
      expect(session.body).toMatchObject({ admitted: true, account: true, session: true, username: USERNAME });
      const bearerSession = await request<Record<string, unknown>>(`${base}/auth/session`, { headers: bearerHeader(TOKEN) });
      expect(bearerSession.status).toBe(200);
      expect(bearerSession.body).toMatchObject({ admitted: true, account: true, username: USERNAME });
    } finally {
      await token.server.close();
      resetHarnessProcessState();
      await removeDir(token.dir);
    }
  });
});

describe("account door [C2]", () => {
  let account: Booted;

  beforeAll(async () => {
    account = await boot({ dir: freshDir("c2") });
    expect((await createAccount(account.base)).status).toBe(201);
  });

  afterAll(async () => {
    await account?.server.close();
    resetHarnessProcessState();
    if (account?.dir) await removeDir(account.dir);
  });

  test("[C2] with an account and no session every entry is refused from loopback", async () => {
    const base = account.base;
    const created = await login(base);
    expect(created.status).toBe(200);
    const cookie = created.cookie;

    expect((await request(`${base}/sessions`)).status).toBe(401);
    expect((await request(`${base}${BOOT_ROUTE}`)).status).toBe(401);
    expect((await request(`${base}/http-lifecycle/plain`)).status).toBe(401);

    // A plugin enabled at run time refuses the route without a session too.
    const enabled = await request(`${base}/plugins/${encodeURIComponent(RUNTIME_PLUGIN_ID)}/enable`, {
      method: "POST",
      headers: cookieHeader(cookie),
    });
    expect(enabled.status).toBe(201);
    expect((await request(`${base}${RUNTIME_ROUTE}`)).status).toBe(401);
    expect((await request(`${base}${RUNTIME_ROUTE}`, { headers: cookieHeader(cookie) })).status).toBe(200);

    expect((await openSse(`${base}/events/stream?sessionId=stream-1`)).status).toBe(401);
    expect((await openSse(`${base}/updates`)).status).toBe(401);
    const ws = openWs(base);
    expect(await waitClosed(ws, 2000)).toBe(4401);
    expect(
      (
        await request(`${base}/attachments`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ filename: "a.txt", contentType: "text/plain", data: "aGk=" }),
        })
      ).status
    ).toBe(401);
    expect(
      (
        await request(`${base}/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        })
      ).status
    ).toBe(401);
    expect((await request(`${base}/host/apps`)).status).toBe(401);
  });
});

describe("account door [C4]", () => {
  let account: Booted;

  beforeAll(async () => {
    account = await boot({ dir: freshDir("c4") });
    expect((await createAccount(account.base)).status).toBe(201);
  });

  afterAll(async () => {
    await account?.server.close();
    resetHarnessProcessState();
    if (account?.dir) await removeDir(account.dir);
  });

  test("[C4] exempt routes answer with no session as before", async () => {
    const base = account.base;
    const webhook = await request(`${base}/webhooks/github/hook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect([401, 403]).not.toContain(webhook.status);
    const files = await request(`${base}/files-preview/${PREVIEW_TICKET}/index.html`);
    expect([401, 403]).not.toContain(files.status);
    const git = await request(`${base}/git-preview/${PREVIEW_TICKET}/a.patch`);
    expect([401, 403]).not.toContain(git.status);
    const branding = await request(`${base}/branding/logo`);
    expect([401, 403]).not.toContain(branding.status);
    const shell = await request(`${base}/host/shell`);
    expect([401, 403, 503]).not.toContain(shell.status);
  });
});

describe("account door [C5]", () => {
  let account: Booted;

  beforeAll(async () => {
    account = await boot({ dir: freshDir("c5") });
    expect((await createAccount(account.base)).status).toBe(201);
  });

  afterAll(async () => {
    await account?.server.close();
    resetHarnessProcessState();
    if (account?.dir) await removeDir(account.dir);
  });

  test("[C5] full and limited devices keep their routes and the entry never marks a session", async () => {
    const base = account.base;
    const wrapper = await startEntryWrapper(account.server);
    try {
      const fullSession = await wrapperFetch(wrapper.port, "GET", "/auth/session", { "x-test-device": "full" });
      expect(fullSession.status).toBe(200);
      expect(await fullSession.json()).toMatchObject({ admitted: true, account: true });
      const fullSessions = await wrapperFetch(wrapper.port, "GET", "/sessions", { "x-test-device": "full" });
      expect(fullSessions.status).toBe(200);
      const fullEnable = await wrapperFetch(
        wrapper.port,
        "POST",
        `/plugins/${encodeURIComponent(RUNTIME_PLUGIN_ID)}/enable`,
        { "x-test-device": "full" },
        {}
      );
      expect([200, 201]).toContain(fullEnable.status);

      const limitedSession = await wrapperFetch(wrapper.port, "GET", "/auth/session", { "x-test-device": "limited" });
      expect(limitedSession.status).toBe(200);
      expect(await limitedSession.json()).toMatchObject({ admitted: true, account: true });
      const limitedSessions = await wrapperFetch(wrapper.port, "GET", "/sessions", { "x-test-device": "limited" });
      expect(limitedSessions.status).toBe(200);
      const limitedRefused = await wrapperFetch(
        wrapper.port,
        "POST",
        `/plugins/${encodeURIComponent(RUNTIME_PLUGIN_ID)}/enable`,
        { "x-test-device": "limited" },
        {}
      );
      expect(limitedRefused.status).toBe(403);

      // The entry marks every forwarded request; a cookie alone must not sign it in.
      const cookie = (await login(base)).cookie;
      const entry = await wrapperFetch(wrapper.port, "GET", "/sessions", { "x-test-device": "entry", ...cookieHeader(cookie) });
      expect(entry.status).toBe(401);
      const entrySession = await wrapperFetch(wrapper.port, "GET", "/auth/session", { "x-test-device": "entry", ...cookieHeader(cookie) });
      expect(entrySession.status).toBe(200);
      expect(await entrySession.json()).toMatchObject({ admitted: false, account: true, session: false });
    } finally {
      await wrapper.close();
    }
  });
});

describe("account door [C6]", () => {
  test("[C6] a garbage account file gives 503 and no account file behaves as C1", async () => {
    const bad = await boot({ dir: freshDir("garbage") });
    try {
      const tableDir = join(bad.dir, "fs", "harness_accounts");
      mkdirSync(tableDir, { recursive: true });
      writeFileSync(join(tableDir, "owner.json"), "{not json", "utf8");
      await waitFor(async () => (await request(`${bad.base}/sessions`)).status, (status) => status === 503, 5000, 100);
      expect((await request(`${bad.base}/sessions`)).status).toBe(503);
      expect(
        (
          await request(`${bad.base}/auth/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
          })
        ).status
      ).toBe(503);
      expect((await request(`${bad.base}/auth/session`)).status).toBe(503);
      expect((await request(`${bad.base}/auth/logout`, { method: "POST" })).status).toBe(503);
      expect(
        (
          await request(`${bad.base}/auth/account`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
          })
        ).status
      ).toBe(503);
      expect(
        (
          await request(`${bad.base}/auth/account/password`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ current: PASSWORD, password: "another-pass-9" }),
          })
        ).status
      ).toBe(503);
    } finally {
      await bad.server.close();
      resetHarnessProcessState();
      await removeDir(bad.dir);
    }

    const none = await boot({ dir: freshDir("none") });
    try {
      expect((await request(`${none.base}/sessions`)).status).toBe(200);
      const session = await request<Record<string, unknown>>(`${none.base}/auth/session`);
      expect(session.status).toBe(200);
      expect(session.body).toMatchObject({ admitted: true, account: false, session: false });
    } finally {
      await none.server.close();
      resetHarnessProcessState();
      await removeDir(none.dir);
    }
  });
});

describe("account door [C15]", () => {
  let server: Booted;
  let closed = false;

  beforeAll(async () => {
    server = await boot({ dir: freshDir("c15") });
  });

  afterAll(async () => {
    if (!closed) await server?.server.close();
    resetHarnessProcessState();
    if (server?.dir) await removeDir(server.dir);
  });

  test("[C15] creating the first account closes anonymous streams", async () => {
    const base = server.base;
    const stream = await openSse(`${base}/events/stream`);
    expect(stream.status).toBe(200);
    const updates = await openSse(`${base}/updates`);
    expect(updates.status).toBe(200);
    const socket = openWs(base);
    expect(await staysOpen(socket)).toBe(true);

    const created = await createAccount(base);
    expect(created.status).toBe(201);
    expect(await waitEnded(stream.ended)).toBe(true);
    expect(await waitEnded(updates.ended)).toBe(true);
    expect(await waitClosed(socket)).toBeDefined();
  });
});

describe("account door [C12]", () => {
  let server: Booted;

  beforeAll(async () => {
    server = await boot({ dir: freshDir("c12") });
    expect((await createAccount(server.base)).status).toBe(201);
  });

  afterAll(async () => {
    await server?.server.close();
    resetHarnessProcessState();
    if (server?.dir) await removeDir(server.dir);
  });

  test("[C12] logout refuses the old cookie and closes its open streams, leaving another session open", async () => {
    const base = server.base;
    const first = (await login(base)).cookie;
    const second = (await login(base)).cookie;
    expect(first).not.toBe(second);

    const stream = await openSse(`${base}/events/stream`, cookieHeader(first));
    expect(stream.status).toBe(200);
    const updates = await openSse(`${base}/updates`, cookieHeader(first));
    expect(updates.status).toBe(200);
    const socket = openWs(base, { headers: cookieHeader(first) });
    expect(await staysOpen(socket)).toBe(true);
    const otherStream = await openSse(`${base}/events/stream`, cookieHeader(second));
    expect(otherStream.status).toBe(200);

    const foreign = await fetch(`${base}/auth/logout`, {
      method: "POST",
      headers: { ...cookieHeader(second), origin: "http://evil.example" },
    });
    expect(foreign.status).toBe(403);
    expect((await request(`${base}/sessions`, { headers: cookieHeader(second) })).status).toBe(200);

    const out = await fetch(`${base}/auth/logout`, { method: "POST", headers: cookieHeader(first) });
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
    expect((await request(`${base}/sessions`, { headers: cookieHeader(first) })).status).toBe(401);
    expect(await waitEnded(stream.ended)).toBe(true);
    expect(await waitEnded(updates.ended)).toBe(true);
    expect(await waitClosed(socket)).toBe(UPDATES_CODE.session);
    expect((await request(`${base}/sessions`, { headers: cookieHeader(second) })).status).toBe(200);
    expect(await waitEnded(otherStream.ended, 300)).toBe(false);
    otherStream.close();
  });
});

describe("account door [C13]", () => {
  let server: Booted;
  let closed = false;

  beforeAll(async () => {
    server = await boot({ dir: freshDir("c13") });
    expect((await createAccount(server.base)).status).toBe(201);
  });

  afterAll(async () => {
    if (!closed) await server?.server.close();
    resetHarnessProcessState();
    if (server?.dir) await removeDir(server.dir);
  });

  test("[C13] a password change needs the current password, ends other sessions and keeps the caller", async () => {
    const base = server.base;
    const own = (await login(base)).cookie;
    const other = (await login(base)).cookie;
    const otherStream = await openSse(`${base}/events/stream`, cookieHeader(other));
    expect(otherStream.status).toBe(200);
    const otherSocket = openWs(base, { headers: cookieHeader(other) });
    expect(await staysOpen(otherSocket)).toBe(true);

    const wrong = await fetch(`${base}/auth/account/password`, {
      method: "POST",
      headers: { "content-type": "application/json", ...cookieHeader(own) },
      body: JSON.stringify({ current: "not-the-password", password: "new-password-9" }),
    });
    expect(wrong.status).toBe(401);

    const changed = await fetch(`${base}/auth/account/password`, {
      method: "POST",
      headers: { "content-type": "application/json", ...cookieHeader(own) },
      body: JSON.stringify({ current: PASSWORD, password: "new-password-9" }),
    });
    expect(changed.status).toBe(200);
    const fresh = cookieOf(changed);
    expect(fresh).not.toBe(own);
    expect((await request(`${base}/sessions`, { headers: cookieHeader(own) })).status).toBe(401);
    expect((await request(`${base}/sessions`, { headers: cookieHeader(other) })).status).toBe(401);
    expect(await waitEnded(otherStream.ended)).toBe(true);
    expect(await waitClosed(otherSocket)).toBeDefined();
    expect((await request(`${base}/sessions`, { headers: cookieHeader(fresh) })).status).toBe(200);

    await server.server.close();
    resetHarnessProcessState();
    closed = true;
    const none = await boot({ dir: freshDir("no-account") });
    try {
      const missing = await fetch(`${none.base}/auth/account/password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ current: PASSWORD, password: "new-password-9" }),
      });
      expect(missing.status).toBe(404);
    } finally {
      await none.server.close();
      resetHarnessProcessState();
      await removeDir(none.dir);
    }
  });
});

describe("account door [C27]", () => {
  test("[C27] with an account, PUT /general-settings needs the session cookie; the browser request sends it", async () => {
    const server = await boot({ token: TOKEN, dir: freshDir("c27") });
    try {
      const base = server.base;
      const created = await createAccount(base, bearerHeader(TOKEN));
      expect(created.status).toBe(201);
      const cookie = created.cookie;

      const session = await request<Record<string, unknown>>(`${base}/auth/session`, {
        headers: cookieHeader(cookie),
      });
      expect(session.status).toBe(200);
      expect(session.body).toMatchObject({
        admitted: true,
        account: true,
        session: true,
        token: true,
      });

      const save = (headers: Record<string, string>) =>
        request(`${base}/general-settings`, {
          method: "PUT",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify({ closeToTray: true }),
        });

      expect((await save({})).status).toBe(401);
      expect((await save(cookieHeader(cookie))).status).toBe(200);
    } finally {
      await server.server.close();
      resetHarnessProcessState();
      await removeDir(server.dir);
    }
  });
});
