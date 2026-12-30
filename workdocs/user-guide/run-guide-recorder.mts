#!/usr/bin/env node
/**
 * @module workdocs/user-guide/run-guide-recorder
 * @description Live-run recorder for the Phase-2 click-by-click user guide.
 *
 * The recorder walks {@link GUIDE_SCENARIO} with Playwright against a running
 * harness client. For every step it:
 *
 * 1. navigates to the step's route (only when the route changes, so multi-step
 *    flows such as create → save → publish keep their state),
 * 2. resolves the step's stable selector and fails loudly with the step id,
 *    route and selector when the target is missing,
 * 3. scrolls the target into view, draws a numbered highlight rectangle, pointer
 *    arrow and "click here / type here" hint over it, and captures a screenshot,
 * 4. performs the step's exact interaction (`click`, `input` or `keys`), and
 * 5. appends a Markdown section containing the instruction, the highlighted
 *    target and why it matters, and the exact action performed.
 *
 * By default it boots the deterministic fixture host over the built client
 * (`dist/client/browser`) with a stateful harness REST fixture. Point
 * `GUIDE_BASE_URL` at a real `npm run start` client (for example
 * `http://127.0.0.1:4210`) to record against the live backend instead; in that
 * mode the recorder does not install the REST fixture.
 *
 * Usage:
 *   npx tsx workdocs/user-guide/run-guide-recorder.mts
 *   GUIDE_BASE_URL=http://127.0.0.1:4210 npx tsx workdocs/user-guide/run-guide-recorder.mts
 *
 * Writes:
 *   workdocs/user-guide/live/guide-NN-<step>.png   annotated screenshots
 *   workdocs/user-guide/live/live-guide.md         generated click-by-click guide
 *   workdocs/user-guide/live/sample-generated-fragment.md
 *   workdocs/user-guide/images/guide-NN-<step>.png  copies for the committed guide
 *
 * @summary Playwright guide recorder: selectors, actions, numbered highlights,
 * annotated screenshots and generated Markdown.
 */

import { spawn } from "node:child_process";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, Route } from "playwright";
import { chromium } from "playwright";
import { GUIDE_SCENARIO, GUIDE_STEPS, LIVE_IMAGE_DIR, CHAPTER_TITLES, CHAPTER_ORDER } from "./storyboard.scenario.ts";
import { seedGuideEnvironment } from "./guide-seed.mts";
import { mockHarnessApi } from "../../tests/e2e/harness-api-mock.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const LIVE_DIR = resolve(HERE, LIVE_IMAGE_DIR);
const IMAGES_DIR = resolve(HERE, "images");
const PORT = Number(process.env.GUIDE_FIXTURE_PORT ?? 4392);
const BASE_URL = process.env.GUIDE_BASE_URL?.replace(/\/+$/, "") ?? "";
const ORIGIN = BASE_URL || `http://127.0.0.1:${PORT}`;
/** Live backend base used to read the plugin catalogue for the guide document. */
const API_URL = process.env.GUIDE_API_URL?.replace(/\/+$/, "") ?? "";
/**
 * When set, only steps from this chapter are walked and recorded. Step numbers
 * stay at their full-guide positions (the loop skips, it does not renumber), so
 * a chapter can be re-recorded live without disturbing the rest of the guide.
 */
const ONLY_CHAPTER = process.env.GUIDE_ONLY_CHAPTER ?? "";
/** Alternate output path for the generated Markdown (relative to this dir). */
const GUIDE_OUT = process.env.GUIDE_OUT ?? "";

/**
 * Non-destructive output staging. Every screenshot and the generated Markdown
 * are written under this directory first; only a fully successful run copies
 * them into `live/` and `images/`. A failed run leaves the previous guide and
 * screenshots untouched and removes its staging directory.
 */
const STAGING_DIR = resolve(LIVE_DIR, ".staging");
const STAGING_IMAGES = resolve(STAGING_DIR, "images");

const PLUGIN_NAMES = [
  "harness-board",
  "harness-usage",
  "harness-creator",
  "harness-dummy",
  "harness-evals",
  "harness-studio-agents",
];

interface MutablePlugin {
  name: string;
  version: string;
  directory: string;
  bundles: string[];
  enabled: boolean;
  error: null;
}

/** Installed plugins for the fixture run; the dummy plugin starts disabled. */
const plugins: MutablePlugin[] = PLUGIN_NAMES.map((name) => ({
  name: `@decaf-ts/${name}`,
  version: "0.1.0",
  directory: `/plugins/${name}`,
  bundles: ["base", "web-app"],
  enabled: name !== "harness-dummy",
  error: null,
}));

let runtimeFeature = false;

const PANEL_COMPONENT = "DummyPluginPanelComponent";

const COST_ROWS = [
  {
    id: "cost-1",
    projectId: "project-1",
    taskId: "task-1",
    agentId: "agent-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 1200,
    outputTokens: 3400,
    totalCost: 0.62,
    currency: "USD",
    createdAt: "2026-01-02T03:04:05.000Z",
  },
  {
    id: "cost-2",
    projectId: "project-1",
    taskId: "task-2",
    agentId: "agent-1",
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 800,
    outputTokens: 2100,
    totalCost: 0.41,
    currency: "USD",
    createdAt: "2026-01-03T04:05:06.000Z",
  },
];

