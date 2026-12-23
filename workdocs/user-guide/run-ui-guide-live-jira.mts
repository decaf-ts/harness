#!/usr/bin/env node
/**
 * @module workdocs/user-guide/run-ui-guide-live-jira
 * @description Records the live Jira half of FLOW-18 on the real stack: the
 * built Angular client drives `/board`, the real `lib/esm` harness boots with
 * the `@decaf-ts/harness-board-jira` plugin, and the Jira board source imports
 * real issues from `decaf-ts.atlassian.net` through `POST /board/intake/jira`.
 *
 * The backend contract (token probe + scoped intake + idempotency) is proven
 * separately by `tests/integration/server/board-intake-jira-live.test.ts`
 * (SAA-3881/SAA-3888 evidence under `workdocs/screenshots/saa-3872/`). This
 * recorder captures the user-facing board step: the Jira intake chip, the
 * real intake response, and the imported Jira cards rendered by the board.
 *
 * The recorder creates the project, credential (`secretRef:<token name>`), and
 * Jira integration through the real API, then opens
 * `/board?projectId=<project>` so the **Intake Jira** chip runs project-scoped
 * (the SAA-3923 client contract).
 *
 * Usage:
 *   GUIDE_STATIC_URL=http://127.0.0.1:4320 \
 *   IO__JIRA__USERNAME=<jira email> IO__JIRA__BASE_URL=https://decaf-ts.atlassian.net \
 *   ATLASSIAN_MCP_API_TOKEN=... \
 *   npx tsx workdocs/user-guide/run-ui-guide-live-jira.mts
 *
 * `SAA3882_JIRA_SECRET_NAME` overrides the secret name (default
 * `ATLASSIAN_MCP_API_TOKEN`); `SAA3882_JIRA_PROJECT_KEY` overrides `DECAF`.
 *
 * Writes:
 *   workdocs/screenshots/saa-3872/guide-214-board-jira-intake.png
 *   workdocs/screenshots/saa-3872/guide-215-board-jira-intake-result.png
 *   workdocs/screenshots/saa-3872/board-intake-jira-ui.json
 *   copies under workdocs/user-guide/live/
 *
 * @summary Live UI recorder for the SAA-3882 Jira board-intake guide steps.
 */

import { spawn } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const API_PORT = Number(process.env.SAA3882_API_PORT ?? 3299);
const STATIC_PORT = Number(process.env.SAA3882_STATIC_PORT ?? 4320);
const API = `http://127.0.0.1:${API_PORT}`;
const EXTERNAL_STATIC = (process.env.GUIDE_STATIC_URL ?? "").trim();
const STATIC = EXTERNAL_STATIC || `http://127.0.0.1:${STATIC_PORT}`;
const STATIC_ORIGIN = new URL(STATIC).origin;
const HOME = `/tmp/saa3882-harness-home-${API_PORT}`;
const WORKSPACE = `/tmp/saa3882-workspace-${API_PORT}`;
const EVIDENCE_DIR = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3872");
const LIVE_DIR = resolve(HARNESS_ROOT, "workdocs/user-guide/live");

interface RowEvidence {
  rowId: string;
  title: string;
  flow?: string;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  status: "driven" | "defect" | "residual";
  proof: Record<string, unknown>;
}

const evidence: {
  generatedAt: string;
  api: string;
  client: string;
  jira: { host: string | null; projectKey: string | null; scoped: boolean };
  rows: RowEvidence[];
  console: { page: string; errors: string[] }[];
} = {
  generatedAt: new Date().toISOString(),
  api: API,
  client: STATIC,
  jira: {
    host: process.env.IO__JIRA__BASE_URL ?? null,
    projectKey: process.env.SAA3882_JIRA_PROJECT_KEY ?? "DECAF",
    scoped: false,
  },
  rows: [],
  console: [],
};

const PLUGINS = [
  "@decaf-ts/harness-audit",
  "@decaf-ts/harness-board",
  "@decaf-ts/harness-board-github",
  "@decaf-ts/harness-board-jira",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-dummy",
  "@decaf-ts/harness-evals",
  "@decaf-ts/harness-extensions-marketplace",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-inbox",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-office",
  "@decaf-ts/harness-projects",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-runners",
  "@decaf-ts/harness-studio-agents",
  "@decaf-ts/harness-studio-workflows",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-workflow",
  "@decaf-ts/harness-workspaces",
];

