#!/usr/bin/env node
/**
 * Side-by-side UI evidence for the ported harness client.
 *
 * Boots the built harness server with the deterministic mock LLM, serves the
 * built Angular client, drives one real turn through the SSE transport, and
 * captures the default UI (sidebar + conversation + composer) and the settings
 * drawer in light and dark at 1440x900.
 *
 * The vendored upstream deepseek app is an optional external reference: when
 * `upstream/deepseek` is not installed/built the script records that fact and
 * still produces the light-vs-dark composites for the ported app. Nothing under
 * `src/` reads the upstream tree.
 *
 * Usage (from `harness/`):
 *   npm run build
 *   (cd src/frontend && ../../node_modules/.bin/ng build)
 *   node workdocs/comparison/compare.mjs
 *
 * Environment:
 *   HARNESS_COMPARE_PORT   static client port (default 4210)
 *   HARNESS_SERVER_PORT    harness API port (default 3080)
 *   PLAYWRIGHT_MODULE      explicit path to a Playwright package (default: the
 *                          sibling for-angular install)
 */
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { constants, existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const here = resolve(new URL(".", import.meta.url).pathname);
const harnessRoot = resolve(here, "../..");
const clientRoot = join(harnessRoot, "dist/client/browser");
const outputRoot = join(here);
const staticPort = Number(process.env.HARNESS_COMPARE_PORT ?? 4210);
const apiPort = Number(process.env.HARNESS_SERVER_PORT ?? 3080);
const clientBase = `http://127.0.0.1:${staticPort}`;
const apiBase = `http://127.0.0.1:${apiPort}`;

process.env.HARNESS__LLM__PROVIDER = process.env.HARNESS__LLM__PROVIDER ?? "mock";
process.env.HARNESS__LLM__MODEL = process.env.HARNESS__LLM__MODEL ?? "mock-model";

const { startHarnessServer } = await import(
  pathToFileURL(join(harnessRoot, "lib/esm/backend/server/index.js")).href
);

const { chromium } = loadPlaywright();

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
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    resolve(harnessRoot, "../for-angular/node_modules/playwright"),
    resolve(harnessRoot, "node_modules/playwright"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const requireFrom = createRequire(join(candidate, "package.json"));
      return requireFrom(candidate);
    } catch {
      // Try the next install location.
    }
  }
  throw new Error(
    "Playwright is not installed. Install it or set PLAYWRIGHT_MODULE to a Playwright package directory.",
  );
}

async function main() {
  await mkdir(outputRoot, { recursive: true });
  ensureClientBuild();
  const upstream = await upstreamStatus();
  const server = await startHarnessServer({
    host: "127.0.0.1",
    port: apiPort,
    profile: "web",
    persistence: { adapter: "ram" },
    pluginRoots: [],
    patchPath: false,
  });
  const staticServer = await startStaticServer(clientRoot, staticPort);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));

  try {
    const session = await createSession("Harness port — default UI");
    await page.goto(`${clientBase}/chat/${encodeURIComponent(session.sessionId)}`, {
      waitUntil: "networkidle",
    });
    await page.waitForSelector(".chat-composer__input:visible", { timeout: 30000 });
    await page.fill(".chat-composer__input:visible", "Show me the harness status.");
    await page.click('[data-action="send"]:visible');
    await page.waitForSelector(".agent-chat__message--assistant", { timeout: 30000 });
    await page.waitForFunction(
      () =>
        !Array.from(document.querySelectorAll(".chat-composer")).some((element) =>
          element.classList.contains("chat-composer--running"),
        ),
      undefined,
      { timeout: 30000 },
    );
    await page.waitForTimeout(250);

    await capture(page, "chat");
    await page.goto(`${clientBase}/settings`, { waitUntil: "networkidle" });
    await page.waitForSelector("ngx-decaf-dsw-settings-drawer .dsw-settings-drawer", {
      timeout: 30000,
    });
    await page.waitForTimeout(250);
    await capture(page, "settings");

    await compose(browser, "chat", "Sidebar + conversation + composer");
    await compose(browser, "settings", "Settings drawer");

    await writeFile(
      join(outputRoot, "README.md"),
      readme({ upstream, consoleErrors }),
      "utf8",
    );
    console.log(`Comparison evidence written to ${outputRoot}`);
  } finally {
    await context.close();
    await browser.close();
    await new Promise((done) => staticServer.close(done));
    await server.close();
  }
}

function ensureClientBuild() {
  if (process.env.HARNESS_SKIP_CLIENT_BUILD === "1") return;
  if (existsSync(join(clientRoot, "index.html"))) return;
  const ng = join(harnessRoot, "node_modules/.bin/ng");
  const result = spawnSync(ng, ["build"], {
    cwd: join(harnessRoot, "src", "frontend"),
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "development" },
  });
  if (result.status !== 0) {
    throw new Error(
      "The harness client is not built. Install the Angular CLI and run `ng build` in src/frontend first.",
    );
  }
}

