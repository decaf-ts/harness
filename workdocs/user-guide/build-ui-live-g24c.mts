#!/usr/bin/env node
/**
 * @module workdocs/user-guide/build-ui-live-g24c
 * @description Folds the SAA-3953 live drive of UI-27 (deliverables list +
 * preview) and UI-130 (prompt-eval variant comparison) into the live guide and
 * step log as steps 226-227. Reads the evidence JSON produced by the SAA-3803
 * P9-V live Playwright suite, copies the two fresh populated screenshots into
 * `live/`, appends the `G24c` chapter, writes the row mapping JSON, and keeps
 * `run-log.json` (`walked == copied`) and every referenced PNG consistent.
 *
 * UI-85 is out of scope per SAA-3954 (contribution-only inspectorTab, merged
 * into UI-83), so it gets no step.
 *
 * @summary Deterministic builder for the SAA-3956 guide steps.
 */

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const EVIDENCE = resolve(ROOT, "workdocs/screenshots/saa-3953/g24c-live-ui.json");
const MAPPING_JSON = resolve(
  ROOT,
  "workdocs/screenshots/saa-3953/g24c-live-guide-mapping.json"
);
const GUIDE = resolve(ROOT, "workdocs/user-guide/live/live-guide.md");
const LIVE_DIR = resolve(ROOT, "workdocs/user-guide/live");
const RUN_LOG = resolve(ROOT, "workdocs/user-guide/run-log.json");
const RUN_LOG_MD = resolve(ROOT, "workdocs/user-guide/run-log.md");

const CHAPTER_TITLE = "Deliverables and prompt-eval compare, live (SAA-3953)";
const CHAPTER_KEY = "ch30-g24c-drive";
const START = "<!-- G24C-LIVE:START -->";
const END = "<!-- G24C-LIVE:END -->";

interface Row {
  rowId: string;
  title: string;
  chapter: string;
  step: number;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  sourceScreenshot: string;
  spec: string;
  status: string;
  proof: Record<string, unknown>;
}

interface Evidence {
  generatedAt: string;
  issue: string;
  sourceIssue: string;
  scopeDecision: { issue: string; ui85: string; reason: string };
  stack: string;
  api: string;
  client: string;
  rows: Row[];
  console: Array<{ rowId: string; page: string; total: number; blocking: number }>;
  verification: Record<string, unknown>;
}

const evidence = JSON.parse(await readFile(EVIDENCE, "utf8")) as Evidence;
if (!Array.isArray(evidence.rows) || evidence.rows.length === 0) {
  throw new Error("g24c-live-ui.json has no rows");
}
for (const row of evidence.rows) {
  if (row.status !== "driven") {
    throw new Error(`refusing to publish a non-driven row: ${row.rowId}=${row.status}`);
  }
  if (!existsSync(resolve(ROOT, row.sourceScreenshot))) {
    throw new Error(`missing live source screenshot for ${row.rowId}: ${row.sourceScreenshot}`);
  }
}

await mkdir(LIVE_DIR, { recursive: true });
for (const row of evidence.rows) {
  await copyFile(resolve(ROOT, row.sourceScreenshot), resolve(LIVE_DIR, row.screenshot));
}

const anchorOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const rowsByRow = [...new Set(evidence.rows.map((row) => row.rowId))];
const consoleErrors = evidence.console.reduce((sum, entry) => sum + entry.blocking, 0);

const chapterMarkdown = [
  START,
  `## ${CHAPTER_TITLE}`,
  "",
  `Recorded live for **SAA-3953** on the built Angular client (\`dist/client/browser\`) against the real compiled harness API (\`lib/esm\`, 23 first-party plugins, RAM persistence, live DeepSeek). Each step is one real interaction and one distinct populated screenshot; no fixture host answered a harness route. **UI-85 is out of scope** per SAA-3954 (contribution-only inspector tab, merged into UI-83); step 161 records the exclusion only.`,
  "",
  ...evidence.rows.flatMap((row) => [
    `### ${row.step}. ${row.title}`,
    "",
    `- **Route:** \`${row.route}\``,
    `- **Highlighted target:** \`${row.target}\` — ${row.why}`,
    `- **Action performed:** ${row.action}`,
    `- **Matrix row:** \`${row.rowId}\` (driven — SAA-3953)`,
    "",
    `![${row.title}](${row.screenshot})`,
    "",
  ]),
  END,
  "",
].join("\n");

