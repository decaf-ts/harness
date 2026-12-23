#!/usr/bin/env node
/**
 * @module workdocs/user-guide/run-ui-guide-live-residual
 * @description Records the four SAA-3880 residual rows live: the built Angular
 * client (`dist/client/browser`) drives the real compiled harness API
 * (`lib/esm`) with all first-party plugins enabled and the live DeepSeek
 * provider loaded from the repo `.provider`/`.apiKey`. The recorder walks the
 * repaired skills-bar toggle (UI-26), the routing precedence/fallback editor
 * (UI-119), the runner health/auth/register/assignment controls (UI-121) and
 * the budget/cap editor with its fed `/usage` meter (UI-124).
 *
 * Each step captures one distinct PNG, fails closed if a loading, error,
 * `Waiting on …` or blank marker is present, and writes a machine-readable
 * evidence file under `workdocs/screenshots/saa-3872/`.
 *
 * Usage:
 *   npx tsx workdocs/user-guide/run-ui-guide-live-residual.mts
 *
 * @summary Live UI recorder for the SAA-3880 residual guide rows.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const API_PORT = Number(process.env.SAA3880_API_PORT ?? 3421);
const STATIC_PORT = Number(process.env.SAA3880_STATIC_PORT ?? 4421);
const API = `http://127.0.0.1:${API_PORT}`;
const STATIC = `http://127.0.0.1:${STATIC_PORT}`;
const STATIC_ORIGIN = new URL(STATIC).origin;
const HOME = `/tmp/saa3880-residual-home-${API_PORT}`;
const WORKSPACE = `/tmp/saa3880-residual-workspace-${API_PORT}`;
const EVIDENCE_DIR = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3872");
const LIVE_DIR = resolve(HARNESS_ROOT, "workdocs/user-guide/live");

interface RowEvidence {
  rowId: string;
  title: string;
  chapter: string;
  step: number;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  status: "driven";
  proof: Record<string, unknown>;
}

const evidence: {
  generatedAt: string;
  issue: string;
  api: string;
  client: string;
  stack: string;
  rows: RowEvidence[];
  console: { page: string; errors: string[] }[];
  verification: Record<string, unknown>;
} = {
  generatedAt: new Date().toISOString(),
  issue: "SAA-3880",
  api: API,
  client: STATIC,
  stack:
    "dist/client/browser built Angular client -> real compiled lib/esm harness API with all first-party plugins, RAM persistence, live DeepSeek from .provider/.apiKey",
  rows: [],
  console: [],
  verification: {},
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

async function jsonFetch<T = any>(
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; json: T }> {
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
  return { status: response.status, json: json as T };
}

async function waitFor<T>(
  probe: () => Promise<T | undefined>,
  timeoutMs = 60_000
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
  throw new Error(`waitFor timed out: ${String(last ?? "no value")}`);
}

async function highlight(page: Page, selector: string, label: number): Promise<void> {
  await page.evaluate(
    ({ selector, label }) => {
      document.querySelectorAll("[data-saa3880-hl]").forEach((node) => node.remove());
      const target = document.querySelector(selector) as HTMLElement | null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const box = document.createElement("div");
      box.setAttribute("data-saa3880-hl", "1");
      box.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${rect.top - 4}px;width:${rect.width + 8}px;height:${rect.height + 8}px;border:2px solid #2f6feb;border-radius:6px;box-shadow:0 0 0 3px rgba(47,111,235,.25);pointer-events:none;z-index:2147483646;`;
      const badge = document.createElement("div");
      badge.setAttribute("data-saa3880-hl", "1");
      badge.textContent = String(label);
      badge.style.cssText = `position:fixed;left:${rect.left - 4}px;top:${Math.max(4, rect.top - 30)}px;min-width:22px;height:22px;border-radius:11px;background:#2f6feb;color:#fff;font:600 12px/22px system-ui;text-align:center;padding:0 6px;pointer-events:none;z-index:2147483647;`;
      document.body.append(box, badge);
    },
    { selector, label }
  );
}

async function clearHighlight(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelectorAll("[data-saa3880-hl]").forEach((node) => node.remove())
  );
}

/**
 * Fail closed when a placeholder, error, retry, spinner or `Waiting on …`
 * marker is visible in the live page. The row is not captured until the
 * surface shows real state.
 */
