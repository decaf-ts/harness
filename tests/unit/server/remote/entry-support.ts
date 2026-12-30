/**
 * @module harness/tests/unit/server/remote/entry-support
 * @summary Opens one remote entry over a fake application and calls it, for the entry suites.
 */
import "reflect-metadata";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isRemoteEntryRequest,
  remoteVisitorOf,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { RemoteEntry, type RemoteEntryApp } from "../../../../src/backend/server/remote/RemoteEntry";
import { removeDir } from "../../core/tools/support";

export const HOST = "box.tail1234.ts.net";
export const VISITOR: RemoteVisitor = { id: "device-1", label: "Phone", terminal: false };
const dirs: string[] = [];

export async function removeDirs(): Promise<void> {
  while (dirs.length) await removeDir(dirs.pop()!);
}

export function clientRoot(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "harness-remote-entry-"));
  dirs.push(root);
  const browser = join(root, "browser");
  mkdirSync(browser, { recursive: true });
  writeFileSync(join(browser, "index.html"), "<!doctype html><html><head><script>start()</script></head><body>page</body></html>");
  writeFileSync(join(browser, "app.js"), "console.log('app')");
  for (const [name, content] of Object.entries(files)) writeFileSync(join(browser, name), content);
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

export interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  /** The bytes as they arrived, before any decoding. */
  raw: Buffer;
  body: any;
}

export function call(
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
          const raw = Buffer.concat(chunks);
          const text = raw.toString("utf8");
          let parsed: unknown;
          try {
            parsed = text.length ? JSON.parse(text) : undefined;
          } catch {
            parsed = undefined;
          }
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text, raw, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

export async function openEntry(overrides: {
  admit?: (req: any) => Promise<RemoteVisitor | undefined>;
  answer?: (req: any, res: any) => Promise<boolean | void> | boolean | void;
  sseCommentMs?: number;
  app?: RemoteEntryApp;
  files?: Record<string, string>;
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
    clientRoot: clientRoot(overrides.files),
    app: overrides.app ?? entryApp(seen, streams),
    sseCommentMs: overrides.sseCommentMs ?? 60,
  });
  return { entry, handle, seen, streams };
}
