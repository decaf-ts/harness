#!/usr/bin/env node
/* global process, Buffer */
// Static-only host for the SAA-3803 P9-V live UI e2e.
//
// This server serves the BUILT Angular client (`dist/client/browser`) and
// nothing else. It deliberately answers no harness REST route: the spec points
// the client at the REAL compiled harness API through `HARNESS_API_BASE_URL`,
// so an accidental same-origin API call is a visible 404 rather than a silent
// fixture hit. (Contrast with `harness-fixture-server.mjs`, which also mocks the
// REST surface.)
//
// Env:
//   HARNESS_STATIC_PORT  port to listen on (default 4318)
//   HARNESS_CLIENT_ROOT  built client dir (default dist/client/browser)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4318);
const ROOT = resolve(process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser");
const HOST = "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
};

async function serveStatic(response, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  let file = join(ROOT, pathname);
  if (!file.startsWith(ROOT)) {
    response.writeHead(403).end();
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
  } catch {
    file = join(ROOT, "index.html");
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, {
      "content-type": MIME[extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${HOST}`);
  try {
    if (request.method === "GET" && url.pathname === "/health") {
      const payload = JSON.stringify({ ok: true, staticOnly: true });
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(payload),
      });
      response.end(payload);
      return;
    }
    await serveStatic(response, url);
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
});

if (!existsSync(join(ROOT, "index.html"))) {
  console.error(`Client build not found at ${ROOT}. Build src/client first.`);
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log(`Harness static client host listening on http://${HOST}:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
