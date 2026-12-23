#!/usr/bin/env node
/**
 * @module workdocs/user-guide/run-guide
 * @description Runs the Phase-2 storyboard user guide and records its evidence.
 *
 * The runner does three things, all against the real Decaf storyboard
 * implementation and the built harness client:
 *
 * 1. Walks {@link GUIDE_SCENARIO} through the real
 *    `StoryboardTutorialEngine` exported by `@decaf-ts/for-angular/storyboard`
 *    (imported from the same engine module the entry point re-exports; the
 *    Angular barrel itself needs a browser, so the headless runner loads the
 *    engine source directly).
 * 2. Copies every step's committed final-UI screenshot into
 *    `workdocs/user-guide/images/` and verifies each is a non-empty PNG.
 * 3. Boots the built client through the deterministic fixture host and takes a
 *    fresh smoke capture of the live shell, proving the final UI still boots.
 *
 * The result is written to `run-log.json` and `run-log.md`.
 *
 * Usage:
 *   npx tsx workdocs/user-guide/run-guide.mts
 *
 * @summary Headless storyboard runner + screenshot manifest + live smoke.
 */

import { spawn } from "node:child_process";
import { copyFile, mkdir, writeFile, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const IMAGES = join(HERE, "images");
const PORT = Number(process.env.GUIDE_FIXTURE_PORT ?? 4391);
const ORIGIN = `http://127.0.0.1:${PORT}`;

// The Angular `/storyboard` barrel pulls browser-only Angular; load the engine
// source module that the barrel re-exports so the run stays headless.
const ENGINE_CANDIDATES = [
  resolve(HARNESS_ROOT, "../for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.engine.ts"),
  resolve(HARNESS_ROOT, "node_modules/@decaf-ts/for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.engine.ts"),
];

for (const candidate of ENGINE_CANDIDATES) {
  if (existsSync(candidate)) {
    (globalThis as Record<string, unknown>)["__GUIDE_ENGINE_PATH__"] = candidate;
    break;
  }
}

const enginePath = (globalThis as Record<string, unknown>)["__GUIDE_ENGINE_PATH__"] as
  | string
  | undefined;
if (!enginePath) {
  throw new Error(
    "Could not resolve the for-angular storyboard engine source. Run inside the decaf-ts workspace."
  );
}

const { StoryboardTutorialEngine } = await import(enginePath);
const { GUIDE_SCENARIO, GUIDE_STEPS, countsByChapter } = await import(
  "./storyboard.scenario.ts"
);
const { mockHarnessApi } = await import("../../tests/e2e/harness-api-mock.ts");
const { chromium } = await import("playwright");

interface StepResult {
  id: string;
  chapter: string;
  route: string;
  target: string;
  image: string;
  engine: "completed";
  imageStatus: "ok" | "missing" | "empty" | "not-png" | "copied";
  source?: string;
  note?: string;
}

const results: StepResult[] = [];
const warnings: string[] = [];

function isPng(buffer: Buffer): boolean {
  return (
    buffer.length > 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  );
}

// 1. Run the real storyboard engine over the whole scenario.
const engine = new StoryboardTutorialEngine();
const started = engine.start(GUIDE_SCENARIO);
const walked: string[] = [];
if (!started) throw new Error("Storyboard engine refused to start");
walked.push(started.steps[0].id);
let guard = 0;
while (engine.status === "running" && guard < GUIDE_STEPS.length + 5) {
  const next = await engine.next();
  guard += 1;
  if (next && next.steps[0]) walked.push(next.steps[0].id);
}
if (engine.status !== "completed") {
  throw new Error(`Storyboard engine ended in status ${engine.status}`);
}
if (walked.length !== GUIDE_STEPS.length) {
  warnings.push(
    `Engine walked ${walked.length} steps but the scenario declares ${GUIDE_STEPS.length}.`
  );
}

// 2. Copy and verify every committed screenshot.
await mkdir(IMAGES, { recursive: true });
for (const step of GUIDE_STEPS) {
  const data = step.data;
  const target = join(IMAGES, data.image.replace(/^images\//, ""));
  const source = data.provenance?.startsWith("workdocs/")
    ? resolve(HARNESS_ROOT, data.provenance)
    : undefined;

  let imageStatus: StepResult["imageStatus"] = "ok";
  if (source && existsSync(source)) {
    await copyFile(source, target);
    imageStatus = "copied";
  } else if (!existsSync(target)) {
    imageStatus = "missing";
    warnings.push(`Missing image for ${step.id}: ${data.image}`);
  }

  if (existsSync(target)) {
    const buffer = await readFile(target);
    if (buffer.length === 0) imageStatus = "empty";
    else if (!isPng(buffer)) imageStatus = "not-png";
    if (imageStatus === "empty" || imageStatus === "not-png") {
      warnings.push(`Bad image for ${step.id}: ${data.image} (${imageStatus})`);
    }
  }

  results.push({
    id: step.id,
    chapter: data.chapter,
    route: String(step.route ?? ""),
    target: String(step.target ?? ""),
    image: data.image,
    engine: "completed",
    imageStatus,
    source: data.provenance,
  });
}

// 3. Boot the built client through the fixture host and smoke the live shell.
let smoke: Record<string, unknown> = { status: "skipped" };
let server: ReturnType<typeof spawn> | undefined;
try {
  if (!existsSync(resolve(HARNESS_ROOT, "dist/client/browser/index.html"))) {
    throw new Error("dist/client/browser is not built");
  }
  server = spawn(
    process.execPath,
    ["tests/e2e/harness-fixture-server.mjs"],
    {
      cwd: HARNESS_ROOT,
      env: {
        ...process.env,
        HARNESS_FIXTURE_PORT: String(PORT),
        HARNESS_CLIENT_ROOT: process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  const waitForHealth = async (): Promise<void> => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const response = await fetch(`${ORIGIN}/health`);
        if (response.ok) return;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("fixture host did not become healthy");
  };
  await waitForHealth();

  const browser = await chromium.launch();
  const context = await browser.newContext({
    baseURL: ORIGIN,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await mockHarnessApi(page, {
    plugins: [
      "@decaf-ts/harness-board",
      "@decaf-ts/harness-projects",
      "@decaf-ts/harness-workspaces",
      "@decaf-ts/harness-studio-agents",
      "@decaf-ts/harness-studio-workflows",
      "@decaf-ts/harness-providers",
      "@decaf-ts/harness-runners",
      "@decaf-ts/harness-usage",
      "@decaf-ts/harness-evals",
      "@decaf-ts/harness-terminal",
      "@decaf-ts/harness-inbox",
      "@decaf-ts/harness-audit",
      "@decaf-ts/harness-creator",
      "@decaf-ts/harness-extensions-marketplace",
      "@decaf-ts/harness-dummy",
    ].map((name) => ({
      name,
      version: "0.1.0",
      directory: `/plugins/${name}`,
      bundles: ["base", "web-app"],
      enabled: true,
      error: null,
    })),
  });

  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto("/chat", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".harness-shell", { timeout: 30_000 });
  await page.waitForSelector(".harness-chat-page__composer", { timeout: 30_000 });
  const dark = await page.evaluate(() => {
    document.body.setAttribute("data-ds-dark-theme", "");
    return document.body.hasAttribute("data-ds-dark-theme");
  });
  await page.screenshot({
    path: join(IMAGES, "live-smoke.png"),
    animations: "disabled",
  });
  smoke = {
    status: "ok",
    route: "/chat",
    shell: true,
    composer: true,
    darkAttribute: dark,
    consoleErrors,
    screenshot: "images/live-smoke.png",
  };
  await browser.close();
} catch (error) {
  smoke = { status: "failed", error: String(error) };
  warnings.push(`Live smoke failed: ${String(error)}`);
} finally {
  if (server) server.kill("SIGTERM");
}

const summary = {
  generatedAt: new Date().toISOString(),
  scenario: GUIDE_SCENARIO.id,
  stepCount: GUIDE_STEPS.length,
  engineStatus: engine.status,
  walked: walked.length,
  chapters: countsByChapter(),
  imageStatus: results.reduce<Record<string, number>>((acc, entry) => {
    acc[entry.imageStatus] = (acc[entry.imageStatus] ?? 0) + 1;
    return acc;
  }, {}),
  smoke,
  warnings,
  steps: results,
};

await writeFile(join(HERE, "run-log.json"), `${JSON.stringify(summary, null, 2)}\n`);

const chapterLines = Object.entries(summary.chapters)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([chapter, count]) => `| ${chapter} | ${count} |`)
  .join("\n");

const markdown = `# Storyboard user-guide run log

Generated: ${summary.generatedAt}

| Field | Value |
|:--|:--|
| Scenario | \`${summary.scenario}\` |
| Steps | ${summary.stepCount} |
| Engine status | **${summary.engineStatus}** |
| Steps walked | ${summary.walked} |
| Live smoke | **${(smoke as { status?: string }).status}** |

## Steps per chapter

| Chapter | Steps |
|:--|--:|
${chapterLines}

## Image verification

${Object.entries(summary.imageStatus)
  .map(([status, count]) => `- ${status}: ${count}`)
  .join("\n")}

## Live smoke

\`\`\`json
${JSON.stringify(smoke, null, 2)}
\`\`\`

## Warnings

${warnings.length ? warnings.map((entry) => `- ${entry}`).join("\n") : "None."}

## Reproduction

\`\`\`bash
cd harness
npx tsx workdocs/user-guide/run-guide.mts
\`\`\`
`;

await writeFile(join(HERE, "run-log.md"), markdown);
console.log(
  `storyboard: ${summary.engineStatus} (${summary.walked}/${summary.stepCount} steps); images: ${JSON.stringify(summary.imageStatus)}; smoke: ${(smoke as { status?: string }).status}`
);
if (warnings.length) {
  console.warn(`warnings:\n- ${warnings.join("\n- ")}`);
  process.exitCode = 1;
}
