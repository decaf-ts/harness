#!/usr/bin/env node
/**
 * @module workdocs/user-guide/run-ui-guide-live-extras
 * @description Records the two live guide surfaces SAA-3871 adds on top of the
 * SAA-3803 UI row captures: a real GitHub board intake (FLOW-18 GitHub half) and
 * the terminal interaction surface answering/approving/cancelling a live
 * question or approval (FLOW-15, UI-76..80).
 *
 * The script boots the REAL compiled harness from `lib/esm` with every
 * first-party plugin, the live DeepSeek provider (read from `.provider` +
 * `.apiKey`, never logged) and a real GitHub token from the environment. It
 * registers a deterministic approval-requiring probe tool and uses the terminal
 * plugin's real question service so both interactions are genuine terminal
 * rows, not fixtures. Playwright then drives the BUILT Angular client served
 * from `dist/client/browser` and captures one distinct screenshot per step.
 *
 * Usage:
 *   npx tsx workdocs/user-guide/run-ui-guide-live-extras.mts
 *
 * Writes:
 *   workdocs/screenshots/saa-3871/guide-208-board-github-intake.png
 *   workdocs/screenshots/saa-3871/guide-209-terminal-interaction-pending.png
 *   workdocs/screenshots/saa-3871/guide-210-terminal-interaction-approved.png
 *   workdocs/screenshots/saa-3871/guide-211-terminal-interaction-cancelled.png
 *   workdocs/screenshots/saa-3871/guide-212-terminal-question-answered.png
 *   workdocs/screenshots/saa-3871/live-extras.json
 *   copies under workdocs/user-guide/live/
 *
 * @summary Live recorder for the SAA-3871 GitHub intake and terminal
 * interaction guide steps.
 */