async function createSession(title) {
  const response = await fetch(`${apiBase}/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) {
    throw new Error(`Session create failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function capture(page, region) {
  await applyTheme(page, "light");
  await page.screenshot({
    path: join(outputRoot, `${region}.light.png`),
    animations: "disabled",
  });
  await applyTheme(page, "dark");
  await page.waitForTimeout(300);
  await page.screenshot({
    path: join(outputRoot, `${region}.dark.png`),
    animations: "disabled",
  });
  await applyTheme(page, "light");
}

async function applyTheme(page, theme) {
  await page.evaluate((next) => {
    if (next === "dark") document.body.setAttribute("data-ds-dark-theme", "");
    else document.body.removeAttribute("data-ds-dark-theme");
  }, theme);
}

async function compose(browser, region, label) {
  const light = (await readFile(join(outputRoot, `${region}.light.png`))).toString("base64");
  const dark = (await readFile(join(outputRoot, `${region}.dark.png`))).toString("base64");
  const context = await browser.newContext({
    viewport: { width: 2928, height: 972 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.setContent(`<!doctype html>
<html><head><meta charset="utf-8" /><style>
  html, body { margin: 0; padding: 0; background: #0b0d10; color: #e6e8eb; font-family: system-ui, sans-serif; }
  .board { padding: 12px; }
  .labels { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding: 4px 0 10px; }
  .label { font-size: 15px; font-weight: 600; letter-spacing: 0.02em; }
  .frames { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  img { display: block; width: 1440px; height: 900px; border-radius: 10px; border: 1px solid #2a2f36; }
</style></head><body>
  <div class="board">
    <div class="labels"><div class="label">Ported harness — light · ${escapeHtml(label)}</div><div class="label">Ported harness — dark · ${escapeHtml(label)}</div></div>
    <div class="frames"><img src="data:image/png;base64,${light}" /><img src="data:image/png;base64,${dark}" /></div>
  </div>
</body></html>`);
  await page.screenshot({
    path: join(outputRoot, `${region}.side-by-side.png`),
    fullPage: true,
    animations: "disabled",
  });
  await context.close();
}

async function upstreamStatus() {
  const upstreamRoot = join(harnessRoot, "upstream/deepseek");
  const installed = await exists(join(upstreamRoot, "node_modules"));
  const webEntry = await exists(join(upstreamRoot, "apps/web/package.json"));
  if (!installed || !webEntry) {
    return {
      available: false,
      detail:
        "Skipped: the vendored upstream reference is not installed/built (no node_modules in upstream/deepseek). It is an optional external reference; the ported app is captured as light-vs-dark composites.",
    };
  }
  return {
    available: false,
    detail:
      "Present but not booted by this run: the upstream web app needs its own pnpm workspace build; run it manually and add its captures to this folder. The ported app composites are complete.",
  };
}

async function startStaticServer(root, port) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    let file = join(root, pathname);
    if (!file.startsWith(root)) {
      response.writeHead(403).end();
      return;
    }
    if (!(await exists(file))) file = join(root, "index.html");
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  return server;
}

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readme({ upstream, consoleErrors }) {
  return `# Harness UI comparison evidence

Generated by \`node workdocs/comparison/compare.mjs\` against the built client
(\`src/frontend/\`) and the harness server booted with the deterministic mock LLM.

## Captures (1440×900)

| Region | Light | Dark | Side-by-side |
|---|---|---|---|
| Sidebar + conversation + composer | \`chat.light.png\` | \`chat.dark.png\` | \`chat.side-by-side.png\` |
| Settings drawer | \`settings.light.png\` | \`settings.dark.png\` | \`settings.side-by-side.png\` |

The side-by-side sheets place the light capture on the left and the dark
capture on the right, each at 1440×900.

## Upstream reference

${upstream.detail}

## Known deltas / notes

- The conversation is driven through the real SSE + REST transport with the
  deterministic mock provider; no fixture HTML or component stubbing is used.
- The chat surface intentionally hides for-angular's internal chat header and
  composer footer: the page supplies \`ngx-decaf-dsw-session-header\` and
  \`ngx-decaf-dsw-composer-shell\` instead, so the generic components stay
  reusable and the app composes them.
- The settings drawer is the \`panel\` variant of \`ngx-decaf-dsw-settings-drawer\`
  rendering \`HarnessSettingsModel\` through \`ngx-decaf-model-renderer\`.
- Dark mode is applied by the upstream-compatible \`body[data-ds-dark-theme]\`
  attribute; no separate dark palette is defined in the app.
- Browser console errors during the capture: ${
    consoleErrors.length ? `\n${consoleErrors.map((error) => `  - ${error}`).join("\n")}` : "none"
  }.
`;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
