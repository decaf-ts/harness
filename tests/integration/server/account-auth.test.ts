/**
 * @module harness/tests/integration/server/account-auth.test
 * @summary Account creation and refusal, validation, login cookie and errors, attempt limits,
 * session expiry and limit, renewal, pruning and logs over real HTTP.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Service } from "@decaf-ts/core";
import { markRemoteEntry, withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { AccountService } from "../../../src/backend/core/account/AccountService";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const USERNAME = "owner";
const PASSWORD = "correct-horse-9";
const DAY_MS = 24 * 60 * 60 * 1000;

interface Booted {
  server: HarnessServer;
  base: string;
  dir: string;
}

const open: Booted[] = [];

function freshDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `harness-account-auth-${label}-`));
}

function setEnv(token: string | undefined, sessionDays?: string): void {
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = freshDir("ws");
  process.env.HARNESS__HOME = freshDir("home");
  delete process.env.HARNESS__APPROVAL__TOKEN;
  delete process.env.HARNESS__HOST__TOKEN;
  delete process.env.HARNESS__AUTH__SESSION_DAYS;
  if (sessionDays !== undefined) process.env.HARNESS__AUTH__SESSION_DAYS = sessionDays;
  if (token) process.env.HARNESS__AUTH__TOKEN = token;
  else delete process.env.HARNESS__AUTH__TOKEN;
}

async function boot(options: { token?: string; host?: string; dir?: string; sessionDays?: string } = {}): Promise<Booted> {
  resetHarnessProcessState();
  setEnv(options.token, options.sessionDays);
  const dir = options.dir ?? freshDir("data");
  const server = await bootHarness({
    persistence: { adapter: "fs", alias: "account-auth", root: dir } as any,
    port: 0,
    host: options.host ?? "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
    enabledPlugins: [],
  });
  const booted = { server, base: serverUrl(server), dir };
  open.push(booted);
  return booted;
}

async function close(booted: Booted): Promise<void> {
  const index = open.indexOf(booted);
  if (index >= 0) open.splice(index, 1);
  await booted.server.close();
  resetHarnessProcessState();
  await removeDir(booted.dir);
}

async function closeServerKeepData(booted: Booted): Promise<void> {
  const index = open.indexOf(booted);
  if (index >= 0) open.splice(index, 1);
  await booted.server.close();
  resetHarnessProcessState();
}

afterEach(async () => {
  for (const booted of [...open]) {
    await booted.server.close().catch(() => undefined);
    resetHarnessProcessState();
    await removeDir(booted.dir);
  }
  open.length = 0;
});

function cookieOf(response: Response): string {
  const raw = response.headers.get("set-cookie");
  if (!raw) throw new Error("missing set-cookie");
  return raw.split(";")[0];
}

function tokenOf(cookie: string): string {
  return cookie.slice(cookie.indexOf("=") + 1);
}

function sessionIdOf(cookie: string): string {
  return createHash("sha256").update(tokenOf(cookie), "utf8").digest("hex");
}

function cookieHeader(cookie: string): Record<string, string> {
  return { cookie };
}

function bearerHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function putAccount(base: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}/auth/account`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function createAccount(base: string, headers: Record<string, string> = {}, username = USERNAME, password = PASSWORD): Promise<string> {
  const response = await putAccount(base, { username, password }, headers);
  expect(response.status).toBe(201);
  return cookieOf(response);
}

async function login(base: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function accountDir(dir: string): string {
  return join(dir, "fs", "harness_accounts");
}

function sessionsDir(dir: string): string {
  return join(dir, "fs", "harness_account_sessions");
}

function ownerFile(dir: string): string {
  return join(accountDir(dir), "owner.json");
}

function sessionFiles(dir: string): string[] {
  const folder = sessionsDir(dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => name.endsWith(".json"));
}

function sessionFile(dir: string, id: string): string {
  return join(sessionsDir(dir), `${id}.json`);
}

function readRecord<T = Record<string, any>>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")).record as T;
}

function writeSession(dir: string, id: string, record: Record<string, unknown>): void {
  mkdirSync(sessionsDir(dir), { recursive: true });
  writeFileSync(
    sessionFile(dir, id),
    JSON.stringify({ id: { type: "string", value: id }, record: { id, ...record } }),
    "utf8"
  );
}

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

function wrapperPut(port: number, path: string, headers: Record<string, string>, body: unknown): Promise<number> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method: "PUT",
        path,
        headers: {
          host: `127.0.0.1:${port}`,
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(payload)),
          ...headers,
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      }
    );
    req.on("error", reject);
    req.end(payload);
  });
}

function wrapperRequest(port: number, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<Response> {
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

function lanAddress(): string | undefined {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return undefined;
}

function entryLogin(port: number, forwarded: string, password: string): Promise<Response> {
  return wrapperRequest(
    port,
    "POST",
    "/auth/login",
    { "x-test-device": "entry", "x-forwarded-for": forwarded },
    { username: USERNAME, password }
  );
}

describe("account creation", () => {
  test("[C7] PUT /auth/account creates once with 201 and a cookie, and two at once give one 201 and one 409", async () => {
    const loopback = await boot();
    const first = await putAccount(loopback.base, { username: USERNAME, password: PASSWORD });
    expect(first.status).toBe(201);
    expect(first.headers.get("set-cookie") ?? "").toContain("harness_session_");
    const second = await putAccount(loopback.base, { username: "other", password: PASSWORD });
    expect(second.status).toBe(409);
    await close(loopback);

    const token = "tok-account-auth-c7";
    const withToken = await boot({ token });
    expect((await putAccount(withToken.base, { username: USERNAME, password: PASSWORD })).status).toBe(401);
    const created = await putAccount(withToken.base, { username: USERNAME, password: PASSWORD }, bearerHeader(token));
    expect(created.status).toBe(201);
    expect(created.headers.get("set-cookie") ?? "").toContain("harness_session_");
    expect((await putAccount(withToken.base, { username: USERNAME, password: PASSWORD }, bearerHeader(token))).status).toBe(409);
    await close(withToken);

    const racing = await boot();
    const [left, right] = await Promise.all([
      putAccount(racing.base, { username: "one", password: PASSWORD }),
      putAccount(racing.base, { username: "two", password: PASSWORD }),
    ]);
    expect([left.status, right.status].sort()).toEqual([201, 409]);
    await close(racing);
  });

  test("[C8] creation is refused and stores nothing for a non-loopback bind, missing bearer, limited device and forwarded address", async () => {
    const nonLoopback = await boot({ host: "0.0.0.0" });
    expect((await putAccount(nonLoopback.base, { username: USERNAME, password: PASSWORD })).status).toBe(401);
    expect(existsSync(ownerFile(nonLoopback.dir))).toBe(false);
    await close(nonLoopback);

    const token = "tok-account-auth-c8";
    const withToken = await boot({ token });
    expect((await putAccount(withToken.base, { username: USERNAME, password: PASSWORD })).status).toBe(401);
    expect(existsSync(ownerFile(withToken.dir))).toBe(false);
    await close(withToken);

    const forwarded = await boot();
    expect(
      (
        await putAccount(
          forwarded.base,
          { username: USERNAME, password: PASSWORD },
          { "x-forwarded-for": "203.0.113.20" }
        )
      ).status
    ).toBe(403);
    expect(existsSync(ownerFile(forwarded.dir))).toBe(false);
    const wrapper = await startEntryWrapper(forwarded.server);
    try {
      expect(
        await wrapperPut(
          wrapper.port,
          "/auth/account",
          { "x-test-device": "limited" },
          { username: USERNAME, password: PASSWORD }
        )
      ).toBe(403);
      expect(existsSync(ownerFile(forwarded.dir))).toBe(false);
    } finally {
      await wrapper.close();
    }
    await close(forwarded);
  });

  test("[C9] bounds answer 400, stored rows hold no password and generated routes answer 404", async () => {
    const server = await boot();
    const base = server.base;
    const invalid = [
      { username: "", password: PASSWORD },
      { username: "   ", password: PASSWORD },
      { username: "a".repeat(65), password: PASSWORD },
      { username: USERNAME, password: "short77" },
      { username: USERNAME, password: "p".repeat(201) },
      { username: 7, password: PASSWORD },
      { username: USERNAME, password: ["x"] },
      {},
    ];
    for (const body of invalid) {
      const response = await putAccount(base, body);
      expect(response.status).toBe(400);
    }
    expect(existsSync(ownerFile(server.dir))).toBe(false);

    const longName = "n".repeat(64);
    const cookie = await createAccount(base, {}, longName, "p".repeat(200));
    expect(cookie).toContain("harness_session_");

    const owner = readFileSync(ownerFile(server.dir), "utf8");
    expect(owner).toContain("passwordHash");
    expect(owner).toContain("salt");
    expect(owner).not.toContain(PASSWORD);
    const all = [owner, ...sessionFiles(server.dir).map((name) => readFileSync(join(sessionsDir(server.dir), name), "utf8"))].join("\n");
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain("p".repeat(200));

    expect((await request(`${base}/harness-accounts`, { headers: cookieHeader(cookie) })).status).toBe(404);
    expect((await request(`${base}/harness-account-sessions`, { headers: cookieHeader(cookie) })).status).toBe(404);
    await close(server);
  });
});

describe("login", () => {
  test("[C10] login cookie attributes, same body for wrong user and password, malformed and foreign origin", async () => {
    const none = await boot();
    expect((await login(none.base, { username: USERNAME, password: PASSWORD })).status).toBe(409);
    expect((await login(none.base, "{not json")).status).toBe(400);
    expect((await login(none.base, {})).status).toBe(400);
    await close(none);

    const server = await boot();
    const base = server.base;
    await createAccount(base, {}, USERNAME, PASSWORD);

    const response = await login(base, { username: "OWNER", password: PASSWORD });
    expect(response.status).toBe(200);
    const raw = response.headers.get("set-cookie") ?? "";
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Strict");
    expect(raw).toContain("Path=/");
    expect(raw).toContain("Max-Age=34560000");
    expect(raw).not.toContain("Secure");
    const https = await login(base, { username: USERNAME, password: PASSWORD }, { "x-forwarded-proto": "https" });
    expect(https.status).toBe(200);
    expect(https.headers.get("set-cookie") ?? "").toContain("Secure");

    const wrongUser = await login(base, { username: "stranger", password: PASSWORD });
    const wrongPassword = await login(base, { username: USERNAME, password: "not-the-password" });
    expect(wrongUser.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(await wrongUser.text()).toBe(await wrongPassword.text());

    expect((await login(base, { username: USERNAME, password: PASSWORD }, { origin: "http://evil.example" })).status).toBe(403);
    expect((await login(base, "[]")).status).toBe(400);
    const headerOnly = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" } });
    expect(headerOnly.status).toBe(400);
    await close(server);
  });

  test("[C11] five wrong then right is 429, parallel wrong hashes at most five, outside addresses share fifty and success clears", async () => {
    const locked = await boot();
    await createAccount(locked.base, {}, USERNAME, PASSWORD);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await login(locked.base, { username: USERNAME, password: `wrong-${attempt}-xx` })).status).toBe(401);
    }
    const refused = await login(locked.base, { username: USERNAME, password: PASSWORD });
    expect(refused.status).toBe(429);
    const retryAfter = Number(refused.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(800);
    await close(locked);

    // A loopback-looking X-Forwarded-For from a direct client is not this computer.
    const spoof = await boot();
    await createAccount(spoof.base, {}, USERNAME, PASSWORD);
    const spoofed = await Promise.all(
      Array.from({ length: 60 }, (_, index) =>
        login(
          spoof.base,
          { username: USERNAME, password: "wrong-pass-xx" },
          { "x-forwarded-for": `127.1.${index}.1` }
        )
      )
    );
    const spoofStatuses = spoofed.map((answer) => answer.status);
    expect(spoofStatuses.filter((status) => status === 401).length).toBe(5);
    expect(spoofStatuses.filter((status) => status === 429).length).toBe(55);
    expect(
      (
        await login(
          spoof.base,
          { username: USERNAME, password: PASSWORD },
          { "x-forwarded-for": "127.1.200.1" }
        )
      ).status
    ).toBe(429);
    await close(spoof);

    const lan = lanAddress();
    if (lan) {
      const token = "tok-account-auth-c11";
      const remote = await boot({ host: "0.0.0.0", token });
      await createAccount(remote.base, bearerHeader(token), USERNAME, PASSWORD);
      const computer = `http://${lan}:${new URL(remote.base).port}`;
      const outside = await Promise.all(
        Array.from({ length: 60 }, (_, index) =>
          login(
            computer,
            { username: USERNAME, password: "wrong-pass-xx" },
            { "x-forwarded-for": `127.2.${index}.1` }
          )
        )
      );
      const outsideStatuses = outside.map((answer) => answer.status);
      expect(outsideStatuses.filter((status) => status === 401).length).toBe(5);
      expect(outsideStatuses.filter((status) => status === 429).length).toBe(55);
      await close(remote);
    }

    const server = await boot();
    await createAccount(server.base, {}, USERNAME, PASSWORD);
    const wrapper = await startEntryWrapper(server.server);
    try {
      const clearing = "198.51.100.77";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        expect((await entryLogin(wrapper.port, clearing, "wrong-pass-xx")).status).toBe(401);
      }
      expect((await entryLogin(wrapper.port, clearing, PASSWORD)).status).toBe(200);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await entryLogin(wrapper.port, clearing, "wrong-pass-xx")).status).toBe(401);
      }

      const parallel = await Promise.all(
        Array.from({ length: 20 }, () => entryLogin(wrapper.port, "198.51.100.88", "wrong-pass-xx"))
      );
      const statuses = parallel.map((answer) => answer.status);
      expect(statuses.filter((status) => status === 401).length).toBeLessThanOrEqual(5);
      expect(statuses.filter((status) => status === 429).length).toBeGreaterThanOrEqual(15);

      const limited = await boot();
      await createAccount(limited.base, {}, USERNAME, PASSWORD);
      const sharedWrapper = await startEntryWrapper(limited.server);
      try {
        const shared = await Promise.all(
          Array.from({ length: 51 }, (_, index) =>
            entryLogin(sharedWrapper.port, `203.0.113.${index + 1}`, "wrong-pass-xx")
          )
        );
        const sharedStatuses = shared.map((answer) => answer.status);
        expect(sharedStatuses.filter((status) => status === 401).length).toBe(50);
        expect(sharedStatuses.filter((status) => status === 429).length).toBe(1);
      } finally {
        await sharedWrapper.close();
      }
      await close(limited);
    } finally {
      await wrapper.close();
    }
    await close(server);
  });

  test("[C11] releasing an attempt returns only its own shared slot", () => {
    const service = new AccountService();
    const address = "203.0.113.5";
    expect(service.reserveAttempt(address, false).allowed).toBe(true);
    expect(service.reserveAttempt(address, false).allowed).toBe(true);
    const third = service.reserveAttempt(address, false);
    expect(third.allowed).toBe(true);
    third.release();
    for (let index = 0; index < 48; index += 1) {
      expect(service.reserveAttempt(`198.51.100.${index + 1}`, false).allowed).toBe(true);
    }
    expect(service.reserveAttempt("192.0.2.200", false).allowed).toBe(false);
  });

  test("[C21] the log of failed and successful login, lockout and password change holds no secret", async () => {
    const server = await boot();
    const base = server.base;
    const own = await createAccount(base, {}, USERNAME, PASSWORD);
    const other = (await login(base, { username: USERNAME, password: PASSWORD })).status;
    expect(other).toBe(200);
    const owner = readRecord<{ passwordHash: string; salt: string }>(ownerFile(server.dir));
    const typed = "TypedNameNotStored";
    const newPassword = "brand-new-password-9";
    const captured: string[] = [];
    const methods = ["log", "info", "warn", "error", "debug", "trace"] as const;
    const spies = methods.map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        captured.push(args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "));
      })
    );
    try {
      expect((await login(base, { username: USERNAME, password: PASSWORD })).status).toBe(200);
      expect((await login(base, { username: typed, password: "wrong-pass-xx" })).status).toBe(401);
      const changed = await fetch(`${base}/auth/account/password`, {
        method: "POST",
        headers: { "content-type": "application/json", ...cookieHeader(own) },
        body: JSON.stringify({ current: PASSWORD, password: newPassword }),
      });
      expect(changed.status).toBe(200);
      const changedCookie = cookieOf(changed);
      expect((await login(base, { username: USERNAME, password: newPassword })).status).toBe(200);
      void changedCookie;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await login(base, { username: typed, password: "wrong-pass-xx" })).status).toBe(401);
      }
      const refusedLocked = await login(base, { username: USERNAME, password: newPassword });
      expect(refusedLocked.status).toBe(429);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    const log = captured.join("\n");
    expect(log).toContain("127.0.0.1");
    expect(log).not.toContain(PASSWORD);
    expect(log).not.toContain(newPassword);
    expect(log).not.toContain(typed);
    expect(log).not.toContain(owner.passwordHash);
    expect(log).not.toContain(owner.salt);
    expect(log).not.toContain(tokenOf(own));
    for (const name of sessionFiles(server.dir)) {
      const row = readRecord<{ id: string }>(join(sessionsDir(server.dir), name));
      expect(log).not.toContain(row.id);
    }
    await close(server);
  });
});

describe("session lifetime", () => {
  test("[C16] limit 1 refuses and deletes a 2 day old session, raising does not revive it, no limit admits a 1000 day old session used yesterday", async () => {
    const dir = freshDir("limit");
    const limited = await boot({ dir, sessionDays: "1" });
    const cookie = await createAccount(limited.base, {}, USERNAME, PASSWORD);
    const id = sessionIdOf(cookie);
    expect(existsSync(sessionFile(dir, id))).toBe(true);
    const now = Date.now();
    writeSession(dir, id, { generation: 1, createdAt: now - 2 * DAY_MS, usedAt: now });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await request(`${limited.base}/sessions`, { headers: cookieHeader(cookie) })).status).toBe(401);
    expect(existsSync(sessionFile(dir, id))).toBe(false);
    await closeServerKeepData(limited);

    const raised = await boot({ dir });
    expect((await request(`${raised.base}/sessions`, { headers: cookieHeader(cookie) })).status).toBe(401);
    await closeServerKeepData(raised);

    const unlimited = await boot({ dir: freshDir("unlimited") });
    const oldCookie = await createAccount(unlimited.base, {}, USERNAME, PASSWORD);
    const oldId = sessionIdOf(oldCookie);
    const later = Date.now();
    writeSession(unlimited.dir, oldId, {
      generation: 1,
      createdAt: later - 1000 * DAY_MS,
      usedAt: later - 20 * 60 * 60 * 1000,
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await request(`${unlimited.base}/sessions`, { headers: cookieHeader(oldCookie) })).status).toBe(200);
    await close(unlimited);
  });

  test("[C17] session days come from the environment until a stored value replaces it and invalid values stop the start", async () => {
    const seven = await boot({ sessionDays: "7" });
    const sevenResponse = await putAccount(seven.base, { username: USERNAME, password: PASSWORD });
    expect(sevenResponse.status).toBe(201);
    expect(sevenResponse.headers.get("set-cookie") ?? "").toContain("Max-Age=604800");
    await close(seven);

    for (const value of ["", "0"]) {
      const unlimited = await boot({ sessionDays: value });
      const response = await putAccount(unlimited.base, { username: USERNAME, password: PASSWORD });
      expect(response.status).toBe(201);
      expect(response.headers.get("set-cookie") ?? "").toContain("Max-Age=34560000");
      await close(unlimited);
    }

    const stored = await boot({ sessionDays: "7" });
    const accounts = Service.get<AccountService>("harness-account");
    const release = accounts.useSessionDays(() => "3");
    try {
      const response = await putAccount(stored.base, { username: USERNAME, password: PASSWORD });
      expect(response.status).toBe(201);
      expect(response.headers.get("set-cookie") ?? "").toContain("Max-Age=259200");
    } finally {
      release();
    }
    await close(stored);

    for (const value of ["abc", "-1", "4000", "1.5"]) {
      const dir = freshDir("invalid");
      resetHarnessProcessState();
      setEnv(undefined, value);
      let failed = false;
      try {
        await bootHarness({
          persistence: { adapter: "fs", alias: "account-auth", root: dir } as any,
          port: 0,
          host: "127.0.0.1",
          profile: "web",
          patchPath: false,
          pluginRoots: [],
          enabledPlugins: [],
        });
      } catch {
        failed = true;
      }
      expect(failed).toBe(true);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("[C29] sessionDays saved 1 survives a restart and refuses a 2 day old open session on its next request", async () => {
    const dir = freshDir("stored-days");
    const first = await boot({ dir });
    const cookie = await createAccount(first.base, {}, USERNAME, PASSWORD);
    const id = sessionIdOf(cookie);
    const now = Date.now();
    writeSession(dir, id, { generation: 1, createdAt: now - 2 * DAY_MS, usedAt: now });
    const saved = await request<{ sessionDays?: string }>(`${first.base}/general-settings`, {
      method: "PUT",
      headers: { ...cookieHeader(cookie), "content-type": "application/json" },
      body: JSON.stringify({ sessionDays: "1" }),
    });
    expect(saved.status).toBe(200);
    expect(saved.body.sessionDays).toBe("1");
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await request(`${first.base}/sessions`, { headers: cookieHeader(cookie) })).status).toBe(401);
    expect(existsSync(sessionFile(dir, id))).toBe(false);
    await closeServerKeepData(first);

    const restarted = await boot({ dir });
    const fresh = await login(restarted.base, { username: USERNAME, password: PASSWORD });
    expect(fresh.status).toBe(200);
    const freshCookie = cookieOf(fresh);
    const freshId = sessionIdOf(freshCookie);
    const read = await request<{ sessionDays?: string }>(`${restarted.base}/general-settings`, {
      headers: cookieHeader(freshCookie),
    });
    expect(read.status).toBe(200);
    expect(read.body.sessionDays).toBe("1");
    const later = Date.now();
    writeSession(dir, freshId, { generation: 1, createdAt: later - 2 * DAY_MS, usedAt: later });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await request(`${restarted.base}/sessions`, { headers: cookieHeader(freshCookie) })).status).toBe(401);
    expect(existsSync(sessionFile(dir, freshId))).toBe(false);
    await close(restarted);
  });

  test("[C18] requests inside 24 h write no row and send no cookie; after 24 h one write and one cookie", async () => {
    const dir = freshDir("renew");
    const server = await boot({ dir });
    const cookie = await createAccount(server.base, {}, USERNAME, PASSWORD);
    const id = sessionIdOf(cookie);
    const initial = readFileSync(sessionFile(dir, id), "utf8");
    const initialUsedAt = readRecord<{ usedAt: number }>(sessionFile(dir, id)).usedAt;

    for (let count = 0; count < 2; count += 1) {
      const response = await fetch(`${server.base}/sessions`, { headers: cookieHeader(cookie) });
      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(readRecord<{ usedAt: number }>(sessionFile(dir, id)).usedAt).toBe(initialUsedAt);
    expect(readFileSync(sessionFile(dir, id), "utf8")).toBe(initial);
    await closeServerKeepData(server);

    const oldNow = Date.now();
    writeSession(dir, id, {
      generation: 1,
      createdAt: oldNow - 25 * 60 * 60 * 1000,
      usedAt: oldNow - 25 * 60 * 60 * 1000,
    });
    const rebooted = await boot({ dir });
    const renewed = await fetch(`${rebooted.base}/sessions`, { headers: cookieHeader(cookie) });
    expect(renewed.status).toBe(200);
    const setCookie = renewed.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`harness_session_`);
    expect(setCookie).toContain("Max-Age=34560000");
    const afterRenew = readRecord<{ usedAt: number; createdAt: number }>(sessionFile(dir, id));
    expect(afterRenew.usedAt).toBeGreaterThan(oldNow - 25 * 60 * 60 * 1000);
    expect(afterRenew.createdAt).toBe(oldNow - 25 * 60 * 60 * 1000);
    const second = await fetch(`${rebooted.base}/sessions`, { headers: cookieHeader(cookie) });
    expect(second.status).toBe(200);
    expect(second.headers.get("set-cookie")).toBeNull();
    expect(readRecord<{ usedAt: number }>(sessionFile(dir, id)).usedAt).toBe(afterRenew.usedAt);
    await close(rebooted);
  });

  test("[C19] a login removes expired, old-generation and 400 day idle rows and keeps at most fifty", async () => {
    const dir = freshDir("prune");
    const server = await boot({ dir, sessionDays: "1" });
    const base = server.base;
    await createAccount(base, {}, USERNAME, PASSWORD);
    const generation = readRecord<{ generation: number }>(ownerFile(dir)).generation;
    const now = Date.now();

    writeSession(dir, "a".repeat(64), { generation, createdAt: now, usedAt: now - 1000 });
    writeSession(dir, "b".repeat(64), { generation, createdAt: now - 2 * DAY_MS, usedAt: now });
    writeSession(dir, "c".repeat(64), { generation: generation - 1, createdAt: now, usedAt: now });
    writeSession(dir, "d".repeat(64), { generation, createdAt: now - 401 * DAY_MS, usedAt: now - 401 * DAY_MS });

    const first = await login(base, { username: USERNAME, password: PASSWORD });
    expect(first.status).toBe(200);
    const firstCookie = cookieOf(first);
    const firstId = sessionIdOf(firstCookie);
    const namesAfterFirst = sessionFiles(dir);
    expect(namesAfterFirst).toContain(`${"a".repeat(64)}.json`);
    expect(namesAfterFirst).toContain(`${firstId}.json`);
    expect(namesAfterFirst).not.toContain(`${"b".repeat(64)}.json`);
    expect(namesAfterFirst).not.toContain(`${"c".repeat(64)}.json`);
    expect(namesAfterFirst).not.toContain(`${"d".repeat(64)}.json`);

    for (let index = 0; index < 60; index += 1) {
      const id = index.toString(16).padStart(64, "0");
      writeSession(dir, id, {
        generation,
        createdAt: now,
        usedAt: now - (60 - index) * 1000,
      });
    }
    const second = await login(base, { username: USERNAME, password: PASSWORD });
    expect(second.status).toBe(200);
    const secondId = sessionIdOf(cookieOf(second));
    const namesAfterSecond = sessionFiles(dir);
    expect(namesAfterSecond.length).toBe(50);
    expect(namesAfterSecond).toContain(`${secondId}.json`);
    expect(namesAfterSecond).toContain(`${(59).toString(16).padStart(64, "0")}.json`);
    expect(namesAfterSecond).not.toContain(`${(0).toString(16).padStart(64, "0")}.json`);
    void firstId;
    await close(server);
  });
});