process.env.HARNESS__HOME = HOME;
process.env.P9V_HARNESS_HOME = HOME;
process.env.HARNESS__PORT = String(API_PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__GUARD = "ask";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = STATIC_ORIGIN;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE;

function redact(value: string): string {
  let out = value;
  for (const name of ["IO__JIRA__TOKEN", "ATLASSIAN_MCP_API_TOKEN"]) {
    const secret = (process.env[name] ?? "").trim();
    if (secret.length) out = out.split(secret).join("***REDACTED***");
  }
  return out;
}

async function jsonFetch<T = any>(
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; json: T; text: string }> {
  const init: RequestInit = { method, headers: {} };
  if (body !== undefined) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${API}${path}`, init);
  const text = await response.text();
  let json: any;
  try {
    json = text.length ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: response.status, json: json as T, text };
}

async function waitFor<T>(
  probe: () => Promise<T | undefined>,
  timeoutMs = 30_000
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`waitFor timed out: ${redact(String(last ?? "no value"))}`);
}

async function highlight(page: Page, selector: string, label: number): Promise<void> {
  await page.evaluate(
    ({ selector, label }) => {
      document.querySelectorAll("[data-saa3882-hl]").forEach((node) => node.remove());
      const target = document.querySelector(selector) as HTMLElement | null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const box = document.createElement("div");
      box.setAttribute("data-saa3882-hl", "1");
      box.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${rect.top - 4}px;width:${rect.width + 8}px;height:${rect.height + 8}px;border:2px solid #2f6feb;border-radius:6px;box-shadow:0 0 0 3px rgba(47,111,235,.25);pointer-events:none;z-index:2147483646;`;
      const badge = document.createElement("div");
      badge.setAttribute("data-saa3882-hl", "1");
      badge.textContent = String(label);
      badge.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${Math.max(4, rect.top - 30)}px;min-width:22px;height:22px;border-radius:11px;background:#2f6feb;color:#fff;font:600 12px/22px system-ui;text-align:center;padding:0 6px;pointer-events:none;z-index:2147483647;`;
      document.body.append(box, badge);
    },
    { selector, label }
  );
}

async function clearHighlight(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelectorAll("[data-saa3882-hl]").forEach((node) => node.remove())
  );
}

/**
 * Removes the Vite dev-server error overlay. When the client is served by a
 * live `ng serve` from a workspace another run is mid-edit on, Vite injects a
 * `<vite-error-overlay>` for an unrelated compile error; the running bundle
 * below it is the last successfully compiled client. The overlay is a
 * dev-server diagnostic, not part of the product surface, and it blocks
 * pointer events, so it is detached before any interaction or capture.
 */
async function dismissDevOverlay(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelectorAll("vite-error-overlay")
      .forEach((node) => node.remove());
  });
}

async function capture(
  page: Page,
  row: Omit<RowEvidence, "screenshot">,
  slug: string
): Promise<string> {
  await page.screenshot({ path: join(EVIDENCE_DIR, slug), animations: "disabled" });
  await copyFile(join(EVIDENCE_DIR, slug), join(LIVE_DIR, slug));
  evidence.rows.push({ ...row, screenshot: `saa-3872/${slug}` });
  return `saa-3872/${slug}`;
}

let server: { close(): Promise<void> } | undefined;
let staticServer: ReturnType<typeof spawn> | undefined;
let browser: Browser | undefined;

async function startStatic(): Promise<void> {
  staticServer = spawn(process.execPath, ["tests/e2e/harness-client-static-server.mjs"], {
    cwd: HARNESS_ROOT,
    env: {
      ...process.env,
      HARNESS_STATIC_PORT: String(STATIC_PORT),
      HARNESS_CLIENT_ROOT: "dist/client/browser",
    },
    stdio: "ignore",
  });
  await waitFor(async () => (await fetch(`${STATIC}/health`)).ok, 30_000);
}

