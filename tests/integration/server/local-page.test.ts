/**
 * @module harness/tests/integration/server/local-page.test
 * @summary The local page of the desktop app, started through
 * `desktop/server/start.mjs`: page, API, stream and WebSocket on one loopback
 * address, Host and Origin rules, page-file statuses, the port range and the
 * `ready` line.
 */
import "reflect-metadata";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as createTcpServer, connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_UPDATES } from "../../../src/shared/session/info";
import { updateTopic } from "../../../src/shared/updates";
import { removeDir } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const START = resolve(__dirname, "../../../desktop/server/start.mjs");
const FIRST = 17480;
const LAST = 17489;

interface Spawned {
  readonly child: ChildProcessWithoutNullStreams;
  readonly port: number;
  readonly ready: Record<string, unknown>;
  readonly stderr: () => string;
  readonly exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  stop(): Promise<void>;
}

interface Launched {
  readonly child: ChildProcessWithoutNullStreams;
  readonly ready: Promise<Record<string, unknown>>;
  readonly stderr: () => string;
  readonly exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

const roots: string[] = [];
const children: ChildProcessWithoutNullStreams[] = [];
const portServers: Array<ReturnType<typeof createTcpServer>> = [];

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && !child.killed) child.kill("SIGKILL");
  }
  for (const server of portServers.splice(0)) {
    await new Promise<void>((done) => server.close(() => done()));
  }
  while (roots.length) await removeDir(roots.pop()!);
});

function workFolder(): string {
  const root = mkdtempSync(join(tmpdir(), "harness-local-page-"));
  roots.push(root);
  mkdirSync(join(root, "work"), { recursive: true });
  return root;
}

function launch(
  env: Record<string, string | undefined> = {},
  root = workFolder()
): Launched {
  const work = join(root, "work");
  mkdirSync(work, { recursive: true });
  const envOut: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "",
    HOME: join(root, "home"),
    XDG_CONFIG_HOME: join(root, "config"),
    APPDATA: join(root, "config"),
    HARNESS__HOME: join(root, "home"),
    PERSISTENCE__ROOT: join(root, "db"),
    ...env,
  };
  const child = spawn(process.execPath, [START], {
    cwd: work,
    env: envOut,
    stdio: ["pipe", "pipe", "pipe"],
  });
  children.push(child);
  let err = "";
  child.stderr.on("data", (chunk) => (err += chunk.toString("utf8")));
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (done) => child.once("exit", (code, signal) => done({ code, signal }))
  );
  const ready = new Promise<Record<string, unknown>>((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`no ready line; stderr: ${err}`)), 60_000);
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
        if (!line) continue;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(line);
        } catch {
          clearTimeout(timer);
          fail(new Error(`stdout line is not JSON: ${line}`));
          return;
        }
        if (parsed.event === "ready") {
          clearTimeout(timer);
          done(parsed);
          return;
        }
      }
    });
    void exited.then(({ code }) => {
      if (code !== null) {
        clearTimeout(timer);
        fail(new Error(`server ended with code ${code}; stderr: ${err}`));
      }
    });
  });
  void ready.catch(() => undefined);
  return { child, ready, stderr: () => err, exited };
}