import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const API_PORT = Number(process.env.SAA3871_API_PORT ?? 3299);
const STATIC_PORT = Number(process.env.SAA3871_STATIC_PORT ?? 4320);
const API = `http://127.0.0.1:${API_PORT}`;
const STATIC = `http://127.0.0.1:${STATIC_PORT}`;
const HOME = `/tmp/saa3871-harness-home-${API_PORT}`;
const WORKSPACE = `/tmp/saa3871-workspace-${API_PORT}`;
const EVIDENCE_DIR = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3871");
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
  llmLive: boolean;
  github: { owner: string; repo: string; tokenSource: string | null };
  rows: RowEvidence[];
  console: { page: string; errors: string[] }[];
} = {
  generatedAt: new Date().toISOString(),
  api: API,
  client: STATIC,
  llmLive: false,
  github: { owner: "", repo: "", tokenSource: null },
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

function readSecret(name: string): string | undefined {
  const file = join(HARNESS_ROOT, name);
  if (!existsSync(file)) return undefined;
  const value = readFileSync(file, "utf8").trim();
  return value.length ? value : undefined;
}

function githubToken(): { name: string; value: string } | undefined {
  const candidates: Array<[string, string | undefined]> = [
    ["GITHUB_MCP_TOKEN", process.env.GITHUB_MCP_TOKEN],
    ["HARNESS_GITHUB_TOKEN", process.env.HARNESS_GITHUB_TOKEN],
    ["GITHUB_TOKEN", process.env.GITHUB_TOKEN],
    ["GH_TOKEN", process.env.GH_TOKEN],
  ];
  for (const [name, value] of candidates) {
    const trimmed = (value ?? "").trim();
    if (trimmed) return { name, value: trimmed };
  }
  return undefined;
}

const providerUrl = readSecret(".provider");
const apiKey = readSecret(".apiKey");
const token = githubToken();
const owner = process.env.SAA3871_GITHUB_OWNER ?? "decaf-ts";
const repo = process.env.SAA3871_GITHUB_REPO ?? "decaf-ts";
const llmLive = Boolean(providerUrl && apiKey);

process.env.HARNESS__HOME = HOME;
process.env.P9V_HARNESS_HOME = HOME;
process.env.HARNESS__PORT = String(API_PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__GUARD = "ask";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = STATIC;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE;
process.env.TERMINAL__APPROVAL__TIMEOUT_MS = "90000";
if (llmLive) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = providerUrl;
  process.env.HARNESS__LLM__API_KEY = apiKey;
  process.env.HARNESS__LLM__MODEL = "DeepSeek-V4.1-Flash";
}
if (token) {
  process.env[token.name] = token.value;
  process.env.DEVOPS__GITHUB__TOKEN = token.value;
  process.env.DEVOPS__GITHUB__OWNER = owner;
  process.env.DEVOPS__GITHUB__REPO = repo;
  evidence.github = { owner, repo, tokenSource: token.name };
}
evidence.llmLive = llmLive;

function redact(value: string): string {
  return token ? value.split(token.value).join("***REDACTED***") : value;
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

interface ProbeTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  requiresApproval: boolean;
  calls: number;
  definition(): Record<string, unknown>;
  execute(args: Record<string, unknown>): Promise<{ content: string }>;
}

function probeTool(name = "saa3871_live_probe"): ProbeTool {
  return {
    name,
    description: "SAA-3871 live approval probe (real terminal interaction)",
    parameters: { type: "object", additionalProperties: true },
    requiresApproval: true,
    calls: 0,
    definition() {
      return {
        name: this.name,
        description: this.description,
        parameters: this.parameters,
        requiresApproval: true,
      };
    },
    async execute() {
      this.calls += 1;
      return { content: "saa3871-probe-ran" };
    },
  };
}

async function highlight(page: Page, selector: string, label: number): Promise<void> {
  await page.evaluate(
    ({ selector, label }) => {
      document.querySelectorAll("[data-saa3871-hl]").forEach((node) => node.remove());
      const target = document.querySelector(selector) as HTMLElement | null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const box = document.createElement("div");
      box.setAttribute("data-saa3871-hl", "1");
      box.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${rect.top - 4}px;width:${rect.width + 8}px;height:${rect.height + 8}px;border:2px solid #2f6feb;border-radius:6px;box-shadow:0 0 0 3px rgba(47,111,235,.25);pointer-events:none;z-index:2147483646;`;
      const badge = document.createElement("div");
      badge.setAttribute("data-saa3871-hl", "1");
      badge.textContent = String(label);
      badge.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${Math.max(4, rect.top - 30)}px;min-width:22px;height:22px;border-radius:11px;background:#2f6feb;color:#fff;font:600 12px/22px system-ui;text-align:center;padding:0 6px;pointer-events:none;z-index:2147483647;`;
      document.body.append(box, badge);
    },
    { selector, label }
  );
}

async function clearHighlight(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelectorAll("[data-saa3871-hl]").forEach((node) => node.remove())
  );
}

