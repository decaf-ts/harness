/**
 * @module harness/tests/integration/server/remote.test
 * @summary Remote control on the real server with the remote plugin built on disk and a fake
 * `tailscale` in a temporary folder: entry, guards, approvals, mode, terminal, devices and restart.
 */
import "reflect-metadata";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { Agent, request as httpRequest } from "node:http";
import { connect, createServer as createTcpServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { runWithDeviceOrigin } from "../../../src/backend/core/context/device-origin";
import { removeDir } from "../../unit/core/tools/support";
import { makeFakeTailscale, stopFakeChildren } from "../../unit/plugins/remote/fake-tailscale";
import { makeFakeCloudflared } from "../../unit/plugins/remote/fake-cloudflared";
import { cloudflaredRelease } from "../../../plugins/remote/src/backend/ways/CloudflareWay";
import { RESTORE_RETRY_BASE_MS, RESTORE_STABLE_MS } from "../../../plugins/remote/src/backend/services/RemoteService";
import { MAX_WAITING_REQUESTS } from "../../../plugins/remote/src/backend/services/RemoteDevicesService";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

// The entry serves the built page; a clean clone has no build/client until the client is built.
const CLIENT_PAGE = resolve(__dirname, "../../../build/client/browser/index.html");
const HAS_CLIENT = existsSync(CLIENT_PAGE);
if (!HAS_CLIENT) {
  process.stdout.write(
    "remote control integration checks skipped: build/client/browser/index.html is missing; run npm run build:client\n"
  );
}

const HOST = "box.tail1234.ts.net";
const ORIGIN = `https://${HOST}`;
const REMOTE = "@decaf-ts/harness-remote";
const CORE = "@decaf-ts/harness-core";
const WORKSPACES = "@decaf-ts/harness-workspaces";
const PROVIDERS = "@decaf-ts/harness-providers";
const TERMINAL = "@decaf-ts/harness-terminal";
const FILES = "@decaf-ts/harness-files";
const GENUI = "@decaf-ts/harness-genui";
const AUTO_RESUME = "@decaf-ts/harness-session-auto-resume";
const PIN = "4821";
const PIN_HEADER = { "x-harness-approval-pin": PIN };
const CREDENTIAL = "fake-approval-token-not-a-secret";

const workRoot = mkdtempSync(join(tmpdir(), "harness-remote-it-"));
const fake = makeFakeTailscale(join(workRoot, "fake"));
const cloudflaredFake = makeFakeCloudflared(join(workRoot, "fake-cloudflared"));
const originalPath = process.env.PATH ?? "";
const basePath = `${fake.dir}${delimiter}${originalPath}`;
const originalCloudflaredLog = process.env.FAKE_CLOUDFLARED_LOG;
const originalHome = process.env.HARNESS__HOME;
const originalToken = process.env.HARNESS__AUTH__TOKEN;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.PATH = basePath;
process.env.FAKE_LOG = fake.log;
process.env.FAKE_CLOUDFLARED_LOG = cloudflaredFake.log;
process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
process.env.FAKE_SERVE_STATUS = "{}";
process.env.FAKE_SERVE = "ready";
delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;
delete process.env.HARNESS__REMOTE__CLIENT_ROOT;

let server: Awaited<ReturnType<typeof bootHarness>>;
let base = "";
let entryPort = 0;
let dataRoot = "";
let mainToken: string | undefined;

function commands(): string[][] {
  try {
    return readFileSync(fake.log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => (JSON.parse(line) as { args: string[] }).args);
  } catch {
    return [];
  }
}

function cloudflaredEntries(): Array<{ pid: number; args: string[]; tunnelVars: string[] }> {
  try {
    return readFileSync(cloudflaredFake.log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { pid: number; args: string[]; tunnelVars: string[] });
  } catch {
    return [];
  }
}

function childPids(): number[] {
  try {
    return readFileSync(fake.log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => (JSON.parse(line) as { pid: number }).pid);
  } catch {
    return [];
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until<T>(check: () => Promise<T | undefined> | T | undefined, timeoutMs = 8_000, stepMs = 25): Promise<T> {
  const end = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error: unknown) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  throw new Error(`condition not met: ${String(last ?? "")}`);
}

async function boot(options: { token?: string; remote?: boolean; root?: string; keepPort?: boolean } = {}): Promise<void> {
  if (options.token) process.env.HARNESS__AUTH__TOKEN = options.token;
  else delete process.env.HARNESS__AUTH__TOKEN;
  mainToken = options.token;
  dataRoot = options.root ?? join(workRoot, `data-${randomUUID()}`);
  const enabled = [
    CORE,
    WORKSPACES,
    PROVIDERS,
    TERMINAL,
    FILES,
    GENUI,
    AUTO_RESUME,
    ...(options.remote === false ? [] : [REMOTE]),
  ];
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "remote-it", root: dataRoot } as any,
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    enabledPlugins: enabled,
  });
  base = serverUrl(server);
  entryPort = 0;
  if (options.remote !== false && !options.keepPort) {
    const port = await freePort();
    expect((await mainJson("PUT", "/remote/settings", { port, access: "limited" })).status).toBe(200);
  }
}

async function close(): Promise<void> {
  await server?.close();
  resetHarnessProcessState();
}

interface EntryAnswer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  body: any;
}