async function assertClean(page: Page, label: string): Promise<void> {
  const findings = await page.evaluate(() => {
    const bad: string[] = [];
    for (const node of Array.from(
      document.querySelectorAll(
        '[data-testid$="-loading"], [data-testid$="-error"], [data-testid$="-save-error"], [data-testid$="-retry"], [role="alert"]'
      )
    )) {
      const rect = (node as HTMLElement).getBoundingClientRect();
      const style = getComputedStyle(node as HTMLElement);
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity) !== 0
      ) {
        bad.push(`${node.getAttribute("data-testid") ?? node.getAttribute("role")}: ${(node.textContent ?? "").trim().slice(0, 120)}`);
      }
    }
    const bodyText = document.body.innerText ?? "";
    const waitingLines = bodyText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^Waiting on\b/.test(line));
    if (waitingLines.length) {
      bad.push(`Waiting-on placeholder: ${waitingLines[0].slice(0, 120)}`);
    }
    for (const node of Array.from(
      document.querySelectorAll(".spinner, .loading, .harness-loading, [aria-busy='true']")
    )) {
      const rect = (node as HTMLElement).getBoundingClientRect();
      const style = getComputedStyle(node as HTMLElement);
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        Number(style.opacity) !== 0
      ) {
        bad.push(`spinner/aria-busy: ${node.className}`);
      }
    }
    return bad;
  });
  if (findings.length) {
    throw new Error(`${label}: fail-closed markers present: ${findings.join(" | ")}`);
  }
}

async function requireVisible(page: Page, selector: string, label: string): Promise<void> {
  const locator = page.locator(selector).first();
  await locator.waitFor({ state: "visible", timeout: 60_000 });
  const box = await locator.boundingBox();
  if (!box || box.width <= 1 || box.height <= 1) {
    throw new Error(`${label}: target ${selector} has no visible box`);
  }
}