async function startLocal(
  env: Record<string, string | undefined> = {},
  root = workFolder()
): Promise<Spawned> {
  const launched = launch(env, root);
  const started = await launched.ready;
  const { child, exited, stderr } = launched;
  return {
    child,
    port: Number(started.port),
    ready: started,
    stderr,
    exited,
    stop: async () => {
      if (child.exitCode !== null) return;
      child.kill("SIGTERM");
      await exited;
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
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const method = options.method ?? "GET";
    const body =
      options.body === undefined
        ? undefined
        : typeof options.body === "string"
          ? options.body
          : JSON.stringify(options.body);
    const headers: Record<string, string> = {
      host: `127.0.0.1:${port}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) headers["content-length"] = String(Buffer.byteLength(body));
    const req = httpRequest(
      { host: "127.0.0.1", port, method, path, headers },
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

function upgrade(port: number, path: string, headers: Record<string, string> = {}): Promise<{ text: string; socket: ReturnType<typeof connect> }> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1", () => {
      const defaults: Array<[string, string]> = [
        ["host", `127.0.0.1:${port}`],
        ["connection", "Upgrade"],
        ["upgrade", "websocket"],
        ["sec-websocket-version", "13"],
        ["sec-websocket-key", "dGhlIHNhbXBsZSBub25jZQ=="],
        ["origin", `http://127.0.0.1:${port}`],
      ];
      const given = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), `${key}: ${value}`]));
      const all = defaults.map(([key, value]) => given.get(key) ?? `${key[0].toUpperCase()}${key.slice(1)}: ${value}`);
      for (const [key, line] of given) if (!defaults.some(([name]) => name === key)) all.push(line);
      const lines = [
        `GET ${path} HTTP/1.1`,
        ...all,
        "",
        "",
      ];
      socket.write(lines.join("\r\n"));
    });
    let text = "";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve({ text, socket });
    };
    socket.on("data", (chunk) => {
      text += chunk.toString("utf8");
      if (text.includes("\r\n\r\n")) finish();
    });
    socket.once("close", finish);
    socket.once("error", finish);
    setTimeout(finish, 1_500);
  });
}

function occupy(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createTcpServer();
    portServers.push(server);
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
}