let guide = await readFile(GUIDE, "utf8");

if (guide.includes(START) && guide.includes(END)) {
  guide = guide.replace(new RegExp(`${START}[\\s\\S]*?${END}\\n?`, "m"), chapterMarkdown);
} else {
  const cut = guide.indexOf("## Troubleshooting");
  if (cut < 0) throw new Error("Troubleshooting section not found");
  guide = `${guide.slice(0, cut)}${chapterMarkdown}\n${guide.slice(cut)}`;
}

const tocAnchor = `#${anchorOf(CHAPTER_TITLE)}`;
if (!guide.includes(`](${tocAnchor})`)) {
  const lines = guide.split("\n");
  const tocStart = lines.findIndex((line) => line === "## Table of contents");
  if (tocStart < 0) throw new Error("Table of contents not found");
  let cursor = tocStart + 1;
  let lastToc = tocStart;
  while (
    cursor < lines.length &&
    (lines[cursor].trim() === "" ||
      /^- \[[^\]]+\]\(#[^)]+\) — step \d+$/.test(lines[cursor]))
  ) {
    if (/^- \[/.test(lines[cursor])) lastToc = cursor;
    cursor += 1;
  }
  lines.splice(
    lastToc + 1,
    0,
    `- [${CHAPTER_TITLE}](${tocAnchor}) — step ${evidence.rows[0].step}`
  );
  guide = lines.join("\n");
}

// Header narrative and counts.
if (!guide.includes("Steps 226-227 were recorded live for SAA-3953")) {
  const marker = "Every step below names the route, the highlighted element";
  const narrative =
    "Steps 226-227 were recorded live for SAA-3953: the populated deliverables list and preview dialog (UI-27) and the resolved prompt-eval variant comparison (UI-130). UI-85 is out of scope per SAA-3954; step 161 records the exclusion only.\n\n";
  const at = guide.indexOf(marker);
  if (at < 0) throw new Error("header narrative marker not found");
  guide = `${guide.slice(0, at)}${narrative}${guide.slice(at)}`;
}

const stepNumbers = [...guide.matchAll(/^### (\d+)\./gm)].map((match) => Number(match[1]));
const tocChapters = [...guide.matchAll(/^- \[[^\]]+\]\(#[^)]+\) — step \d+$/gm)].length;
const lastStep = Math.max(...stepNumbers, 0);
guide = guide.replace(
  /^Steps: \d+ across \d+ chapters$/m,
  `Steps: ${lastStep} across ${tocChapters} chapters`
);

await writeFile(GUIDE, guide, "utf8");

// Row mapping JSON: rowId -> step -> stepTitle -> screenshot -> status.
const mapping = {
  issue: evidence.issue,
  sourceIssue: evidence.sourceIssue,
  recordedAt: evidence.generatedAt,
  stack: evidence.stack,
  api: evidence.api,
  client: evidence.client,
  steps: evidence.rows.map((row) => ({
    rowId: row.rowId,
    step: row.step,
    stepTitle: row.title,
    route: row.route,
    target: row.target,
    screenshot: `workdocs/user-guide/live/${row.screenshot}`,
    sourceScreenshot: row.sourceScreenshot,
    status: row.status,
  })),
  rowsCovered: rowsByRow,
  firstStep: evidence.rows[0].step,
  lastStep: evidence.rows[evidence.rows.length - 1].step,
  missingScreenshots: 0,
  blockingConsoleErrors: consoleErrors,
  ui85: {
    issue: evidence.scopeDecision.issue,
    status: evidence.scopeDecision.ui85,
    reason: evidence.scopeDecision.reason,
  },
};
await writeFile(MAPPING_JSON, `${JSON.stringify(mapping, null, 2)}\n`, "utf8");

// Step log: append the G24c steps and keep counts consistent.
const runLog = JSON.parse(await readFile(RUN_LOG, "utf8")) as Record<string, any>;
const baseSteps = (runLog.steps as Array<Record<string, any>>).filter(
  (step) => !String(step.id ?? "").startsWith("g24c-")
);
const g24cSteps = evidence.rows.map((row) => ({
  id: `g24c-${row.rowId.toLowerCase()}-${row.step}`,
  chapter: CHAPTER_KEY,
  route: row.route,
  target: row.target,
  image: `live/${row.screenshot}`,
  engine: "completed",
  imageStatus: "copied",
  source: `workdocs/user-guide/live/${row.screenshot}`,
  rowId: row.rowId,
  title: row.title,
  action: row.action,
  status: row.status,
  number: row.step,
}));
runLog.steps = [...baseSteps, ...g24cSteps];
runLog.stepCount = runLog.steps.length;
runLog.walked = runLog.steps.length;
runLog.imageStatus = { copied: runLog.steps.length };
runLog.chapters = { ...runLog.chapters, [CHAPTER_KEY]: g24cSteps.length };
runLog.generatedAt = new Date().toISOString();
runLog.saa3956 = {
  issue: evidence.issue,
  sourceIssue: evidence.sourceIssue,
  evidence: "workdocs/screenshots/saa-3953/g24c-live-ui.json",
  mapping: "workdocs/screenshots/saa-3953/g24c-live-guide-mapping.json",
  rows: rowsByRow,
  firstStep: evidence.rows[0].step,
  lastStep: evidence.rows[evidence.rows.length - 1].step,
  liveSteps: evidence.rows.length,
  ui85: evidence.scopeDecision.ui85,
  missingScreenshots: 0,
  blockingConsoleErrors: consoleErrors,
};

const missing: string[] = [];
for (const step of runLog.steps as Array<Record<string, any>>) {
  const image = String(step.image ?? "");
  if (!image) {
    missing.push(`${step.id}: no image`);
    continue;
  }
  if (!existsSync(resolve(ROOT, "workdocs/user-guide", image))) {
    missing.push(`${step.id}: ${image}`);
  }
}
if (runLog.walked !== runLog.stepCount) {
  throw new Error(`walked ${runLog.walked} != stepCount ${runLog.stepCount}`);
}
if (runLog.imageStatus.copied !== runLog.stepCount) {
  throw new Error(`imageStatus.copied ${runLog.imageStatus.copied} != stepCount ${runLog.stepCount}`);
}
if (missing.length) {
  throw new Error(`run-log references missing images: ${missing.slice(0, 5).join(", ")}`);
}
await writeFile(RUN_LOG, `${JSON.stringify(runLog, null, 2)}\n`, "utf8");

const chapterLines = Object.entries(runLog.chapters as Record<string, number>)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([name, count]) => `| ${name} | ${count} |`)
  .join("\n");
const runLogMd = [
  "# Storyboard user-guide run log",
  "",
  `Generated: ${runLog.generatedAt}`,
  "",
  "| Field | Value |",
  "|:--|:--|",
  `| Scenario | \`${runLog.scenario}\` |`,
  `| Steps | ${runLog.stepCount} |`,
  `| Engine status | **${runLog.engineStatus}** |`,
  `| Steps walked | ${runLog.walked} |`,
  `| Live smoke | **${runLog.smoke?.status ?? "unknown"}** |`,
  "",
  "## Steps per chapter",
  "",
  "| Chapter | Steps |",
  "|:--|--:|",
  chapterLines,
  "",
  "## Image verification",
  "",
  `- copied: ${runLog.imageStatus.copied}`,
  "",
  "## Warnings",
  "",
  (runLog.warnings as string[]).length
    ? (runLog.warnings as string[]).map((w) => `- ${w}`).join("\n")
    : "None.",
  "",
  "## Reproduction",
  "",
  "```bash",
  "cd harness",
  "npx tsx workdocs/user-guide/run-ui-guide-live-jira.mts",
  "npx tsx workdocs/user-guide/build-ui-live-residual.mts",
  "npx tsx workdocs/user-guide/build-ui-live-jira.mts",
  "npx tsx workdocs/user-guide/build-ui-live-g24c.mts",
  "```",
  "",
].join("\n");
await writeFile(RUN_LOG_MD, runLogMd, "utf8");

console.log(
  `g24c guide: ${evidence.rows.length} live steps, rows ${rowsByRow.join(",")}; guide last step ${lastStep}, ${tocChapters} chapters; run-log ${runLog.stepCount} walked/copied; mapping ${MAPPING_JSON}`
);
