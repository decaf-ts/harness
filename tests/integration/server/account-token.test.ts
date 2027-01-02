/**
 * @module harness/tests/integration/server/account-token.test
 * @summary Account token: creation answers it once and stores only its hash, token sign-in,
 * server token vs wrong token limits, replacement, lifetime across password changes and logs.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import {
  createServer as createHttpServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Service } from "@decaf-ts/core";
import {
  markRemoteEntry,
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { AccountService } from "../../../src/backend/core/account/AccountService";
import { AuthController } from "../../../src/backend/server/auth/auth.controller";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const USERNAME = "owner";
const PASSWORD = "correct-horse-9";

interface Booted {
  server: HarnessServer;
  base: string;
  dir: string;
}

const open: Booted[] = [];

function freshDir(label: string): string {
  return mkdtempSync(join(tmpdir(), `harness-account-token-${label}-`));
}

function setEnv(token: string | undefined): void {
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = freshDir("ws");
  process.env.HARNESS__HOME = freshDir("home");
  delete process.env.HARNESS__APPROVAL__TOKEN;
  delete process.env.HARNESS__HOST__TOKEN;
  delete process.env.HARNESS__AUTH__SESSION_DAYS;
  if (token) process.env.HARNESS__AUTH__TOKEN = token;
  else delete process.env.HARNESS__AUTH__TOKEN;
}

async function boot(token?: string): Promise<Booted> {
  resetHarnessProcessState();
  setEnv(token);
  const dir = freshDir("data");
  const server = await bootHarness({
    persistence: { adapter: "fs", alias: "account-token", root: dir } as any,
    port: 0,
    host: "127.0.0.1",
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

afterEach(async () => {
  for (const booted of [...open]) {
    await booted.server.close().catch(() => undefined);
    resetHarnessProcessState();
    await removeDir(booted.dir);
  }
  open.length = 0;
});

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function cookieOf(response: Response): string {
  const raw = response.headers.get("set-cookie");
  if (!raw) throw new Error("missing set-cookie");
  return raw.split(";")[0];
}

function bearerHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function putAccount(
  base: string,
  headers: Record<string, string> = {}
): Promise<Response> {
  return fetch(`${base}/auth/account`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
}

async function createAccount(
  base: string,
  headers: Record<string, string> = {}
): Promise<{ cookie: string; token: string }> {
  const response = await putAccount(base, headers);
  expect(response.status).toBe(201);
  const body = (await response.json()) as { username: string; token: string };
  expect(body.username).toBe(USERNAME);
  expect(typeof body.token).toBe("string");
  return { cookie: cookieOf(response), token: body.token };
}

async function tokenLogin(base: string, body: unknown): Promise<Response> {
  return fetch(`${base}/auth/token-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function ownerFile(dir: string): string {
  return join(dir, "fs", "harness_accounts", "owner.json");
}

function ownerRecord(dir: string): Record<string, any> {
  return JSON.parse(readFileSync(ownerFile(dir), "utf8")).record as Record<string, any>;
}

function filesUnder(folder: string): string[] {
  if (!existsSync(folder)) return [];
  const out: string[] = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else out.push(path);
  }
  return out;
}

async function startEntryWrapper(
  server: HarnessServer
): Promise<{ port: number; close(): Promise<void> }> {
  const expressApp = server.app.getHttpAdapter().getInstance() as unknown as (
    req: IncomingMessage,
    res: ServerResponse
  ) => void;
  const http = createHttpServer((req, res) => {
    const device = String(req.headers["x-test-device"] ?? "entry");
    if (device === "limited" || device === "full") {
      withRemoteVisitor(req.headers as object, {
        id: `dev-${device}`,
        label: device === "limited" ? "Limited" : "Full",
        terminal: false,
        access: device,
      } as RemoteVisitor);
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

function wrapperRequest(
  port: number,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<Response> {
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
          ...(payload !== undefined
            ? {
                "content-type": "application/json",
                "content-length": String(Buffer.byteLength(payload)),
              }
            : {}),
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

describe("account token", () => {
  test("stores only the hash of the account token", async () => {
    const booted = await boot();
    const response = await putAccount(booted.base);
    expect(response.status).toBe(201);
    expect(response.headers.get("set-cookie") ?? "").toContain("harness_session_");
    const body = (await response.json()) as { username: string; token: string };
    expect(body.username).toBe(USERNAME);
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const record = ownerRecord(booted.dir);
    expect(record.tokenHash).toBe(sha256(body.token));
    expect(record.tokenHash).not.toBe(body.token);

    const files = filesUnder(booted.dir);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(file, "utf8")).not.toContain(body.token);
    }
    await close(booted);
  });

  test("signs in with the account token", async () => {
    const booted = await boot();
    const { token } = await createAccount(booted.base);
    const response = await tokenLogin(booted.base, { token });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { kind: string; username?: string };
    expect(body).toEqual({ kind: "account", username: USERNAME });
    const raw = response.headers.get("set-cookie") ?? "";
    expect(raw).toContain("harness_session_");
    expect(raw).toContain("HttpOnly");
    const cookie = cookieOf(response);
    const session = await request<Record<string, unknown>>(`${booted.base}/auth/session`, {
      headers: { cookie },
    });
    expect(session.status).toBe(200);
    expect(session.body).toMatchObject({
      admitted: true,
      account: true,
      session: true,
      username: USERNAME,
    });
    expect((await request(`${booted.base}/sessions`, { headers: { cookie } })).status).toBe(200);
    await close(booted);
  });

  test("tells a server token and limits wrong tokens", async () => {
    const serverToken = "server-token-account-token-c3";
    const booted = await boot(serverToken);
    await createAccount(booted.base, bearerHeader(serverToken));

    const serverAnswer = await tokenLogin(booted.base, { token: serverToken });
    expect(serverAnswer.status).toBe(200);
    expect(await serverAnswer.json()).toEqual({ kind: "server" });
    expect(serverAnswer.headers.get("set-cookie")).toBeNull();
    for (let count = 0; count < 3; count += 1) {
      const again = await tokenLogin(booted.base, { token: serverToken });
      expect(again.status).toBe(200);
      expect(again.headers.get("set-cookie")).toBeNull();
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await tokenLogin(booted.base, { token: `not-a-token-${attempt}-xx` });
      expect(wrong.status).toBe(401);
      expect(wrong.headers.get("set-cookie")).toBeNull();
      expect(await wrong.text()).toContain("The token is not valid");
    }
    const limited = await tokenLogin(booted.base, { token: "not-a-token-last-xx" });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    await close(booted);

    const clean = await boot(serverToken);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const noAccount = await tokenLogin(clean.base, { token: `no-account-token-${attempt}-xx` });
      expect(noAccount.status).toBe(401);
      expect(await noAccount.text()).toContain("The token is not valid");
    }
    await createAccount(clean.base, bearerHeader(serverToken));
    const passwordOk = await fetch(`${clean.base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(passwordOk.status).toBe(200);

    expect((await tokenLogin(clean.base, "{not json")).status).toBe(400);
    expect((await tokenLogin(clean.base, {})).status).toBe(400);
    expect((await tokenLogin(clean.base, { token: 7 })).status).toBe(400);
    expect((await tokenLogin(clean.base, "[]")).status).toBe(400);
    const headerOnly = await fetch(`${clean.base}/auth/token-login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(headerOnly.status).toBe(400);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      expect((await tokenLogin(clean.base, { token: "" })).status).toBe(400);
    }

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wrongPassword = await fetch(`${clean.base}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: USERNAME, password: `wrong-password-${attempt}` }),
      });
      expect(wrongPassword.status).toBe(401);
    }
    expect((await tokenLogin(clean.base, { token: "not-a-token-mixed-1" })).status).toBe(401);
    const overLimit = await tokenLogin(clean.base, { token: "not-a-token-mixed-2" });
    expect(overLimit.status).toBe(429);
    expect(Number(overLimit.headers.get("retry-after"))).toBeGreaterThan(0);
    const lockedPassword = await fetch(`${clean.base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(lockedPassword.status).toBe(429);
    await close(clean);
  });

  test("replaces the account token", async () => {
    const booted = await boot();
    const created = await createAccount(booted.base);
    const signedIn = await tokenLogin(booted.base, { token: created.token });
    expect(signedIn.status).toBe(200);
    const secondSession = cookieOf(signedIn);

    const replaced = await fetch(`${booted.base}/auth/account/token`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: created.cookie },
      body: JSON.stringify({}),
    });
    expect(replaced.status).toBe(200);
    const fresh = (await replaced.json()) as { token: string };
    expect(typeof fresh.token).toBe("string");
    expect(fresh.token).not.toBe(created.token);
    expect(ownerRecord(booted.dir).tokenHash).toBe(sha256(fresh.token));

    expect((await tokenLogin(booted.base, { token: created.token })).status).toBe(401);
    expect((await tokenLogin(booted.base, { token: fresh.token })).status).toBe(200);

    for (const cookie of [created.cookie, secondSession]) {
      const session = await request<Record<string, unknown>>(`${booted.base}/auth/session`, {
        headers: { cookie },
      });
      expect(session.status).toBe(200);
      expect(session.body).toMatchObject({ admitted: true, session: true, username: USERNAME });
      expect((await request(`${booted.base}/sessions`, { headers: { cookie } })).status).toBe(200);
    }

    const noSession = await fetch(`${booted.base}/auth/account/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(noSession.status).toBe(401);

    const beforeRefusal = ownerRecord(booted.dir).tokenHash;
    const wrapper = await startEntryWrapper(booted.server);
    try {
      const limited = await wrapperRequest(
        wrapper.port,
        "POST",
        "/auth/account/token",
        { "x-test-device": "limited", cookie: created.cookie },
        {}
      );
      expect(limited.status).toBe(403);
    } finally {
      await wrapper.close();
    }
    expect(ownerRecord(booted.dir).tokenHash).toBe(beforeRefusal);
    expect((await tokenLogin(booted.base, { token: fresh.token })).status).toBe(200);
    expect((await tokenLogin(booted.base, { token: created.token })).status).toBe(401);

    const marked: Record<PropertyKey, unknown> = {};
    withRemoteVisitor(marked, {
      id: "dev-limited",
      label: "Limited",
      terminal: false,
      access: "limited",
    } as RemoteVisitor);
    let status = 0;
    let payload: Record<string, unknown> | undefined;
    const response = {
      status(code: number) {
        status = code;
        return response;
      },
      setHeader() {
        return response;
      },
      json(body: unknown) {
        payload = body as Record<string, unknown>;
        return response;
      },
      end() {
        return response;
      },
    };
    await new AuthController({} as never).generateAccountToken(
      { headers: marked } as never,
      response as never
    );
    expect(status).toBe(403);
    expect(payload?.message).toBe("The account is managed on the computer that runs the harness");
    expect(ownerRecord(booted.dir).tokenHash).toBe(beforeRefusal);
    await close(booted);
  });

  test("answers accountToken in GET /auth/session", async () => {
    const empty = await boot();
    const none = await request<Record<string, unknown>>(`${empty.base}/auth/session`);
    expect(none.status).toBe(200);
    expect(none.body).toMatchObject({ admitted: true, account: false });
    expect("accountToken" in none.body).toBe(false);
    await close(empty);

    const serverToken = "server-token-account-token-f2";
    const booted = await boot(serverToken);
    const created = await createAccount(booted.base, bearerHeader(serverToken));

    const anonymous = await request<Record<string, unknown>>(`${booted.base}/auth/session`);
    expect(anonymous.status).toBe(200);
    expect(anonymous.body).toMatchObject({ admitted: false, account: true });
    expect("accountToken" in anonymous.body).toBe(false);

    const signedIn = await request<Record<string, unknown>>(`${booted.base}/auth/session`, {
      headers: { cookie: created.cookie },
    });
    expect(signedIn.status).toBe(200);
    expect(signedIn.body).toMatchObject({
      admitted: true,
      account: true,
      session: true,
      username: USERNAME,
      accountToken: true,
    });
    expect(JSON.stringify(signedIn.body)).not.toContain(created.token);

    const wrapper = await startEntryWrapper(booted.server);
    try {
      for (const device of ["limited", "full"]) {
        const answer = await wrapperRequest(wrapper.port, "GET", "/auth/session", {
          "x-test-device": device,
        });
        expect(answer.status).toBe(200);
        const body = (await answer.json()) as Record<string, unknown>;
        expect(body).toMatchObject({ admitted: true, account: true, accountToken: true });
        expect(JSON.stringify(body)).not.toContain(created.token);
      }
    } finally {
      await wrapper.close();
    }
    await close(booted);

    const cli = await boot();
    const service = Service.get<AccountService>("harness-account");
    await service.setAccount({ username: USERNAME, password: PASSWORD });
    const login = await fetch(`${cli.base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    const cliSession = await request<Record<string, unknown>>(`${cli.base}/auth/session`, {
      headers: { cookie: cookieOf(login) },
    });
    expect(cliSession.status).toBe(200);
    expect(cliSession.body).toMatchObject({
      admitted: true,
      account: true,
      username: USERNAME,
      accountToken: false,
    });
    const cliAnonymous = await request<Record<string, unknown>>(`${cli.base}/auth/session`);
    expect(cliAnonymous.body).toMatchObject({ admitted: false, account: true });
    expect("accountToken" in cliAnonymous.body).toBe(false);
    await close(cli);
  });

  test("answers 503 when the account record cannot be read", async () => {
    const serverToken = "server-token-account-token-f6";
    const booted = await boot(serverToken);
    await createAccount(booted.base, bearerHeader(serverToken));
    writeFileSync(ownerFile(booted.dir), "{not json", "utf8");
    const ask = () =>
      fetch(`${booted.base}/auth/account/token`, {
        method: "POST",
        headers: { "content-type": "application/json", ...bearerHeader(serverToken) },
        body: JSON.stringify({}),
      });
    await waitFor(async () => (await ask()).status, (status) => status === 503, 5000, 100);
    expect((await ask()).status).toBe(503);
    await close(booted);
  });

  test("keeps the token across a password change", async () => {
    const booted = await boot();
    const created = await createAccount(booted.base);
    const hash = sha256(created.token);

    const changed = await fetch(`${booted.base}/auth/account/password`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: created.cookie },
      body: JSON.stringify({ current: PASSWORD, password: "another-password-9" }),
    });
    expect(changed.status).toBe(200);
    expect(ownerRecord(booted.dir).tokenHash).toBe(hash);
    const signedIn = await tokenLogin(booted.base, { token: created.token });
    expect(signedIn.status).toBe(200);
    expect((await signedIn.json()) as { kind: string }).toMatchObject({ kind: "account" });

    const service = Service.get<AccountService>("harness-account");
    const reset = await service.setAccount({ password: "third-password-9" });
    expect(reset.created).toBe(false);
    expect(ownerRecord(booted.dir).tokenHash).toBe(hash);
    expect((await tokenLogin(booted.base, { token: created.token })).status).toBe(200);
    await close(booted);

    const cli = await boot();
    const cliService = Service.get<AccountService>("harness-account");
    const made = await cliService.setAccount({ username: USERNAME, password: PASSWORD });
    expect(made.created).toBe(true);
    expect(ownerRecord(cli.dir).tokenHash).toBeUndefined();
    const passwordLogin = await fetch(`${cli.base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(passwordLogin.status).toBe(200);
    const cookie = cookieOf(passwordLogin);
    const generated = await fetch(`${cli.base}/auth/account/token`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({}),
    });
    expect(generated.status).toBe(200);
    const fresh = (await generated.json()) as { token: string };
    expect(ownerRecord(cli.dir).tokenHash).toBe(sha256(fresh.token));
    expect((await tokenLogin(cli.base, { token: fresh.token })).status).toBe(200);
    await close(cli);
  });

  test("logs no token", async () => {
    const captured: string[] = [];
    const methods = ["log", "info", "warn", "error", "debug", "trace"] as const;
    const spies = methods.map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        captured.push(
          args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" ")
        );
      })
    );
    try {
      const booted = await boot();
      const created = await createAccount(booted.base);
      const signedIn = await tokenLogin(booted.base, { token: created.token });
      expect(signedIn.status).toBe(200);
      const replaced = await fetch(`${booted.base}/auth/account/token`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: created.cookie },
        body: JSON.stringify({}),
      });
      expect(replaced.status).toBe(200);
      const fresh = (await replaced.json()) as { token: string };
      const wrong = "wrong-token-not-logged-1";
      expect((await tokenLogin(booted.base, { token: wrong })).status).toBe(401);
      await close(booted);
      const log = captured.join("\n");
      expect(log).toContain("127.0.0.1");
      expect(log).not.toContain(PASSWORD);
      expect(log).not.toContain(created.token);
      expect(log).not.toContain(fresh.token);
      expect(log).not.toContain(wrong);
      expect(log).not.toContain(sha256(created.token));
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});