function entryCall(
  port: number,
  method: string,
  path: string,
  options: {
    cookie?: string;
    headers?: Record<string, string>;
    body?: unknown;
    host?: string;
    origin?: string | false;
    token?: string;
  } = {}
): Promise<EntryAnswer> {
  return new Promise((resolve, reject) => {
    const body =
      options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    const headers: Record<string, string> = {
      host: options.host ?? HOST,
      connection: "close",
      ...(method !== "GET" && method !== "HEAD" && options.origin !== false ? { origin: options.origin ?? ORIGIN } : {}),
      ...(options.cookie ? { cookie: `__Host-harness-device=${options.cookie}` } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) {
      headers["content-type"] = headers["content-type"] ?? "application/json";
      headers["content-length"] = String(Buffer.byteLength(body));
    }
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let parsed: unknown;
        try {
          parsed = text.length ? JSON.parse(text) : undefined;
        } catch {
          parsed = undefined;
        }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text, body: parsed });
      });
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function mainJson(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<EntryAnswer> {
  const res = await request(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(mainToken ? { authorization: `Bearer ${mainToken}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, headers: {}, text: res.text, body: res.body };
}

async function mainFetch(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: Record<string, string>; body: any; text: string }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(mainToken ? { authorization: `Bearer ${mainToken}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let parsed: any;
  try {
    parsed = text.length ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    body: parsed,
    text,
  };
}

async function state(headers: Record<string, string> = {}): Promise<any> {
  const res = await mainJson("GET", "/remote/state", undefined, headers);
  expect(res.status).toBe(200);
  return res.body;
}

async function startRemote(headers: Record<string, string> = {}) {
  process.env.FAKE_SERVE = process.env.FAKE_SERVE ?? "ready";
  const res = await mainJson("POST", "/remote/start", { accepted: true }, headers);
  return { status: res.status, body: res.body };
}

async function askToEnter(port: number, label: string, address = "100.64.0.2"): Promise<string> {
  const asked = await entryCall(port, "POST", "/sign-in/ask", {
    headers: { "x-forwarded-for": address },
    body: { label },
  });
  expect(asked.status).toBe(202);
  return asked.body.id;
}

async function admit(port: number, id: string): Promise<string> {
  const decided = await mainJson("POST", `/remote/requests/${id}`, { admit: true }, PIN_HEADER);
  expect(decided.status).toBe(200);
  const answer = await entryCall(port, "GET", `/sign-in/ask/${id}`);
  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({ state: "admitted" });
  const setCookie = String(answer.headers["set-cookie"] ?? "");
  const match = /^__Host-harness-device=([A-Za-z0-9_-]{43}); Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000$/.exec(setCookie);
  expect(match).not.toBeNull();
  return match![1];
}

async function addDevice(port: number, label = "Phone", address = "100.64.0.2"): Promise<{ cookie: string; id: string }> {
  const id = await askToEnter(port, label, address);
  const cookie = await admit(port, id);
  const devices = (await state()).devices as Array<{ id: string; label: string }>;
  return { cookie, id: devices.find((row) => row.label === label)!.id };
}

async function openStream(port: number, path: string, cookie: string): Promise<{ status: number; end: Promise<void> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, headers: { host: HOST, cookie: `__Host-harness-device=${cookie}` } },
      (res) => {
        const end = new Promise<void>((done) => {
          res.on("close", () => done());
          res.on("error", () => done());
        });
        res.on("data", () => undefined);
        resolve({ status: res.statusCode ?? 0, end });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function openSocket(port: number, path: string, cookie: string): Promise<{ ws: WebSocketClient; opened: Promise<void>; closed: Promise<number> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocketClient(`ws://127.0.0.1:${port}${path}`, {
      headers: { host: HOST, origin: ORIGIN, cookie: `__Host-harness-device=${cookie}` },
    });
    const opened = new Promise<void>((done, fail) => {
      ws.once("open", () => done());
      ws.once("error", fail);
    });
    const closed = new Promise<number>((done) => ws.once("close", (code) => done(code)));
    opened.then(() => resolve({ ws, opened, closed }), reject);
  });
}

async function startDeviceBoot(port = 0): Promise<number> {
  if (port) {
    const saved = await mainJson("PUT", "/remote/settings", { port });
    expect(saved.status).toBe(200);
  }
  const started = await startRemote();
  expect(started.status).toBe(200);
  const current = await until(async () => {
    const now = await state(PIN_HEADER);
    if (now.status === "on") return now;
    if (now.status === "failed" || now.status === "missing") {
      const log = existsSync(fake.log) ? readFileSync(fake.log, "utf8") : "";
      throw new Error(`start went ${now.status}: ${JSON.stringify(now.missing)} ${now.reason ?? ""} log=${log}`);
    }
    return undefined;
  });
  expect(current.address).toBe(ORIGIN);
  return current.port as number;
}

async function pendingApproval(): Promise<string> {
  const broker = Service.get<any>("harness-approval-broker");
  void broker
    .request({
      tool: { name: "shell", description: "run a command", parameters: { type: "object" } },
      call: { id: "call-1", name: "shell", args: { command: "echo hi" } },
    })
    .catch(() => undefined);
  return until(() => {
    const pending = broker.pending() as Array<{ id: string }>;
    return pending[0]?.id;
  });
}

beforeAll(async () => {
  await boot();
});

afterAll(async () => {
  await close();
  stopFakeChildren(fake.log, cloudflaredFake.log);
  process.env.PATH = originalPath;
  if (originalHome === undefined) delete process.env.HARNESS__HOME;
  else process.env.HARNESS__HOME = originalHome;
  if (originalToken === undefined) delete process.env.HARNESS__AUTH__TOKEN;
  else process.env.HARNESS__AUTH__TOKEN = originalToken;
  if (originalCloudflaredLog === undefined) delete process.env.FAKE_CLOUDFLARED_LOG;
  else process.env.FAKE_CLOUDFLARED_LOG = originalCloudflaredLog;
  await removeDir(workRoot);
});

describe.skipIf(!HAS_CLIENT)("remote control on the server", () => {
  it("C03 a new installation has the plugin off; on and stopped there is no listener and no child", async () => {
    expect(DEFAULT_ENABLED_PLUGINS).not.toContain(REMOTE);
    await close();
    await boot({ remote: false });
    const disabled = (await mainJson("GET", "/plugins")).body as Array<{ name: string; enabled: boolean }>;
    expect(disabled.find((row) => row.name === REMOTE)?.enabled).toBe(false);
    await close();
    await boot();
    const statuses = await mainJson("GET", "/plugins");
    const remote = (statuses.body as Array<{ name: string; enabled: boolean }>).find((row) => row.name === REMOTE);
    expect(remote?.enabled).toBe(true);
    // With the plugin enabled and remote control off, nothing listens and no child exists.
    const off = await state();
    expect(off.status).toBe("off");
    expect(off.port).toBeNull();
    expect(commands()).toEqual([]);
  });

  it("C01 without the built page start answers missing with the command and starts nothing", async () => {
    const empty = join(workRoot, "empty-client");
    mkdirSync(empty, { recursive: true });
    process.env.HARNESS__REMOTE__CLIENT_ROOT = empty;
    const before = commands().length;
    const res = await startRemote();
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("missing");
    expect(res.body.missing).toMatchObject({ code: "client", command: "npm run build:client" });
    expect(res.body.port).toBeNull();
    expect(commands().length).toBe(before);
    delete process.env.HARNESS__REMOTE__CLIENT_ROOT;
  });

  it("C04 without a device only the sign-in page and its routes answer; previews by ticket; nothing after stop", async () => {
    const files = join(workRoot, "preview-workspace");
    mkdirSync(files, { recursive: true });
    writeFileSync(join(files, "index.html"), "<h1>hello</h1>");
    entryPort = await startDeviceBoot();
    const workspace = await mainJson("POST", "/workspaces", { path: files, title: "Preview" });
    const workspaceId = workspace.body?.workspace?.workspaceId ?? workspace.body?.workspace?.id ?? workspace.body?.id;
    const preview = await mainJson("POST", `/workspaces/${workspaceId}/files/preview`, { path: "index.html" });
    expect(preview.status).toBeLessThan(300);
    const url = preview.body.url as string;

    const navigation = await entryCall(entryPort, "GET", "/home");
    expect(navigation.status).toBe(401);
    expect(navigation.headers["content-type"]).toContain("text/html");
    expect(navigation.text).toContain("Ask to enter");
    const api = await entryCall(entryPort, "GET", "/api/sessions");
    expect(api.status).toBe(401);
    expect(api.headers["content-type"]).toContain("application/json");
    const webhook = await entryCall(entryPort, "POST", "/api/webhooks/github/x", { body: {} });
    expect(webhook.status).toBe(401);
    const signIn = await entryCall(entryPort, "GET", "/sign-in");
    expect(signIn.status).toBe(200);
    expect(signIn.text).toContain("Ask to enter");
    expect(signIn.text).not.toMatch(/<script[^>]+src=|<link[^>]+href=/i);
    expect(signIn.text).toContain("document.documentElement.lang");
    const near = await entryCall(entryPort, "GET", "/sign-in-x");
    expect(near.status).toBe(401);
    expect(near.headers["content-type"]).toContain("text/html");
    expect(near.text).toContain("Ask to enter");
    const legit = await entryCall(entryPort, "GET", `/api${url}`);
    expect(legit.status).toBe(200);
    expect(legit.text).toContain("hello");
    const bogus = await entryCall(entryPort, "GET", `/api/files-preview/${"a".repeat(43)}/index.html`);
    expect([401, 404]).toContain(bogus.status);
    const upgrade = await rawUpgrade(entryPort, "/api/updates", {});
    expect(upgrade.text).toContain("401");

    const stopped = await mainJson("POST", "/remote/stop");
    expect(stopped.body.status).toBe("off");
    const refused = await entryCall(entryPort, "GET", `/api${url}`).then(
      () => "answered",
      () => "refused"
    );
    expect(refused).toBe("refused");
  });

  it("C13b framing headers on the entry answers, a preview keeps its sandbox and a page escape answers 403", async () => {
    await close();
    await boot();
    entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Framing", "100.64.0.9");

    const page = await entryCall(entryPort, "GET", "/", { cookie });
    expect(page.status).toBe(200);
    expect(page.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(String(page.headers["content-security-policy"])).toContain("frame-ancestors 'self'");

    const api = await entryCall(entryPort, "GET", "/api/plugins", { cookie });
    expect(api.status).toBe(200);
    expect(api.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(String(api.headers["content-security-policy"])).toContain("frame-ancestors 'self'");

    const escape = await entryCall(entryPort, "GET", "/..%2F..%2Fpackage.json", { cookie });
    expect(escape.status).toBe(403);

    const files = join(workRoot, "framing-preview");
    mkdirSync(files, { recursive: true });
    writeFileSync(join(files, "index.html"), "<h1>hello</h1>");
    const workspace = await mainJson("POST", "/workspaces", { path: files, title: "Preview" });
    const workspaceId =
      workspace.body?.workspace?.workspaceId ??
      workspace.body?.workspace?.id ??
      workspace.body?.workspaceId ??
      workspace.body?.id;
    const preview = await mainJson("POST", `/workspaces/${workspaceId}/files/preview`, {
      path: "index.html",
    });
    expect(preview.status).toBeLessThan(300);
    const previewAnswer = await entryCall(entryPort, "GET", `/api${preview.body.url}`, { cookie });
    expect(previewAnswer.status).toBe(200);
    expect(previewAnswer.text).toContain("hello");
    expect(previewAnswer.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(previewAnswer.headers["content-security-policy"]).toBe(
      "sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'; frame-ancestors 'self'"
    );
  });

  it("C07 with a device every guard accepts it without the API token, with a token configured and without", async () => {
    await runGuardsWithoutToken();
    await close();
    await boot({ token: "fake-test-token-not-a-secret" });
    await runGuardsWithoutToken();
    await close();
    await boot();
  });

  it("C08 what is only for this computer is 403 to a device and works on this computer", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Phone");
    const routes: Array<[string, string, unknown]> = [
      ["POST", "/api/plugins/x/disable", {}],
      ["PUT", "/api/workspace-settings/pin", { pin: PIN, enabled: true }],
      ["GET", "/api/remote/state", undefined],
      ["GET", "/api/host/apps", undefined],
      ["POST", "/api/providers", {}],
      ["POST", "/api/credentials", {}],
      ["POST", "/api/workspaces", { path: join(workRoot, "nope") }],
      ["POST", "/api/jobs", { argv: ["true"] }],
    ];
    for (const [method, path, body] of routes) {
      const res = await entryCall(entryPort, method, path, { cookie, body });
      expect([method, path, res.status]).toEqual([method, path, 403]);
    }
    // On this computer each route answers as itself.
    expect((await mainJson("GET", "/remote/state")).status).toBe(200);
    expect((await mainJson("GET", "/host/apps")).status).toBe(200);
    for (const [method, path, body] of [
      ["POST", "/plugins/x/disable", {}],
      ["POST", "/providers", {}],
      ["POST", "/credentials", {}],
      ["POST", "/jobs", {}],
    ] as Array<[string, string, unknown]>) {
      const res = await mainJson(method, path, body);
      expect(res.status).not.toBe(403);
    }
    const folder = join(workRoot, "workspace-c8");
    mkdirSync(folder, { recursive: true });
    const created = await mainJson("POST", "/workspaces", { path: folder, title: "C8" });
    expect(created.status).toBeLessThan(300);
    const pinOn = await mainJson("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
    expect(pinOn.status).toBe(200);
    const pinOff = await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
    expect(pinOff.status).toBe(200);
  });

  it("C09 a device allows or denies a command through ApprovalAccessService and records its name", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "My phone");
    // Neither credential nor PIN: accepted with via device and the device name in the record.
    const access = await entryCall(entryPort, "GET", "/api/approvals/access", { cookie });
    expect(access.status).toBe(200);
    expect(access.body).toMatchObject({ secret: null, via: "device" });
    const id = await pendingApproval();
    const decided = await entryCall(entryPort, "POST", `/api/approvals/${id}`, { cookie, body: { approved: true } });
    expect(decided.status).toBe(201);
    const snapshot = await mainJson("GET", `/approvals/${id}`);
    expect(snapshot.body.decision).toMatchObject({ approved: true, actor: "My phone", via: "device" });

    // Operator credential configured: not sent is 401 and still waiting; sent is accepted.
    process.env.HARNESS__APPROVAL__TOKEN = CREDENTIAL;
    try {
      const accessToken = await entryCall(entryPort, "GET", "/api/approvals/access", { cookie });
      expect(accessToken.body).toMatchObject({ secret: "token", via: "device" });
      const waitingToken = await pendingApproval();
      const noToken = await entryCall(entryPort, "POST", `/api/approvals/${waitingToken}`, { cookie, body: { approved: true } });
      expect(noToken.status).toBe(401);
      expect((await mainJson("GET", `/approvals/${waitingToken}`, undefined, PIN_HEADER)).body.status).toBe("pending");
      const withToken = await entryCall(entryPort, "POST", `/api/approvals/${waitingToken}`, {
        cookie,
        body: { approved: true },
        headers: { "x-harness-approval-token": CREDENTIAL },
      });
      expect(withToken.status).toBe(201);
      expect((await mainJson("GET", `/approvals/${waitingToken}`)).body.decision).toMatchObject({
        approved: true,
        actor: "My phone",
        via: "device",
      });
    } finally {
      delete process.env.HARNESS__APPROVAL__TOKEN;
    }

    // No credential and confirmation PIN on, not sent: 401 and still waiting.
    await mainJson("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
    const waitingId = await pendingApproval();
    const noPin = await entryCall(entryPort, "POST", `/api/approvals/${waitingId}`, { cookie, body: { approved: true } });
    expect(noPin.status).toBe(401);
    expect((await mainJson("GET", `/approvals/${waitingId}`, undefined, PIN_HEADER)).body.status).toBe("pending");
    const withPin = await entryCall(entryPort, "POST", `/api/approvals/${waitingId}`, {
      cookie,
      body: { approved: true },
      headers: PIN_HEADER,
    });
    expect(withPin.status).toBe(201);
    expect((await entryCall(entryPort, "GET", "/api/approvals/access", { cookie })).body).toMatchObject({
      secret: "pin",
      pinLength: 4,
      via: "device",
    });
    await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
  });

  it("C10 with the PIN on, each route marked * is 401 without it on this computer", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    await mainJson("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
    try {
      expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(401);
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(401);
      expect((await mainJson("POST", "/remote/requests/unknown", { admit: true })).status).toBe(401);
      expect((await mainJson("PUT", "/remote/settings", { terminal: false }, PIN_HEADER)).status).toBe(200);
      expect((await mainJson("POST", "/remote/requests/unknown", { admit: true }, PIN_HEADER)).status).toBe(404);
    } finally {
      await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
    }
  });

  it("C10b the owner sees the Tailscale name and confirmed address; unknown falls back to the code", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    process.env.FAKE_WHOIS = JSON.stringify({ Node: { Addresses: ["100.64.0.7"] } });
    try {
      const known = await entryCall(entryPort, "POST", "/sign-in/ask", {
        headers: {
          "x-forwarded-for": "100.64.0.7",
          "tailscale-user-login": "maria@example.test",
          "tailscale-user-name": "Maria",
        },
        body: { label: "Maria's phone" },
      });
      expect(known.status).toBe(202);
      expect(known.body.code).toMatch(/^[A-Z2-9]{6}$/);
      const view = ((await state()).requests as Array<any>).find((row) => row.id === known.body.id);
      expect(view).toMatchObject({ label: "Maria's phone", address: "100.64.0.7", identity: "Maria", code: known.body.code });
      expect((await mainJson("POST", `/remote/requests/${known.body.id}`, { admit: false })).status).toBe(200);

      process.env.FAKE_WHOIS = "fail";
      const unknown = await entryCall(entryPort, "POST", "/sign-in/ask", {
        headers: { "x-forwarded-for": "100.64.0.8", "tailscale-user-login": "other@example.test" },
        body: { label: "Tablet" },
      });
      expect(unknown.status).toBe(202);
      const fallback = ((await state()).requests as Array<any>).find((row) => row.id === unknown.body.id);
      expect(fallback.address ?? null).toBeNull();
      expect(fallback.code).toBe(unknown.body.code);
      expect(fallback.identity).toBe("other@example.test");
      expect((await mainJson("POST", `/remote/requests/${unknown.body.id}`, { admit: false })).status).toBe(200);
    } finally {
      delete process.env.FAKE_WHOIS;
    }
  });

  it("C11 a device asking for full gets 403 and the value stays; edits and auto pass ApprovalAccessService", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Phone");
    const session = await entryCall(entryPort, "POST", "/api/sessions", { cookie, body: {} });
    expect(session.status).toBeLessThan(300);
    const sessionId = session.body.sessionId ?? session.body.id;
    const before = await mainJson("GET", `/sessions/${sessionId}/permission`);
    const full = await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/permission`, { cookie, body: { mode: "full" } });
    expect(full.status).toBe(403);
    expect((await mainJson("GET", `/sessions/${sessionId}/permission`)).body.mode).toBe(before.body.mode);
    const auto = await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/permission`, { cookie, body: { mode: "auto" } });
    expect(auto.status).toBe(200);
    expect(auto.body.mode).toBe("auto");

    const generalBefore = (await mainJson("GET", "/general-settings")).body;
    const fullSetting = await entryCall(entryPort, "PUT", "/api/general-settings", { cookie, body: { sessionPermission: "full" } });
    expect(fullSetting.status).toBe(403);
    expect((await mainJson("GET", "/general-settings")).body.sessionPermission).toBe(generalBefore.sessionPermission);
    await mainJson("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
    try {
      const autoNoPin = await entryCall(entryPort, "PUT", "/api/general-settings", { cookie, body: { sessionPermission: "auto" } });
      expect(autoNoPin.status).toBe(403);
      const autoWithPin = await entryCall(entryPort, "PUT", "/api/general-settings", {
        cookie,
        body: { sessionPermission: "auto" },
        headers: PIN_HEADER,
      });
      expect(autoWithPin.status).toBe(403);
      expect((await mainJson("GET", "/general-settings")).body.sessionPermission).toBe(generalBefore.sessionPermission);
    } finally {
      await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
    }
  });

  it("C45 a device cannot go past auto by an approval, a setting or a child conversation", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Mode phone");
    const broker = Service.get<any>("harness-approval-broker");
    const sessions = Service.get<any>("harness-sessions");
    const presets = Service.get<any>("harness-permissions");
    const createDeviceSession = async (): Promise<string> => {
      const res = await entryCall(entryPort, "POST", "/api/sessions", { cookie, body: {} });
      expect(res.status).toBeLessThan(300);
      return res.body.sessionId ?? res.body.id;
    };
    const pendingFor = (tool: string, sessionId: string): Promise<{ id: string }> =>
      until(() =>
        (broker.pending() as Array<{ id: string; tool: string; sessionId?: string }>).find(
          (row) => row.tool === tool && row.sessionId === sessionId
        )
      );
    const modeOf = async (sessionId: string): Promise<string> =>
      (await mainJson("GET", `/sessions/${sessionId}/permission`)).body.mode;

    // A device approval of a widening to full is refused and waits; the place that applies
    // the mode never lets a conversation opened from a device go past auto.
    const sessionId = await createDeviceSession();
    expect(await modeOf(sessionId)).toBe("edits");
    void broker
      .request({
        tool: { name: "permission_preset", description: "set preset", parameters: { type: "object" } },
        call: { id: "c45-full", name: "permission_preset", args: { action: "set", preset: "danger-full-access" } },
        sessionId,
      })
      .catch(() => undefined);
    const fullPending = await pendingFor("permission_preset", sessionId);
    const deviceFull = await entryCall(entryPort, "POST", `/api/approvals/${fullPending.id}`, {
      cookie,
      body: { approved: true },
    });
    expect(deviceFull.status).toBe(403);
    expect(String(deviceFull.body?.message ?? deviceFull.text)).toMatch(/person at the computer/i);
    expect((await mainJson("GET", `/approvals/${fullPending.id}`)).body.status).toBe("pending");
    expect(await modeOf(sessionId)).toBe("edits");
    // The person at the computer may answer it, but this conversation stays below full.
    const computer = await mainJson("POST", `/approvals/${fullPending.id}`, { approved: true });
    expect([200, 201]).toContain(computer.status);
    await expect(presets.select(sessionId, "danger-full-access")).rejects.toThrow();
    expect(await modeOf(sessionId)).toBe("edits");

    // A widening within the device range still takes the device approval.
    void broker
      .request({
        tool: { name: "permission_preset", description: "set preset", parameters: { type: "object" } },
        call: { id: "c45-auto", name: "permission_preset", args: { action: "set", preset: "auto" } },
        sessionId,
      })
      .catch(() => undefined);
    const autoPending = await pendingFor("permission_preset", sessionId);
    const deviceAuto = await entryCall(entryPort, "POST", `/api/approvals/${autoPending.id}`, {
      cookie,
      body: { approved: true },
    });
    expect(deviceAuto.status).toBe(201);
    await presets.select(sessionId, "auto");
    expect(await modeOf(sessionId)).toBe("auto");

    // A wider sandbox escalation approved by a device also waits.
    void broker
      .request({
        tool: { name: "shell", description: "run a command", parameters: { type: "object" } },
        call: { id: "c45-escalate", name: "shell", args: { command: "id", sandbox_permissions: "danger-full-access" } },
        sessionId,
      })
      .catch(() => undefined);
    const escalation = await pendingFor("shell", sessionId);
    const deviceEscalation = await entryCall(entryPort, "POST", `/api/approvals/${escalation.id}`, {
      cookie,
      body: { approved: true },
    });
    expect(deviceEscalation.status).toBe(403);
    expect((await mainJson("GET", `/approvals/${escalation.id}`)).body.status).toBe("pending");
    await mainJson("POST", `/approvals/${escalation.id}`, { approved: false });

    // The terminal approval channel gives the same plain refusal.
    const terminalInteractions = Service.get<any>("harness-terminal-interactions");
    const terminalApproval = await terminalInteractions.create({
      sessionId,
      kind: "approval",
      payload: {
        toolName: "permission_preset",
        arguments: { action: "set", preset: "danger-full-access" },
      },
    });
    expect((await mainJson("PUT", "/remote/settings", { terminal: true })).status).toBe(200);
    try {
      const terminalRefusal = await entryCall(
        entryPort,
        "POST",
        `/api/terminal/interactions/${terminalApproval.id}/answer`,
        { cookie, body: { answer: { approved: true } } }
      );
      expect(terminalRefusal.status).toBe(403);
      expect(String(terminalRefusal.body?.message ?? terminalRefusal.text)).toMatch(/person at the computer/i);
      expect((await terminalInteractions.read(terminalApproval.id)).status).toBe("pending");
    } finally {
      await mainJson("POST", `/terminal/interactions/${terminalApproval.id}/cancel`, {});
      await mainJson("PUT", "/remote/settings", { terminal: false });
    }

    // A device cannot approve a tool that manages plugins or schedules either.
    for (const [id, name, args] of [
      ["c45-plugins", "harness_plugins", { action: "disable", target: "@decaf-ts/harness-rewind" }],
      ["c45-schedule", "schedule_create", { title: "x", prompt: "y", timing: { kind: "once", at: Date.now() + 60_000 } }],
    ] as Array<[string, string, Record<string, unknown>]>) {
      void broker
        .request({
          tool: { name, description: "management tool", parameters: { type: "object" } },
          call: { id, name, args },
          sessionId,
        })
        .catch(() => undefined);
      const management = await pendingFor(name, sessionId);
      const refused = await entryCall(entryPort, "POST", `/api/approvals/${management.id}`, {
        cookie,
        body: { approved: true },
      });
      expect(refused.status).toBe(403);
      expect(String(refused.body?.message ?? refused.text)).toMatch(/person at the computer/i);
      expect((await mainJson("GET", `/approvals/${management.id}`)).body.status).toBe("pending");
      await mainJson("POST", `/approvals/${management.id}`, { approved: false });
    }

    // A child conversation of a device conversation stays at the device range.
    const child = await sessions.createSession({ parentSessionId: sessionId, origin: "fork" });
    expect((await mainJson("GET", `/sessions/${child.sessionId}/permission`)).body.mode).not.toBe("full");
    const childFull = await mainJson("POST", `/sessions/${child.sessionId}/permission`, { mode: "full" });
    expect(childFull.status).toBe(403);
    await expect(presets.select(child.sessionId, "danger-full-access")).rejects.toThrow();
    expect(await modeOf(child.sessionId)).not.toBe("full");

    // A full server default does not reach a conversation opened from a device.
    const previousDefault = presets.defaultPreset as string;
    presets.setDefaultPreset("danger-full-access");
    try {
      const defaulted = await createDeviceSession();
      expect(await modeOf(defaulted)).toBe("auto");
      expect((await presets.effective(defaulted)).preset).toBe("auto");
      // A task routed from the device also opens a device-origin conversation (one place sets it).
      const task = await entryCall(entryPort, "POST", "/api/tasks", { cookie, body: { title: "Device task" } });
      expect(task.status).toBeLessThan(300);
      const taskId = task.body.id ?? task.body.taskId;
      const routed = await entryCall(entryPort, "POST", `/api/tasks/${taskId}/route`, { cookie, body: { target: "chat" } });
      expect(routed.status, routed.text).toBeLessThan(300);
      const routedSession = routed.body.sessionId as string;
      expect(routedSession).toBeTruthy();
      expect(await modeOf(routedSession)).toBe("auto");
    } finally {
      presets.setDefaultPreset(previousDefault);
    }
  });

  it("C46 a device changes no setting of the computer and cannot write in a full conversation", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Settings phone");
    const beforeGeneral = (await mainJson("GET", "/general-settings")).body;
    for (const [path, body] of [
      ["/api/general-settings", { commandEnvFilter: [], sessionPermission: "server" }],
      ["/api/workspace-settings", { defaultModel: "" }],
      ["/api/files/settings", { field: "mode", value: "all" }],
      ["/api/ai/routing", { policy: {} }],
      ["/api/ai/budget", { limit: 999999 }],
    ] as Array<[string, unknown]>) {
      const res = await entryCall(entryPort, "PUT", path, { cookie, body });
      expect([path, res.status], `${path}: ${res.text}`).toEqual([path, 403]);
    }
    const afterGeneral = (await mainJson("GET", "/general-settings")).body;
    expect(afterGeneral.commandEnvFilter).toEqual(beforeGeneral.commandEnvFilter);
    expect(afterGeneral.sessionPermission).toBe(beforeGeneral.sessionPermission);

    const sessions = Service.get<any>("harness-sessions");
    const broker = Service.get<any>("harness-approval-broker");
    const interactions = Service.get<any>("harness-interactions");
    const terminalInteractions = Service.get<any>("harness-terminal-interactions");

    // A conversation the owner left in full refuses a device write in plain words.
    const created = await mainJson("POST", "/sessions", {});
    expect(created.status).toBeLessThan(300);
    const sessionId = created.body.sessionId ?? created.body.id;
    // One finished turn, written on the computer, so the phone can fork it.
    await sessions.append(sessionId, "turn/end", {});
    expect((await mainJson("POST", `/sessions/${sessionId}/permission`, { mode: "full" }, PIN_HEADER)).status).toBe(200);
    const expectFullRefusal = (res: EntryAnswer, what: string): void => {
      expect(res.status, `${what}: ${res.text}`).toBe(403);
      const text = String(res.body?.message ?? res.text);
      expect(text).toMatch(/full mode/i);
      expect(text).toMatch(/fork/i);
      expect(text).toMatch(/person at the computer/i);
    };

    // Reads of the full conversation stay open to the phone.
    expect((await entryCall(entryPort, "GET", `/api/sessions/${sessionId}/tasks`, { cookie })).status).toBe(200);

    // Message, rename and the plugin quote write through the session log.
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/messages`, {
        cookie,
        body: { content: "hello from the phone" },
      }),
      "message"
    );
    expectFullRefusal(
      await entryCall(entryPort, "PATCH", `/api/sessions/${sessionId}`, {
        cookie,
        body: { title: "renamed by phone" },
      }),
      "rename"
    );
    expectFullRefusal(
      await entryCall(entryPort, "PUT", `/api/files/sessions/${sessionId}/quotes`, {
        cookie,
        body: {},
      }),
      "quotes"
    );

    // The ways whose session id travels in the body, not in the path.
    const commands = await mainJson("GET", "/commands");
    const commandId =
      Array.isArray(commands.body) && commands.body[0]?.id
        ? String(commands.body[0].id)
        : "feedback";
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/commands/${encodeURIComponent(commandId)}/dispatch`, {
        cookie,
        body: { sessionId, args: "" },
      }),
      "command"
    );
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/commands`, {
        cookie,
        body: { commandId, args: "" },
      }),
      "session command"
    );
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/goal/edit`, {
        cookie,
        body: { objective: "changed by the phone" },
      }),
      "goal"
    );
    expectFullRefusal(
      await entryCall(entryPort, "POST", "/api/genui/actions", {
        cookie,
        body: { sessionId, name: "submit", payload: {} },
      }),
      "action"
    );

    const question = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Ready?" }] },
    });
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/interactions/${question.id}/answer`, {
        cookie,
        body: { answer: { answers: [{ selected: [] }] } },
      }),
      "interaction answer"
    );
    expect((await interactions.read(question.id)).status).toBe("pending");
    await interactions.cancel(question.id, "test cleanup");

    const terminalQuestion = await terminalInteractions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Ready?" }] },
    });
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/terminal/interactions/${terminalQuestion.id}/answer`, {
        cookie,
        body: { answer: { answers: [{ selected: [] }] } },
      }),
      "terminal answer"
    );
    expect((await terminalInteractions.read(terminalQuestion.id)).status).toBe("pending");
    await terminalInteractions.cancel(terminalQuestion.id, "test cleanup");

    void broker
      .request({
        tool: { name: "shell", description: "run a command", parameters: { type: "object" } },
        call: { id: "c46-answer", name: "shell", args: { command: "true" } },
        sessionId,
      })
      .catch(() => undefined);
    const approval = await until(() =>
      (broker.pending() as Array<{ id: string; sessionId?: string }>).find(
        (row) => row.sessionId === sessionId
      )
    );
    expectFullRefusal(
      await entryCall(entryPort, "POST", `/api/approvals/${approval.id}`, {
        cookie,
        body: { approved: false },
      }),
      "approval answer"
    );
    expect((await mainJson("GET", `/approvals/${approval.id}`)).body.status).toBe("pending");
    expect([200, 201]).toContain((await mainJson("POST", `/approvals/${approval.id}`, { approved: false })).status);

    const autoResume = Service.get<any>("harness-session-auto-resume");
    const autoItems = autoResume.items as Map<string, any>;
    autoItems.set(sessionId, { sessionId, status: "awaiting-decision" });
    try {
      expectFullRefusal(
        await entryCall(entryPort, "POST", "/api/session-auto-resume/decide", {
          cookie,
          body: { resume: [sessionId] },
        }),
        "resume"
      );
      expect(autoItems.get(sessionId)?.status).toBe("awaiting-decision");
    } finally {
      autoItems.delete(sessionId);
    }

    expect((await mainJson("PUT", "/remote/settings", { terminal: true })).status).toBe(200);
    try {
      expectFullRefusal(
        await entryCall(entryPort, "POST", "/api/jobs", {
          cookie,
          body: { argv: ["true"], sessionId },
        }),
        "job"
      );
      const job = await mainJson("POST", "/jobs", { argv: ["true"], sessionId });
      expect(job.status).toBeLessThan(300);
      expectFullRefusal(
        await entryCall(entryPort, "POST", `/api/jobs/${job.body.id}/kill`, {
          cookie,
          body: { sessionId },
        }),
        "job kill"
      );
      await mainJson("POST", `/jobs/${job.body.id}/kill`, { sessionId });
    } finally {
      expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
    }

    // A new entry of the session log cannot go around the rule either.
    const beforeNew = (await sessions.history(sessionId)).length;
    await runWithDeviceOrigin(true, async () => {
      await expect(sessions.append(sessionId, "brand/new-entry", {})).rejects.toThrow(/full mode/i);
      await expect(
        sessions.runInAppendQueue(sessionId, async (append: (type: string, payload?: Record<string, any>) => Promise<unknown>) =>
          append("brand/new-queued-entry", {})
        )
      ).rejects.toThrow(/full mode/i);
    });
    expect((await sessions.history(sessionId)).length).toBe(beforeNew);

    // A device may fork a full conversation; the child starts within the device limit.
    const forked = await entryCall(entryPort, "POST", `/api/sessions/${sessionId}/fork`, {
      cookie,
      body: {},
    });
    expect(forked.status, forked.text).toBeLessThan(300);
    const childId = forked.body.sessionId ?? forked.body.id;
    expect(typeof childId).toBe("string");
    expect((await sessions.getSession(childId)).deviceOrigin).toBe(true);
    expect((await mainJson("GET", `/sessions/${childId}/permission`)).body.mode).not.toBe("full");
  });

  it("C47 sign-in limits count the door and the confirmed address before whois", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const whoisCalls = (): number => commands().filter((args) => args[0] === "whois").length;
    const denyWaiting = async (): Promise<void> => {
      for (const request of ((await state()).requests as Array<{ id: string }>) ?? []) {
        expect((await mainJson("POST", `/remote/requests/${request.id}`, { admit: false })).status).toBe(200);
      }
    };
    await denyWaiting();
    process.env.FAKE_WHOIS = JSON.stringify({ Node: { Addresses: ["100.64.47.7"] } });
    try {
      const ask = (label: string, address: string) =>
        entryCall(entryPort, "POST", "/sign-in/ask", { headers: { "x-forwarded-for": address }, body: { label } });
      const beforeAsks = whoisCalls();
      const one = await ask("One", "100.64.47.7");
      const two = await ask("Two", "100.64.47.7");
      const three = await ask("Three", "100.64.47.7");
      expect([one.status, two.status, three.status]).toEqual([202, 202, 429]);
      // Each request confirms its own address before the per-address place is checked.
      expect(whoisCalls() - beforeAsks).toBe(3);
      await denyWaiting();

      // One keep-alive connection that carries two devices confirms each request afresh.
      delete process.env.FAKE_WHOIS;
      process.env.FAKE_WHOIS_ECHO = "1";
      const beforeConnection = whoisCalls();
      const agent = new Agent({ keepAlive: true, maxSockets: 1 });
      const askWithAgent = (label: string, address: string): Promise<number> =>
        new Promise((resolve, reject) => {
          const body = JSON.stringify({ label });
          const req = httpRequest(
            {
              host: "127.0.0.1",
              port: entryPort,
              method: "POST",
              path: "/sign-in/ask",
              agent,
              headers: {
                host: HOST,
                origin: ORIGIN,
                "content-type": "application/json",
                "content-length": String(Buffer.byteLength(body)),
                "x-forwarded-for": address,
              },
            },
            (res) => {
              res.resume();
              res.on("end", () => resolve(res.statusCode ?? 0));
            }
          );
          req.on("error", reject);
          req.end(body);
        });
      try {
        expect(await askWithAgent("Same one", "100.64.2.1")).toBe(202);
        expect(await askWithAgent("Same two", "100.64.2.2")).toBe(202);
      } finally {
        agent.destroy();
      }
      expect(whoisCalls() - beforeConnection).toBe(2);
      const twoAddresses = (await state()).requests as Array<{ label: string; address: string | null }>;
      expect(twoAddresses.find((row) => row.label === "Same one")?.address).toBe("100.64.2.1");
      expect(twoAddresses.find((row) => row.label === "Same two")?.address).toBe("100.64.2.2");
      await denyWaiting();

      // A failed confirmation on the same connection is not replaced by the earlier one.
      const beforeFailure = whoisCalls();
      const failingAgent = new Agent({ keepAlive: true, maxSockets: 1 });
      const askWithFailingAgent = (label: string, address: string): Promise<number> =>
        new Promise((resolve, reject) => {
          const body = JSON.stringify({ label });
          const req = httpRequest(
            {
              host: "127.0.0.1",
              port: entryPort,
              method: "POST",
              path: "/sign-in/ask",
              agent: failingAgent,
              headers: {
                host: HOST,
                origin: ORIGIN,
                "content-type": "application/json",
                "content-length": String(Buffer.byteLength(body)),
                "x-forwarded-for": address,
              },
            },
            (res) => {
              res.resume();
              res.on("end", () => resolve(res.statusCode ?? 0));
            }
          );
          req.on("error", reject);
          req.end(body);
        });
      try {
        process.env.FAKE_WHOIS_ECHO = "1";
        expect(await askWithFailingAgent("Known first", "100.64.2.3")).toBe(202);
        delete process.env.FAKE_WHOIS_ECHO;
        process.env.FAKE_WHOIS = "fail";
        expect(await askWithFailingAgent("Unknown second", "100.64.2.4")).toBe(202);
      } finally {
        failingAgent.destroy();
      }
      expect(whoisCalls() - beforeFailure).toBe(2);
      const failed = (await state()).requests as Array<{ label: string; address: string | null }>;
      expect(failed.find((row) => row.label === "Known first")?.address).toBe("100.64.2.3");
      expect(failed.find((row) => row.label === "Unknown second")?.address).toBeNull();
      await denyWaiting();

      // The door is full: the sixth request is refused before any whois starts.
      delete process.env.FAKE_WHOIS;
      process.env.FAKE_WHOIS_ECHO = "1";
      for (let i = 1; i <= 5; i += 1) {
        expect((await ask(`Door ${i}`, `100.64.3.${i}`)).status).toBe(202);
      }
      const beforeFull = whoisCalls();
      const over = await ask("Over", "100.64.3.99");
      expect(over.status).toBe(202);
      expect(whoisCalls()).toBe(beforeFull + 1);
      const waitingRows = (await state()).requests as Array<{ label: string }>;
      expect(waitingRows).toHaveLength(6);
      expect(waitingRows.some((row) => row.label === "Door 1")).toBe(true);
      expect(waitingRows.some((row) => row.label === "Over")).toBe(true);
      await denyWaiting();
    } finally {
      await denyWaiting().catch(() => undefined);
      delete process.env.FAKE_WHOIS;
      delete process.env.FAKE_WHOIS_ECHO;
    }
  });

  it("C12 terminal routes and jobs are refused to a device while Terminal on devices is off", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Phone");
    expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
    for (const [method, path, body] of [
      ["GET", "/api/terminal/pty/sessions", undefined],
      ["GET", "/api/terminal/status", undefined],
      ["POST", "/api/terminal/pty/sessions", {}],
      ["POST", "/api/jobs", { argv: ["true"] }],
    ] as Array<[string, string, unknown]>) {
      expect([method, path, (await entryCall(entryPort, method, path, { cookie, body })).status]).toEqual([method, path, 403]);
    }
    expect((await mainJson("GET", "/terminal/pty/sessions")).status).toBe(200);
    expect((await mainJson("PUT", "/remote/settings", { terminal: true })).status).toBe(200);
    const opened = await entryCall(entryPort, "GET", "/api/terminal/pty/sessions", { cookie });
    expect(opened.status).toBe(200);
    expect((await entryCall(entryPort, "GET", "/api/terminal/status", { cookie })).status).toBe(200);
    const jobs = await entryCall(entryPort, "POST", "/api/jobs", { cookie, body: {} });
    expect(jobs.status).not.toBe(403);
    expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
    // Turning the switch off refuses new terminal calls and jobs.
    for (const path of ["/api/terminal/status", "/api/terminal/pty/sessions"]) {
      expect([path, (await entryCall(entryPort, "GET", path, { cookie })).status]).toEqual([path, 403]);
    }
    expect((await entryCall(entryPort, "POST", "/api/jobs", { cookie, body: { argv: ["true"] } })).status).toBe(403);

    // The terminal's updates item follows the same switch, at the door and on an open connection.
    const topic = "Terminal.*.page-1.*";
    const refused = await entryCall(entryPort, "POST", "/api/updates/subscribe", {
      cookie,
      body: { topics: [topic] },
    });
    expect([refused.status, refused.body?.topics]).toEqual([201, []]);
    await expect(mainJson("PUT", "/remote/settings", { terminal: true })).resolves.toMatchObject({ status: 200 });
    const updates = await openSocket(entryPort, "/api/updates", cookie);
    const heard = new Promise<string>((resolve) => updates.ws.once("message", (raw) => resolve(String(raw))));
    updates.ws.send(JSON.stringify({ topics: [topic] }));
    const message = JSON.parse(
      await Promise.race([
        heard,
        new Promise<string>((_, fail) => setTimeout(() => fail(new Error("no Terminal update")), 3000)),
      ])
    );
    expect(message.slice(0, 3)).toEqual(["Terminal", "update", "page-1"]);
    const allowed = await entryCall(entryPort, "POST", "/api/updates/subscribe", {
      cookie,
      body: { topics: [topic] },
    });
    expect([allowed.status, allowed.body?.topics]).toEqual([201, [topic]]);
    expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
    expect(
      await Promise.race([
        updates.closed.then(() => "closed"),
        new Promise<string>((resolve) => setTimeout(() => resolve("open"), 1500)),
      ])
    ).toBe("closed");
  });

  it("C16 a device put out is 401 at once and its streams end; all ends both; leave ends itself", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const a = await addDevice(entryPort, "Phone A", "100.64.0.10");
    const b = await addDevice(entryPort, "Phone B", "100.64.0.11");
    const session = await entryCall(entryPort, "POST", "/api/sessions", { cookie: a.cookie, body: {} });
    const sessionId = session.body.sessionId ?? session.body.id;
    const streamA = await openStream(entryPort, `/api/events/stream?sessionId=${sessionId}`, a.cookie);
    const streamB = await openStream(entryPort, `/api/events/stream?sessionId=${sessionId}`, b.cookie);
    expect(streamA.status).toBe(200);
    expect(streamB.status).toBe(200);
    const wsA = await openSocket(entryPort, "/api/updates", a.cookie);
    wsA.ws.send(JSON.stringify({ topics: [] }));
    const wsB = await openSocket(entryPort, "/api/updates", b.cookie);
    wsB.ws.send(JSON.stringify({ topics: [] }));
    const endedWithin = (promise: Promise<unknown>, ms = 1000): Promise<boolean> =>
      Promise.race([promise.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);

    const putOut = await mainJson("DELETE", `/remote/devices/${a.id}`);
    expect(putOut.status).toBe(200);
    expect((putOut.body.devices as Array<{ id: string }>).some((row) => row.id === a.id)).toBe(false);
    expect(await endedWithin(streamA.end)).toBe(true);
    expect(await endedWithin(wsA.closed)).toBe(true);
    expect((await entryCall(entryPort, "GET", "/api/sessions", { cookie: a.cookie })).status).toBe(401);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(wsB.ws.readyState).toBe(WebSocketClient.OPEN);
    expect(await endedWithin(streamB.end, 50)).toBe(false);

    const all = await mainJson("DELETE", "/remote/devices");
    expect(all.status).toBe(200);
    expect(all.body.devices).toEqual([]);
    expect(await endedWithin(streamB.end)).toBe(true);
    expect(await endedWithin(wsB.closed)).toBe(true);
    expect((await entryCall(entryPort, "GET", "/api/sessions", { cookie: b.cookie })).status).toBe(401);

    const c = await addDevice(entryPort, "Phone C", "100.64.0.12");
    const streamC = await openStream(entryPort, `/api/events/stream?sessionId=${sessionId}`, c.cookie);
    expect(streamC.status).toBe(200);
    const leave = await entryCall(entryPort, "POST", "/sign-in/leave", { cookie: c.cookie, body: {} });
    expect(leave.status).toBe(204);
    expect(await endedWithin(streamC.end)).toBe(true);
    expect((await entryCall(entryPort, "GET", "/api/sessions", { cookie: c.cookie })).status).toBe(401);
    expect((await entryCall(entryPort, "POST", "/sign-in/leave", { body: {} })).status).toBe(401);
  });

  it("C22 stop, plugin off and server close leave no listener, no open connection and no child", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const stopPids = new Set(childPids());
    const stopped = await mainJson("POST", "/remote/stop");
    expect(stopped.body.status).toBe("off");
    await until(async () => (await entryCall(entryPort, "GET", "/sign-in").then(() => false, () => true)));
    await until(() => [...stopPids].every((pid) => !alive(pid)) || undefined);
    expect(commands().some((args) => args[0] === "serve" && args.includes("off"))).toBe(true);

    // Plugin off: start again, then disable the plugin.
    await startDeviceBoot();
    const offPort = (await state()).port as number;
    const offPids = new Set(childPids());
    const disabled = await mainJson("POST", "/plugins/remote/disable", {});
    expect(disabled.status).toBeLessThan(300);
    await until(async () => (await entryCall(offPort, "GET", "/sign-in").then(() => false, () => true)));
    await until(() => [...offPids].every((pid) => !alive(pid)) || undefined);

    // Server close.
    const enabled = await mainJson("POST", "/plugins/remote/enable", {});
    expect(enabled.status).toBeLessThan(300);
    const closePort = await startDeviceBoot();
    const closePids = new Set(childPids());
    await close();
    await until(async () => (await entryCall(closePort, "GET", "/sign-in").then(() => false, () => true)));
    await until(() => [...closePids].every((pid) => !alive(pid)) || undefined);
    await boot();
  });

  it("C24 after a restart it opens on the same port and the same cookie enters; a taken port stays closed", async () => {
    const root = join(workRoot, "restart-data");
    const probe = await freePort();
    await close();
    await boot({ root });
    if ((await state()).status === "on") {
      expect((await mainJson("POST", "/remote/stop")).status).toBe(200);
    }
    expect((await mainJson("PUT", "/remote/settings", { port: probe, restore: true })).status).toBe(200);
    const started = await startRemote();
    expect(started.status).toBe(200);
    const first = await until(async () => {
      const current = await state();
      return current.status === "on" ? current : undefined;
    });
    expect(first.port).toBe(probe);
    const { cookie } = await addDevice(first.port, "Phone restart");
    expect((await entryCall(first.port, "GET", "/api/sessions", { cookie })).status).toBe(200);
    await close();

    // Same data root: restore opens on the same port without asking.
    await boot({ root, keepPort: true });
    const restored = await until(async () => {
      const current = await state();
      if (current.status === "on") return current;
      if (current.status === "failed" || current.status === "missing") {
        throw new Error(`restore went ${current.status}: ${JSON.stringify(current.missing)} ${current.reason ?? ""}`);
      }
      return undefined;
    });
    expect(restored.port).toBe(probe);
    expect((await entryCall(restored.port, "GET", "/api/sessions", { cookie })).status).toBe(200);
    await close();

    // Port taken: it stays closed and says so.
    const holder = createTcpServer();
    await new Promise<void>((resolve, reject) => {
      holder.once("error", reject);
      holder.listen(probe, "127.0.0.1", () => resolve());
    });
    try {
      await boot({ root, keepPort: true });
      const blocked = await until(async () => {
        const current = await state();
        return current.status === "failed" || current.status === "missing" ? current : undefined;
      });
      expect(blocked.missing?.code).toBe("port");
      expect(`${blocked.reason ?? ""} ${blocked.missing?.message ?? ""}`).toContain("in use");
      expect(blocked.port).toBeNull();
      await close();
    } finally {
      await new Promise<void>((resolve) => holder.close(() => resolve()));
    }
    // Freed again: restore opens on the same port.
    await boot({ root, keepPort: true });
    const again = await until(async () => {
      const current = await state();
      return current.status === "on" ? current : undefined;
    });
    expect(again.port).toBe(probe);
    expect((await entryCall(again.port, "GET", "/api/sessions", { cookie })).status).toBe(200);
  });

  it("C23 a child that ends by itself closes the entry, gives its reason and is started no more", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    if ((await state()).status === "on") {
      expect((await mainJson("POST", "/remote/stop")).status).toBe(200);
    }
    process.env.FAKE_SERVE = "exit-after-ready";
    process.env.FAKE_EXIT_MESSAGE = "connection to the tailnet was lost";
    try {
      const before = commands().filter((args) => args[0] === "serve" && !args.includes("status")).length;
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status).toBe(200);
      const port = (started.body.port ?? (await state()).port) as number | null;
      expect(port).toBeTruthy();
      const failed = await until(async () => {
        const current = await state();
        return current.status === "failed" ? current : undefined;
      }, 8_000);
      expect(String(failed.reason ?? "")).toContain("connection to the tailnet was lost");
      await until(async () => {
        try {
          await entryCall(port as number, "GET", "/sign-in");
          return undefined;
        } catch {
          return true;
        }
      }, 3_000);
      await new Promise((resolve) => setTimeout(resolve, 200));
      const after = commands().filter((args) => args[0] === "serve" && !args.includes("status")).length;
      expect(after).toBe(before + 1);
    } finally {
      process.env.FAKE_SERVE = "ready";
      delete process.env.FAKE_EXIT_MESSAGE;
      entryPort = 0;
    }
  });

  it("C22b a stop or server close during the start leaves no child behind", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    if ((await state()).status === "on") {
      expect((await mainJson("POST", "/remote/stop")).status).toBe(200);
    }
    process.env.FAKE_SERVE = "silent";
    try {
      const before = new Set(childPids());
      const starting = mainJson("POST", "/remote/start", { accepted: true }).catch(() => undefined);
      await until(() => {
        const fresh = childPids().filter((pid) => !before.has(pid));
        return fresh.length ? fresh : undefined;
      });
      const fresh = childPids().filter((pid) => !before.has(pid));
      const startedAt = Date.now();
      await close();
      expect(Date.now() - startedAt).toBeLessThan(4_000);
      await until(() => fresh.every((pid) => !alive(pid)) || undefined, 3_000);
      await starting;
    } finally {
      process.env.FAKE_SERVE = "ready";
      await boot();
      entryPort = 0;
    }
  });

  it("C43 the statuses of the S1 surface routes answer as written", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const { cookie } = await addDevice(entryPort, "Surface phone");
    // Sign-in page and its routes; nobody is signed in.
    expect((await entryCall(entryPort, "GET", "/sign-in")).status).toBe(200);
    const long = await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "x".repeat(41) }, headers: { "x-forwarded-for": "100.64.1.1" } });
    expect(long.status).toBe(400);
    const asked = await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Wait" }, headers: { "x-forwarded-for": "100.64.1.2" } });
    expect(asked.status).toBe(202);
    expect(asked.body.code).toMatch(/^[A-Z2-9]{6}$/);
    const entrant = /__Host-harness-entrant=([A-Za-z0-9_-]{43})/.exec(String(asked.headers["set-cookie"] ?? ""))?.[1];
    expect(entrant).toBeTruthy();
    expect((await entryCall(entryPort, "GET", `/sign-in/ask/${asked.body.id}`)).status).toBe(200);
    expect((await entryCall(entryPort, "GET", "/sign-in/ask/unknown")).status).toBe(404);
    // Limits follow the device cookie, never a forwarded header: one device may hold two,
    // another device (a fresh entrant cookie) does not fill or share its slot.
    const sameDevice = { cookie: `__Host-harness-entrant=${entrant}`, "x-forwarded-for": "100.64.1.10" };
    expect((await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Second" }, headers: sameDevice })).status).toBe(202);
    expect((await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Third" }, headers: sameDevice })).status).toBe(429);
    expect((await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Other device" }, headers: { "x-forwarded-for": "100.64.1.11" } })).status).toBe(202);
    expect((await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Another" }, headers: { "x-forwarded-for": "100.64.1.12" } })).status).toBe(202);
    expect((await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Fifth" }, headers: { "x-forwarded-for": "100.64.1.13" } })).status).toBe(202);
    const over = await entryCall(entryPort, "POST", "/sign-in/ask", { body: { label: "Over" }, headers: { "x-forwarded-for": "100.64.1.99" } });
    expect(over.status).toBe(202);
    // The oldest waiting request stays; the new one waits too.
    expect((await state()).requests.some((row: any) => row.label === "Wait")).toBe(true);
    // Whatever the forwarding header says, no address is trusted without tailscale whois.
    const view = ((await state()).requests as Array<{ label: string; address: string | null; identity?: string | null; code?: string }>)
      .find((row) => row.label === "Wait");
    expect(view?.address ?? null).toBeNull();
    expect(view?.code).toBe(asked.body.code);
    expect((await entryCall(entryPort, "POST", "/sign-in/leave", { body: {} })).status).toBe(401);

    // Remote control on this computer only.
    expect((await mainJson("GET", "/remote/state")).status).toBe(200);
    expect((await entryCall(entryPort, "GET", "/api/remote/state", { cookie })).status).toBe(403);
    expect((await mainJson("GET", "/remote/settings")).status).toBe(200);
    expect((await mainJson("PUT", "/remote/settings", { way: "nope" })).status).toBe(400);
    expect((await mainJson("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
    expect((await entryCall(entryPort, "PUT", "/api/remote/settings", { cookie, body: { terminal: false } })).status).toBe(403);
    expect((await mainJson("POST", "/remote/start", { accepted: false })).status).toBe(400);
    expect((await state()).install).toBeNull();
    expect((await mainJson("POST", "/remote/install", {})).status).toBe(400);
    expect((await mainJson("POST", "/remote/install", { accepted: false })).status).toBe(400);
    expect((await mainJson("DELETE", "/remote/install")).status).toBe(200);
    expect((await entryCall(entryPort, "POST", "/api/remote/start", { cookie, body: { accepted: true } })).status).toBe(403);
    expect((await mainJson("POST", "/remote/requests/unknown", { admit: true })).status).toBe(404);
    expect((await entryCall(entryPort, "POST", "/api/remote/requests/unknown", { cookie, body: { admit: true } })).status).toBe(403);
    expect((await mainJson("DELETE", `/remote/devices/${cookie.length ? "unknown" : ""}`)).status).toBe(404);
    expect((await entryCall(entryPort, "DELETE", "/api/devices", { cookie })).status).toBe(404);
    expect((await entryCall(entryPort, "DELETE", "/api/remote/devices", { cookie })).status).toBe(403);
    // S2 entry routes: statuses for QR, entry PIN and the owner routes, stranger/limited/full.
    const firstQr = await mainFetch("POST", "/remote/qr");
    expect(firstQr.status).toBe(200);
    const secondQr = await mainFetch("POST", "/remote/qr");
    expect(secondQr.status).toBe(200);
    const firstCode = String(firstQr.body.link).split("#code=")[1];
    const secondCode = String(secondQr.body.link).split("#code=")[1];
    expect((await entryCall(entryPort, "POST", "/sign-in/qr", { body: { code: firstCode } })).status).toBe(401);
    const enteredByQr = await entryCall(entryPort, "POST", "/sign-in/qr", { body: { code: secondCode } });
    expect(enteredByQr.status).toBe(200);
    expect(enteredByQr.headers["set-cookie"]).toBeDefined();
    expect((await mainJson("DELETE", "/remote/qr")).status).toBe(200);
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: "4821" } })).status).toBe(401);
    expect((await mainJson("PUT", "/remote/pin", {})).status).toBe(400);
    expect((await mainJson("PUT", "/remote/pin", { on: "yes" })).status).toBe(400);
    expect((await mainJson("PUT", "/remote/pin", { on: true })).status).toBe(400);
    const pinOn = await mainFetch("PUT", "/remote/pin", { on: true, pin: "4821" });
    expect(pinOn.status, pinOn.text).toBe(200);
    expect(pinOn.body).toEqual({});
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: "4821" } })).status).toBe(200);
    expect((await mainJson("PUT", "/remote/pin", { on: false })).status).toBe(200);

    expect((await entryCall(entryPort, "POST", "/api/remote/qr", { body: {} })).status).toBe(401);
    expect((await entryCall(entryPort, "DELETE", "/api/remote/qr")).status).toBe(401);
    expect((await entryCall(entryPort, "PUT", "/api/remote/pin", { body: { on: false } })).status).toBe(401);
    expect((await entryCall(entryPort, "POST", "/api/remote/qr", { cookie, body: {} })).status).toBe(403);
    expect((await entryCall(entryPort, "DELETE", "/api/remote/qr", { cookie })).status).toBe(403);
    expect((await entryCall(entryPort, "PUT", "/api/remote/pin", { cookie, body: { on: false } })).status).toBe(403);
    expect((await mainJson("PUT", "/remote/settings", { access: "full" })).status).toBe(200);
    try {
      expect((await entryCall(entryPort, "POST", "/api/remote/qr", { cookie, body: {} })).status).toBe(200);
      expect((await entryCall(entryPort, "DELETE", "/api/remote/qr", { cookie })).status).toBe(200);
      expect((await entryCall(entryPort, "PUT", "/api/remote/pin", { cookie, body: { on: false } })).status).toBe(200);
    } finally {
      expect((await mainJson("PUT", "/remote/settings", { access: "limited" })).status).toBe(200);
    }
    process.env.FAKE_WHOIS_ECHO = "1";
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          (await entryCall(entryPort, "POST", "/sign-in/qr", {
            body: { code: "wrong" },
            headers: { "x-forwarded-for": "100.64.90.9" },
          })).status
        ).toBe(401);
      }
      expect(
        (await entryCall(entryPort, "POST", "/sign-in/qr", {
          body: { code: "wrong" },
          headers: { "x-forwarded-for": "100.64.90.9" },
        })).status
      ).toBe(429);
      expect(
        (await entryCall(entryPort, "POST", "/sign-in/pin", {
          body: { pin: "1234567890" },
          headers: { "x-forwarded-for": "100.64.90.9" },
        })).status
      ).toBe(429);
    } finally {
      delete process.env.FAKE_WHOIS_ECHO;
    }
    expect((await mainJson("DELETE", "/remote/devices")).status).toBe(200);
    for (const request of (await state()).requests as Array<{ id: string }>) {
      expect((await mainJson("POST", `/remote/requests/${request.id}`, { admit: false })).status).toBe(200);
    }
    expect((await mainJson("POST", "/remote/stop")).status).toBe(200);
    expect((await mainJson("POST", "/remote/qr")).status).toBe(409);
    // A taken entry port answers 409 and leaves the state failed with no port.
    const settingsBefore = (await mainJson("GET", "/remote/settings")).body;
    const takenPort = await freePort();
    const holder = createTcpServer();
    await new Promise<void>((resolve, reject) => {
      holder.once("error", reject);
      holder.listen(takenPort, "127.0.0.1", () => resolve());
    });
    try {
      expect((await mainJson("PUT", "/remote/settings", { port: takenPort, restore: false })).status).toBe(200);
      const serveBefore = commands().filter((args) => args[0] === "serve" && !args.includes("status")).length;
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(409);
      // The entry was refused before tailscale serve could be started for another program.
      expect(commands().filter((args) => args[0] === "serve" && !args.includes("status")).length).toBe(serveBefore);
      const failed = await state();
      expect(failed.status).toBe("failed");
      expect(failed.port).toBeNull();
    } finally {
      await new Promise<void>((resolve) => holder.close(() => resolve()));
      await mainJson("PUT", "/remote/settings", {
        port: settingsBefore.port ?? 3085,
        restore: true,
      });
    }
    entryPort = 0;
    entryPort = await startDeviceBoot();
  });

  it("C15 the cookie comes once with its flags; the row has its hash; no generated route reaches it", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const id = await askToEnter(entryPort, "Tablet");
    const cookie = await admit(entryPort, id);
    // A second question does not give the cookie again.
    const again = await entryCall(entryPort, "GET", `/sign-in/ask/${id}`);
    expect(again.body).toEqual({ state: "admitted" });
    expect(again.headers["set-cookie"]).toBeUndefined();
    const devices = Service.get<any>("harness-remote-devices");
    const cached = [...(devices.devices as Map<string, { tokenHash: string; id: string }>).values()];
    const row = cached.find((entry) => entry.tokenHash === createHash("sha256").update(cookie, "utf8").digest("hex"));
    expect(row).toBeDefined();
    expect(JSON.stringify(cached)).not.toContain(cookie);
    expect((await mainJson("GET", `/harness-remote-devices/${row!.id}`)).status).toBe(404);
    expect((await mainJson("GET", "/harness-remote-settings/remote")).status).toBe(404);
    // Sensitive models are written only by their services; generated routes are not served.
    for (const path of [
      "/harness-interactions",
      "/harness-permission-selections",
      "/harness-schedules",
      "/harness-schedule-deliveries",
      "/harness-workspaces",
      "/harness-workspace-registry",
    ]) {
      expect([path, (await mainJson("GET", path)).status]).toEqual([path, 404]);
    }
  });


  it("C33 the entry PIN is off at first, takes a chosen 4 to 12 digit PIN, enters, changes and turns off", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const fresh = await state();
    expect(fresh.pin).toBe(false);
    expect(fresh.pinTurnedOff).toBe(false);
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: "1234567890" } })).status).toBe(401);
    expect((await mainJson("PUT", "/remote/pin", {})).status).toBe(400);
    expect((await mainJson("PUT", "/remote/pin", { on: "yes" })).status).toBe(400);

    // A PIN of 3 digits, of 13 or with a letter is refused, and none of them reaches an answer or the state.
    for (const bad of ["123", "1234567890123", "12ab"]) {
      const refused = await mainFetch("PUT", "/remote/pin", { on: true, pin: bad });
      expect(refused.status, bad).toBe(400);
      expect(refused.text).toContain("The entry PIN needs 4 to 12 digits");
      expect(refused.text).not.toContain(bad);
      expect((await state()).pin).toBe(false);
    }

    const firstPin = "4821";
    const turnedOn = await mainFetch("PUT", "/remote/pin", { on: true, pin: firstPin });
    expect(turnedOn.status, turnedOn.text).toBe(200);
    expect(turnedOn.headers["cache-control"]).toContain("no-store");
    expect(turnedOn.body).toEqual({});
    expect(turnedOn.text).not.toContain(firstPin);
    const afterOn = await state();
    expect(afterOn.pin).toBe(true);
    expect(JSON.stringify(afterOn)).not.toContain(firstPin);
    expect(JSON.stringify(await mainJson("GET", "/remote/settings"))).not.toContain(firstPin);

    const entered = await entryCall(entryPort, "POST", "/sign-in/pin", {
      body: { pin: firstPin },
      headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" },
    });
    expect(entered.status, entered.text).toBe(200);
    expect(entered.headers["cache-control"]).toContain("no-store");
    const firstCookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(
      String(entered.headers["set-cookie"] ?? "")
    )?.[1];
    expect(firstCookie).toBeTruthy();
    const afterEntry = await state();
    const phone = (afterEntry.devices as Array<{ label: string; enteredBy: string }>).find(
      (row) => row.label === "iPhone" && row.enteredBy === "pin"
    );
    expect(phone).toBeTruthy();
    const devicesAfterFirst = (afterEntry.devices as unknown[]).length;

    // A phone that is already in gets 200 and spends nothing.
    const again = await entryCall(entryPort, "POST", "/sign-in/pin", {
      cookie: firstCookie as string,
      body: { pin: "0000" },
    });
    expect(again.status).toBe(200);
    expect((await state()).devices.length).toBe(devicesAfterFirst);

    const secondPin = "9137";
    const changed = await mainFetch("PUT", "/remote/pin", { on: true, pin: secondPin });
    expect(changed.status, changed.text).toBe(200);
    expect(changed.body).toEqual({});
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: firstPin } })).status).toBe(401);
    const second = await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: secondPin } });
    expect(second.status, second.text).toBe(200);
    expect((await entryCall(entryPort, "GET", "/api/sessions", { cookie: firstCookie as string })).status).toBe(200);
    expect((await state()).devices.length).toBe(devicesAfterFirst + 1);

    const turnedOff = await mainFetch("PUT", "/remote/pin", { on: false });
    expect(turnedOff.status, turnedOff.text).toBe(200);
    expect(turnedOff.body).toEqual({});
    expect((await state()).pin).toBe(false);
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: secondPin } })).status).toBe(401);
    expect((await state()).devices.length).toBe(devicesAfterFirst + 1);

    // A PIN of before (10-digit hash marker) still enters until it is changed.
    await Service.get<any>("harness-remote-settings").setPinOff(false);
    // A restart forgets the in-memory off flag of the service; the vault and the marker decide.
    (Service.get<any>("harness-remote-codes") as any).pinDisabled = false;
    const secrets = Service.get<any>("harness-secret-store");
    const legacyPin = "1234567890";
    const salt = randomBytes(16);
    const legacyHash = scryptSync(legacyPin, salt, 32);
    const legacyValue = `10:${salt.toString("base64url")}:${legacyHash.toString("base64url")}`;
    try {
      await secrets.store("remote.entry-pin", legacyValue);
    } catch {
      await secrets.store("remote-entry-pin", legacyValue);
    }
    expect((await state()).pin).toBe(true);
    expect(
      (await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: legacyPin } })).status
    ).toBe(200);
    expect((await mainJson("PUT", "/remote/pin", { on: false })).status).toBe(200);

    // An older hash without a marker (8 digits) counts as off.
    await Service.get<any>("harness-remote-settings").setPinOff(false);
    const oldPin = "12345678";
    const oldSalt = randomBytes(16);
    const oldHash = scryptSync(oldPin, oldSalt, 32);
    const oldValue = `${oldSalt.toString("base64url")}:${oldHash.toString("base64url")}`;
    try {
      await secrets.store("remote.entry-pin", oldValue);
    } catch {
      await secrets.store("remote-entry-pin", oldValue);
    }
    expect((await state()).pin).toBe(false);
    expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin: oldPin } })).status).toBe(401);

    // The sign-in page takes 4 to 12 digits and says nothing about the length or the tries left.
    expect((await mainFetch("PUT", "/remote/pin", { on: true, pin: firstPin })).status).toBe(200);
    const page = await entryCall(entryPort, "GET", "/sign-in");
    expect(page.status).toBe(200);
    expect(page.text).toContain('pattern="[0-9]{4,12}"');
    expect(page.text).toContain('minlength="4"');
    expect(page.text).toContain('maxlength="12"');
    expect(page.text).toContain("When away from the computer, the QR code is the better way to enter.");
    expect(page.text).not.toContain("tries left");
    expect(page.text).not.toContain("10 wrong");
    expect((await mainJson("PUT", "/remote/pin", { on: false })).status).toBe(200);
  });

  it("S4 fix a refused PIN that turns itself off tells the open page", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const pin = "4821";
    expect((await mainFetch("PUT", "/remote/pin", { on: true, pin })).status).toBe(200);
    const bus = Service.get<any>("harness-event-bus");
    let told = 0;
    const subscription = bus.observable("remote/changed").subscribe(() => {
      told += 1;
    });
    process.env.FAKE_WHOIS_ECHO = "1";
    try {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        expect(
          (await entryCall(entryPort, "POST", "/sign-in/pin", {
            body: { pin: "0000" },
            headers: { "x-forwarded-for": `100.64.81.${attempt + 1}` },
          })).status
        ).toBe(401);
      }
    } finally {
      delete process.env.FAKE_WHOIS_ECHO;
      subscription.unsubscribe?.();
    }
    expect(told).toBeGreaterThan(0);
    expect((await state()).pin).toBe(false);
    expect((await state()).pinTurnedOff).toBe(true);
    // Put the PIN state back to a clean off for the tests after this one.
    expect((await mainFetch("PUT", "/remote/pin", { on: true, pin })).status).toBe(200);
    expect((await mainJson("PUT", "/remote/pin", { on: false })).status).toBe(200);
  });

  it("C32 entry code and PIN secrets stay out of state, logs and addresses", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const codes = Service.get<any>("harness-remote-codes");
    const seenLogs: unknown[] = [];
    const original = codes.logCtx;
    codes.logCtx = async () => ({
      for: () => ({
        log: {
          info: (_message: string, meta?: unknown) => {
            if (meta !== undefined) seenLogs.push(meta);
          },
          debug: () => undefined,
          warn: () => undefined,
        },
      }),
    });
    try {
      const shown = await mainFetch("POST", "/remote/qr");
      expect(shown.status, shown.text).toBe(200);
      expect(shown.headers["cache-control"]).toContain("no-store");
      expect(shown.body.expiresAt).toBeGreaterThan(Date.now());
      const link = String(shown.body.link);
      expect(link.startsWith(`${ORIGIN}/sign-in#code=`)).toBe(true);
      const code = link.split("#code=")[1] ?? "";
      expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(JSON.stringify(await state())).not.toContain(code);

      const pin = "482137";
      const pinOn = await mainFetch("PUT", "/remote/pin", { on: true, pin });
      expect(pinOn.status, pinOn.text).toBe(200);
      expect(pinOn.headers["cache-control"]).toContain("no-store");
      expect(pinOn.body).toEqual({});
      expect(pinOn.text).not.toContain(pin);
      const current = await state();
      expect(current.pin).toBe(true);
      expect(current.qrExpiresAt).toBe(shown.body.expiresAt);
      expect(JSON.stringify(current)).not.toContain(code);
      expect(JSON.stringify(current)).not.toContain(pin);

      const page = await entryCall(entryPort, "GET", "/sign-in");
      expect(page.status).toBe(200);
      expect(page.text).not.toContain(code);
      expect(page.text).not.toContain(pin);

      const entered = await entryCall(entryPort, "POST", "/sign-in/qr", { body: { code } });
      expect(entered.status, entered.text).toBe(200);
      const cookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(
        String(entered.headers["set-cookie"] ?? "")
      )?.[1];
      expect(cookie).toBeTruthy();
      const after = await state();
      const serialized = JSON.stringify(after);
      expect(serialized).not.toContain(code);
      expect(serialized).not.toContain(pin);
      expect(serialized).not.toContain(cookie as string);
      expect(JSON.stringify(seenLogs)).not.toContain(code);
      expect(JSON.stringify(seenLogs)).not.toContain(pin);
      expect(JSON.stringify(seenLogs)).not.toContain(cookie as string);
      const log = existsSync(fake.log) ? readFileSync(fake.log, "utf8") : "";
      expect(log).not.toContain(code);
      expect(log).not.toContain(pin);
      expect(log).not.toContain(cookie as string);
    } finally {
      codes.logCtx = original;
      await mainJson("DELETE", "/remote/qr");
      await mainJson("PUT", "/remote/pin", { on: false });
    }
  });
  it("C32b the owner QR route asks the entry PIN only while the confirmation PIN is off", async () => {
    if ((await state()).status !== "on") await startDeviceBoot();
    const entryPin = "9753";
    await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
    await mainJson("PUT", "/remote/pin", { on: false });
    await mainFetch("DELETE", "/remote/qr");

    // No PIN on: the request makes the code at once.
    const free = await mainFetch("POST", "/remote/qr");
    expect(free.status, free.text).toBe(200);
    expect(String(free.body.link)).toContain("/sign-in#code=");
    expect((await state()).qrExpiresAt).toBe(free.body.expiresAt);
    expect((await mainFetch("DELETE", "/remote/qr")).status).toBe(200);

    expect((await mainFetch("PUT", "/remote/pin", { on: true, pin: entryPin })).status).toBe(200);
    try {
      // Entry PIN on: the request without it makes no code and says what is missing.
      const missing = await mainFetch("POST", "/remote/qr");
      expect(missing.status, missing.text).toBe(401);
      expect(String(missing.body?.error ?? missing.text)).toMatch(/entry.?pin/i);
      expect((await state()).qrExpiresAt).toBeNull();

      const wrong = await mainFetch("POST", "/remote/qr", {}, { "x-harness-approval-pin": "0000" });
      expect(wrong.status, wrong.text).toBe(401);
      expect(String(wrong.body?.error ?? wrong.text)).toContain("The entry PIN is not valid");
      expect((await state()).qrExpiresAt).toBeNull();

      const right = await mainFetch("POST", "/remote/qr", {}, { "x-harness-approval-pin": entryPin });
      expect(right.status, right.text).toBe(200);
      expect((await state()).qrExpiresAt).toBe(right.body.expiresAt);
      expect((await mainFetch("DELETE", "/remote/qr")).status).toBe(200);

      // Ten wrong tries turn the entry PIN off; then the request needs no PIN.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const refused = await mainFetch("POST", "/remote/qr", {}, { "x-harness-approval-pin": "0000" });
        expect(refused.status, refused.text).toBe(401);
      }
      const turnedOff = await state();
      expect(turnedOff.pin).toBe(false);
      expect(turnedOff.pinTurnedOff).toBe(true);
      const open = await mainFetch("POST", "/remote/qr");
      expect(open.status, open.text).toBe(200);
      expect(String(open.body.link)).toContain("/sign-in#code=");
      await mainFetch("DELETE", "/remote/qr");

      // Both PINs on: only the confirmation PIN is asked; the entry PIN is not.
      expect((await mainFetch("PUT", "/remote/pin", { on: true, pin: entryPin })).status).toBe(200);
      expect((await mainFetch("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN })).status).toBe(200);
      const noConfirmation = await mainFetch("POST", "/remote/qr");
      expect(noConfirmation.status, noConfirmation.text).toBe(401);
      const onlyConfirmation = await mainFetch("POST", "/remote/qr", {}, PIN_HEADER);
      expect(onlyConfirmation.status, onlyConfirmation.text).toBe(200);
      await mainFetch("DELETE", "/remote/qr");
    } finally {
      await mainFetch("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
      await mainFetch("PUT", "/remote/pin", { on: true, pin: entryPin });
      await mainFetch("PUT", "/remote/pin", { on: false });
      await mainFetch("DELETE", "/remote/qr");
    }
  });

  it("C37 cloudflared is asked first: state has version, source and size; nothing asked before yes; cancel and wrong hash leave no file", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: false });
    const installer = Service.get<any>("harness-external-installer");
    const release = cloudflaredRelease();
    expect(release).toBeDefined();
    const before = await state();
    expect(before.download).toMatchObject({
      version: "2026.12.2",
      bytes: release!.bytes,
      state: "absent",
      progress: 0,
    });
    expect(String(before.download.source)).toContain("2026.12.2");
    expect(String(before.download.source)).toContain(release!.file);
    const asked: string[] = [];
    let mode: "endless" | "wrong" = "endless";
    const originalFetch = globalThis.fetch;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation((async (input: any, init?: any) => {
      const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (String(address).includes("cloudflared/releases/download/2026.12.2/")) {
        asked.push(String(address));
        if (mode === "wrong") return new Response("wrong");
        return new Response(
          new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array([1])) })
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch);
    try {
      expect(asked).toEqual([]);
      expect((await state()).download.state).toBe("absent");
      expect(asked).toEqual([]);
      expect((await mainJson("POST", "/remote/cloudflared", {})).status).toBe(400);
      expect((await mainJson("POST", "/remote/cloudflared", { accepted: false })).status).toBe(400);
      expect(asked).toEqual([]);
      const started = await mainJson("POST", "/remote/cloudflared", { accepted: true });
      expect(started.status, started.text).toBe(202);
      await until(async () => (asked.length > 0 ? true : undefined), 3_000);
      const cancelled = await mainFetch("DELETE", "/remote/cloudflared");
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.download).toMatchObject({ state: "absent", code: "cancelled" });
      expect(existsSync(installer.path("cloudflared-2026.12.2"))).toBe(false);

      mode = "wrong";
      const restarted = await mainJson("POST", "/remote/cloudflared", { accepted: true });
      expect(restarted.status, restarted.text).toBe(202);
      const failed = await until(async () => {
        const current = await state();
        return current.download?.state === "failed" ? current.download : undefined;
      }, 5_000, 50);
      expect(failed.code).toBe("integrity");
      expect(existsSync(installer.path("cloudflared-2026.12.2"))).toBe(false);
    } finally {
      spy.mockRestore();
      await mainFetch("DELETE", "/remote/cloudflared");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("C36 named tunnel: acceptance, token only by env, no secret in state/log/error, changed domain closes open and restore reopens", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    const cloudPath = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.PATH = cloudPath;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-named");
    await close();
    await boot({ root });
    try {
      await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: true });
      const saved = await mainFetch("PUT", "/remote/tunnel-token", { token });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toEqual({ saved: true });
      const empty = await mainFetch("PUT", "/remote/tunnel-token", { token: "" });
      expect(empty.status, empty.text).toBe(200);
      expect(empty.body).toEqual({ saved: true });
      const withToken = await state();
      expect(withToken.tokenSaved).toBe(true);
      expect(JSON.stringify(withToken)).not.toContain(token);

      const before = cloudflaredEntries().length;
      expect((await mainJson("POST", "/remote/start", {})).status).toBe(400);
      expect(cloudflaredEntries().length).toBe(before);

      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      const on = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      });
      expect(on.address).toBe("https://box.example.com");
      expect(JSON.stringify(on)).not.toContain(token);
      const entries = cloudflaredEntries();
      expect(entries.length).toBe(before + 1);
      const entry = entries.at(-1)!;
      expect(entry.args).toEqual([
        "tunnel",
        "--config",
        expect.stringContaining("cloudflared"),
        "--no-autoupdate",
        "--protocol",
        "http2",
        "--metrics",
        "127.0.0.1:0",
        "--grace-period",
        "2s",
        "run",
      ]);
      expect(entry.args.join(" ")).not.toContain(token);
      expect(entry.tunnelVars).toEqual(["TUNNEL_TOKEN"]);
      const logText = readFileSync(cloudflaredFake.log, "utf8");
      expect(logText).not.toContain(token);

      // Saving another domain closes remote control at once and puts every device out.
      expect((await mainJson("DELETE", "/remote/devices")).status).toBe(200);
      const devices = Service.get<any>("harness-remote-devices");
      await devices.createDevice("Phone", "cloudflare", "box.example.com", "owner");
      const beforeChange = await state();
      const deviceCount = (beforeChange.devices as unknown[]).length;
      expect(deviceCount).toBe(1);
      expect((beforeChange.devices as Array<{ label: string }>)[0].label).toBe("Phone");
      const changed = await mainJson("PUT", "/remote/settings", { hostname: "other.example.com" });
      expect(changed.status).toBe(200);
      expect(changed.body.open).toBe(false);
      const still = await state();
      expect(still.status).toBe("off");
      expect(still.address).toBeNull();
      expect(still.devices).toEqual([]);
      expect(await devices.views()).toEqual([]);
      await mainJson("POST", "/remote/stop");

      // An error line shows no token and no long text.
      process.env.FAKE_CLOUDFLARED = "exit";
      process.env.FAKE_EXIT_MESSAGE = `ERR rejected __TOKEN__ ${"x".repeat(80)}`;
      try {
        const failedStart = await mainJson("POST", "/remote/start", { accepted: true });
        expect(failedStart.status, failedStart.text).toBe(200);
        const failed = await until(async () => {
          const current = await state();
          return current.status === "failed" ? current : undefined;
        });
        expect(String(failed.reason)).toContain("ERR rejected");
        expect(String(failed.reason)).not.toContain(token);
        expect(String(failed.reason)).not.toContain("x".repeat(40));
      } finally {
        delete process.env.FAKE_EXIT_MESSAGE;
        process.env.FAKE_CLOUDFLARED = "ready";
      }

      // Saved acceptance stays for this way, tunnel and domain: restore opens it again without the route.
      await mainJson("PUT", "/remote/settings", { hostname: "box.example.com" });
      const again = await mainJson("POST", "/remote/start", { accepted: true });
      expect(again.status, again.text).toBe(200);
      await until(async () => ((await state()).status === "on" ? true : undefined));
      const beforeRestart = cloudflaredEntries().length;
      await close();
      await boot({ root, keepPort: true });
      const restored = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      }, 10_000);
      expect(restored.way).toBe("cloudflare");
      expect(restored.tunnel).toBe("named");
      expect(restored.address).toBe("https://box.example.com");
      expect(cloudflaredEntries().length).toBeGreaterThan(beforeRestart);
      await mainJson("POST", "/remote/stop");
    } finally {
      process.env.PATH = basePath;
      delete process.env.FAKE_CLOUDFLARED;
      delete process.env.FAKE_EXIT_MESSAGE;
      await close();
      await boot();
    }
  });

  it("R5 a tunnel token vault that does not answer is its own missing step with Try again", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
    expect(
      (await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: false })).status
    ).toBe(200);
    const secrets = Service.get<any>("harness-secret-store");
    const originalExists = secrets.exists;
    secrets.exists = vi.fn().mockRejectedValue(new Error("vault unavailable"));
    try {
      const current = await state();
      expect(current.missing).toMatchObject({
        code: "vault",
        message: "The Cloudflare tunnel token could not be read from the vault.",
        instruction: "Try again; the vault did not answer.",
      });
    } finally {
      secrets.exists = originalExists;
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("C36 changing way, tunnel or domain closes open and a restart opens nothing", async () => {
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    const root = join(workRoot, "s3-restart");
    await close();
    await boot({ root });
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true })).status).toBe(200);
      entryPort = await startDeviceBoot();
      expect((await state()).status).toBe("on");
      const before = cloudflaredEntries().length;
      const saved = await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com" });
      expect(saved.status).toBe(200);
      expect(saved.body.open).toBe(false);
      await close();
      await boot({ root, keepPort: true });
      const after = await state();
      expect(after.status).toBe("off");
      expect(cloudflaredEntries().length).toBe(before);
    } finally {
      process.env.PATH = basePath;
      await close();
      await boot();
    }
  });

  it("C38 named tunnel fails on a taken entry port and starts no child", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: false });
    expect((await mainFetch("PUT", "/remote/tunnel-token", { token: "test-tunnel-token-not-a-real-secret-0123456789" })).status).toBe(200);
    const takenPort = await freePort();
    const holder = createTcpServer();
    await new Promise<void>((resolve, reject) => {
      holder.once("error", reject);
      holder.listen(takenPort, "127.0.0.1", () => resolve());
    });
    try {
      await mainJson("PUT", "/remote/settings", { port: takenPort });
      const before = cloudflaredEntries().length;
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(409);
      expect(cloudflaredEntries().length).toBe(before);
      const failed = await state();
      expect(failed.status).toBe("failed");
      expect(failed.missing?.code).toBe("port");
      expect(failed.port).toBeNull();
    } finally {
      await new Promise<void>((resolve) => holder.close(() => resolve()));
      delete process.env.FAKE_CLOUDFLARED;
      process.env.PATH = basePath;
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true, port: await freePort() });
    }
  });

  it("C43 the statuses of the S3 surface routes answer as written", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com" });
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
    expect((await mainFetch("PUT", "/remote/tunnel-token", { token: "" })).body).toEqual({ saved: true });
    for (const bad of [{}, [], 42, "bad token", "bad<token>"]) {
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token: bad })).status).toBe(400);
    }
    expect((await mainJson("POST", "/remote/cloudflared", {})).status).toBe(400);

    await mainJson("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
    try {
      expect((await mainJson("PUT", "/remote/tunnel-token", { token })).status).toBe(401);
      expect((await mainJson("POST", "/remote/cloudflared", { accepted: true })).status).toBe(401);
      expect((await mainJson("PUT", "/remote/tunnel-token", { token }, PIN_HEADER)).status).toBe(200);
    } finally {
      await mainJson("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
    }

    // 202 start and 200 cancel of the download, with a fetch of the test only for its address.
    const originalFetch = globalThis.fetch;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation((async (input: any, init?: any) => {
      const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (String(address).includes("cloudflared/releases/download/2026.12.2/")) {
        return new Response(
          new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array([1])) })
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch);
    try {
      expect((await mainJson("POST", "/remote/cloudflared", { accepted: true })).status).toBe(202);
      expect((await mainFetch("DELETE", "/remote/cloudflared")).status).toBe(200);
    } finally {
      spy.mockRestore();
    }

    // 409 when the program is already there.
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    try {
      expect((await mainJson("POST", "/remote/cloudflared", { accepted: true })).status).toBe(409);
    } finally {
      process.env.PATH = basePath;
    }

    // 403 to a limited device on the entry.
    if (entryPort) await mainJson("POST", "/remote/stop");
    await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", port: await freePort() });
    entryPort = await startDeviceBoot();
    await mainJson("PUT", "/remote/settings", { access: "limited" });
    const { cookie } = await addDevice(entryPort, "S3 limited");
    expect((await entryCall(entryPort, "PUT", "/api/remote/tunnel-token", { cookie, body: { token } })).status).toBe(403);
    expect((await entryCall(entryPort, "POST", "/api/remote/cloudflared", { cookie, body: { accepted: true } })).status).toBe(403);
    expect((await entryCall(entryPort, "DELETE", "/api/remote/cloudflared", { cookie })).status).toBe(403);
    expect((await mainJson("DELETE", "/remote/devices")).status).toBe(200);
  });
  it("S3 under Cloudflare the address is unknown, limits use cf-connecting-ip and admitting asks the phone code", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    await close();
    await boot({ root: join(workRoot, "s3-cf-guard") });
    try {
      await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: false });
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token: "test-tunnel-token-not-a-real-secret-0123456789" })).status).toBe(200);
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      const on = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      });
      const port = on.port as number;
      const cfOrigin = "https://box.example.com";
      const cfCall = (method: string, path: string, options: any = {}) =>
        entryCall(port, method, path, { host: "box.example.com", origin: cfOrigin, ...options });
      const asked = await cfCall("POST", "/sign-in/ask", {
        headers: {
          "tailscale-user-login": "alice@example.test",
          "tailscale-user-name": "Alice",
          "x-forwarded-for": "100.64.0.2",
          "cf-connecting-ip": "203.0.113.7",
        },
        body: { label: "CF Phone" },
      });
      expect(asked.status, asked.text).toBe(202);
      const waiting = await state();
      const row = (waiting.requests as any[]).find((entry) => entry.id === asked.body.id);
      expect(row).toBeTruthy();
      expect(row.address).toBeNull();
      expect(row.identity ?? null).toBeNull();
      expect(row.code).toBeUndefined();
      const serialized = JSON.stringify(waiting);
      expect(serialized).not.toContain("203.0.113.7");
      expect(serialized).not.toContain("100.64.0.2");

      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect((await mainJson("POST", `/remote/requests/${asked.body.id}`, { admit: true })).status).toBe(400);
      }
      expect((await state()).requests.some((entry: any) => entry.id === asked.body.id)).toBe(true);
      expect((await mainJson("POST", `/remote/requests/${asked.body.id}`, { admit: true, code: "WRONG1" })).status).toBe(400);
      expect((await state()).requests.some((entry: any) => entry.id === asked.body.id)).toBe(false);
      expect((await cfCall("GET", `/sign-in/ask/${asked.body.id}`)).body.state).toBe("denied");

      const second = await cfCall("POST", "/sign-in/ask", {
        headers: { "cf-connecting-ip": "203.0.113.8" },
        body: { label: "CF Two" },
      });
      expect(second.status, second.text).toBe(202);
      expect((await mainJson("POST", `/remote/requests/${second.body.id}`, { admit: true })).status).toBe(400);
      expect((await state()).requests.some((entry: any) => entry.id === second.body.id)).toBe(true);
      const admitted = await mainJson("POST", `/remote/requests/${second.body.id}`, {
        admit: true,
        code: second.body.code,
      });
      expect(admitted.status, admitted.text).toBe(200);
      const entered = await cfCall("GET", `/sign-in/ask/${second.body.id}`);
      expect(entered.status).toBe(200);
      expect(entered.headers["set-cookie"]).toBeDefined();

      const qr = await mainFetch("POST", "/remote/qr");
      expect(qr.status, qr.text).toBe(200);
      const code = String(qr.body.link).split("#code=")[1];
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          (await cfCall("POST", "/sign-in/qr", {
            headers: { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "100.64.9.9" },
            body: { code: "wrong" },
          })).status
        ).toBe(401);
      }
      expect(
        (await cfCall("POST", "/sign-in/qr", {
          headers: { "cf-connecting-ip": "203.0.113.9" },
          body: { code },
        })).status
      ).toBe(200);
      expect(
        (await cfCall("POST", "/sign-in/qr", {
          headers: { "cf-connecting-ip": "203.0.113.10" },
          body: { code },
        })).status
      ).toBe(401);
      await mainJson("POST", "/remote/stop");
    } finally {
      process.env.PATH = basePath;
      delete process.env.FAKE_CLOUDFLARED;
      await close();
      await boot();
    }
  });

  it("S3 a sign-in body that does not arrive whole in 3 s ends the connection", async () => {
    await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    if (!entryPort) entryPort = await startDeviceBoot();
    const port = entryPort;
    const started = Date.now();
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        resolve();
      };
      const req = httpRequest(
        {
          host: "127.0.0.1",
          port,
          method: "POST",
          path: "/sign-in/ask",
          headers: {
            host: HOST,
            origin: ORIGIN,
            "content-type": "application/json",
            "content-length": "100",
          },
        },
        (res) => {
          res.on("data", () => undefined);
          res.on("end", finish);
        }
      );
      req.on("error", finish);
      req.on("close", finish);
      const guard = setTimeout(() => {
        req.destroy();
        finish();
      }, 12_000);
      req.write("{");
    });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("C40 a temporary address starts without account, forces WebSocket, puts its devices out when it closes and does not reopen", async () => {
    await close();
    const root = join(workRoot, "s4-quick");
    await boot({ root });
    if ((await state()).status === "on") {
      expect((await mainJson("POST", "/remote/stop")).status).toBe(200);
    }
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    delete process.env.FAKE_QUICK_ADDRESS;
    delete process.env.FAKE_QUICK_NO_REGISTERED;
    const takenPort = await freePort();
    const holder = createTcpServer();
    await new Promise<void>((resolve, reject) => {
      holder.once("error", reject);
      holder.listen(takenPort, "127.0.0.1", () => resolve());
    });
    try {
      const savedQuick = await mainJson("PUT", "/remote/settings", {
        way: "cloudflare",
        tunnel: "quick",
        hostname: "",
        port: takenPort,
        restore: true,
        access: "full",
      });
      expect(savedQuick.status, savedQuick.text).toBe(200);
      expect(savedQuick.body).toMatchObject({ way: "cloudflare", tunnel: "quick", access: "full" });
      const diagnostic = await state();
      expect(diagnostic).toMatchObject({ status: "off", way: "cloudflare", tunnel: "quick" });
      const before = cloudflaredEntries().length;
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      expect(started.body, JSON.stringify({ started: started.body, settings: (await mainJson("GET", "/remote/settings")).body })).toMatchObject({ way: "cloudflare", tunnel: "quick" });
      const on = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      });
      const quickHost = "quiet-words.trycloudflare.com";
      expect(on.address).toBe(`https://${quickHost}`);
      expect(on.tunnel).toBe("quick");
      expect(on.port).not.toBe(takenPort);
      expect(on.port).toBeGreaterThan(0);
      const entries = cloudflaredEntries();
      expect(entries.length).toBe(before + 1);
      const entry = entries.at(-1)!;
      expect(entry.args).toContain("--url");
      expect(entry.args).toContain(`http://127.0.0.1:${on.port}`);
      expect(entry.tunnelVars).toEqual([]);
      const port = on.port as number;
      const quickOrigin = `https://${quickHost}`;
      const ask = await entryCall(port, "POST", "/sign-in/ask", {
        host: quickHost,
        origin: quickOrigin,
        headers: { "cf-connecting-ip": "203.0.113.40" },
        body: { label: "Temp phone" },
      });
      expect(ask.status, ask.text).toBe(202);
      const admitted = await mainJson("POST", `/remote/requests/${ask.body.id}`, { admit: true, code: ask.body.code });
      expect(admitted.status, admitted.text).toBe(200);
      const waited = await entryCall(port, "GET", `/sign-in/ask/${ask.body.id}`, { host: quickHost });
      expect(waited.status).toBe(200);
      const cookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(String(waited.headers["set-cookie"] ?? ""))?.[1];
      expect(cookie).toBeTruthy();
      const page = await entryCall(port, "GET", "/home", { host: quickHost, cookie });
      expect(page.status, page.text.slice(0, 120)).toBe(200);
      expect(page.text).toContain("HARNESS_CONNECTION_TYPE");
      expect(page.text).toContain('"websocket"');
      const ws = await new Promise<WebSocketClient>((resolve, reject) => {
        const socket = new WebSocketClient(`ws://127.0.0.1:${port}/api/updates`, {
          headers: { host: quickHost, origin: quickOrigin, cookie: `__Host-harness-device=${cookie}` },
        });
        socket.once("open", () => resolve(socket));
        socket.once("error", reject);
      });
      const messages: unknown[] = [];
      ws.on("message", (data) => {
        try {
          messages.push(JSON.parse(String(data)));
        } catch {
          // ignore
        }
      });
      ws.send(JSON.stringify({ topics: ["Remote.*.all"] }));
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect((await mainJson("PUT", "/remote/settings", { restore: true })).status).toBe(200);
      await until(() => messages.find((row: any) => row?.[0] === "Remote"), 4_000);
      ws.close();
      const pending = await entryCall(port, "POST", "/sign-in/ask", {
        host: quickHost,
        origin: quickOrigin,
        headers: { "cf-connecting-ip": "203.0.113.41" },
        body: { label: "Wait while closing" },
      });
      expect(pending.status).toBe(202);
      await mainJson("POST", "/remote/stop");
      expect((await state()).devices.some((row: any) => row.host === quickHost)).toBe(false);
      expect((await state()).requests.some((row: any) => row.id === pending.body.id)).toBe(false);
      expect(
        (await mainJson("POST", `/remote/requests/${pending.body.id}`, { admit: true, code: pending.body.code })).status
      ).toBe(404);
      const seen = cloudflaredEntries().length;
      await close();
      await boot({ root, keepPort: true });
      expect((await state()).status).toBe("off");
      expect(cloudflaredEntries().length).toBe(seen);
    } finally {
      await new Promise<void>((resolve) => holder.close(() => resolve()));
      delete process.env.FAKE_CLOUDFLARED;
      process.env.PATH = basePath;
      await close();
      await boot();
      entryPort = 0;
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("S2 fix: a right QR code enters while wrong tries wait on a slow whois, asking no lookup", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    process.env.FAKE_WHOIS_ECHO = "1";
    process.env.FAKE_WHOIS_DELAY = "200";
    try {
      const before = commands().filter((args) => args[0] === "whois").length;
      const wrong = Array.from({ length: 5 }, (_, index) =>
        entryCall(entryPort, "POST", "/sign-in/qr", {
          body: { code: "wrong" },
          headers: { "x-forwarded-for": `100.64.20.${index + 1}` },
        })
      );
      await until(
        async () => (commands().filter((args) => args[0] === "whois").length >= before + 5 ? true : undefined),
        3_000,
        20
      );
      for (let index = 0; index < 3; index += 1) {
        const shown = await mainFetch("POST", "/remote/qr");
        expect(shown.status, shown.text).toBe(200);
        const code = String(shown.body.link).split("#code=")[1];
        const entered = await entryCall(entryPort, "POST", "/sign-in/qr", {
          body: { code },
          headers: { "x-forwarded-for": "100.64.20.99" },
        });
        expect(entered.status, entered.text).toBe(200);
        expect(commands().filter((args) => args[0] === "whois").length).toBe(before + 5);
      }
      const answers = await Promise.all(wrong);
      expect(answers.every((answer) => answer.status === 401 || answer.status === 429)).toBe(true);
    } finally {
      delete process.env.FAKE_WHOIS_ECHO;
      delete process.env.FAKE_WHOIS_DELAY;
      await mainJson("DELETE", "/remote/qr");
      await mainJson("DELETE", "/remote/devices");
    }
  });

  it("S2 fix: turning the PIN off reports a vault failure and the PIN stays dead after a restart", async () => {
    process.env.PATH = basePath;
    const root = join(workRoot, "s2-pin-off");
    await close();
    await boot({ root });
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true })).status).toBe(200);
      entryPort = await startDeviceBoot();
      const pin = "4821";
      const turned = await mainFetch("PUT", "/remote/pin", { on: true, pin });
      expect(turned.status, turned.text).toBe(200);
      expect(turned.body).toEqual({});
      const secrets = Service.get<any>("harness-secret-store");
      const originalDelete = secrets.delete;
      secrets.delete = vi.fn().mockRejectedValue(new Error("vault delete failed"));
      try {
        const off = await mainFetch("PUT", "/remote/pin", { on: false });
        expect(off.status).toBeGreaterThanOrEqual(500);
      } finally {
        secrets.delete = originalDelete;
      }
      expect((await state()).pin).toBe(false);
      expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin } })).status).toBe(401);
      expect((await state()).devices.some((row: any) => row.enteredBy === "pin")).toBe(false);
      const port = entryPort;
      await close();
      await boot({ root, keepPort: true });
      const restored = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      }, 8_000);
      entryPort = (restored.port as number) ?? port;
      expect((await state()).pin).toBe(false);
      expect((await entryCall(entryPort, "POST", "/sign-in/pin", { body: { pin } })).status).toBe(401);
    } finally {
      await close();
      await boot();
    }
  });

  it("S3 fix3 a refused 400 start between restore tries does not stop them", async () => {
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-fix3-retry-400");
    await close();
    await boot({ root });
    await mainJson("POST", "/remote/stop");
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: true })).status).toBe(200);
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      await until(async () => ((await state()).status === "on" ? true : undefined));
      const beforeClose = (await mainJson("GET", "/remote/settings")).body;
      expect(beforeClose.open, JSON.stringify(beforeClose)).toBe(true);
      await close();

      process.env.FAKE_CLOUDFLARED = "exit";
      await boot({ root, keepPort: true });
      await until(async () => {
        const current = await state();
        return current.status === "failed" ? current : undefined;
      }, 6_000);
      const refused = await mainJson("POST", "/remote/start", {});
      expect(refused.status).toBe(400);
      process.env.FAKE_CLOUDFLARED = "ready";
      const back = await until(async () => {
        const current = await state();
        return current.status === "on" && current.way === "cloudflare" ? current : undefined;
      }, 8_000);
      expect(back.address).toBe("https://box.example.com");
      await mainJson("POST", "/remote/stop");
    } finally {
      delete process.env.FAKE_CLOUDFLARED;
      delete process.env.FAKE_EXIT_MESSAGE;
      process.env.PATH = basePath;
      await close();
      await boot();
      await mainJson("POST", "/remote/stop");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("S3 fix3 a tunnel that connects and dies grows its pause and only resets after it stays up for minutes", async () => {
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-fix3-retry-grow");
    await close();
    await boot({ root });
    await mainJson("POST", "/remote/stop");
    let timerSpy: ReturnType<typeof vi.spyOn> | undefined;
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: true })).status).toBe(200);
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      await until(async () => ((await state()).status === "on" ? true : undefined));
      await close();

      process.env.FAKE_CLOUDFLARED = "exit-after-ready";
      delete process.env.FAKE_EXIT_MESSAGE;
      const before = cloudflaredEntries().length;
      timerSpy = vi.spyOn(globalThis, "setTimeout");
      const calls = timerSpy.mock.calls;
      await boot({ root, keepPort: true });
      const fresh = await until(async () => {
        const entries = cloudflaredEntries().slice(before);
        return entries.length >= 4 ? entries : undefined;
      }, 15_000, 100);
      const times = fresh.slice(0, 4).map((entry) => (entry as any).at as number);
      const gaps = [times[1] - times[0], times[2] - times[1], times[3] - times[2]];
      expect(gaps[0]).toBeGreaterThanOrEqual(RESTORE_RETRY_BASE_MS - 200);
      expect(gaps[1]).toBeGreaterThan(gaps[0] * 1.4);
      expect(gaps[2]).toBeGreaterThan(gaps[1] * 1.4);
      expect(RESTORE_STABLE_MS).toBeGreaterThanOrEqual(120_000);
      expect(calls.some((call) => call[1] === RESTORE_STABLE_MS)).toBe(true);
    } finally {
      timerSpy?.mockRestore();
      delete process.env.FAKE_CLOUDFLARED;
      delete process.env.FAKE_EXIT_MESSAGE;
      process.env.PATH = basePath;
      await close();
      await boot();
      await mainJson("POST", "/remote/stop");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("S3 fix3 with a temporary address stored, a server start still ends the child an earlier server left", async () => {
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-fix3-quick-sweep");
    await close();
    await boot({ root });
    await mainJson("POST", "/remote/stop");
    let orphan: ReturnType<typeof spawn> | undefined;
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "quick", hostname: "", restore: true })).status).toBe(200);
      await close();
      orphan = spawn(cloudflaredFake.binary, ["tunnel", "--config", join(workRoot, "orphan-config.yml"), "run"], {
        stdio: "ignore",
        env: {
          ...process.env,
          FAKE_CLOUDFLARED: "silent",
          FAKE_LOG: cloudflaredFake.log,
          HARNESS_REMOTE_CHILD_OWNER: "old-owner|999999|1",
        },
      });
      await until(() => (alive(orphan!.pid as number) ? true : undefined), 2_000);
      await until(() => (cloudflaredEntries().some((entry) => entry.pid === orphan!.pid) ? true : undefined), 2_000);
      const before = cloudflaredEntries().length;
      await boot({ root, keepPort: true });
      await until(() => (!alive(orphan!.pid as number) ? true : undefined), 6_000);
      expect(alive(orphan.pid as number)).toBe(false);
      expect(cloudflaredEntries().length).toBe(before);
      expect((await state()).status).toBe("off");
    } finally {
      try {
        if (orphan?.pid && alive(orphan.pid)) orphan.kill("SIGKILL");
      } catch {
        // already gone
      }
      delete process.env.FAKE_CLOUDFLARED;
      process.env.PATH = basePath;
      await close();
      await boot();
      await mainJson("POST", "/remote/stop");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("S3 fix3 a request to /api with no device and an unfinished body closes in a few seconds", async () => {
    if (!entryPort) entryPort = await startDeviceBoot();
    const port = entryPort;
    const started = Date.now();
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        resolve();
      };
      const socket = connect(port, "127.0.0.1", () => {
        socket.write(
          `POST /api/sessions HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: ${ORIGIN}\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{`
        );
      });
      socket.on("data", () => undefined);
      socket.on("end", finish);
      socket.on("close", finish);
      socket.on("error", finish);
      const guard = setTimeout(() => {
        socket.destroy();
        finish();
      }, 12_000);
      guard.unref?.();
    });
    expect(Date.now() - started).toBeLessThan(5_500);
  });

  it("C48 75 address groups asking all the time; the owner from a clean address enters Ask at the first try and is admitted by the code", async () => {
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-fix4-crowd");
    await close();
    await boot({ root });
    await mainJson("POST", "/remote/stop");
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: false, access: "full" })).status).toBe(200);
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      const on = await until(async () => {
        const current = await state();
        return current.status === "on" ? current : undefined;
      });
      const port = on.port as number;
      const cfOrigin = "https://box.example.com";
      const cfAsk = (label: string, address: string) =>
        entryCall(port, "POST", "/sign-in/ask", {
          host: "box.example.com",
          origin: cfOrigin,
          headers: { "cf-connecting-ip": address },
          body: { label },
        });
      const grouped = await Promise.all(
        Array.from({ length: 75 }, (_, group) =>
          Promise.all([cfAsk(`Crowd A ${group}`, `203.0.113.${group + 1}`), cfAsk(`Crowd B ${group}`, `203.0.113.${group + 1}`)])
        )
      );
      const groupAnswers = grouped.flat();

      const owner = await cfAsk("Owner phone", "198.51.100.7");
      expect(owner.status, owner.text).toBe(202);
      expect(groupAnswers.every((answer) => answer.status === 202), JSON.stringify(groupAnswers.map((a) => a.status))).toBe(true);
      const waiting = await state();
      expect(waiting.waitingCount).toBe(151);
      expect(waiting.waitingCount).toBeLessThan(MAX_WAITING_REQUESTS);
      expect(waiting.requestsFull).toBe(false);
      const admitted = await mainJson("POST", `/remote/requests/${owner.body.id}`, {
        admit: true,
        code: owner.body.code,
      });
      expect(admitted.status, admitted.text).toBe(200);
      const answer = await entryCall(port, "GET", `/sign-in/ask/${owner.body.id}`, { host: "box.example.com" });
      expect(answer.status).toBe(200);
      expect(answer.body).toEqual({ state: "admitted" });
      expect(answer.headers["set-cookie"]).toBeDefined();
      await mainJson("POST", "/remote/stop");
    } finally {
      delete process.env.FAKE_CLOUDFLARED;
      process.env.PATH = basePath;
      await close();
      await boot();
      await mainJson("POST", "/remote/stop");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("C48b a person start while a restored address is on does not stop its retry after it dies", async () => {
    const token = "test-tunnel-token-not-a-real-secret-0123456789";
    process.env.PATH = `${cloudflaredFake.dir}${delimiter}${basePath}`;
    process.env.FAKE_CLOUDFLARED = "ready";
    const root = join(workRoot, "s3-fix4-person-started");
    await close();
    await boot({ root });
    await mainJson("POST", "/remote/stop");
    try {
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "named", hostname: "box.example.com", restore: true })).status).toBe(200);
      expect((await mainFetch("PUT", "/remote/tunnel-token", { token })).status).toBe(200);
      const started = await mainJson("POST", "/remote/start", { accepted: true });
      expect(started.status, started.text).toBe(200);
      await until(async () => ((await state()).status === "on" ? true : undefined));
      await close();
      await boot({ root, keepPort: true });
      await until(async () => ((await state()).status === "on" ? true : undefined), 8_000);
      const before = cloudflaredEntries();
      const pid = before.at(-1)?.pid as number;
      expect(pid).toBeTruthy();
      const again = await mainJson("POST", "/remote/start", { accepted: true });
      expect(again.status, again.text).toBe(200);
      expect(again.body.status).toBe("on");
      process.kill(pid, "SIGKILL");
      await until(async () => {
        const entries = cloudflaredEntries();
        return entries.length > before.length && (await state()).status === "on" ? true : undefined;
      }, 8_000);
      expect(cloudflaredEntries().length).toBeGreaterThan(before.length);
      await mainJson("POST", "/remote/stop");
    } finally {
      delete process.env.FAKE_CLOUDFLARED;
      process.env.PATH = basePath;
      await close();
      await boot();
      await mainJson("POST", "/remote/stop");
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("M5 installs through RemoteService with the fake launcher: steps, refusal, failures, next look, two at once and cancel", async () => {
    const root = join(workRoot, "m5-install");
    const pkexecDir = join(root, "bin");
    mkdirSync(pkexecDir, { recursive: true });
    writeFileSync(join(pkexecDir, "pkexec"), "#!/bin/sh\nexit 0\n", "utf8");
    chmodSync(join(pkexecDir, "pkexec"), 0o755);
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    const installer = Service.get<any>("harness-external-installer");
    const remoteService = Service.get<any>("harness-remote-service");
    let authorized = false;
    const calls: Array<{ args: readonly string[]; child: any }> = [];
    const spawn = (_command: string, args: readonly string[], _options: object): any => {
      const child = Object.assign(new EventEmitter(), {
        kill: (): boolean => {
          if (authorized) {
            queueMicrotask(() => child.emit("error", Object.assign(new Error("EPERM"), { code: "EPERM" })));
            return false;
          }
          queueMicrotask(() => child.emit("close", null));
          return true;
        },
      });
      calls.push({ args, child });
      return child;
    };
    const ubuntu = "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n";
    installer.configure({
      spawn,
      platform: "linux",
      osRelease: async () => ubuntu,
      user: "ana",
      authorized: () => authorized,
    });
    remoteService.configure({
      path: pkexecDir,
      platform: "linux",
      osRelease: async () => ubuntu,
      user: "ana",
      childEnvironment: (overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) }),
    });
    remoteService.attachInstaller(installer);
    process.env.FAKE_STATUS = JSON.stringify({ BackendState: "NeedsLogin", Self: { DNSName: `${HOST}.` } });
    process.env.FAKE_UP_URL = "https://login.tailscale.com/a/m5-login";
    const put = await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true, access: "limited" });
    expect(put.status, put.text).toBe(200);
    try {
      // The missing alert offers Install; the first start inspects and finds no program.
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(200);
      let current = await state();
      expect(current.status).toBe("missing");
      expect(current.missing).toMatchObject({ code: "command", install: "tailscale" });
      expect((await mainJson("POST", "/remote/install", {})).status).toBe(400);

      // Start: authorizing, one real constant script through pkexec, nothing of the request inside.
      const started = await mainJson("POST", "/remote/install", { accepted: true });
      expect(started.status, started.text).toBe(202);
      expect(started.body.install).toMatchObject({ kind: "tailscale", state: "authorizing" });
      await until(async () => (calls.length === 1 ? true : undefined));
      expect(calls[0].args.slice(0, 3)[0]).toBe("/bin/sh");
      expect(calls[0].args.slice(0, 3)[1]).toBe("-c");
      const script = String(calls[0].args[2]);
      expect(script).toContain("/usr/bin/apt-get install -y tailscale");
      expect(script).not.toMatch(/request/);

      // Refusal: declined, and the next attempt runs again.
      calls[0].child.emit("close", 126);
      await until(async () => ((await state()).install?.state === "failed" ? true : undefined));
      expect((await state()).install).toMatchObject({ state: "failed", code: "declined" });

      // Two at once: a second accepted start while one waits returns the same job and spawns nothing.
      const again = await mainJson("POST", "/remote/install", { accepted: true });
      expect(again.status, again.text).toBe(202);
      await until(async () => (calls.length === 2 ? true : undefined));
      const both = await mainJson("POST", "/remote/install", { accepted: true });
      expect(both.status).toBe(202);
      expect(calls.length).toBe(2);
      // End and next look: once the program exists, the state shows the sign-in step by itself.
      copyFileSync(fake.binary, join(pkexecDir, "tailscale"));
      chmodSync(join(pkexecDir, "tailscale"), 0o755);
      calls[1].child.emit("close", 0);
      await until(async () => {
        const row = await state();
        return row.install?.state === "ready" && row.missing?.code === "login" ? row : undefined;
      }, 4_000);
      current = await state();
      expect(current.install).toMatchObject({ state: "ready", kind: "tailscale" });
      expect(current.missing).toMatchObject({ code: "login" });

      // M2 through the route: the click starts the login, reads the link and follows the state.
      const login = await mainFetch("POST", "/remote/login", {});
      expect(login.status, login.text).toBe(200);
      expect(login.body).toEqual({ link: "https://login.tailscale.com/a/m5-login" });
      process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
      await until(async () => {
        const row = await state();
        return row.missing === null ? row : undefined;
      }, 4_000);

      // Failure of each step names its own code.
      rmSync(join(pkexecDir, "tailscale"));
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(200);
      const steps: Array<[number, string]> = [
        [10, "no-curl"],
        [11, "temp-folder"],
        [12, "download-key"],
        [13, "download-list"],
        [14, "install-key"],
        [15, "install-list"],
        [16, "apt-update"],
        [17, "package-install"],
        [18, "service-enable"],
        [19, "operator-set"],
      ];
      for (const [exit, code] of steps) {
        const before = calls.length;
        const asked = await mainJson("POST", "/remote/install", { accepted: true });
        expect(asked.status, asked.text).toBe(202);
        await until(async () => (calls.length === before + 1 ? true : undefined));
        if (code === "operator-set") {
          // A failure looks again too: with the program present the next step shows by itself.
          copyFileSync(fake.binary, join(pkexecDir, "tailscale"));
          chmodSync(join(pkexecDir, "tailscale"), 0o755);
          process.env.FAKE_STATUS = JSON.stringify({ BackendState: "NeedsLogin" });
        }
        calls.at(-1)!.child.emit("close", exit);
        await until(async () => {
          const row = await state();
          return row.install?.state === "failed" && row.install?.code === code ? row : undefined;
        }, 4_000);
        const failed = (await state()).install;
        if (code === "no-curl") {
          expect(failed.manualCommand).toBe("sudo apt-get install -y curl");
        }
        if (code === "operator-set") {
          await until(async () => {
            const row = await state();
            return row.missing?.code === "login" ? row : undefined;
          }, 4_000);
        }
      }
      // Changing the way drops the failure of the old one.
      expect((await mainJson("PUT", "/remote/settings", { way: "cloudflare", tunnel: "quick" })).status).toBe(200);
      expect((await state()).install).toBeNull();
      expect((await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "" })).status).toBe(200);
      rmSync(join(pkexecDir, "tailscale"));
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(200);
      expect((await state()).missing).toMatchObject({ code: "command", install: "tailscale" });

      // Cancel before the authorization stops the waiting dialog at once.
      const beforeCancel = calls.length;
      expect((await mainJson("POST", "/remote/install", { accepted: true })).status).toBe(202);
      await until(async () => (calls.length === beforeCancel + 1 ? true : undefined));
      const cancelled = await mainJson("DELETE", "/remote/install");
      expect(cancelled.status).toBe(200);
      await until(async () => ((await state()).install === null ? true : undefined));
      expect((await state()).missing).toMatchObject({ code: "command", install: "tailscale" });

      // After the authorization the root command cannot be stopped; the job keeps its place until close.
      expect((await mainJson("POST", "/remote/install", { accepted: true })).status).toBe(202);
      await until(async () => (calls.length === beforeCancel + 2 ? true : undefined));
      authorized = true;
      await until(async () => ((await state()).install?.state === "installing" ? true : undefined), 4_000);
      let cancelDone = false;
      const pendingCancel = mainJson("DELETE", "/remote/install").then((answer) => {
        cancelDone = true;
        return answer;
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(cancelDone).toBe(false);
      // While the root process lives, the job keeps its place: a second plan is refused and a
      // second request for the same one launches nothing.
      const attempts = calls.length;
      const same = await mainJson("POST", "/remote/install", { accepted: true });
      expect(same.status).toBe(202);
      expect(same.body.install?.state).toBe("installing");
      expect(calls.length).toBe(attempts);
      expect(() => installer.start("remote-cloudflared-pacman")).toThrow(expect.objectContaining({ code: 409 }));
      expect((await state()).install?.state).toBe("installing");
      calls.at(-1)!.child.emit("close", 0);
      const finished = await pendingCancel;
      expect(finished.status).toBe(200);
      expect(finished.body.install).toMatchObject({ state: "ready", kind: "tailscale" });
    } finally {
      authorized = false;
      process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
      delete process.env.FAKE_UP_URL;
      process.env.PATH = basePath;
      await close();
      await boot();
      entryPort = 0;
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });

  it("R1 a refused tailscale up becomes the Give permission step", async () => {
    if ((await state()).status === "on") await mainJson("POST", "/remote/stop");
    const root = join(workRoot, "r1-refused");
    const bin = join(root, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "pkexec"), "#!/bin/sh\nexit 0\n", "utf8");
    chmodSync(join(bin, "pkexec"), 0o755);
    copyFileSync(fake.binary, join(bin, "tailscale"));
    chmodSync(join(bin, "tailscale"), 0o755);
    const remoteService = Service.get<any>("harness-remote-service");
    remoteService.configure({
      path: bin,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n",
      user: "ana",
      childEnvironment: (overrides?: NodeJS.ProcessEnv) => ({ ...process.env, ...(overrides ?? {}) }),
    });
    process.env.FAKE_STATUS = JSON.stringify({ BackendState: "NeedsLogin", Self: { DNSName: `${HOST}.` } });
    process.env.FAKE_OPERATOR = "missing";
    try {
      expect(
        (await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: false })).status
      ).toBe(200);
      expect((await mainJson("POST", "/remote/start", { accepted: true })).status).toBe(200);
      await until(async () => {
        const row = await state();
        return row.missing?.code === "login" && row.missing?.command === "sudo tailscale up" ? row : undefined;
      }, 4_000);
      const refused = await mainJson("POST", "/remote/login", {});
      expect(refused.status, refused.text).toBe(200);
      expect(refused.body).toEqual({ refused: true });
      const after = await until(async () => {
        const row = await state();
        return row.missing?.code === "permission" ? row : undefined;
      }, 4_000);
      expect(after.missing).toMatchObject({
        code: "permission",
        command: "sudo tailscale set --operator=$USER",
        install: "tailscale",
      });
    } finally {
      delete process.env.FAKE_OPERATOR;
      process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
      process.env.PATH = basePath;
      await close();
      await boot();
      entryPort = 0;
      await mainJson("PUT", "/remote/settings", { way: "tailscale", tunnel: "quick", hostname: "", restore: true });
    }
  });
});