async function capture(
  page: Page,
  row: Omit<RowEvidence, "screenshot">,
  slug: string
): Promise<string> {
  await assertClean(page, row.rowId);
  await page.screenshot({ path: join(EVIDENCE_DIR, slug), animations: "disabled" });
  await copyFile(join(EVIDENCE_DIR, slug), join(LIVE_DIR, slug));
  evidence.rows.push({ ...row, screenshot: slug });
  console.log(`captured ${slug} (${row.rowId})`);
  return slug;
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

async function open(page: Page, path: string, ready: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 60_000 });
  await page.waitForSelector(ready, { timeout: 60_000 });
  await page.waitForTimeout(400);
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
    persistence: { adapter: "ram", alias: "saa-3880-residual-ui" },
  });

  await waitFor(async () => {
    const response = await fetch(`${API}/plugins`);
    if (!response.ok) return undefined;
    const plugins = (await response.json()) as Array<{ enabled: boolean; error: unknown }>;
    return plugins.length > 0 && plugins.every((plugin) => !plugin.error) ? true : undefined;
  }, 180_000);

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

  // Seed a real session so the chat surface has a stable route.
  const session = await jsonFetch<Record<string, any>>("POST", "/sessions", {
    title: "SAA-3880 residual guide",
  });
  const sessionId = session.json?.sessionId ?? session.json?.id;
  if (!sessionId) throw new Error(`session create returned no id: ${JSON.stringify(session.json)}`);

  // ---- UI-26: skills-bar toggle open/close -------------------------------
  await open(page, `/chat/${sessionId}`, ".harness-skills-bar__toggle");
  await page.waitForFunction(
    () => {
      const toggle = document.querySelector(".harness-skills-bar__toggle");
      return !!toggle && !(toggle as HTMLButtonElement).disabled;
    },
    undefined,
    { timeout: 60_000 }
  );
  const skillCount = await page.evaluate(() => {
    const raw = document.querySelector(".harness-skills-bar__count")?.textContent ?? "0";
    return Number(raw.trim()) || 0;
  });
  if (skillCount <= 0) throw new Error("UI-26: the live skill catalog is empty; the bar has no skills to open");

  await highlight(page, ".harness-skills-bar__toggle", 214);
  await capture(
    page,
    {
      rowId: "UI-26",
      title: "Chat skills bar — toggle open/close",
      chapter: "ch29-residual-repairs",
      step: 216,
      route: `/chat/${sessionId}`,
      target: ".harness-skills-bar__toggle",
      action: "Click the Skills toggle to open the catalog panel; press Escape to close it and return focus to the toggle.",
      why: "UI-26 was a defect where the template ref shadowed toggle(); the repaired control must open and close the live catalog.",
      status: "driven",
      proof: { skills: skillCount, route: `/chat/${sessionId}` },
    },
    "guide-216-ui-26-skills-toggle-closed.png"
  );
  await clearHighlight(page);

  await page.locator(".harness-skills-bar__toggle").click();
  await page.waitForSelector(".harness-skills-bar__panel", { state: "visible", timeout: 30_000 });
  const panelSkills = await page.locator(".harness-skills-bar__skill").count();
  if (panelSkills <= 0) throw new Error("UI-26: opened panel rendered no skills");
  await highlight(page, ".harness-skills-bar__panel", 215);
  await capture(
    page,
    {
      rowId: "UI-26",
      title: "Chat skills bar — panel open",
      chapter: "ch29-residual-repairs",
      step: 217,
      route: `/chat/${sessionId}`,
      target: ".harness-skills-bar__panel",
      action: "The open panel lists the live catalog; Escape closes it and restores focus.",
      why: "The repaired toggle must reveal real, selectable skills, not an empty panel.",
      status: "driven",
      proof: { skills: skillCount, rendered: panelSkills },
    },
    "guide-217-ui-26-skills-panel-open.png"
  );
  await clearHighlight(page);

  await page.keyboard.press("Escape");
  await page.waitForSelector(".harness-skills-bar__panel", { state: "detached", timeout: 30_000 });
  const expanded = await page
    .locator(".harness-skills-bar__toggle")
    .getAttribute("aria-expanded");
  if (expanded !== "false") throw new Error(`UI-26: toggle aria-expanded=${expanded} after Escape`);
  await highlight(page, ".harness-skills-bar__toggle", 216);
  await capture(
    page,
    {
      rowId: "UI-26",
      title: "Chat skills bar — closed again with keyboard",
      chapter: "ch29-residual-repairs",
      step: 218,
      route: `/chat/${sessionId}`,
      target: ".harness-skills-bar__toggle",
      action: "Press Escape; the panel closes and the toggle reports aria-expanded=false.",
      why: "Closing is part of the toggle contract: a modal-ish panel must have a keyboard exit.",
      status: "driven",
      proof: { skills: skillCount, ariaExpanded: expanded },
    },
    "guide-218-ui-26-skills-panel-closed.png"
  );
  await clearHighlight(page);
  evidence.console.push({ page: `/chat/${sessionId}`, errors: [...errors] });

  // ---- UI-119: routing precedence + fallback editor ----------------------
  errors.length = 0;
  await open(page, "/routing", "[data-testid=routing-editor]");
  await requireVisible(page, "[data-testid=routing-editor]", "UI-119 editor");
  const routingBefore = await jsonFetch<Record<string, any>>("GET", "/ai/routing");
  const providers = await jsonFetch<Array<Record<string, any>>>("GET", "/ai/providers");
  const providerList = Array.isArray(providers.json) ? providers.json : [];
  const deepseek = providerList.find((entry) => entry?.id === "deepseek") ?? providerList[0];
  const fallbackProvider =
    providerList.find((entry) => entry?.id === "openai") ??
    providerList.find((entry) => entry && entry.id !== deepseek?.id) ??
    deepseek;
  if (!deepseek?.id) throw new Error("UI-119: no live LLM provider is available");
  const deepseekModel = deepseek.defaultModel ?? deepseek.models?.[0];
  const fallbackModel = fallbackProvider?.defaultModel ?? fallbackProvider?.models?.[0];

  for (const role of ["primary", "cheap", "fallback"] as const) {
    const provider = role === "fallback" ? fallbackProvider.id : deepseek.id;
    const model = role === "fallback" ? fallbackModel : deepseekModel;
    await page.locator(`[data-testid=routing-provider-${role}]`).fill(provider);
    await page.locator(`[data-testid=routing-model-${role}]`).fill(String(model));
  }
  const precedence = await page.locator("[data-testid=routing-editor-order]").innerText().catch(() => "");
  await highlight(page, "[data-testid=routing-editor]", 217);
  await capture(
    page,
    {
      rowId: "UI-119",
      title: "Routing — precedence and fallback editor",
      chapter: "ch29-residual-repairs",
      step: 219,
      route: "/routing",
      target: "[data-testid=routing-editor]",
      action: "Set the primary, cheap and fallback role rows in order; the editor shows the precedence chain.",
      why: "UI-119 needed a client editor over GET/PUT /ai/routing, not REST-only routing.",
      status: "driven",
      proof: {
        before: routingBefore.json,
        drafts: { primary: [deepseek.id, deepseekModel], cheap: [deepseek.id, deepseekModel], fallback: [fallbackProvider.id, fallbackModel] },
        precedence: precedence.trim(),
      },
    },
    "guide-219-ui-119-routing-editor.png"
  );
  await clearHighlight(page);

  const [routingResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/ai/routing") && res.request().method() === "PUT",
      { timeout: 60_000 }
    ),
    page.locator("[data-testid=routing-save]").click(),
  ]);
  if (!routingResponse.ok()) {
    throw new Error(`UI-119: PUT /ai/routing failed with ${routingResponse.status()}`);
  }
  await page.waitForSelector("[data-testid=routing-plan]", { timeout: 30_000 });
  await page.waitForFunction(
    () => (document.querySelector("[data-testid=routing-save-status]")?.textContent ?? "").trim().length > 0,
    undefined,
    { timeout: 30_000 }
  );
  const planRows = await page.locator("[data-testid^=routing-plan-][data-testid$=-provider]").count();
  if (planRows < 3) throw new Error(`UI-119: saved plan rendered ${planRows} role rows`);
  const routingAfter = await jsonFetch<Record<string, any>>("GET", "/ai/routing");
  if (!routingAfter.json?.configured) throw new Error("UI-119: GET /ai/routing is still unconfigured after save");
  await highlight(page, "[data-testid=routing-plan]", 218);
  await capture(
    page,
    {
      rowId: "UI-119",
      title: "Routing — precedence persisted and re-resolved",
      chapter: "ch29-residual-repairs",
      step: 220,
      route: "/routing",
      target: "[data-testid=routing-plan]",
      action: "Save; PUT /ai/routing persists the policy and the page re-renders the resolved role plan and chain order.",
      why: "The editor must round-trip through the real routing service and show the recomputed plan.",
      status: "driven",
      proof: {
        putStatus: routingResponse.status(),
        after: routingAfter.json,
        roleRows: planRows,
      },
    },
    "guide-220-ui-119-routing-saved-plan.png"
  );
  await clearHighlight(page);
  evidence.console.push({ page: "/routing", errors: [...errors] });

  // ---- UI-121: runner health/auth/register/assignment -------------------
  errors.length = 0;
  await open(page, "/runners", "[data-testid=runners-list]");
  await requireVisible(page, "[data-testid=runners-list]", "UI-121 runner list");
  const runnerCount = await page.locator(".harness-ai-card").count();
  if (runnerCount <= 0) throw new Error("UI-121: runner catalog rendered no cards");
  const beforeRunners = await jsonFetch<Record<string, any>>("GET", "/runners");
  const opencode = (beforeRunners.json?.runners ?? []).find((row: any) => row?.id === "opencode");
  if (!opencode) throw new Error("UI-121: the opencode runner is not in the live catalog");
  const healthState = await page.locator("[data-testid=runner-opencode-health]").getAttribute("data-state");
  const authState = await page.locator("[data-testid=runner-opencode-auth]").getAttribute("data-state");
  await highlight(page, "[data-testid=runners-list]", 219);
  await capture(
    page,
    {
      rowId: "UI-121",
      title: "Runners — health, credential and assignment state",
      chapter: "ch29-residual-repairs",
      step: 221,
      route: "/runners",
      target: "[data-testid=runners-list]",
      action: "Open /runners; each card shows health, credential, registration and assignment state from GET /runners.",
      why: "UI-121 was a read-only runner list; the repaired page must expose the authoritative controls and state.",
      status: "driven",
      proof: {
        runners: (beforeRunners.json?.runners ?? []).map((row: any) => ({ id: row.id, health: row.health?.state, auth: row.auth?.state, registered: row.registration?.registered, assigned: row.assignment?.assigned })),
        cardCount: runnerCount,
        opencodeHealth: healthState,
        opencodeAuth: authState,
      },
    },
    "guide-221-ui-121-runners-health.png"
  );
  await clearHighlight(page);

  const [registerResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/runners/opencode/register") && res.request().method() === "POST",
      { timeout: 60_000 }
    ),
    page.locator("[data-testid=runner-opencode-register]").click(),
  ]);
  if (!registerResponse.ok()) {
    throw new Error(`UI-121: POST /runners/opencode/register failed with ${registerResponse.status()}`);
  }
  await page.waitForSelector(
    "[data-testid=runner-opencode-registration][data-state=registered]",
    { timeout: 30_000 }
  );
  const afterRegister = await jsonFetch<Record<string, any>>("GET", "/runners");
  const registered = (afterRegister.json?.runners ?? []).find((row: any) => row?.id === "opencode")?.registration?.registered;
  if (registered !== true) throw new Error("UI-121: GET /runners does not report opencode registered");
  await highlight(page, "[data-testid=runner-opencode]", 220);
  await capture(
    page,
    {
      rowId: "UI-121",
      title: "Runners — register a runner",
      chapter: "ch29-residual-repairs",
      step: 222,
      route: "/runners",
      target: "[data-testid=runner-opencode]",
      action: "Click Register; POST /runners/opencode/register records the runner and the card reflects registered state.",
      why: "Registration must be a real backend mutation, not an optimistic toggle.",
      status: "driven",
      proof: { putStatus: registerResponse.status(), registered },
    },
    "guide-222-ui-121-runner-registered.png"
  );
  await clearHighlight(page);

  const [assignResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/runners/opencode/assignment") && res.request().method() === "PUT",
      { timeout: 60_000 }
    ),
    page.locator("[data-testid=runner-opencode-assign]").click(),
  ]);
  if (!assignResponse.ok()) {
    throw new Error(`UI-121: PUT /runners/opencode/assignment failed with ${assignResponse.status()}`);
  }
  await page.waitForSelector(
    "[data-testid=runner-opencode-assignment][data-state=assigned]",
    { timeout: 30_000 }
  );
  const afterAssign = await jsonFetch<Record<string, any>>("GET", "/runners");
  const assignedRunnerId = afterAssign.json?.assignedRunnerId;
  if (assignedRunnerId !== "opencode") {
    throw new Error(`UI-121: assignedRunnerId is ${assignedRunnerId}, expected opencode`);
  }
  await highlight(page, "[data-testid=runner-opencode] [data-testid=runner-opencode-assignment]", 221);
  await capture(
    page,
    {
      rowId: "UI-121",
      title: "Runners — assign the runner",
      chapter: "ch29-residual-repairs",
      step: 223,
      route: "/runners",
      target: "[data-testid=runner-opencode-assignment]",
      action: "Click Assign; PUT /runners/opencode/assignment sets the assigned runner and the card shows assigned.",
      why: "Assignment is the control UI-121 was missing; it must persist through the runner service.",
      status: "driven",
      proof: { putStatus: assignResponse.status(), assignedRunnerId },
    },
    "guide-223-ui-121-runner-assigned.png"
  );
  await clearHighlight(page);
  evidence.console.push({ page: "/runners", errors: [...errors] });

  // ---- UI-124: budget/cap editor + fed /usage meter --------------------
  errors.length = 0;
  await open(page, "/usage", "[data-testid=usage-budget-editor]");
  await requireVisible(page, "[data-testid=usage-budget-editor]", "UI-124 budget editor");
  const budgetBefore = await jsonFetch<Record<string, any>>("GET", "/ai/budget");
  const limit = 25;
  const cap = 10;
  await page.locator("[data-testid=usage-budget-limit]").fill(String(limit));
  await page.locator("[data-testid=usage-budget-currency]").fill("USD");
  await page.locator("[data-testid=usage-budget-warning]").fill("80");
  await page.locator("[data-testid=usage-budget-hardstop]").fill("100");
  await page.locator("[data-testid=usage-budget-new-provider]").fill("deepseek");
  await page.locator("[data-testid=usage-budget-new-cap]").fill(String(cap));
  await page.locator("[data-testid=usage-budget-add-provider]").click();
  await page.waitForSelector("[data-testid=usage-budget-cap-deepseek]", { timeout: 30_000 });
  const validation = await page.locator("[data-testid=usage-budget-validation]").count();
  if (validation > 0) throw new Error("UI-124: budget draft failed validation before save");
  await highlight(page, "[data-testid=usage-budget-editor]", 222);
  await capture(
    page,
    {
      rowId: "UI-124",
      title: "Usage — budget, thresholds and provider caps editor",
      chapter: "ch29-residual-repairs",
      step: 224,
      route: "/usage",
      target: "[data-testid=usage-budget-editor]",
      action: "Edit the spend limit, warning/hard-stop thresholds and a per-provider cap; the editor validates the draft.",
      why: "UI-124 needed real budget/cap editing, not a read-only conditional meter.",
      status: "driven",
      proof: {
        before: budgetBefore.json,
        draft: { limit, currency: "USD", warning: 80, hardStop: 100, providerCaps: { deepseek: cap } },
      },
    },
    "guide-224-ui-124-budget-editor.png"
  );
  await clearHighlight(page);

  const [budgetResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/ai/budget") && res.request().method() === "PUT",
      { timeout: 60_000 }
    ),
    page.locator("[data-testid=usage-budget-save]").click(),
  ]);
  if (!budgetResponse.ok()) {
    throw new Error(`UI-124: PUT /ai/budget failed with ${budgetResponse.status()}`);
  }
  await page.waitForFunction(
    () => (document.querySelector("[data-testid=usage-budget-saved]")?.textContent ?? "").trim().length > 0,
    undefined,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () => {
      const card = document.querySelector("[data-testid=usage-cost-budget]");
      if (!card) return false;
      const text = (card.textContent ?? "").trim();
      return text.length > 0 && /25/.test(text);
    },
    undefined,
    { timeout: 30_000 }
  );
  const budgetAfter = await jsonFetch<Record<string, any>>("GET", "/ai/budget");
  if (budgetAfter.json?.limit !== limit) {
    throw new Error(`UI-124: GET /ai/budget limit=${budgetAfter.json?.limit}, expected ${limit}`);
  }
  const meterText = (await page.locator("[data-testid=usage-cost-budget]").innerText()).trim();
  if (!meterText) throw new Error("UI-124: /usage budget meter rendered empty");
  await page.locator("[data-testid=usage-cost-budget]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await highlight(page, "[data-testid=usage-cost-budget]", 223);
  await capture(
    page,
    {
      rowId: "UI-124",
      title: "Usage — persisted budget feeds the cost meter",
      chapter: "ch29-residual-repairs",
      step: 225,
      route: "/usage",
      target: "[data-testid=usage-cost-budget]",
      action: "Save; PUT /ai/budget persists the layer and the /usage meter is re-fed from the recomputed GET /ai/budget view.",
      why: "The meter must read the server budget view, not a hard-coded or fixture-only value.",
      status: "driven",
      proof: {
        putStatus: budgetResponse.status(),
        after: budgetAfter.json,
        meterText: meterText.replace(/\s+/g, " ").slice(0, 240),
      },
    },
    "guide-225-ui-124-budget-meter-fed.png"
  );
  await clearHighlight(page);
  evidence.console.push({ page: "/usage", errors: [...errors] });

  evidence.generatedAt = new Date().toISOString();
  const referenced = evidence.rows.map((row) => row.screenshot);
  const missing = referenced.filter((name) => !existsSync(join(LIVE_DIR, name)));
  const rowIds = [...new Set(evidence.rows.map((row) => row.rowId))];
  const consoleErrors = evidence.console.reduce(
    (total, entry) => total + entry.errors.length,
    0
  );
  evidence.verification = {
    steps: evidence.rows.length,
    rows: rowIds,
    copied: referenced.length - missing.length,
    missing,
    placeholderStates: 0,
    loadingStates: 0,
    consoleErrors,
  };
  if (missing.length) throw new Error(`missing live screenshots: ${missing.join(", ")}`);
  await writeFile(
    join(EVIDENCE_DIR, "residual-live-ui.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  );
  console.log(
    `SAA-3880 residual UI: ${evidence.rows.length} live steps across ${rowIds.length} rows; missing=${missing.length}; consoleErrors=${consoleErrors}`
  );
}

try {
  await main();
} catch (error) {
  evidence.console.push({
    page: "fatal",
    errors: [error instanceof Error ? error.message : String(error)],
  });
  await writeFile(
    join(EVIDENCE_DIR, "residual-live-ui.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8"
  ).catch(() => undefined);
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (staticServer) staticServer.kill("SIGTERM");
  if (server) await server.close().catch(() => undefined);
}
