/**
 * @module harness/tests/integration/server/remote-device-routes.test
 * @summary The running server's whole route table, generated routes included, asked with an
 * admitted device: every route outside the one device list answers 403 with plain words.
 */
import "reflect-metadata";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { makeFakeTailscale, stopFakeChildren } from "../../unit/plugins/remote/fake-tailscale";
import { DEVICE_ROUTES, deviceRouteRuleFor } from "../../../src/shared/remote/device-routes";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const HOST = "box.tail1234.ts.net";
const ORIGIN = `https://${HOST}`;
const workRoot = mkdtempSync(join(tmpdir(), "harness-remote-routes-"));
const fake = makeFakeTailscale(join(workRoot, "fake"));
const liveServers = new Set<Awaited<ReturnType<typeof bootHarness>>>();
const originalPath = process.env.PATH ?? "";
const originalHome = process.env.HARNESS__HOME;
const originalToken = process.env.HARNESS__AUTH__TOKEN;
const originalBroker = process.env.HARNESS__APPROVAL__BROKER;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.PATH = `${fake.dir}${delimiter}${originalPath}`;
process.env.FAKE_LOG = fake.log;
process.env.FAKE_STATUS = JSON.stringify({ BackendState: "Running", Self: { DNSName: `${HOST}.` } });
process.env.FAKE_SERVE_STATUS = "{}";
process.env.FAKE_SERVE = "ready";
process.env.HARNESS__APPROVAL__BROKER = "true";
delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;
delete process.env.HARNESS__REMOTE__CLIENT_ROOT;

interface Answer { status: number; text: string; body: any }

function call(port: number, method: string, path: string, options: { cookie?: string; body?: unknown } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const headers: Record<string, string> = { host: HOST };
    if (method !== "GET" && method !== "HEAD") headers.origin = ORIGIN;
    if (options.cookie) headers.cookie = `__Host-harness-device=${options.cookie}`;
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      headers["content-length"] = String(Buffer.byteLength(body));
    }
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let parsed: unknown;
        try { parsed = text.length ? JSON.parse(text) : undefined; } catch { parsed = undefined; }
        resolve({ status: res.statusCode ?? 0, text, body: parsed });
      });
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function pluginNames(): string[] {
  const root = join(process.cwd(), "plugins");
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      try {
        const pkg = JSON.parse(readFileSync(join(root, entry.name, "package.json"), "utf8"));
        return { name: pkg.name as string, reference: pkg.decaf?.plugin?.reference === true };
      } catch { return undefined; }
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

async function bootWith(enabledPlugins?: string[]): Promise<{
  server: Awaited<ReturnType<typeof bootHarness>>;
  start: () => Promise<{ base: string; port: number; cookie: string }>;
}> {
  const server = await bootHarness({
    persistence: { adapter: "fs", alias: `remote-routes-${Math.random().toString(16).slice(2)}`, root: join(workRoot, `data-${Date.now()}-${Math.random()}`) } as any,
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    ...(enabledPlugins ? { enabledPlugins } : {}),
  });
  liveServers.add(server);
  const base = serverUrl(server);
  const main = async (method: string, path: string, body?: unknown): Promise<Answer> => {
    const res = await request(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(process.env.HARNESS__AUTH__TOKEN ? { authorization: `Bearer ${process.env.HARNESS__AUTH__TOKEN}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, text: res.text, body: res.body };
  };
  const start = async (): Promise<{ base: string; port: number; cookie: string }> => {
    const entryPort = await freePort();
    expect((await main("PUT", "/remote/settings", { port: entryPort, access: "limited" })).status).toBe(200);
    const started = await main("POST", "/remote/start", { accepted: true });
    expect(started.status, started.text).toBe(200);
    let port = 0;
    for (let attempt = 0; attempt < 200 && !port; attempt += 1) {
      const state = await main("GET", "/remote/state");
      if (state.body?.status === "on") port = state.body.port;
      else await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(port).toBeGreaterThan(0);
    const asked = await call(port, "POST", "/sign-in/ask", { body: { label: "Route phone" } });
    expect(asked.status).toBe(202);
    const admitted = await main("POST", `/remote/requests/${asked.body.id}`, { admit: true });
    expect(admitted.status).toBe(200);
    // The cookie arrives once in the Set-Cookie header, not in the JSON body.
    const answer = await new Promise<Answer>((resolve, reject) => {
      const ask = httpRequest(
        { host: "127.0.0.1", port, path: `/sign-in/ask/${asked.body.id}`, headers: { host: HOST } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, text: String(res.headers["set-cookie"] ?? ""), body: undefined }));
        }
      );
      ask.on("error", reject);
      ask.end();
    });
    const cookie = /^__Host-harness-device=([A-Za-z0-9_-]{43});/.exec(answer.text)?.[1];
    expect(cookie).toBeTruthy();
    return { base, port, cookie: cookie as string };
  };
  return { server, start };
}

async function closeServer(server: Awaited<ReturnType<typeof bootHarness>>): Promise<void> {
  liveServers.delete(server);
  await server.close().catch(() => undefined);
  resetHarnessProcessState();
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
  if (originalHome === undefined) delete process.env.HARNESS__HOME; else process.env.HARNESS__HOME = originalHome;
  if (originalToken === undefined) delete process.env.HARNESS__AUTH__TOKEN; else process.env.HARNESS__AUTH__TOKEN = originalToken;
  if (originalBroker === undefined) delete process.env.HARNESS__APPROVAL__BROKER; else process.env.HARNESS__APPROVAL__BROKER = originalBroker;
  await removeDir(workRoot);
});

async function prove(name: string, enabledPlugins?: string[]): Promise<void> {
  const { server, start } = await bootWith(enabledPlugins);
  try {
    const { port, cookie } = await start();
    const routes = server.routes();
    expect(routes.length, name).toBeGreaterThan(150);
    for (const route of routes) {
      if (deviceRouteRuleFor(route.method, route.path)) continue;
      const called = route.method === "GET" || route.method === "HEAD";
      const path = route.path
        .replace(/:[A-Za-z0-9_]+(\*)?/g, "x")
        .replace(/\*.*$/, "x");
      const res = await call(port, route.method, `/api${path === "/" ? "/" : path}`, {
        cookie,
        ...(called ? {} : { body: {} }),
      });
      expect(
        [route.method, route.path, res.status],
        `${name}: ${route.method} ${route.path} must be refused to a device (${res.text.slice(0, 120)})`
      ).toEqual([route.method, route.path, 403]);
      expect(res.text).toMatch(/not open to a remote device|Terminal on devices/);
    }
  } finally {
    await closeServer(server);
  }
}

describe("the running server's routes against a device", () => {
  it("C44 refuses every route outside the one device list with default plugins", async () => {
    await prove("default plugins", [...DEFAULT_ENABLED_PLUGINS, "@decaf-ts/harness-remote"]);
  });

  it("C44 refuses every route outside the one device list with all plugins on", async () => {
    await prove("all plugins", pluginNames());
  });

  it("C44b every entry of the device list matches a route of the running server", async () => {
    const { server } = await bootWith(pluginNames());
    try {
      const routes = server.routes();
      const unmatched: string[] = [];
      for (const rule of DEVICE_ROUTES) {
        const key = `${rule.method} ${rule.path}`;
        const matched = routes.some(
          (route) =>
            route.method === rule.method &&
            deviceRouteRuleFor(route.method, route.path) === rule
        );
        if (!matched) unmatched.push(key);
      }
      expect(unmatched).toEqual([]);
    } finally {
      await closeServer(server);
    }
  });
});