describe("local page", () => {
  it("C09 serves the page with the desktop globals, the API, a stream and a WebSocket on one address", async () => {
    const server = await startLocal();
    const origin = `http://127.0.0.1:${server.port}`;
    const page = await call(server.port, "/workspace");
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toContain("text/html");
    expect(page.text).toContain('globalThis.HARNESS_API_BASE_URL = location.origin + "/api"');
    expect(page.text).toContain('globalThis.HARNESS_API_TOKEN = ""');
    expect(page.text).toContain("globalThis.HARNESS_DESKTOP = true");

    const plugins = await call(server.port, "/api/plugins");
    expect(plugins.status).toBe(200);
    expect(plugins.headers["content-type"]).toContain("application/json");
    expect(Array.isArray(plugins.body) || Array.isArray(plugins.body?.plugins)).toBe(true);

    const created = await call(server.port, "/api/sessions", { method: "POST", body: {} });
    expect(created.status).toBeLessThan(300);
    const sessionId = created.body.sessionId ?? created.body.id;
    expect(typeof sessionId).toBe("string");

    const topic = `${updateTopic(SESSION_UPDATES, sessionId)}.*`;
    const correlation = { "x-correlation-id": "local-page-c09" };
    const subscribed = await call(server.port, "/api/updates/subscribe", {
      method: "POST",
      headers: correlation,
      body: { topics: [topic] },
    });
    expect(subscribed.status).toBe(201);
    expect(subscribed.body.topics).toContain(topic);

    const stream = await new Promise<{ res: any; text: () => string }>((resolve, reject) => {
      const req = httpRequest(
        {
          host: "127.0.0.1",
          port: server.port,
          path: "/api/updates",
          headers: {
            host: `127.0.0.1:${server.port}`,
            accept: "text/event-stream",
            "x-correlation-id": "local-page-c09",
          },
        },
        (res) => {
          let text = "";
          res.on("data", (chunk) => (text += chunk.toString("utf8")));
          resolve({ res, text: () => text });
        }
      );
      req.on("error", reject);
      req.end();
    });
    expect(stream.res.statusCode).toBe(200);
    expect(String(stream.res.headers["content-type"])).toContain("text/event-stream");

    const renamed = await call(server.port, `/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: { title: "Local page title" },
    });
    expect(renamed.status).toBe(200);
    const deadline = Date.now() + 15_000;
    while (!stream.text().includes("update") && Date.now() < deadline) {
      await new Promise((done) => setTimeout(done, 50));
    }
    expect(stream.text()).toContain("update");
    expect(stream.text()).toContain(sessionId);
    stream.res.destroy();

    const socket = await upgrade(server.port, "/api/updates");
    expect(socket.text).toContain("101");
    socket.socket.destroy();
    expect(origin).toBe(`http://127.0.0.1:${server.port}`);

    await server.stop();
  });

  it("C09b forbids another site framing the page and the API and keeps a preview sandbox", async () => {
    const root = workFolder();
    const previewFiles = join(root, "preview-files");
    mkdirSync(previewFiles, { recursive: true });
    writeFileSync(join(previewFiles, "index.html"), "<h1>hello</h1>");
    const server = await startLocal({}, root);
    try {
      const page = await call(server.port, "/");
      expect(page.status).toBe(200);
      expect(page.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(String(page.headers["content-security-policy"])).toContain("frame-ancestors 'self'");

      const api = await call(server.port, "/api/plugins");
      expect(api.status).toBe(200);
      expect(api.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(String(api.headers["content-security-policy"])).toContain("frame-ancestors 'self'");

      const workspace = await call(server.port, "/api/workspaces", {
        method: "POST",
        body: { path: previewFiles, title: "Preview" },
      });
      expect(workspace.status).toBeLessThan(300);
      const workspaceId =
        workspace.body?.workspace?.workspaceId ??
        workspace.body?.workspace?.id ??
        workspace.body?.workspaceId ??
        workspace.body?.id;
      expect(typeof workspaceId).toBe("string");
      const preview = await call(server.port, `/api/workspaces/${workspaceId}/files/preview`, {
        method: "POST",
        body: { path: "index.html" },
      });
      expect(preview.status).toBeLessThan(300);
      const url = String(preview.body?.url ?? "");
      expect(url.length).toBeGreaterThan(0);
      const framed = await call(server.port, url.startsWith("/api/") || url === "/api" ? url : `/api${url}`);
      expect(framed.status).toBe(200);
      expect(framed.text).toContain("hello");
      expect(framed.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(framed.headers["content-security-policy"]).toBe(
        "sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'; frame-ancestors 'self'"
      );
    } finally {
      await server.stop();
    }
  });

  it("C10 refuses another Host and another Origin, accepts a write with no Origin", async () => {
    const server = await startLocal();
    try {
      for (const path of ["/", "/api/plugins"]) {
        const evil = await call(server.port, path, { headers: { host: "evil.example" } });
        expect(evil.status, path).toBe(403);
      }
      const evilSocket = await upgrade(server.port, "/api/updates", { host: "evil.example" });
      expect(evilSocket.text).toContain("403");
      evilSocket.socket.destroy();

      const other = await call(server.port, "/api/settings", {
        method: "PUT",
        headers: { origin: "http://evil.example" },
        body: { values: { localPageProbe: "evil" } },
      });
      expect(other.status).toBe(403);
      const after = await call(server.port, "/api/settings");
      expect(after.status).toBe(200);
      expect(after.body?.values?.localPageProbe).toBeUndefined();

      const accepted = await call(server.port, "/api/settings", {
        method: "PUT",
        body: { values: { localPageProbe: "kept" } },
      });
      expect(accepted.status).toBe(200);
      const stored = await call(server.port, "/api/settings");
      expect(stored.body?.values?.localPageProbe).toBe("kept");
    } finally {
      await server.stop();
    }
  });

  it("C11 answers 304 for the same ETag, 403 for a path that leaves the page and 503 for an empty page folder", async () => {
    const server = await startLocal();
    try {
      const first = await call(server.port, "/");
      expect(first.status).toBe(200);
      const etag = String(first.headers.etag ?? "");
      expect(etag.length).toBeGreaterThan(0);
      const cached = await call(server.port, "/", { headers: { "if-none-match": etag } });
      expect(cached.status).toBe(304);

      const escape = await call(server.port, "/..%2F..%2Fpackage.json");
      expect(escape.status).toBe(403);
    } finally {
      await server.stop();
    }

    const root = workFolder();
    const empty = join(root, "empty");
    mkdirSync(empty, { recursive: true });
    const missing = await startLocal({ HARNESS__REMOTE__CLIENT_ROOT: empty }, root);
    try {
      const answer = await call(missing.port, "/");
      expect(answer.status).toBe(503);
    } finally {
      await missing.stop();
    }
  });

  it("C12 takes the next port when one is busy and ends with code 1 naming the range when all are busy", async () => {
    await occupy(FIRST);
    const next = await startLocal();
    try {
      expect(next.port).toBe(FIRST + 1);
      expect(next.ready.port).toBe(FIRST + 1);
      const page = await call(next.port, "/");
      expect(page.status).toBe(200);
    } finally {
      await next.stop();
    }

    for (let port = FIRST + 1; port <= LAST; port += 1) await occupy(port);
    const failed = launch();
    const outcome = await failed.exited;
    expect(outcome.code).toBe(1);
    const output = failed.stderr();
    expect(output).toContain(String(FIRST));
    expect(output).toContain(String(LAST));
  });

  it("C13 two servers started at the same moment get two different ports", async () => {
    const [a, b] = await Promise.all([startLocal(), startLocal()]);
    try {
      expect(a.port).not.toBe(b.port);
      expect(Math.abs(a.port - b.port)).toBe(1);
      expect((await call(a.port, "/api/plugins")).status).toBe(200);
      expect((await call(b.port, "/api/plugins")).status).toBe(200);
    } finally {
      await a.stop();
      await b.stop();
    }
  });

  it("the desktop pages do nothing outside the app", async () => {
    const server = await startLocal();
    try {
      // The main page carries no orb page and the desktop panel route is a
      // route of the page, not a second document.
      const panelRoute = await call(server.port, "/desktop/panel");
      expect(panelRoute.status).toBe(200);
      expect(panelRoute.text).toContain("globalThis.HARNESS_DESKTOP = true");
      expect(panelRoute.text).not.toContain("orb.html");

      // The orb page opened without the Tauri bridge opens no microphone and
      // calls no command when clicked or pressed.
      const orbPage = await call(server.port, "/desktop/orb.html");
      expect(orbPage.status).toBe(200);
      expect(String(orbPage.headers["content-type"] ?? "")).toContain("text/html");
      const { JSDOM } = await import("jsdom");
      let asked = 0;
      const dom = new JSDOM(orbPage.text, {
        runScripts: "dangerously",
        beforeParse(window: { navigator: Navigator }) {
          Object.defineProperty(window.navigator, "mediaDevices", {
            configurable: true,
            value: {
              getUserMedia: async () => {
                asked += 1;
                throw new Error("no microphone");
              },
              enumerateDevices: async () => [],
            },
          });
        },
      });
      try {
        await new Promise((done) => setTimeout(done, 40));
        const orb = dom.window.document.querySelector('[data-testid="orb"]') as HTMLElement | null;
        expect(orb).not.toBeNull();
        orb!.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
        dom.window.dispatchEvent(new dom.window.MouseEvent("mouseup", { bubbles: true, button: 0 }));
        await new Promise((done) => setTimeout(done, 30));
        expect(asked).toBe(0);
        expect(orb!.getAttribute("data-phase")).toBe("idle");
      } finally {
        dom.window.close();
      }

      // The main application bundle holds no call to the orb-only commands.
      const root = resolve(__dirname, "../../../build/client/browser");
      const bundle = readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((file) => file.endsWith(".js"))
        .map((file) => readFileSync(join(root, file), "utf8"))
        .join("\n");
      for (const command of ["orb_drag_start", "orb_drag_end", "orb_resize", "orb_phase", "dictation_deliver"]) {
        expect(bundle).not.toContain(command);
      }
    } finally {
      await server.stop();
    }
  });
});
