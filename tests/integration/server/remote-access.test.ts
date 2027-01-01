/**
 * @module harness/tests/integration/server/remote-access.test
 * @summary The owner's remote access choice: full (default) and limited, the whole route table
 * against the computer, a change of the choice while a device is connected, and a device that commits.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import { gitCommand } from "./git-server-support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { makeFakeTailscale, stopFakeChildren } from "../../unit/plugins/remote/fake-tailscale";
import { RemoteSettings } from "../../../plugins/remote/src/shared/models/RemoteSettings";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 });

const HOST = "box.tail1234.ts.net";
const ORIGIN = `https://${HOST}`;
const PIN = "4821";
const PIN_HEADER = { "x-harness-approval-pin": PIN };
const workRoot = mkdtempSync(join(tmpdir(), "harness-remote-access-"));
const fake = makeFakeTailscale(join(workRoot, "fake"));
const liveServers = new Set<Awaited<ReturnType<typeof bootHarness>>>();
const originalPath = process.env.PATH ?? "";
const originalHome = process.env.HARNESS__HOME;
const originalToken = process.env.HARNESS__AUTH__TOKEN;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.PATH = `${fake.dir}${delimiter}${originalPath}`;
process.env.FAKE_LOG = fake.log;
process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
process.env.FAKE_SERVE_STATUS = "{}";
process.env.FAKE_SERVE = "ready";
delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;
delete process.env.HARNESS__REMOTE__CLIENT_ROOT;

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  body: any;
}

function pluginNames(): string[] {
  const root = join(process.cwd(), "plugins");
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      try {
        const pkg = JSON.parse(readFileSync(join(root, entry.name, "package.json"), "utf8"));
        return { name: pkg.name as string, reference: pkg.decaf?.plugin?.reference === true };
      } catch {
        return undefined;
      }
    })
    .filter((entry): entry is { name: string; reference: boolean } => !!entry?.name && !entry.reference)
    .map((entry) => entry.name)
    .sort();
}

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

function entryCall(
  port: number,
  method: string,
  path: string,
  options: { cookie?: string; headers?: Record<string, string>; body?: unknown } = {}
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const body =
      options.body === undefined
        ? undefined
        : typeof options.body === "string"
          ? options.body
          : JSON.stringify(options.body);
    const headers: Record<string, string> = {
      host: HOST,
      connection: "close",
      ...(method !== "GET" && method !== "HEAD" ? { origin: ORIGIN } : {}),
      ...(options.cookie ? { cookie: `__Host-harness-device=${options.cookie}` } : {}),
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

function probe(
  target: { port: number; base?: string },
  method: string,
  path: string,
  options: { cookie?: string; body?: unknown; viaEntry?: boolean } = {}
): Promise<number> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (status: number) => {
      if (settled) return;
      settled = true;
      resolve(status);
    };
    const body =
      options.body === undefined
        ? undefined
        : typeof options.body === "string"
          ? options.body
          : JSON.stringify(options.body);
    const headers: Record<string, string> = options.viaEntry
      ? {
          host: HOST,
          connection: "close",
          // What the proxy in front of the entry adds to every request.
          "x-forwarded-for": "100.64.50.5",
          "x-forwarded-host": HOST,
          "x-forwarded-proto": "https",
          ...(method !== "GET" && method !== "HEAD" ? { origin: ORIGIN } : {}),
          ...(options.cookie ? { cookie: `__Host-harness-device=${options.cookie}` } : {}),
        }
      : {};
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      headers["content-length"] = String(Buffer.byteLength(body));
    }
    const parsed = target.base ? new URL(target.base) : undefined;
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port: options.viaEntry ? target.port : Number(parsed?.port),
        method,
        path,
        headers,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        req.destroy();
        finish(status);
      }
    );
    req.setTimeout(8_000, () => {
      req.destroy();
      finish(0);
    });
    req.on("error", () => finish(0));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function until<T>(check: () => Promise<T | undefined> | T | undefined, timeoutMs = 12_000, stepMs = 25): Promise<T> {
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

interface Booted {
  server: Awaited<ReturnType<typeof bootHarness>>;
  base: string;
  entryPort: number;
  main(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Answer>;
  addDevice(port: number, label?: string, address?: string): Promise<{ cookie: string; id: string }>;
  close(): Promise<void>;
}

async function bootAll(): Promise<Booted> {
  const enabled = [...new Set([...pluginNames(), "@decaf-ts/harness-remote"])];
  const server = await bootHarness({
    persistence: {
      adapter: "fs",
      alias: `remote-access-${Math.random().toString(16).slice(2)}`,
      root: join(workRoot, `data-${Date.now()}-${Math.random()}`),
    } as any,
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    enabledPlugins: enabled,
  });
  liveServers.add(server);
  const base = serverUrl(server);
  const main = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
    const res = await request(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(process.env.HARNESS__AUTH__TOKEN
          ? { authorization: `Bearer ${process.env.HARNESS__AUTH__TOKEN}` }
          : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, headers: {}, text: res.text, body: res.body };
  };
  const port = await freePort();
  expect((await main("PUT", "/remote/settings", { port })).status).toBe(200);
  const started = await main("POST", "/remote/start", { accepted: true });
  expect(started.status, started.text).toBe(200);
  let entryPort = 0;
  for (let attempt = 0; attempt < 300 && !entryPort; attempt += 1) {
    const state = await main("GET", "/remote/state");
    if (state.body?.status === "on") entryPort = state.body.port;
    else await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(entryPort).toBeGreaterThan(0);
  const addDevice = async (where: number, label = "Access phone", address = "100.64.50.5") => {
    const asked = await entryCall(where, "POST", "/sign-in/ask", {
      headers: { "x-forwarded-for": address },
      body: { label },
    });
    expect(asked.status).toBe(202);
    expect((await main("POST", `/remote/requests/${asked.body.id}`, { admit: true })).status).toBe(200);
    const answer = await new Promise<Answer>((resolve, reject) => {
      const req = httpRequest(
        { host: "127.0.0.1", port: where, path: `/sign-in/ask/${asked.body.id}`, headers: { host: HOST } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              text: chunks.toString(),
              body: undefined,
            })
          );
        }
      );
      req.on("error", reject);
      req.end();
    });
    const cookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(String(answer.headers["set-cookie"] ?? ""))?.[1];
    expect(cookie).toBeTruthy();
    const devices = ((await main("GET", "/remote/state")).body.devices ?? []) as Array<{ id: string; label: string }>;
    return { cookie: cookie as string, id: devices.find((row) => row.label === label)?.id ?? "" };
  };
  return {
    server,
    base,
    entryPort,
    main,
    addDevice,
    close: async () => {
      liveServers.delete(server);
      await server.close();
      resetHarnessProcessState();
    },
  };
}

/** The headers of an answer of the entry as they arrive; a stream is dropped at once. */
function entryHeaders(port: number, path: string, cookie: string): Promise<Answer["headers"]> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        headers: { host: HOST, cookie: `__Host-harness-device=${cookie}`, "accept-encoding": "gzip" },
      },
      (res) => {
        resolve(res.headers);
        res.destroy();
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function openUpdates(port: number, cookie: string): {
  ws: WebSocketClient;
  messages: any[];
  send(topics: string[]): void;
  close(): void;
} {
  const messages: any[] = [];
  const ws = new WebSocketClient(`ws://127.0.0.1:${port}/api/updates`, {
    headers: { host: HOST, origin: ORIGIN, cookie: `__Host-harness-device=${cookie}` },
  });
  ws.on("message", (data) => {
    try {
      messages.push(JSON.parse(String(data)));
    } catch {
      messages.push(String(data));
    }
  });
  const send = (topics: string[]): void => {
    if (ws.readyState === WebSocketClient.OPEN) ws.send(JSON.stringify({ topics }));
  };
  return { ws, messages, send, close: () => ws.close() };
}

async function closeLiveServers(): Promise<void> {
  for (const server of [...liveServers]) {
    liveServers.delete(server);
    await server.close().catch(() => undefined);
  }
  resetHarnessProcessState();
  stopFakeChildren(fake.log);
}

afterEach(closeLiveServers);

afterAll(async () => {
  await closeLiveServers();
  process.env.PATH = originalPath;
  if (originalHome === undefined) delete process.env.HARNESS__HOME;
  else process.env.HARNESS__HOME = originalHome;
  if (originalToken === undefined) delete process.env.HARNESS__AUTH__TOKEN;
  else process.env.HARNESS__AUTH__TOKEN = originalToken;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await removeDir(workRoot);
      return;
    } catch (error: unknown) {
      if (attempt === 39) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
});

describe("remote access setting", () => {
  it("defaults to full and a row stored before the field reads as full", () => {
    expect(new RemoteSettings({ way: "tailscale" } as any).access).toBe("full");
    expect(
      new RemoteSettings({
        id: "remote",
        way: "tailscale",
        tunnel: "quick",
        hostname: "",
        port: 3085,
        restore: true,
        open: false,
        terminal: false,
      } as any).access
    ).toBe("full");
    expect(new RemoteSettings({ way: "tailscale", access: "limited" } as any).access).toBe("limited");
  });

  it("C60 full: every route answers as the computer and a stranger gets 401 on all of them", async () => {
    const booted = await bootAll();
    try {
      let { cookie } = await booted.addDevice(booted.entryPort);
      const routes = booted.server.routes();
      expect(routes.length).toBeGreaterThan(150);
      let nextDevice = 1;
      const ensureRemoteOn = async (): Promise<void> => {
        const state = await booted.main("GET", "/remote/state");
        if (state.body?.status === "on" && state.body.port === booted.entryPort) return;
        const started = await booted.main("POST", "/remote/start", { accepted: true });
        expect(started.status, started.text).toBe(200);
        for (let attempt = 0; attempt < 300; attempt += 1) {
          const now = await booted.main("GET", "/remote/state");
          if (now.body?.status === "on" && now.body.port === booted.entryPort) return;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error("remote control did not come back on");
      };
      const admitAgain = async (): Promise<string> => {
        const label = `Access phone ${nextDevice++}`;
        const asked = await entryCall(booted.entryPort, "POST", "/sign-in/ask", {
          headers: { "x-forwarded-for": `100.64.50.${10 + nextDevice}` },
          body: { label },
        });
        expect(asked.status).toBe(202);
        expect((await booted.main("POST", `/remote/requests/${asked.body.id}`, { admit: true })).status).toBe(200);
        const answer = await new Promise<Answer>((resolve, reject) => {
          const req = httpRequest(
            { host: "127.0.0.1", port: booted.entryPort, path: `/sign-in/ask/${asked.body.id}`, headers: { host: HOST } },
            (res) => {
              const chunks: Buffer[] = [];
              res.on("data", (chunk) => chunks.push(chunk));
              res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: chunks.toString(), body: undefined }));
            }
          );
          req.on("error", reject);
          req.end();
        });
        const renewed = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(String(answer.headers["set-cookie"] ?? ""))?.[1];
        expect(renewed).toBeTruthy();
        return renewed as string;
      };
      // A stranger without a device cookie gets 401 on every route of the server.
      for (const route of routes) {
        const path = route.path
          .replace(/:[A-Za-z0-9_]+(\*)?/g, "x")
          .replace(/\*.*$/, "x");
        const status = await probe(
          { port: booted.entryPort },
          route.method,
          `/api${path === "/" ? "/" : path}`,
          {
            viaEntry: true,
            ...(route.method === "GET" || route.method === "HEAD" ? {} : { body: {} }),
          }
        );
        expect([route.method, route.path, status], `${route.method} ${route.path}`).toEqual([
          route.method,
          route.path,
          401,
        ]);
      }
      // With full access the device gets the same status the computer gets.
      for (const route of routes) {
        const path = route.path
          .replace(/:[A-Za-z0-9_]+(\*)?/g, "x")
          .replace(/\*.*$/, "x");
        const target = `/api${path === "/" ? "/" : path}`;
        const body = route.method === "GET" || route.method === "HEAD" ? undefined : {};
        await ensureRemoteOn();
        // An SSE stream of an unknown id may open as 200 or answer the service error as 404,
        // depending on whether Nest flushes the headers first; access is what this test checks.
        if (route.path.endsWith("/:id/stream") || route.path.endsWith("/:runId/stream")) {
          const streamed = await probe({ port: booted.entryPort }, route.method, target, {
            viaEntry: true,
            cookie,
            body,
          });
          expect([200, 404], `${route.method} ${route.path} device=${streamed}`).toContain(streamed);
          continue;
        }
        // The chooser opens a window on the screen of the computer, so no device may ask for it.
        // The computer is not asked here either: it would open that window during the test.
        if (route.method === "POST" && route.path.endsWith("/host/directory/pick")) {
          const refused = await probe({ port: booted.entryPort }, route.method, target, {
            viaEntry: true,
            cookie,
            body,
          });
          expect(refused, `${route.method} ${route.path}`).toBe(403);
          continue;
        }
        const computer = await probe({ port: 0, base: booted.base }, route.method, path === "/" ? "/" : path, { body });
        await ensureRemoteOn();
        let deviceStatus = await probe({ port: booted.entryPort }, route.method, target, {
          viaEntry: true,
          cookie,
          body,
        });
        if (deviceStatus === 401) {
          cookie = await admitAgain();
          deviceStatus = await probe({ port: booted.entryPort }, route.method, target, {
            viaEntry: true,
            cookie,
            body,
          });
        }
        expect(
          [route.method, route.path, deviceStatus],
          `${route.method} ${route.path} computer=${computer} device=${deviceStatus}`
        ).toEqual([route.method, route.path, computer]);
        await ensureRemoteOn();
      }
    } finally {
      await booted.close();
    }
  });

  it("C61 full and limited choices, a change while connected, approvals, settings, terminal, full conversation and WebSocket topics", async () => {
    const booted = await bootAll();
    try {
      const broker = Service.get<any>("harness-approval-broker");
      const sessions = Service.get<any>("harness-sessions");
      const { cookie } = await booted.addDevice(booted.entryPort, "Access phone");
      const device = (method: string, path: string, body?: unknown, headers?: Record<string, string>) =>
        entryCall(booted.entryPort, method, path, { cookie, body, ...(headers ? { headers } : {}) });
      const setAccess = async (access: "full" | "limited") => {
        const res = await booted.main("PUT", "/remote/settings", { access });
        expect(res.status, res.text).toBe(200);
        expect(res.body.access).toBe(access);
      };
      const pendingFor = (tool: string, sessionId: string): Promise<{ id: string }> =>
        until(() =>
          (broker.pending() as Array<{ id: string; tool: string; sessionId?: string }>).find(
            (row) => row.tool === tool && row.sessionId === sessionId
          )
        );

      // Full (default): the state, the settings write, the full mode and the terminal answer as the computer.
      const fullState = await device("GET", "/api/remote/state");
      expect(fullState.status).toBe(200);
      expect(fullState.body).toMatchObject({ access: "full", device: true });
      expect(Array.isArray(fullState.body.devices)).toBe(true);
      const generalBefore = (await booted.main("GET", "/general-settings")).body;
      const fullSetting = await device("PUT", "/api/general-settings", { sessionPermission: "auto" });
      expect(fullSetting.status, fullSetting.text).toBe(200);
      expect((await booted.main("GET", "/general-settings")).body.sessionPermission).toBe("auto");
      await booted.main("PUT", "/general-settings", { sessionPermission: generalBefore.sessionPermission });
      expect((await device("GET", "/api/terminal/status")).status).toBe(200);

      // A conversation the owner left in full: full writes, limited refuses.
      const created = await booted.main("POST", "/sessions", {});
      expect(created.status).toBeLessThan(300);
      const fullSessionId = created.body.sessionId ?? created.body.id;
      expect((await booted.main("POST", `/sessions/${fullSessionId}/permission`, { mode: "full" })).status).toBe(200);

      // The choice changes while the device keeps its cookie and its open socket.
      const updates = openUpdates(booted.entryPort, cookie);
      await until(() => (updates.ws.readyState === WebSocketClient.OPEN ? true : undefined), 4_000);
      updates.send(["Remote.*.all"]);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect((await booted.main("PUT", "/remote/settings", { restore: true })).status).toBe(200);
      await until(() => updates.messages.find((row) => row?.[0] === "Remote"), 4_000);

      await setAccess("limited");
      const limitedMessage = await device("POST", `/api/sessions/${fullSessionId}/messages`, { content: "no" });
      expect(limitedMessage.status, limitedMessage.text).toBe(403);
      const limitedSettings = await device("PUT", "/api/general-settings", { sessionPermission: "auto" });
      expect(limitedSettings.status).toBe(403);
      expect((await booted.main("GET", "/general-settings")).body.sessionPermission).toBe(generalBefore.sessionPermission);
      expect((await device("GET", "/api/terminal/status")).status).toBe(403);
      const limitedSubscribe = await device("POST", "/api/updates/subscribe", { topics: ["Remote.*.all"] });
      expect(limitedSubscribe.status).toBe(201);
      expect(limitedSubscribe.body.topics).toEqual([]);

      // The still-open socket follows the new choice at once: no Remote update reaches it.
      await new Promise((resolve) => setTimeout(resolve, 150));
      const seenBefore = updates.messages.filter((row) => row?.[0] === "Remote").length;
      expect((await booted.main("PUT", "/remote/settings", { restore: true })).status).toBe(200);
      await new Promise((resolve) => setTimeout(resolve, 350));
      expect(updates.messages.filter((row) => row?.[0] === "Remote").length).toBe(seenBefore);

      // An approval waits under limited; a full device approves as the computer.
      void broker
        .request({
          tool: { name: "permission_preset", description: "set preset", parameters: { type: "object" } },
          call: { id: "c61-limited-approval", name: "permission_preset", args: { action: "set", preset: "danger-full-access" } },
          sessionId: fullSessionId,
        })
        .catch(() => undefined);
      const limitedPending = await pendingFor("permission_preset", fullSessionId);
      const refusedApproval = await device("POST", `/api/approvals/${limitedPending.id}`, { approved: true });
      expect(refusedApproval.status, refusedApproval.text).toBe(403);
      expect((await booted.main("GET", `/approvals/${limitedPending.id}`)).body.status).toBe("pending");

      // The owner turns full back on; the same open socket receives again and the device writes.
      await setAccess("full");
      updates.send(["Remote.*.all"]);
      await new Promise((resolve) => setTimeout(resolve, 150));
      const fullSeen = updates.messages.filter((row) => row?.[0] === "Remote").length;
      expect((await booted.main("PUT", "/remote/settings", { restore: true })).status).toBe(200);
      await until(() => updates.messages.filter((row) => row?.[0] === "Remote").length > fullSeen, 4_000);
      updates.close();

      const fullMessage = await device("POST", `/api/sessions/${fullSessionId}/messages`, { content: "yes" });
      expect(fullMessage.status, fullMessage.text).toBeLessThan(300);
      const fullSettingAgain = await device("PUT", "/api/general-settings", { sessionPermission: "auto" });
      expect(fullSettingAgain.status, fullSettingAgain.text).toBe(200);
      await booted.main("PUT", "/general-settings", { sessionPermission: generalBefore.sessionPermission });
      expect((await device("GET", "/api/terminal/status")).status).toBe(200);
      const fullSubscribe = await device("POST", "/api/updates/subscribe", { topics: ["Remote.*.all"] });
      expect(fullSubscribe.status).toBe(201);
      expect(fullSubscribe.body.topics).toEqual(["Remote.*.all"]);
      await device("POST", "/api/updates/unsubscribe", {});

      // The full device answers the pending widening as the computer would.
      const approved = await device("POST", `/api/approvals/${limitedPending.id}`, { approved: true });
      expect(approved.status, approved.text).toBe(201);
      expect((await booted.main("GET", `/approvals/${limitedPending.id}`)).body.decision).toMatchObject({ approved: true });

      // A management tool approval also answers as the computer.
      void broker
        .request({
          tool: { name: "harness_plugins", description: "manage plugins", parameters: { type: "object" } },
          call: { id: "c61-full-plugins", name: "harness_plugins", args: { action: "list", plugin: "@decaf-ts/harness-rewind" } },
          sessionId: fullSessionId,
        })
        .catch(() => undefined);
      const pluginsPending = await pendingFor("harness_plugins", fullSessionId);
      const approvedPlugins = await device("POST", `/api/approvals/${pluginsPending.id}`, { approved: true });
      expect(approvedPlugins.status, approvedPlugins.text).toBe(201);

      // The same PIN question as the computer when the PIN is on.
      await booted.main("PUT", "/workspace-settings/pin", { pin: PIN, enabled: true, currentPin: PIN });
      try {
        void broker
          .request({
            tool: { name: "permission_preset", description: "set preset", parameters: { type: "object" } },
            call: { id: "c61-pin-approval", name: "permission_preset", args: { action: "set", preset: "auto" } },
            sessionId: fullSessionId,
          })
          .catch(() => undefined);
        const pinPending = await pendingFor("permission_preset", fullSessionId);
        expect((await device("POST", `/api/approvals/${pinPending.id}`, { approved: true })).status).toBe(401);
        expect((await device("POST", `/api/approvals/${pinPending.id}`, { approved: true }, PIN_HEADER)).status).toBe(201);
      } finally {
        await booted.main("PUT", "/workspace-settings/pin", { enabled: false, currentPin: PIN });
      }

      // A conversation opened from the full device has no lower ceiling and no limiting mark.
      const deviceSession = await device("POST", "/api/sessions", {});
      expect(deviceSession.status, deviceSession.text).toBeLessThan(300);
      const deviceSessionId = deviceSession.body.sessionId ?? deviceSession.body.id;
      const row = await sessions.getSession(deviceSessionId);
      expect(row.deviceOrigin).toBeFalsy();
      expect((await device("POST", `/api/sessions/${deviceSessionId}/permission`, { mode: "full" })).status).toBe(200);
      expect((await booted.main("GET", `/sessions/${deviceSessionId}/permission`)).body.mode).toBe("full");

      // Under limited the terminal switch still applies to the limited device.
      await setAccess("limited");
      expect((await device("GET", "/api/terminal/status")).status).toBe(403);
      expect((await booted.main("PUT", "/remote/settings", { terminal: true })).status).toBe(200);
      expect((await device("GET", "/api/terminal/status")).status).toBe(200);
      expect((await booted.main("PUT", "/remote/settings", { terminal: false })).status).toBe(200);
      expect((await device("GET", "/api/terminal/status")).status).toBe(403);

      // Under full the phone still lists the devices and can leave with the same cookie.
      await setAccess("full");
      const listed = await device("GET", "/api/remote/state");
      expect(listed.status, listed.text).toBe(200);
      expect(listed.body.devices.some((entry: { id: string }) => entry.id)).toBe(true);
      expect((await entryCall(booted.entryPort, "POST", "/sign-in/leave", { cookie })).status).toBe(204);
      expect((await device("GET", "/api/remote/state")).status).toBe(401);
      updates.ws.close();
    } finally {
      await booted.close();
    }
  });

  it("C41 a device with full access commits, branches and adds a worktree; its answers are compressed", async () => {
    const booted = await bootAll();
    try {
      const repo = join(workRoot, "repo");
      mkdirSync(repo, { recursive: true });
      gitCommand(repo, "init", "-q", "-b", "main");
      gitCommand(repo, "config", "user.name", "Test User");
      gitCommand(repo, "config", "user.email", "test@example.com");
      gitCommand(repo, "config", "commit.gpgsign", "false");
      const write = (content: string): void => writeFileSync(join(repo, "a.txt"), content);
      write("one\n");
      gitCommand(repo, "add", ".");
      gitCommand(repo, "commit", "-q", "-m", "initial");
      const commits = (): string[] => gitCommand(repo, "log", "--format=%s").trim().split("\n");

      const created = await booted.main("POST", "/workspaces", { path: repo, title: "Device repo" });
      expect(created.status, created.text).toBe(201);
      const id = created.body.workspace?.workspaceId ?? created.body.workspaceId ?? created.body.workspace?.id;
      const git = `/api/workspaces/${id}/git`;
      const { cookie } = await booted.addDevice(booted.entryPort, "Git phone");
      const device = (path: string, body: unknown, who: string | undefined = cookie) =>
        entryCall(booted.entryPort, "POST", `${git}/${path}`, { cookie: who, body });

      write("two\n");
      expect((await device("stage", { path: "a.txt" })).status).toBe(201);
      const committed = await device("commit", { message: "from the device" });
      expect(committed.status, committed.text).toBe(201);
      expect(commits()).toEqual(["from the device", "initial"]);

      const branch = await device("create-branch", { name: "from-device" });
      expect(branch.status, branch.text).toBe(201);
      expect(gitCommand(repo, "branch", "--show-current").trim()).toBe("from-device");
      const worktree = await device("worktree-add", { name: "device" });
      expect(worktree.status, worktree.text).toBe(201);
      expect(gitCommand(repo, "worktree", "list")).toContain("wt/device");

      write("three\n");
      expect((await device("stage", { path: "a.txt" })).status).toBe(201);
      expect((await booted.main("PUT", "/remote/settings", { access: "limited" })).status).toBe(200);
      expect((await device("commit", { message: "limited" })).status).toBe(403);
      expect((await device("commit", { message: "nobody" }, "")).status).toBe(401);
      expect(commits()).toEqual(["from the device", "initial"]);

      // A large JSON answer of the real application goes out compressed, its event stream does not.
      expect((await booted.main("PUT", "/remote/settings", { access: "full" })).status).toBe(200);
      const large = await entryHeaders(booted.entryPort, "/api/plugins", cookie);
      expect(large["content-encoding"]).toBe("gzip");
      const stream = await entryHeaders(booted.entryPort, "/api/sse/events/stream", cookie);
      expect(stream["content-type"]).toContain("text/event-stream");
      expect(stream["content-encoding"]).toBeUndefined();
    } finally {
      await booted.close();
    }
  });
});