async function freePort(): Promise<number> {
  const probe = createTcpServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function rawUpgrade(
  port: number,
  path: string,
  headers: Record<string, string>,
  cookie?: string
): Promise<{ text: string; socket: Socket }> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(
        [
          `GET ${path} HTTP/1.1`,
          `Host: ${HOST}`,
          "Connection: Upgrade",
          "Upgrade: websocket",
          "Sec-WebSocket-Version: 13",
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
          `Origin: ${ORIGIN}`,
          ...(cookie ? [`Cookie: __Host-harness-device=${cookie}`] : []),
          ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
          "",
          "",
        ].join("\r\n")
      );
    });
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString("utf8");
      resolve({ text, socket });
    });
    socket.on("close", () => resolve({ text, socket }));
    socket.on("error", () => resolve({ text, socket }));
  });
}

async function runGuardsWithoutToken(): Promise<void> {
  const port = await startDeviceBoot();
  const { cookie } = await addDevice(port, "Guard phone");
  const sessions = await entryCall(port, "GET", "/api/sessions", { cookie });
  expect(sessions.status).toBe(200);
  const created = await entryCall(port, "POST", "/api/sessions", { cookie, body: {} });
  expect(created.status).toBeLessThan(300);
  const sessionId = created.body.sessionId ?? created.body.id;
  const one = await entryCall(port, "GET", `/api/sessions/${sessionId}`, { cookie });
  expect(one.status).toBe(200);
  const plugin = await entryCall(port, "GET", "/api/general-settings", { cookie });
  expect(plugin.status).toBe(200);
  const stream = await openStream(port, `/api/events/stream?sessionId=${sessionId}`, cookie);
  expect(stream.status).toBe(200);
  const updates = await openSocket(port, "/api/updates", cookie);
  updates.ws.send(JSON.stringify({ topics: [] }));
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(updates.ws.readyState).toBe(WebSocketClient.OPEN);
  updates.ws.close();
  await mainJson("POST", "/remote/stop");
}
