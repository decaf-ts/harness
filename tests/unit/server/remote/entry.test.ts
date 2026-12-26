/**
 * @module harness/tests/unit/server/remote/entry.test
 * @summary The remote entry: Host/Origin, funnel, the door decides and not the headers, SSE comments,
 * page and API in one address, and the adapter over the socket address.
 */
import "reflect-metadata";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isRemoteEntryRequest,
  remoteVisitorOf,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { RemoteEntry } from "../../../../src/backend/server/remote/RemoteEntry";
import { decideRemoteMethodAccess } from "../../../../src/backend/server/auth/remote-method.guard";
import { removeDir } from "../../core/tools/support";

const HOST = "box.tail1234.ts.net";
const VISITOR: RemoteVisitor = { id: "device-1", label: "Phone", terminal: false };
const dirs: string[] = [];

afterEach(async () => {
  while (dirs.length) await removeDir(dirs.pop()!);
});

function clientRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "harness-remote-entry-"));
  dirs.push(root);
  const browser = join(root, "browser");
  mkdirSync(browser, { recursive: true });
  writeFileSync(join(browser, "index.html"), "<!doctype html><html><head><script>start()</script></head><body>page</body></html>");
  writeFileSync(join(browser, "app.js"), "console.log('app')");
  return browser;
}

interface Seen {
  url?: string;
  visitor?: RemoteVisitor;
  entry: boolean;
  remoteAddress?: string;
  headers?: Record<string, unknown>;
}

function entryApp(seen: Seen[], openStreams: Array<() => void>) {
  return {
    request: (req: any, res: any) => {
      const url = req.url;
      seen.push({
        url,
        visitor: remoteVisitorOf(req),
        entry: isRemoteEntryRequest(req),
        remoteAddress: req.socket?.remoteAddress,
        headers: req.headers,
      });
      if (url === "/sse") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        res.write("data: one\n\n");
        openStreams.push(() => res.write("data: later\n"));
        return;
      }
      if (url === "/hold") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write("data: open\n\n");
        return;
      }
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ url, visitor: remoteVisitorOf(req) ?? null }));
    },
    upgrade: (req: any, socket: any) => {
      seen.push({ url: req.url, visitor: remoteVisitorOf(req), entry: true });
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
    },
  };
}

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  body: any;
}

function call(
  port: number,
  options: {
    method?: string;
    path?: string;
    headers?: Record<string, string>;
    body?: unknown;
    host?: string;
  } = {}
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const method = options.method ?? "GET";
    const body = options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body);
    const headers: Record<string, string> = { host: options.host ?? HOST, ...(options.headers ?? {}) };
    if (body !== undefined) {
      headers["content-type"] = headers["content-type"] ?? "application/json";
      headers["content-length"] = String(Buffer.byteLength(body));
    }
    const req = httpRequest(
      { host: "127.0.0.1", port, method, path: options.path ?? "/", headers },
      (res) => {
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
      }
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function openEntry(overrides: {
  admit?: (req: any) => Promise<RemoteVisitor | undefined>;
  answer?: (req: any, res: any) => Promise<boolean | void> | boolean | void;
  sseCommentMs?: number;
}) {
  const seen: Seen[] = [];
  const streams: Array<() => void> = [];
  const entry = new RemoteEntry();
  const handle = await entry.open({
    port: 0,
    hosts: () => [HOST],
    admit: overrides.admit ?? (async (req: any) => (req.headers["x-test-visitor"] === "yes" ? VISITOR : undefined)),
    answer:
      overrides.answer ??
      ((req: any, res: any) => {
        if (req.url === "/sign-in") {
          res.statusCode = 200;
          res.setHeader("content-type", "text/html");
          res.end("<html>sign in</html>");
          return true;
        }
        if (req.url.startsWith("/sign-in/ask")) {
          res.statusCode = 202;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ id: "req-1" }));
          return true;
        }
        return false;
      }),
    clientRoot: clientRoot(),
    app: entryApp(seen, streams),
    sseCommentMs: overrides.sseCommentMs ?? 60,
  });
  return { entry, handle, seen, streams };
}