async function capture(
  page: Page,
  row: Omit<RowEvidence, "screenshot">,
  slug: string
): Promise<string> {
  await page.screenshot({ path: join(EVIDENCE_DIR, slug), animations: "disabled" });
  await copyFile(join(EVIDENCE_DIR, slug), join(LIVE_DIR, slug));
  evidence.rows.push({ ...row, screenshot: `saa-3871/${slug}` });
  return `saa-3871/${slug}`;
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
    persistence: { adapter: "ram", alias: "saa-3871-ui-extras" },
  });

  await waitFor(async () => {
    const response = await fetch(`${API}/plugins`);
    if (!response.ok) return undefined;
    const plugins = (await response.json()) as Array<{ enabled: boolean; error: unknown }>;
    return plugins.every((plugin) => !plugin.error) ? true : undefined;
  }, 120_000);

  const coreModule = await import(
    pathToFileURL(join(HARNESS_ROOT, "node_modules", "@decaf-ts", "core", "lib", "esm", "index.js")).href
  );
  const registry = coreModule.Service.get("harness-tools") as {
    register(tool: unknown): () => void;
    execute(
      sessionId: string,
      batch: Array<{ id: string; name: string; args?: Record<string, unknown> }>
    ): Promise<unknown[]>;
  };
  const questions = coreModule.Service.get("harness-terminal-questions") as {
    ask(
      sessionId: string,
      request: { questions: Array<Record<string, unknown>> }
    ): Promise<{ answers: Array<Record<string, unknown>> }>;
  };
  const probe = probeTool();
  registry.register(probe);

  await startStatic();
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

  const open = async (route: string, selector: string) => {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });
    await page.waitForSelector(selector, { timeout: 60_000 });
  };

  // ── Terminal interactions: approve ────────────────────────────────────────
  const approvedSession = (
    await jsonFetch<Record<string, any>>("POST", "/sessions", { title: "SAA-3871 terminal approval" })
  ).json.sessionId as string;
  const running = registry.execute(approvedSession, [
    { id: "saa3871-approval", name: probe.name, args: {} },
  ]);
  const pendingApproval = await waitFor(async () => {
    const rows = (
      await jsonFetch<Array<Record<string, any>>>(
        "GET",
        `/terminal/interactions?sessionId=${approvedSession}`
      )
    ).json;
    return rows.find((row) => row.kind === "approval" && row.status === "pending");
  });
  await open(`/terminal/${approvedSession}`, ".terminal-surface");
  await page.waitForSelector(".terminal-approval__button--allow", { timeout: 30_000 });
  await highlight(page, ".terminal-approval", 210);
  await capture(
    page,
    {
      rowId: "FLOW-15-terminal-pending",
      flow: "FLOW-15",
      title: "Terminal — a live approval waits for the operator",
      route: `/terminal/${approvedSession}`,
      target: ".terminal-approval",
      action: "Open the terminal for the session; the pending approval renders with Allow once / Reject / Cancel.",
      why: "The terminal is where an agent pauses for a human decision; the row is the live interaction, not the shell chrome.",
      status: "driven",
      proof: { interactionId: pendingApproval.id, kind: pendingApproval.kind, status: pendingApproval.status },
    },
    "guide-209-terminal-interaction-pending.png"
  );
  await clearHighlight(page);
  await page.locator(".terminal-approval__button--allow").click();
  await waitFor(async () => {
    const row = (
      await jsonFetch<Record<string, any>>(
        "GET",
        `/terminal/interactions/${pendingApproval.id}`
      )
    ).json;
    return row?.status === "approved" ? row : undefined;
  });
  const settledApproval = (
    await jsonFetch<Record<string, any>>("GET", `/terminal/interactions/${pendingApproval.id}`)
  ).json;
  await highlight(page, ".terminal-surface", 211);
  await capture(
    page,
    {
      rowId: "FLOW-15-terminal-approved",
      flow: "FLOW-15",
      title: "Terminal — approve the pending interaction",
      route: `/terminal/${approvedSession}`,
      target: ".terminal-surface",
      action: "Click Allow once; POST /terminal/interactions/:id/answer records the approval and the tool runs.",
      why: "Approving from the terminal is the UI half of API-P-TerminalController-35.",
      status: "driven",
      proof: { interactionId: settledApproval.id, status: settledApproval.status, answer: settledApproval.answer },
    },
    "guide-210-terminal-interaction-approved.png"
  );
  await clearHighlight(page);
  const approvedResults = (await running) as Array<Record<string, any>>;
  evidence.rows.push({
    rowId: "FLOW-15-terminal-approval-tool-result",
    flow: "FLOW-15",
    title: "Approved tool actually executes",
    route: "server",
    target: "harness-tools registry",
    action: "The parked probe tool resumes after approval.",
    why: "Proves the answer is not cosmetic; the tool ran exactly once.",
    screenshot: "saa-3871/guide-210-terminal-interaction-approved.png",
    status: "driven",
    proof: { calls: probe.calls, result: approvedResults },
  });

  // ── Terminal interactions: cancel ────────────────────────────────────────
  const cancelledSession = (
    await jsonFetch<Record<string, any>>("POST", "/sessions", { title: "SAA-3871 terminal cancel" })
  ).json.sessionId as string;
  const cancelling = registry
    .execute(cancelledSession, [{ id: "saa3871-cancel", name: probe.name, args: {} }])
    .catch((error: unknown) => [{ cancelled: true, error: String(error) }]);
  const pendingCancel = await waitFor(async () => {
    const rows = (
      await jsonFetch<Array<Record<string, any>>>(
        "GET",
        `/terminal/interactions?sessionId=${cancelledSession}`
      )
    ).json;
    return rows.find((row) => row.kind === "approval" && row.status === "pending");
  });
  await open(`/terminal/${cancelledSession}`, ".terminal-approval__button--cancel");
  await page.locator(".terminal-approval__button--cancel").click();
  await waitFor(async () => {
    const row = (
      await jsonFetch<Record<string, any>>(
        "GET",
        `/terminal/interactions/${pendingCancel.id}`
      )
    ).json;
    return row?.status === "cancelled" ? row : undefined;
  });
  const settledCancel = (
    await jsonFetch<Record<string, any>>("GET", `/terminal/interactions/${pendingCancel.id}`)
  ).json;
  await cancelling;
  await highlight(page, ".terminal-surface", 212);
  await capture(
    page,
    {
      rowId: "FLOW-15-terminal-cancelled",
      flow: "FLOW-15",
      title: "Terminal — cancel the pending interaction",
      route: `/terminal/${cancelledSession}`,
      target: ".terminal-surface",
      action: "Click Cancel; POST /terminal/interactions/:id/cancel settles the row and the parked tool stays unexecuted.",
      why: "Cancelling is the third terminal action FLOW-15 requires (API-P-TerminalController-37).",
      status: "driven",
      proof: { interactionId: settledCancel.id, status: settledCancel.status, reason: settledCancel.reason },
    },
    "guide-211-terminal-interaction-cancelled.png"
  );
  await clearHighlight(page);

  // ── Terminal question: answer ────────────────────────────────────────────
  const questionSession = (
    await jsonFetch<Record<string, any>>("POST", "/sessions", { title: "SAA-3871 terminal question" })
  ).json.sessionId as string;
  const asking = questions.ask(questionSession, {
    questions: [
      {
        header: "Live guide check",
        question: "Which terminal action should the guide record?",
        options: [
          { label: "Answer", description: "Submit a selected answer." },
          { label: "Skip", description: "Leave the question untouched." },
        ],
      },
    ],
  });
  const pendingQuestion = await waitFor(async () => {
    const rows = (
      await jsonFetch<Array<Record<string, any>>>(
        "GET",
        `/terminal/interactions?sessionId=${questionSession}`
      )
    ).json;
    return rows.find((row) => row.kind === "question" && row.status === "pending");
  });
  await open(`/terminal/${questionSession}`, ".terminal-question");
  await page.locator(".terminal-question__control").first().check();
  await highlight(page, ".terminal-question", 213);
  await capture(
    page,
    {
      rowId: "FLOW-15-terminal-question-pending",
      flow: "FLOW-15",
      title: "Terminal — answer an agent question",
      route: `/terminal/${questionSession}`,
      target: ".terminal-question",
      action: "Select an option and click Submit answer; the real answer endpoint settles the question.",
      why: "Answering a question is the non-approval half of the terminal interaction surface.",
      status: "driven",
      proof: { interactionId: pendingQuestion.id, kind: pendingQuestion.kind, status: pendingQuestion.status },
    },
    "guide-212-terminal-question-answered.png"
  );
  await clearHighlight(page);
  await page.locator(".terminal-question__button--primary").click();
  await waitFor(async () => {
    const row = (
      await jsonFetch<Record<string, any>>(
        "GET",
        `/terminal/interactions/${pendingQuestion.id}`
      )
    ).json;
    return row?.status === "answered" ? row : undefined;
  });
  const settledQuestion = (
    await jsonFetch<Record<string, any>>("GET", `/terminal/interactions/${pendingQuestion.id}`)
  ).json;
  await asking;
  evidence.rows.push({
    rowId: "FLOW-15-terminal-question-answered",
    flow: "FLOW-15",
    title: "Answered question settles",
    route: `/terminal/${questionSession}`,
    target: "terminal question",
    action: "Submitted the selected option through the terminal surface.",
    why: "Proves the answer round-trips through API-P-TerminalController-35.",
    screenshot: "saa-3871/guide-212-terminal-question-answered.png",
    status: "driven",
    proof: { interactionId: settledQuestion.id, status: settledQuestion.status, answer: settledQuestion.answer },
  });

  // ── Board GitHub intake (FLOW-18) ────────────────────────────────────────
  await open("/board", "[data-testid=board-intake-github]");
  evidence.console.push({ page: "/board", errors: [...errors] });
  const beforeTasks = (
    await jsonFetch<Array<Record<string, any>>>("GET", "/tasks?source=github")
  ).json ?? [];
  await highlight(page, "[data-testid=board-intake-github]", 208);
  await capture(
    page,
    {
      rowId: "FLOW-18-github-intake",
      flow: "FLOW-18",
      title: "Board — run a real GitHub intake",
      route: "/board",
      target: "[data-testid=board-intake-github]",
      action: "Click the GitHub intake chip; POST /board/intake/github pulls the configured repository issues.",
      why: "This is the GitHub half of FLOW-18: a real provider source, not a routing-only step.",
      status: token ? "driven" : "residual",
      proof: { provider: "github", owner, repo, tokenSource: token?.name ?? null, beforeCount: beforeTasks.length },
    },
    "guide-208-board-github-intake.png"
  );
  await clearHighlight(page);
  if (token) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/board/intake/github") && res.request().method() === "POST",
        { timeout: 90_000 }
      ),
      page.locator("[data-testid=board-intake-github]").click(),
    ]);
    const body = await response.json().catch(() => undefined);
    const afterTasks = (
      await jsonFetch<Array<Record<string, any>>>("GET", "/tasks?source=github")
    ).json ?? [];
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: join(EVIDENCE_DIR, "guide-208b-board-github-intake-result.png"),
      animations: "disabled",
    });
    evidence.rows.push({
      rowId: "FLOW-18-github-intake-result",
      flow: "FLOW-18",
      title: "GitHub intake imports issues into the board",
      route: "/board",
      target: "board columns",
      action: "The intake response returns imported rows and the board reloads with source=github tasks.",
      why: "The intake must actually import and upsert real GitHub issues, not just route a click.",
      screenshot: "saa-3871/guide-208b-board-github-intake-result.png",
      status: response.status() === 201 || response.status() === 200 ? "driven" : "residual",
      proof: {
        status: response.status(),
        sourceId: body?.sourceId,
        imported: Array.isArray(body?.imported) ? body.imported.length : undefined,
        skipped: body?.skipped,
        externalIds: Array.isArray(body?.imported)
          ? body.imported.map((row: Record<string, unknown>) => row.externalId)
          : undefined,
        afterCount: afterTasks.length,
      },
    });
  }

  evidence.console.push({ page: "/terminal", errors: [...errors] });
  evidence.generatedAt = new Date().toISOString();
  await writeFile(
    join(EVIDENCE_DIR, "live-extras.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  );
  console.log(
    `SAA-3871 extras: ${evidence.rows.length} rows; github=${evidence.rows.find((row) => row.rowId === "FLOW-18-github-intake-result")?.status ?? "not-run"}; consoleErrors=${errors.length}`
  );
}

try {
  await main();
} catch (error) {
  evidence.console.push({ page: "fatal", errors: [redact(String(error))] });
  await writeFile(
    join(EVIDENCE_DIR, "live-extras.json"),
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