async function main(): Promise<void> {
  await mkdir(EVIDENCE_DIR, { recursive: true });
  await mkdir(LIVE_DIR, { recursive: true });

  const indexModule = await import(
    pathToFileURL(join(HARNESS_ROOT, "lib", "esm", "backend", "server", "index.js")).href
  );
  server = await indexModule.startHarnessServer({
    enabledPlugins: PLUGINS,
    pluginRoots: [join(HARNESS_ROOT, "node_modules")],
    persistence: { adapter: "ram", alias: "saa-3882-jira-ui" },
  });

  await waitFor(async () => {
    const response = await fetch(`${API}/plugins`);
    if (!response.ok) return undefined;
    const plugins = (await response.json()) as Array<{ enabled: boolean; error: unknown }>;
    return plugins.every((plugin) => !plugin.error) ? true : undefined;
  }, 120_000);

  const sources = (
    await jsonFetch<Array<Record<string, any>>>("GET", "/board/sources")
  ).json;
  const jiraSource = (sources ?? []).find((source) => source?.id === "jira");
  if (!jiraSource) {
    throw new Error(
      `Jira board source is not registered: ${JSON.stringify(sources)}`
    );
  }

  const jiraHost = (
    process.env.IO__JIRA__BASE_URL ??
    process.env.PROJECT_DECAF_TS__JIRA_HOST ??
    "decaf-ts.atlassian.net"
  ).replace(/^https?:\/\//, "");
  const jiraEmail = (process.env.IO__JIRA__USERNAME ?? "").trim();
  const jiraTokenName =
    process.env.SAA3882_JIRA_SECRET_NAME ?? "ATLASSIAN_MCP_API_TOKEN";
  const jiraProjectKey = (process.env.SAA3882_JIRA_PROJECT_KEY ?? "DECAF")
    .split(",")[0]
    .trim();
  if (!jiraEmail) throw new Error("IO__JIRA__USERNAME (Jira email) is required");
  if (!(process.env[jiraTokenName] ?? "").trim()) {
    throw new Error(`Jira token secret ${jiraTokenName} is not set in the environment`);
  }
  evidence.jira = {
    host: jiraHost,
    projectKey: jiraProjectKey,
    scoped: true,
  };

  const project = await jsonFetch<Record<string, any>>("POST", "/projects", {
    name: "SAA-3882 FLOW-18 Jira",
    key: "SAA3882",
  });
  if (project.status >= 300 || !project.json?.id) {
    throw new Error(
      `project create failed: HTTP ${project.status} ${redact(project.text).slice(0, 400)}`
    );
  }
  const projectId = project.json.id as string;
  evidence.rows.push({
    rowId: "FLOW-18-jira-project",
    flow: "FLOW-18",
    title: "Create the project that owns the Jira binding",
    route: "POST /projects",
    target: "project",
    action: "Create a real project so the board routes and intake run project-scoped.",
    why: "The Intake Jira chip sends the active project scope; without a project the Jira provider falls back to unbounded JQL.",
    screenshot: "",
    status: project.status < 300 ? "driven" : "defect",
    proof: { status: project.status, projectId },
  });

  const credential = await jsonFetch<Record<string, any>>(
    "POST",
    `/projects/${projectId}/credentials`,
    {
      key: "JIRA_BOARD_TOKEN",
      secretRef: `secretRef:${jiraTokenName}`,
      provider: "jira",
      description: "SAA-3882 FLOW-18 real Jira board token",
    }
  );
  if (credential.status >= 300 || !credential.json?.id) {
    throw new Error(
      `credential create failed: HTTP ${credential.status} ${redact(credential.text).slice(0, 400)}`
    );
  }
  const integration = await jsonFetch<Record<string, any>>(
    "POST",
    `/projects/${projectId}/integrations`,
    {
      provider: "jira",
      config: {
        baseUrl: `https://${jiraHost}`,
        username: jiraEmail,
        projectKey: jiraProjectKey,
        maxResults: 10,
      },
      credentialBindingId: credential.json.id,
      description: "SAA-3882 FLOW-18 real Jira source",
    }
  );
  if (integration.status >= 300) {
    throw new Error(
      `integration create failed: HTTP ${integration.status} ${redact(integration.text).slice(0, 400)}`
    );
  }
  evidence.rows.push({
    rowId: "FLOW-18-jira-binding",
    flow: "FLOW-18",
    title: "Bind the Jira credential and integration to the project",
    route: `POST /projects/${projectId}/credentials|integrations`,
    target: "jira binding",
    action: "Bind secretRef:JIRA_BOARD_TOKEN and the decaf-ts.atlassian.net DECAF project to the project.",
    why: "A project-scoped intake only reads Jira when the effective integration and credential resolve.",
    screenshot: "",
    status: integration.status < 300 ? "driven" : "defect",
    proof: {
      credentialStatus: credential.status,
      integrationStatus: integration.status,
      secretRef: credential.json?.secretRef,
      projectKey: jiraProjectKey,
    },
  });

  if (EXTERNAL_STATIC) {
    await waitFor(async () => (await fetch(`${STATIC}/`)).ok, 30_000);
  } else {
    await startStatic();
  }

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    baseURL: STATIC,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  });
  await context.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  const boardRoute = `/board?projectId=${encodeURIComponent(projectId)}`;
  await page.goto(boardRoute, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 60_000 });
  await page.waitForSelector("[data-testid=board-intake-jira]", { timeout: 60_000 });
  await page.waitForSelector("[data-testid=board-columns]", { timeout: 60_000 });
  await dismissDevOverlay(page);
  evidence.console.push({ page: "/board", errors: [...errors] });

  const beforeTasks = (
    await jsonFetch<Array<Record<string, any>>>(
      "GET",
      `/tasks?source=jira&projectId=${encodeURIComponent(projectId)}`
    )
  ).json ?? [];

  await highlight(page, "[data-testid=board-intake-jira]", 214);
  await capture(
    page,
    {
      rowId: "FLOW-18-jira-intake",
      flow: "FLOW-18",
      title: "Board — run a real Jira intake",
      route: boardRoute,
      target: "[data-testid=board-intake-jira]",
      action: "Click the Intake Jira chip; POST /board/intake/jira?projectId=… pulls the real Jira issues bound to the project.",
      why: "This is the Jira half of FLOW-18: a real project-scoped Jira provider source, not a routing-only step.",
      status: "driven",
      proof: {
        provider: "jira",
        source: jiraSource,
        projectId,
        beforeCount: beforeTasks.length,
        tokenSource: jiraTokenName,
      },
    },
    "guide-214-board-jira-intake.png"
  );
  await clearHighlight(page);

  await dismissDevOverlay(page);
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/board/intake/jira") && res.request().method() === "POST",
      { timeout: 120_000 }
    ),
    page.locator("[data-testid=board-intake-jira]").click(),
  ]);
  const body = await response.json().catch(() => undefined);
  const afterTasks = (
    await jsonFetch<Array<Record<string, any>>>(
      "GET",
      `/tasks?source=jira&projectId=${encodeURIComponent(projectId)}`
    )
  ).json ?? [];
  const jiraKeys = afterTasks
    .map((task) => task?.externalId)
    .filter((key): key is string => typeof key === "string");
  const unscopedTasks = (
    await jsonFetch<Array<Record<string, any>>>("GET", "/tasks?source=jira")
  ).json ?? [];
  const importedProjectIds = Array.isArray(body?.imported)
    ? body.imported.map((row: Record<string, unknown>) => row.projectId ?? null)
    : undefined;
  console.error(
    redact(
      `intake response ${response.status()} body=${JSON.stringify(body).slice(0, 600)} scopedTasks=${afterTasks.length} unscopedTasks=${unscopedTasks.length} importedProjectIds=${JSON.stringify(importedProjectIds)}`
    )
  );
  await writeFile(
    join(EVIDENCE_DIR, "board-intake-jira-ui.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  );

  await page.waitForSelector("[data-testid^=board-card-]", { timeout: 60_000 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".harness-board__card")).some((card) =>
        /[A-Z][A-Z0-9_]*-\d+/.test(card.textContent ?? "")
      ),
    undefined,
    { timeout: 60_000 }
  );
  await page.waitForTimeout(800);
  await dismissDevOverlay(page);
  await highlight(page, "[data-testid=board-columns]", 215);
  await capture(
    page,
    {
      rowId: "FLOW-18-jira-intake-result",
      flow: "FLOW-18",
      title: "Jira intake imports issues into the board",
      route: boardRoute,
      target: "[data-testid=board-columns]",
      action: "The real project-scoped intake response returns imported Jira issues and the board reloads with source=jira cards showing their Jira keys.",
      why: "The intake must actually import and upsert real Jira issues, not just route a click.",
      status:
        response.status() === 201 || response.status() === 200 ? "driven" : "defect",
      proof: {
        status: response.status(),
        projectId,
        sourceId: body?.sourceId,
        imported: Array.isArray(body?.imported) ? body.imported.length : undefined,
        externalIds: Array.isArray(body?.imported)
          ? body.imported.map((row: Record<string, unknown>) => row.externalId)
          : undefined,
        importedProjectIds,
        afterCount: afterTasks.length,
        unscopedCount: unscopedTasks.length,
        boardJiraKeys: jiraKeys,
      },
    },
    "guide-215-board-jira-intake-result.png"
  );
  await clearHighlight(page);

  evidence.console.push({ page: "/board", errors: [...errors] });
  evidence.generatedAt = new Date().toISOString();
  await writeFile(
    join(EVIDENCE_DIR, "board-intake-jira-ui.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  );
  const result = evidence.rows.find(
    (row) => row.rowId === "FLOW-18-jira-intake-result"
  );
  console.log(
    `SAA-3882 Jira UI: ${evidence.rows.length} rows; imported=${
      (result?.proof as any)?.imported ?? 0
    }; boardKeys=${jiraKeys.length}; consoleErrors=${errors.length}`
  );
}

try {
  await main();
} catch (error) {
  evidence.console.push({ page: "fatal", errors: [redact(String(error))] });
  await writeFile(
    join(EVIDENCE_DIR, "board-intake-jira-ui.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  ).catch(() => undefined);
  console.error(redact(error instanceof Error ? error.stack ?? error.message : String(error)));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (staticServer) staticServer.kill("SIGTERM");
  if (server) await server.close().catch(() => undefined);
}