describe("RemoteEntry", () => {
  it("C05 Host of another name and a write or upgrade without the right Origin are 403", async () => {
    const { handle } = await openEntry({});
    try {
      const wrongHost = await call(handle.port, { path: "/api/settings", host: "evil.example" });
      expect(wrongHost.status).toBe(403);
      const missingOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes" },
        body: {},
      });
      expect(missingOrigin.status).toBe(403);
      const otherOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: "https://other.example" },
        body: {},
      });
      expect(otherOrigin.status).toBe(403);
      const insecureOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: `http://${HOST}` },
        body: {},
      });
      expect(insecureOrigin.status).toBe(403);
      const sameOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: `https://${HOST}` },
        body: {},
      });
      expect(sameOrigin.status).toBe(200);
    } finally {
      await handle.close();
    }
  });

  it("C06 the door decides, not the headers; a visitor follows a spread copy and never comes from the network", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const forged = await call(handle.port, {
        path: "/api/sessions",
        headers: {
          "x-test-visitor": "yes",
          "x-forwarded-for": "127.0.0.1",
          "decaf.harness.remote-visitor": "device-1",
          "x-harness-desktop-secret": "device-1",
        },
      });
      expect(forged.status).toBe(200);
      expect(seen.at(-1)?.visitor).toEqual(VISITOR);
      expect(seen.at(-1)?.remoteAddress).toBe("remote");
      expect(remoteVisitorOf({ headers: seen.at(-1)!.headers })).toEqual(VISITOR);
      const copy = { ...(seen.at(-1)!.headers as Record<string, unknown>) };
      expect(remoteVisitorOf({ headers: copy })).toEqual(VISITOR);

      const notAdmitted = await call(handle.port, {
        path: "/api/sessions",
        headers: {
          "x-forwarded-for": "127.0.0.1",
          "decaf.harness.remote-visitor": "device-1",
          "x-test-entry": "yes",
        },
      });
      expect(notAdmitted.status).toBe(401);
      // On the main port, the same headers never make a visitor: a symbol cannot come over the network.
      expect(remoteVisitorOf({ headers: { "x-forwarded-for": "127.0.0.1", host: "localhost", "decaf.harness.remote-visitor": "device-1" } })).toBeUndefined();
      expect(isRemoteEntryRequest({ headers: { "x-forwarded-for": "127.0.0.1" } })).toBe(false);
      const main = decideRemoteMethodAccess({ authorization: undefined, remoteAddress: "127.0.0.1" }, "");
      expect(main.allowed).toBe(true);
    } finally {
      await handle.close();
    }
  });

  it("C21 a request with Tailscale-Funnel-Request is 403, with a visitor too", async () => {
    const { handle } = await openEntry({});
    try {
      const anonymous = await call(handle.port, { path: "/api/sessions", headers: { "tailscale-funnel-request": "1" } });
      expect(anonymous.status).toBe(403);
      const withVisitor = await call(handle.port, {
        path: "/api/sessions",
        headers: { "tailscale-funnel-request": "1", "x-test-visitor": "yes", host: HOST },
      });
      expect(withVisitor.status).toBe(403);
    } finally {
      await handle.close();
    }
  });

  it("C26 after silence the entry adds one SSE comment between whole events", async () => {
    const { handle, streams } = await openEntry({ sseCommentMs: 40 });
    try {
      const response = await new Promise<{ res: any; chunks: string[] }>((resolve, reject) => {
        const req = httpRequest(
          { host: "127.0.0.1", port: handle.port, path: "/api/sse", headers: { host: HOST, "x-test-visitor": "yes" } },
          (res) => {
            const chunks: string[] = [];
            res.on("data", (chunk) => chunks.push(chunk.toString("utf8")));
            resolve({ res, chunks });
          }
        );
        req.on("error", reject);
        req.end();
      });
      await new Promise((resolve) => setTimeout(resolve, 120));
      const text = response.chunks.join("");
      expect(text).toContain("data: one\n\n: keep-alive\n\n");
      expect(text.indexOf(": keep-alive")).toBeGreaterThan(text.indexOf("data: one\n\n"));
      // A half-written event gets no comment inside it.
      const before = response.chunks.join("").length;
      streams[0]?.();
      await new Promise((resolve) => setTimeout(resolve, 120));
      const afterHalf = response.chunks.join("").slice(before);
      expect(afterHalf).not.toContain(": keep-alive");
      response.res.destroy();
    } finally {
      await handle.close();
    }
  });

  it("C27 page and API in one address, without a device only the sign-in page and its routes", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const page = await call(handle.port, { path: "/home", headers: { "x-test-visitor": "yes" } });
      expect(page.status).toBe(200);
      expect(page.text).toContain('location.origin + "/api"');
      expect(page.text).toContain('HARNESS_API_TOKEN = ""');
      const asset = await call(handle.port, { path: "/app.js", headers: { "x-test-visitor": "yes" } });
      expect(asset.status).toBe(200);
      expect(asset.text).toContain("console.log");
      const api = await call(handle.port, { path: "/api/settings", headers: { "x-test-visitor": "yes" } });
      expect(api.status).toBe(200);
      expect(seen.at(-1)?.url).toBe("/settings");
      const root = await call(handle.port, { path: "/api", headers: { "x-test-visitor": "yes" } });
      expect(root.status).toBe(200);
      expect(seen.at(-1)?.url).toBe("/");

      const signIn = await call(handle.port, { path: "/sign-in" });
      expect(signIn.status).toBe(200);
      expect(signIn.text).toContain("sign in");
      const ask = await call(handle.port, {
        path: "/sign-in/ask",
        method: "POST",
        headers: { origin: `https://${HOST}` },
        body: { label: "Phone" },
      });
      expect(ask.status).toBe(202);
      expect(ask.body).toEqual({ id: "req-1" });
      const apiWithoutDevice = await call(handle.port, { path: "/api/sessions" });
      expect(apiWithoutDevice.status).toBe(401);
      expect(apiWithoutDevice.headers["content-type"]).toContain("application/json");
      const navigation = await call(handle.port, { path: "/home" });
      expect(navigation.status).toBe(401);
      expect(navigation.headers["content-type"]).toContain("text/html");
    } finally {
      await handle.close();
    }
  });

  it("refuses an upgrade without a visitor with 401 and lets an admitted one into the live door", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const refused = await upgrade(handle.port, { "x-test-visitor": "no" });
      expect(refused.text).toContain("401");
      const accepted = await upgrade(handle.port, { "x-test-visitor": "yes" });
      expect(accepted.text).toContain("101");
      expect(seen.at(-1)?.visitor).toEqual(VISITOR);
      accepted.socket.destroy();
    } finally {
      await handle.close();
    }
  });

  it("disconnect ends the open streams of one visitor and close ends the listener", async () => {
    const { handle } = await openEntry({ sseCommentMs: 10_000 });
    const stream = await openRaw(handle.port, "/api/hold", { "x-test-visitor": "yes" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    handle.disconnect(VISITOR.id);
    await stream.closed;
    await handle.close();
    const after = call(handle.port, { path: "/sign-in" }).then(
      () => "answered",
      () => "refused"
    );
    expect(await after).toBe("refused");
  });
});

interface UpgradeResult {
  text: string;
  socket: ReturnType<typeof connect>;
}

function upgrade(port: number, headers: Record<string, string>): Promise<UpgradeResult> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1", () => {
      const lines = [
        "GET /api/updates HTTP/1.1",
        `Host: ${HOST}`,
        "Connection: Upgrade",
        "Upgrade: websocket",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        `Origin: https://${HOST}`,
        ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
        "",
        "",
      ];
      socket.write(lines.join("\r\n"));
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

function openRaw(port: number, path: string, headers: Record<string, string>): Promise<{ status: number; closed: Promise<void> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, headers: { host: HOST, ...headers } },
      (res) => {
        const closed = new Promise<void>((done) => res.on("close", () => done()));
        res.on("data", () => undefined);
        resolve({ status: res.statusCode ?? 0, closed });
      }
    );
    req.on("error", reject);
    req.end();
  });
}