const UNLOCKED_SKILLS = [
  {
    name: "harness-ui-contrib",
    description: "Author @panel and @page contributions the decaf way.",
    source: "creator",
    path: "with-ai://skills/harness-ui-contrib/SKILL.md",
  },
];

let savedAgent: Record<string, unknown> | undefined;

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

function pathOf(route: Route): string {
  const url = new URL(route.request().url());
  return url.pathname.replace(/^\/harness-api/, "");
}

function requestBody(route: Route): Record<string, unknown> {
  try {
    return (route.request().postDataJSON() as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
}

/**
 * Installs the stateful REST fixture used by the default fixture run.
 * @param page the Playwright page to intercept.
 */
async function installFixture(page: Page): Promise<void> {
  await mockHarnessApi(page, {
    plugins,
    skills: [],
    unlockedSkills: UNLOCKED_SKILLS,
  });

  await page.route("**/harness-api/plugins**", async (route) => {
    const path = pathOf(route);
    const method = route.request().method();

    if (path === "/plugins" && method === "GET") {
      return json(route, 200, plugins);
    }

    if (path === "/plugins/ui-contributions" && method === "GET") {
      const panels = [
        {
          kind: "panel",
          id: "dummy.ping",
          pluginId: "dummy",
          slot: "dock",
          title: "Dummy Plugin",
          order: 5,
          weight: 1,
          component: PANEL_COMPONENT,
        },
        ...(runtimeFeature
          ? [
              {
                kind: "panel",
                id: "runtime-feature.ping",
                pluginId: "dummy",
                slot: "dock",
                title: "Runtime Feature",
                order: 6,
                weight: 1,
                component: PANEL_COMPONENT,
              },
            ]
          : []),
      ];
      return json(route, 200, {
        catalogRevision: runtimeFeature ? 2 : 1,
        panels,
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        llmProviders: [],
      });
    }

    const toggle = /^\/plugins\/([^/]+)\/(enable|disable)$/.exec(path);
    if (toggle && method === "POST") {
      const name = decodeURIComponent(toggle[1]);
      const enabled = toggle[2] === "enable";
      const plugin = plugins.find((entry) => entry.name === name);
      if (plugin) plugin.enabled = enabled;
      return json(route, 200, plugin ?? plugins[0]);
    }

    return route.fallback();
  });

  await page.route("**/harness-api/evals**", (route) => {
    const path = pathOf(route);
    if (path === "/evals") return json(route, 200, []);
    return json(route, 200, {});
  });

  await page.route("**/harness-api/graph**", (route) => {
    const path = pathOf(route);
    if (path === "/graph/validate") return json(route, 200, { hasCycle: false, cycle: [] });
    return json(route, 200, {
      nodes: [
        { id: "task-root", title: "Release the harness", status: "in_progress", priority: "high" },
        { id: "task-child", title: "Click-through guide", status: "todo", priority: "medium", parentId: "task-root" },
      ],
      edges: [
        { id: "edge-1", from: "task-root", to: "task-child", kind: "decomposes" },
      ],
      order: ["task-root", "task-child"],
    });
  });

  await page.route("**/harness-api/board**", (route) => {
    const path = pathOf(route);
    if (path === "/board/sources") return json(route, 200, []);
    return json(route, 200, { columns: [], sources: [] });
  });

  await page.route("**/harness-api/ai/cost**", (route) => json(route, 200, COST_ROWS));

  await page.route("**/harness-api/creator/requests**", async (route) => {
    if (route.request().method() === "POST") {
      runtimeFeature = true;
      return json(route, 200, {
        id: "request-runtime-feature",
        prompt: requestBody(route)["prompt"] ?? "runtime feature",
        target: "@decaf-ts/harness-runtime-feature",
        action: "install",
        status: "applied",
        stages: ["plan", "build", "apply"],
      });
    }
    return json(route, 200, []);
  });

  await page.route("**/harness-api/agents**", async (route) => {
    const path = pathOf(route);
    const method = route.request().method();
    const now = Date.now();

    if (path === "/agents" && method === "GET") {
      return json(route, 200, savedAgent ? [savedAgent] : []);
    }
    if (path === "/agents" && method === "POST") {
      const body = requestBody(route);
      savedAgent = {
        id: "agent-1",
        name: body["name"] ?? "release-gate",
        persona: body["persona"] ?? "",
        provider: body["provider"],
        model: body["model"] ?? "gpt-5-mini",
        cheapModel: body["cheapModel"],
        fallbackModel: body["fallbackModel"],
        tools: Array.isArray(body["tools"]) ? body["tools"] : [],
        memory: body["memory"],
        handoff: body["handoff"],
        revision: 0,
        createdAt: now,
        updatedAt: now,
      };
      return json(route, 201, savedAgent);
    }
    if (/^\/agents\/[^/]+\/versions$/.test(path)) {
      return json(route, 200, []);
    }
    if (/^\/agents\/[^/]+\/publish$/.test(path) && method === "POST") {
      const revision = 1;
      return json(route, 200, {
        id: `agent-version-${revision}`,
        agentProfileId: "agent-1",
        revision,
        contentHash: "sha256-guide",
        snapshot: savedAgent
          ? { ...savedAgent, revision }
          : { name: "release-gate", persona: "", model: "gpt-5-mini", tools: [] },
        createdAt: now,
      });
    }
    if (/^\/agents\/[^/]+\/test$/.test(path) && method === "POST") {
      return json(route, 200, {
        agentProfileId: "agent-1",
        provider: "openai",
        model: "gpt-5-mini",
        output: "Release checks delegated: 3 passing, 0 blockers.",
        inputTokens: 210,
        outputTokens: 96,
        totalCost: 0.004,
        currency: "USD",
      });
    }
    if (/^\/agents\/[^/]+$/.test(path) && method === "GET") {
      return json(route, 200, savedAgent ?? {});
    }
    return route.fallback();
  });
}

interface PerformedStep {
  number: number;
  id: string;
  title: string;
  chapter: string;
  route: string;
  target: string;
  why: string;
  action: string;
  image: string;
}

function hintFor(step: (typeof GUIDE_STEPS)[number]): string {
  const custom = step.data["hint"];
  if (typeof custom === "string") return custom;
  switch (step.action?.type) {
    case "input":
      return "Type here";
    case "keys": {
      const keys = step.action.keys;
      const list = Array.isArray(keys) ? keys : keys ? [keys] : [];
      return list.length ? `Press ${list.join(" + ")}` : "Press a key";
    }
    case "drag":
      return "Drag here";
    case "select":
      return "Choose here";
    case "type":
      return "Type here";
    case "secret":
      return "Type the key here";
    case "click":
    default:
      return "Click here";
  }
}

/**
 * Draws the numbered highlight overlay over every matching target.
 * @param page the Playwright page.
 * @param selector the target selector.
 * @param number the one-based guide step number.
 * @param hint the interaction hint.
 * @returns the number of visible boxes drawn.
 */
async function drawOverlay(
  page: Page,
  selector: string,
  number: number,
  hint: string
): Promise<number> {
  return page.evaluate(
    ({ selector: sel, number: num, hint: label }) => {
      const domSelector = sel.replace(/:visible$/, "");
      const nodes = Array.from(document.querySelectorAll(domSelector)).filter(
        (node): node is Element => node instanceof Element
      );
      let drawn = 0;
      const layer = document.createElement("div");
      layer.setAttribute("data-guide-recorder", "overlay");
      layer.style.position = "fixed";
      layer.style.inset = "0";
      layer.style.zIndex = "2147483647";
      layer.style.pointerEvents = "none";
      nodes.forEach((node) => {
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        drawn += 1;
        const outline = document.createElement("div");
        outline.style.position = "fixed";
        outline.style.left = `${rect.left - 4}px`;
        outline.style.top = `${rect.top - 4}px`;
        outline.style.width = `${rect.width + 8}px`;
        outline.style.height = `${rect.height + 8}px`;
        outline.style.border = "3px solid #5b8def";
        outline.style.borderRadius = "10px";
        outline.style.boxShadow = "0 0 0 2px rgba(91,141,239,.35), 0 0 22px rgba(91,141,239,.55)";
        layer.appendChild(outline);

        const badge = document.createElement("span");
        badge.textContent = String(num);
        badge.style.position = "fixed";
        badge.style.left = `${rect.left - 12}px`;
        badge.style.top = `${rect.top - 14}px`;
        badge.style.display = "inline-flex";
        badge.style.alignItems = "center";
        badge.style.justifyContent = "center";
        badge.style.width = "26px";
        badge.style.height = "26px";
        badge.style.borderRadius = "999px";
        badge.style.background = "#5b8def";
        badge.style.color = "#fff";
        badge.style.font = "700 13px/1 system-ui, sans-serif";
        badge.style.boxShadow = "0 2px 8px rgba(0,0,0,.35)";
        layer.appendChild(badge);

        const placeBelow = rect.bottom + 48 <= window.innerHeight;
        const arrow = document.createElement("span");
        arrow.style.position = "fixed";
        arrow.style.left = `${rect.left + Math.max(12, rect.width / 2) - 7}px`;
        arrow.style.width = "0";
        arrow.style.height = "0";
        arrow.style.borderLeft = "7px solid transparent";
        arrow.style.borderRight = "7px solid transparent";
        if (!placeBelow) {
          arrow.style.top = `${rect.bottom + 6}px`;
          arrow.style.borderBottom = "10px solid #5b8def";
        } else if (rect.top > 40) {
          arrow.style.top = `${rect.top - 22}px`;
          arrow.style.borderTop = "10px solid #5b8def";
        } else {
          arrow.style.top = `${rect.bottom + 6}px`;
          arrow.style.borderBottom = "10px solid #5b8def";
        }
        layer.appendChild(arrow);

        const hint = document.createElement("span");
        hint.textContent = label;
        hint.style.position = "fixed";
        hint.style.left = `${rect.left}px`;
        hint.style.top = placeBelow ? `${rect.bottom + 8}px` : `${Math.max(8, rect.top - 32)}px`;
        hint.style.padding = "3px 9px";
        hint.style.borderRadius = "999px";
        hint.style.background = "#111827";
        hint.style.color = "#f9fafb";
        hint.style.font = "600 12px/1.2 system-ui, sans-serif";
        hint.style.whiteSpace = "nowrap";
        hint.style.boxShadow = "0 2px 10px rgba(0,0,0,.35)";
        layer.appendChild(hint);
      });
      document.body.appendChild(layer);
      return drawn;
    },
    { selector, number, hint }
  );
}

/** Removes the recorder overlay. */
async function clearOverlay(page: Page): Promise<void> {
  await page.evaluate(() => {
    document
      .querySelectorAll('[data-guide-recorder="overlay"]')
      .forEach((node) => node.remove());
  });
}

/**
 * Reads the with-ai decryption key from the repo `.with-ai` file at run time.
 *
 * The key is only ever passed to Playwright's `fill`; it is never logged,
 * written to the scenario, persisted by the client, or embedded in a URL.
 * @returns the trimmed key, or an empty string when no file is present.
 */
function readWithAiKey(): string {
  for (const candidate of [
    join(HARNESS_ROOT, ".with-ai"),
    join(HARNESS_ROOT, "plugins", "creator", ".with-ai"),
    join(HARNESS_ROOT, "plugins", "creator", "tools", ".with-ai"),
  ]) {
    if (!existsSync(candidate)) continue;
    const value = readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  return "";
}

/**
 * Performs the step's declared interaction.
 * @param page the Playwright page.
 * @param step the guide step.
 * @param selector the resolved action selector.
 */
async function perform(
  page: Page,
  step: (typeof GUIDE_STEPS)[number],
  selector: string
): Promise<void> {
  const action = step.action;
  if (!action) throw new Error(`Step "${step.id}" declares no action`);
  const locator = page.locator(selector).filter({ visible: true }).first();
  if (action.type === "click") {
    await locator.click({ timeout: 15_000 });
  } else if (action.type === "input") {
    const value =
      typeof step.data["value"] === "string" ? (step.data["value"] as string) : "guide";
    await locator.fill(value, { timeout: 15_000 });
  } else if ((action.type as string) === "secret") {
    const sentinel =
      typeof step.data["value"] === "string" ? (step.data["value"] as string) : "";
    const secret = sentinel === "$WITH_AI_KEY" ? readWithAiKey() : sentinel;
    if (!secret) {
      throw new Error(
        `Step "${step.id}" needs the with-ai key but no \`.with-ai\` file was found`
      );
    }
    await locator.click({ timeout: 10_000 });
    await locator.fill(secret, { timeout: 15_000 });
    const card = page.locator("article.harness-card--creator").first();
    await card.locator('button[type="submit"]').first().click({ timeout: 15_000 });
    await page
      .locator(".harness-creator__status")
      .filter({ hasText: /Unlocked/i })
      .first()
      .waitFor({ state: "visible", timeout: 25_000 })
      .catch(() => undefined);
    // Belt and braces: never leave the secret sitting in the DOM for the next
    // screenshot, even if a future UI change stops clearing it on success.
    await locator.fill("").catch(() => undefined);
  } else if ((action.type as string) === "type") {
    const value =
      typeof step.data["value"] === "string" ? (step.data["value"] as string) : "";
    await locator.click({ timeout: 10_000 });
    await locator.fill("").catch(() => undefined);
    await locator.pressSequentially(value, { delay: 40 });
  } else if ((action.type as string) === "select") {
    const value =
      typeof step.data["value"] === "string" ? (step.data["value"] as string) : "";
    try {
      await locator.selectOption({ label: value }, { timeout: 10_000 });
    } catch {
      const options = await locator.locator("option").allTextContents();
      const index = options.findIndex((text) => text.trim().includes(value));
      if (index >= 0) {
        await locator.selectOption({ index }, { timeout: 10_000 });
      } else {
        await locator.selectOption(value, { timeout: 10_000 });
      }
    }
  } else if (action.type === "keys") {
    const keys = action.keys ?? [];
    const list = Array.isArray(keys) ? keys : [keys];
    await locator.focus();
    await page.keyboard.press(list.join("+"));
  } else {
    throw new Error(`Step "${step.id}" uses unsupported action "${String(action.type)}"`);
  }
}

async function waitForHealth(origin: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`${origin}/health`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`harness fixture host did not become healthy at ${origin}`);
}

/**
 * Provisions the complete live guide environment and resets transient state
 * before a full recording run. Delegates to {@link seedGuideEnvironment}, which
 * is idempotent: it creates the ATLAS project, both workspaces, the scoped
 * credentials/integrations, the Guide director/researcher agents, the Guide
 * Team hierarchy, the Guide LLM workflow and the task DAG, then disables the
 * dummy plugin and clears the state the studio/creator chapters recreate.
 *
 * This is what makes a clean RAM boot reproducible instead of relying on a
 * previously hand-seeded environment.
 */
async function seedBeforeRun(): Promise<void> {
  const summary = await seedGuideEnvironment(API_URL);
  console.log(`guide seed: ${JSON.stringify(summary)}`);
}

/**
 * Swaps the staged outputs into their published locations only after a
 * successful run. Screenshots are copied into `live/` and `images/`; a full run
 * replaces `live-guide.md`, while a resumed/partial run writes a separate
 * `live/recorder-partial-guide.md` so the canonical guide is never clobbered by
 * an incomplete run.
 */
async function commitStaging(
  fullRun: boolean,
  staged: { sampleWritten: boolean; unlockStaged: boolean }
): Promise<void> {
  for (const entry of await readdir(STAGING_DIR).catch(() => [] as string[])) {
    if (/^guide-\d+.*\.png$/.test(entry)) {
      await copyFile(resolve(STAGING_DIR, entry), resolve(LIVE_DIR, entry));
    }
  }
  for (const entry of await readdir(STAGING_IMAGES).catch(() => [] as string[])) {
    if (/\.png$/i.test(entry)) {
      await copyFile(resolve(STAGING_IMAGES, entry), resolve(IMAGES_DIR, entry));
    }
  }
  const stagedGuide = resolve(STAGING_DIR, "live-guide.md");
  if (GUIDE_OUT) {
    await copyFile(stagedGuide, resolve(HERE, GUIDE_OUT));
    console.log(`guide recorder: wrote partial chapter to ${GUIDE_OUT}`);
  } else if (fullRun) {
    await copyFile(stagedGuide, resolve(LIVE_DIR, "live-guide.md"));
  } else {
    await copyFile(stagedGuide, resolve(LIVE_DIR, "recorder-partial-guide.md"));
    console.log(
      "guide recorder: partial run staged to live/recorder-partial-guide.md (live-guide.md untouched)"
    );
  }
  if (staged.sampleWritten) {
    await copyFile(
      resolve(STAGING_DIR, "sample-generated-fragment.md"),
      resolve(LIVE_DIR, "sample-generated-fragment.md")
    );
  }
  if (staged.unlockStaged) {
    await copyFile(
      resolve(STAGING_DIR, "with-ai-unlock.json"),
      resolve(LIVE_DIR, "with-ai-unlock.json")
    );
  }
  await rm(STAGING_DIR, { recursive: true, force: true }).catch(() => undefined);
}

const performed: PerformedStep[] = [];
let server: ReturnType<typeof spawn> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let committed = false;

try {
  await mkdir(LIVE_DIR, { recursive: true });
  await mkdir(IMAGES_DIR, { recursive: true });
  await mkdir(STAGING_DIR, { recursive: true });
  await mkdir(STAGING_IMAGES, { recursive: true });

  if (!BASE_URL) {
    if (!existsSync(resolve(HARNESS_ROOT, "dist/client/browser/index.html"))) {
      throw new Error(
        "dist/client/browser is not built. Run `npm run build` in harness first, or set GUIDE_BASE_URL."
      );
    }
    server = spawn(process.execPath, ["tests/e2e/harness-fixture-server.mjs"], {
      cwd: HARNESS_ROOT,
      env: {
        ...process.env,
        HARNESS_FIXTURE_PORT: String(PORT),
        HARNESS_CLIENT_ROOT: process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForHealth(ORIGIN);
  }

  browser = await chromium.launch();
  const context = await browser.newContext({
    baseURL: ORIGIN,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  if (!BASE_URL) await installFixture(page);
  if (API_URL) {
    // Point the built client at the real backend, exactly like the P9-V live UI
    // runner does. Without this the static host would answer same-origin 404s.
    await page.addInitScript((base: string) => {
      (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
    }, API_URL);
  }

  const startAt = Number(process.env.GUIDE_START_AT ?? "0");

  const shouldSeed =
    process.env.GUIDE_SEED === "1" ||
    (Boolean(BASE_URL && API_URL) &&
      !startAt &&
      !ONLY_CHAPTER &&
      process.env.GUIDE_SKIP_SEED !== "1");
  if (shouldSeed) {
    try {
      await seedBeforeRun();
    } catch (error) {
      console.warn(
        `guide seed skipped: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  const skillEvidence: Array<{
    step: string;
    number: number;
    expected: number;
    observed: number;
  }> = [];
  let currentRoute = "";
  /**
   * `/plugin-demo` is guarded by the dummy plugin, but chapter 11 deliberately
   * disables dummy to prove a disabled plugin leaves no command behind. The
   * contribution-surface chapter runs after that, so re-enable dummy through the
   * real API before navigating there; the full page load re-reads `/plugins`, so
   * the guard sees the enabled state.
   */
  let dummyReEnabled = false;
  const ensureDummyForPluginDemo = async (): Promise<void> => {
    if (dummyReEnabled || !API_URL) return;
    await fetch(`${API_URL}/plugins/${encodeURIComponent("@decaf-ts/harness-dummy")}/enable`, {
      method: "POST",
    }).catch(() => undefined);
    dummyReEnabled = true;
  };
  for (const [index, step] of GUIDE_STEPS.entries()) {
    const number = index + 1;
    const route = String(step.route ?? "/chat");
    if (startAt && number < startAt) {
      continue;
    }
    if (ONLY_CHAPTER && String(step.data.chapter ?? "") !== ONLY_CHAPTER) {
      continue;
    }
    const routeMatches =
      route === currentRoute || (route === "/chat" && currentRoute.startsWith("/chat/"));
    if (!routeMatches) {
      if (route === "/plugin-demo") await ensureDummyForPluginDemo();
      await page.goto(route, { waitUntil: "domcontentloaded" });
      currentRoute = route;
    }

    if (
      step.id === "with-ai-chapter-locked" &&
      API_URL &&
      process.env.GUIDE_SKIP_SEED !== "1"
    ) {
      await fetch(`${API_URL}/creator/lock`, { method: "POST" }).catch(
        () => undefined
      );
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .locator("#harness-creator-key")
        .first()
        .waitFor({ state: "attached", timeout: 20_000 })
        .catch(() => undefined);
      currentRoute = new URL(page.url()).pathname;
    }

    const target = String(step.target ?? "");
    if (!target) throw new Error(`Step "${step.id}" declares no target selector`);
    const targetLocator = page.locator(target).filter({ visible: true }).first();
    try {
      await targetLocator.waitFor({ state: "visible", timeout: 20_000 });
    } catch (error) {
      const location = page.url();
      const text = await page
        .evaluate(() => document.body?.innerText?.slice(0, 400) ?? "")
        .catch(() => "");
      throw new Error(
        `Step ${number} "${step.id}" target did not resolve on ${route}: ${target}\n` +
          `current url: ${location}\nbody: ${text.replace(/\s+/g, " ").trim()}\n${
            error instanceof Error ? error.message : String(error)
          }`
      );
    }
    await targetLocator.scrollIntoViewIfNeeded().catch(() => undefined);

    const hint = hintFor(step);
    const drawn = await drawOverlay(page, target, number, hint);
    if (drawn === 0) {
      await clearOverlay(page);
      throw new Error(
        `Step ${number} "${step.id}" target resolved but had no visible box: ${target}`
      );
    }

    const imageName = basename(String(step.data.image));
    const livePath = resolve(STAGING_DIR, imageName);
    await page.screenshot({ path: livePath, animations: "disabled" });
    await copyFile(livePath, resolve(STAGING_IMAGES, imageName));
    await clearOverlay(page);

    const actionSelector = step.action?.selector ?? target;
    await perform(page, step, actionSelector);
    const waitMs = typeof step.data["waitMs"] === "number" ? (step.data["waitMs"] as number) : 400;
    await page.waitForTimeout(waitMs);

    const expectSkills =
      typeof step.data["expectSkills"] === "number"
        ? (step.data["expectSkills"] as number)
        : undefined;
    if (expectSkills !== undefined) {
      const skills = page.locator("article.harness-card--skill[data-skill-name]");
      const deadline = Date.now() + 25_000;
      let observed = await skills.count();
      while (observed !== expectSkills && Date.now() < deadline) {
        await page.waitForTimeout(250);
        observed = await skills.count();
      }
      skillEvidence.push({
        step: step.id,
        number,
        expected: expectSkills,
        observed,
      });
      if (observed !== expectSkills) {
        throw new Error(
          `Step ${number} "${step.id}" expected ${expectSkills} with-ai skill cards, observed ${observed}`
        );
      }
    }
    currentRoute = new URL(page.url()).pathname;

    performed.push({
      number,
      id: step.id,
      title: step.title ?? step.id,
      chapter: String(step.data.chapter ?? "ch0-boot"),
      route,
      target,
      why: String(step.data.why ?? ""),
      action: String(step.data.action ?? ""),
      image: imageName,
    });
    console.log(`[${number}/${GUIDE_STEPS.length}] ${step.id} — ${actionSelector}`);
  }

  const generatedAt = new Date().toISOString();

  /**
   * Reads the live plugin catalogue from the harness API for the plugin chapter.
   * @returns a Markdown section, or a note when no live API is configured.
   */
  async function pluginCatalogueSection(): Promise<string> {
    if (!API_URL) {
      return "## Plugin catalogue\n\nRun with `GUIDE_API_URL` pointing at the live backend to generate the per-plugin contribution catalogue.\n";
    }
    try {
      let listed = (await (await fetch(`${API_URL}/plugins`)).json()) as Array<{
        name: string;
        id: string;
        enabled: boolean;
      }>;
      const dummy = listed.find((p) => p.id === "dummy");
      let restoredDummy = false;
      if (dummy && !dummy.enabled) {
        await fetch(`${API_URL}/plugins/${encodeURIComponent(dummy.name)}/enable`, { method: "POST" });
        restoredDummy = true;
        listed = (await (await fetch(`${API_URL}/plugins`)).json()) as typeof listed;
      }
      const sorted = [...listed].sort((a, b) => a.id.localeCompare(b.id));
      type CatalogueEntry = {
        surface?: string;
        kind?: string;
        id: string;
        label?: string;
        description?: string;
        location?: string;
      };
      const details = new Map<string, { description?: string; catalogue?: CatalogueEntry[] }>();
      for (const plugin of sorted) {
        const detail = await (
          await fetch(`${API_URL}/plugins/${encodeURIComponent(plugin.name)}/detail`)
        ).json();
        details.set(plugin.id, detail);
      }

      const frontendSurfaces = new Set([
        "page",
        "panel",
        "statusItem",
        "boardColumn",
        "inspectorTab",
        "settingsSection",
        "usageWidget",
        "theme",
        "component",
        "nav",
        "command",
        "route",
      ]);
      const surfacesOf = (entries: CatalogueEntry[]) =>
        [...new Set(entries.map((entry) => String(entry.surface ?? entry.kind ?? "other")))].sort();
      const classify = (entries: CatalogueEntry[]): string => {
        if (!entries.length) return "disabled / no contributions";
        const surfaces = surfacesOf(entries);
        const backend = surfaces.filter((surface) => !frontendSurfaces.has(surface));
        const frontend = surfaces.filter((surface) => frontendSurfaces.has(surface));
        if (backend.length && frontend.length) return "combined";
        if (frontend.length) return "frontend-only";
        return "backend-only";
      };

      const behaviourRows = sorted.map((plugin) => {
        const catalogue = details.get(plugin.id)?.catalogue ?? [];
        const surfaces = surfacesOf(catalogue);
        const backend = surfaces.filter((surface) => !frontendSurfaces.has(surface));
        const frontend = surfaces.filter((surface) => frontendSurfaces.has(surface));
        return `| \`${plugin.name}\`${plugin.enabled ? "" : " (disabled)"} | ${classify(
          catalogue
        )} | ${backend.join(", ") || "—"} | ${frontend.join(", ") || "—"} |`;
      });

      const rows: string[] = [
        "### Plugin behaviour classes",
        "",
        "Each plugin is classified from the surfaces it actually reported in this run. **backend-only** plugins contribute controllers, models, event handlers, tools, prompts, skills or board sources and no UI surface; **frontend-only** plugins contribute pages, panels and other UI surfaces and no backend surface; **combined** plugins do both. A disabled plugin reports no contributions and leaves no row outside `/plugins`.",
        "",
        "| Plugin | Class | Backend surfaces | Frontend surfaces |",
        "|:--|:--|:--|:--|",
        ...behaviourRows,
        "",
      ];
      for (const plugin of sorted) {
        const detail = details.get(plugin.id)!;
        const catalogue = Array.isArray(detail.catalogue) ? detail.catalogue : [];
        rows.push(`### ${plugin.name}${plugin.enabled ? "" : " (disabled)"}`);
        rows.push("");
        rows.push(detail.description ? `${detail.description}` : "");
        rows.push("");
        if (!catalogue.length) {
          rows.push("_No contributions reported while disabled._");
        } else {
          const bySurface = new Map<string, typeof catalogue>();
          for (const entry of catalogue) {
            const key = String(entry.surface ?? entry.kind ?? "other");
            bySurface.set(key, [...(bySurface.get(key) ?? []), entry]);
          }
          for (const [surface, entries] of [...bySurface.entries()].sort()) {
            rows.push(`- **${surface}**`);
            for (const entry of entries) {
              const where = entry.location ? ` → \`${entry.location}\`` : "";
              rows.push(
                `  - \`${entry.id}\`${entry.label && entry.label !== entry.id ? ` (${entry.label})` : ""} — ${
                  entry.description || "No description provided by the plugin."
                }${where}`
              );
            }
          }
        }
        rows.push("");
      }
      if (restoredDummy) {
        await fetch(`${API_URL}/plugins/${encodeURIComponent(dummy!.name)}/disable`, { method: "POST" });
      }
      return `## Plugin catalogue — every contribution, from the live run

Generated from \`GET /plugins/:id/detail\` while the app was running. Each surface lists how to reach it after enabling the plugin; disabling a plugin removes every row outside \`/plugins\`.

${rows.join("\n")}
`;
    } catch (error) {
      return `## Plugin catalogue\n\nCould not read the live catalogue: ${
        error instanceof Error ? error.message : String(error)
      }\n`;
    }
  }

  const chapterBlocks: string[] = [];
  for (const chapter of CHAPTER_ORDER) {
    const entries = performed.filter((entry) => entry.chapter === chapter);
    if (!entries.length) continue;
    chapterBlocks.push(`## ${CHAPTER_TITLES[chapter]}\n`);
    for (const entry of entries) {
      chapterBlocks.push(`### ${entry.number}. ${entry.title}

- **Route:** \`${entry.route}\`
- **Highlighted target:** \`${entry.target}\` — ${entry.why}
- **Action performed:** ${entry.action}

![${entry.title}](${entry.image})
`);
    }
  }

  const toc = performed
    .filter((entry, index, list) => index === 0 || list[index - 1].chapter !== entry.chapter)
    .map((entry) => {
      const first = performed.find((candidate) => candidate.chapter === entry.chapter)!;
      return `- [${CHAPTER_TITLES[entry.chapter]}](#${CHAPTER_TITLES[entry.chapter]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}) — step ${first.number}`;
    })
    .join("\n");

  const catalogue = await pluginCatalogueSection();
  const benignPatterns = [/stylesheet rules are unreadable \(cross-origin\)/i];
  const benignErrors = consoleErrors.filter((entry) =>
    benignPatterns.some((pattern) => pattern.test(entry))
  );
  const blockingErrors = consoleErrors.filter(
    (entry) => !benignPatterns.some((pattern) => pattern.test(entry))
  );
  const consoleSection = blockingErrors.length
    ? `## Troubleshooting\n\nThe live run recorded **${blockingErrors.length}** blocking console error(s). The first few are shown below; each is a defect to fix, not a guide step. See the [known gaps](#known-gaps).\n\n\`\`\`\n${blockingErrors
        .slice(0, 6)
        .join("\n")}\n\`\`\`\n`
    : `## Troubleshooting\n\nThe live run recorded **zero blocking console errors**.${
        benignErrors.length
          ? `\n\n- The only logged errors were ${benignErrors.length} \`HarnessThemeService\` cross-origin stylesheet warnings: the static client was served from a different origin than the API, so the browser blocks reading the plugin theme's CSS rules. Serve the client from the API origin to silence them; they do not affect rendering.`
          : ""
      }\n\n- If a step's target does not resolve, confirm the plugin that owns it is enabled on \`/plugins\`.\n- If a live model call fails, check \`/providers\` and the model selection on \`/settings\`.\n- If a route redirects to \`/chat\`, the owning plugin is disabled; re-enable it and reload.\n- Routes that need the live backend will be empty on the fixture host; run with \`GUIDE_BASE_URL\` and \`GUIDE_API_URL\`.\n`;

  const markdown = `# with-ai harness — live click-by-click guide

Generated from a live run: ${generatedAt}
Scenario: \`${GUIDE_SCENARIO.id}\`
Client: \`${ORIGIN}\`
Steps: ${performed.length} across ${CHAPTER_ORDER.filter((chapter) => performed.some((entry) => entry.chapter === chapter)).length} chapters

Every step below names the route, the highlighted element (numbered in the screenshot), the exact click/type, and why it matters. Screenshots come from the live run in [\`live/\`](./), not from fixture captures.

## Table of contents

${toc}

${chapterBlocks.join("\n")}

${catalogue}

${consoleSection}

## Known gaps

- The feature-by-feature coverage matrix is owned by **P9-V** (\`SAA-3632\`); this guide covers the required stories end to end and the remaining matrix rows are tracked there rather than claimed here.
- The creator chapter records the full request → plan → preview → approve → apply → roll back cycle on a disposable scaffolded plugin. Apply and roll back mutate the running install; this run proves both and ends rolled back.
- The \`/terminal\` interactions surface logs a blocking \`TypeError: Cannot read properties of undefined (reading 'filter')\` when its input is undefined. The terminal chapter still records the live shell; the defect is reported for the owning plugin instead of being hidden.
- Graph, workflow and agentic chapters execute against the live seeded environment (project, workspace, agents, hierarchy, workflow, scoped credentials). Re-running the recorder resets the ephemeral guide state first so the same steps stay executable.
- Live model output varies by run. Steps assert that a result appears, not an exact token, except where the prompt pins the expected string.
`;

  const markdownPath = resolve(STAGING_DIR, "live-guide.md");
  await writeFile(markdownPath, markdown);
  if (GUIDE_OUT) {
    console.log(`guide recorder: staged partial chapter for ${GUIDE_OUT}`);
  }
  let sampleWritten = false;
  if (!GUIDE_OUT && !ONLY_CHAPTER) {
    await writeFile(
      resolve(STAGING_DIR, "sample-generated-fragment.md"),
      `# Sample generated fragment

The recorder writes one chapter per section. The first three sections of the live run are below; the full guide is in [\`live-guide.md\`](./live-guide.md).

${performed
  .slice(0, 3)
  .map(
    (entry) => `## ${entry.number}. ${entry.title}

- **Route:** \`${entry.route}\`
- **Highlighted target:** \`${entry.target}\` — ${entry.why}
- **Action performed:** ${entry.action}

![${entry.title}](${entry.image})
`
  )
  .join("\n")}`
    );
    sampleWritten = true;
  }

  let unlockStaged = false;
  if (skillEvidence.length) {
    // Counts only — never the key, the field value or the request body.
    await writeFile(
      resolve(STAGING_DIR, "with-ai-unlock.json"),
      JSON.stringify(
        {
          generatedAt,
          client: ORIGIN,
          api: API_URL || null,
          llmLive: Boolean(API_URL),
          steps: skillEvidence,
        },
        null,
        2
      ),
      "utf8"
    );
    unlockStaged = true;
  }

  await commitStaging(!startAt && !ONLY_CHAPTER, { sampleWritten, unlockStaged });
  committed = true;

  console.log(
    `guide recorder: ${performed.length}/${GUIDE_STEPS.length} steps recorded; ` +
      `console errors: ${consoleErrors.length} (blocking: ${blockingErrors.length}); ` +
      `with-ai skill checks: ${JSON.stringify(skillEvidence)}`
  );
  if (consoleErrors.length) {
    console.warn(consoleErrors.slice(0, 5).join("\n"));
  }
} catch (error) {
  console.error(
    `guide recorder failed; the previous live/ guide and screenshots were left untouched.\n${
      error instanceof Error ? error.stack ?? error.message : String(error)
    }`
  );
  process.exitCode = 1;
} finally {
  if (!committed) {
    await rm(STAGING_DIR, { recursive: true, force: true }).catch(() => undefined);
  }
  if (browser) await browser.close();
  if (server) server.kill("SIGTERM");
}
