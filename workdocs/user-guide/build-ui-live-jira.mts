#!/usr/bin/env node
/**
 * @module workdocs/user-guide/build-ui-live-jira
 * @description Folds the SAA-3882 live Jira board-intake evidence into the live
 * guide and step log. Reads `workdocs/screenshots/saa-3872/board-intake-jira-ui.json`,
 * inserts the `Board intake: Jira, live` chapter (steps 214-215) before the
 * residual chapter, adds the two live steps to `run-log.json`/`run-log.md`,
 * refreshes the header step/chapter counts and the table of contents, and flips
 * the Jira Known-gap bullet to the verified working state.
 *
 * The residual chapter was renumbered 214-223 -> 216-225 so the Jira chapter
 * keeps the natural step order; this builder verifies that numbering rather
 * than assuming it.
 *
 * @summary Deterministic, idempotent builder for the SAA-3882 Jira guide step.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const EVIDENCE = resolve(ROOT, "workdocs/screenshots/saa-3872/board-intake-jira-ui.json");
const GUIDE = resolve(ROOT, "workdocs/user-guide/live/live-guide.md");
const LIVE_DIR = resolve(ROOT, "workdocs/user-guide/live");
const RUN_LOG = resolve(ROOT, "workdocs/user-guide/run-log.json");
const RUN_LOG_MD = resolve(ROOT, "workdocs/user-guide/run-log.md");

const CHAPTER_TITLE = "Board intake: Jira, live (SAA-3882)";
const CHAPTER_KEY = "ch28-ui-board-jira";
const START = "<!-- JIRA-LIVE:START -->";
const END = "<!-- JIRA-LIVE:END -->";
const RESIDUAL_START = "<!-- RESIDUAL-LIVE:START -->";
const RESIDUAL_ANCHOR = "#residual-repairs-live-saa-3880";

const STEP_NUMBERS: Record<string, number> = {
  "FLOW-18-jira-intake": 214,
  "FLOW-18-jira-intake-result": 215,
};

interface Row {
  rowId: string;
  flow?: string;
  title: string;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  status: string;
  proof: Record<string, unknown>;
}

interface Evidence {
  generatedAt: string;
  api: string;
  client: string;
  jira: { host: string | null; projectKey: string | null; scoped: boolean };
  rows: Row[];
  console: Array<{ page: string; errors: string[] }>;
}

const evidence = JSON.parse(await readFile(EVIDENCE, "utf8")) as Evidence;
const byId = new Map(evidence.rows.map((row) => [row.rowId, row]));
const rows = Object.keys(STEP_NUMBERS)
  .map((id) => byId.get(id))
  .filter((row): row is Row => Boolean(row));
if (rows.length !== Object.keys(STEP_NUMBERS).length) {
  throw new Error(
    `missing Jira evidence rows: expected ${Object.keys(STEP_NUMBERS).join(", ")}`
  );
}
const imageName = (screenshot: string): string =>
  screenshot.includes("/") ? screenshot.split("/").pop()! : screenshot;

for (const row of rows) {
  if (row.status !== "driven") {
    throw new Error(`refusing to publish a non-driven row: ${row.rowId}=${row.status}`);
  }
  if (!existsSync(resolve(LIVE_DIR, imageName(row.screenshot)))) {
    throw new Error(`missing live screenshot for ${row.rowId}: ${imageName(row.screenshot)}`);
  }
}
const resultRow = byId.get("FLOW-18-jira-intake-result")!;
const proof = resultRow.proof as {
  imported?: number;
  externalIds?: string[];
  importedProjectIds?: Array<string | null>;
  afterCount?: number;
};
if (proof.imported !== 10) {
  throw new Error(`expected 10 imported Jira issues, got ${proof.imported}`);
}
if (proof.importedProjectIds?.some((id) => !id)) {
  throw new Error("imported Jira tasks are missing projectId attribution");
}

const anchorOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const stepFor = (rowId: string): number => STEP_NUMBERS[rowId];

const chapterMarkdown = [
  START,
  `## ${CHAPTER_TITLE}`,
  "",
  `Recorded live for **SAA-3882** on the built Angular client (\`dist/client/browser\`) against the real compiled harness API (\`lib/esm\`, all first-party plugins, RAM persistence) and \`decaf-ts.atlassian.net\`. The recorder provisions a real project, a \`secretRef:ATLASSIAN_MCP_API_TOKEN\` credential and a Jira integration, then opens \`/board?projectId=…\` so the **Intake Jira** chip runs project-scoped.`,
  "",
  ...rows.flatMap((row) => [
    `### ${stepFor(row.rowId)}. ${row.title}`,
    "",
    `- **Route:** \`${row.route}\``,
    `- **Highlighted target:** \`${row.target}\` — ${row.why}`,
    `- **Action performed:** ${row.action}`,
    `- **Matrix row:** \`${row.rowId}\` (${row.status} — SAA-3882)`,
    "",
    `![${row.title}](${imageName(row.screenshot)})`,
    "",
  ]),
  END,
  "",
].join("\n");

let guide = await readFile(GUIDE, "utf8");

// Insert/replace the Jira chapter immediately before the residual chapter.
if (guide.includes(START) && guide.includes(END)) {
  guide = guide.replace(new RegExp(`${START}[\\s\\S]*?${END}\\n?`, "m"), chapterMarkdown);
} else if (guide.includes(RESIDUAL_START)) {
  guide = guide.replace(RESIDUAL_START, `${chapterMarkdown}${RESIDUAL_START}`);
} else {
  const cut = guide.indexOf("## Troubleshooting");
  if (cut < 0) throw new Error("Troubleshooting section not found");
  guide = `${guide.slice(0, cut)}${chapterMarkdown}\n${guide.slice(cut)}`;
}

// Table of contents: insert the Jira line before the residual line, then sync
// every entry's step number to the first numbered heading of its chapter.
const tocAnchor = `#${anchorOf(CHAPTER_TITLE)}`;
if (!guide.includes(`](${tocAnchor})`)) {
  const lines = guide.split("\n");
  const residualLine = lines.findIndex((line) => line.includes(`](${RESIDUAL_ANCHOR})`));
  const insertAt = residualLine >= 0 ? residualLine : lines.findIndex((line) => line === "## Troubleshooting");
  if (insertAt < 0) throw new Error("cannot locate TOC insertion point");
  lines.splice(insertAt, 0, `- [${CHAPTER_TITLE}](${tocAnchor}) — step ${stepFor("FLOW-18-jira-intake")}`);
  guide = lines.join("\n");
}

const firstStepByAnchor = new Map<string, number>();
{
  const lines = guide.split("\n");
  let currentAnchor: string | null = null;
  for (const line of lines) {
    const heading = line.match(/^## (.+)$/);
    if (heading) {
      currentAnchor = `#${anchorOf(heading[1].trim())}`;
      continue;
    }
    const step = line.match(/^### (\d+)\./);
    if (step && currentAnchor && !firstStepByAnchor.has(currentAnchor)) {
      firstStepByAnchor.set(currentAnchor, Number(step[1]));
    }
  }
}
guide = guide
  .split("\n")
  .map((line) => {
    const entry = line.match(/^(- \[[^\]]+\]\(#([^)]+)\) — step )(\d+)$/);
    if (!entry) return line;
    const expected = firstStepByAnchor.get(`#${entry[2]}`);
    return expected === undefined ? line : `${entry[1]}${expected}`;
  })
  .join("\n");

// Keep the header provenance notes accurate and idempotent: the residual
// chapter moved to 216-225, and the Jira chapter is 214-215.
guide = guide.replace(
  /^Steps 214-223 were recorded live for SAA-3880/m,
  "Steps 216-225 were recorded live for SAA-3880"
);
const jiraNote =
  "Steps 214-215 were recorded live for SAA-3882: a real project-scoped Jira board intake " +
  "(`POST /board/intake/jira?projectId=…`, HTTP 201, 10 real `DECAF-*` issues) whose imported " +
  "tasks carry the project `projectId` (SAA-3933) so the project board renders all 10 Jira cards.";
if (!guide.split("\n").some((line) => line.startsWith("Steps 214-215 were recorded live for SAA-3882"))) {
  guide = guide.replace(
    /^(Steps 216-225 were recorded live for SAA-3880.*)$/m,
    `$1\n${jiraNote}`
  );
}

// Recompute the header from the final document.
const finalSteps = [...guide.matchAll(/^### (\d+)\./gm)].map((match) => Number(match[1]));
const lastStep = Math.max(...finalSteps, 0);
const chapterCount = [...guide.matchAll(/^- \[[^\]]+\]\(#[^)]+\) — step \d+$/gm)].length;
guide = guide.replace(
  /^Steps: \d+ across \d+ chapters$/m,
  `Steps: ${lastStep} across ${chapterCount} chapters`
);

// Flip the Jira Known-gap bullet to the verified working state.
const gapStart = guide.indexOf("- The GitHub board intake in step 208");
const gapEnd = guide.indexOf("\n- Graph, workflow and agentic chapters");
if (gapStart < 0 || gapEnd < 0) {
  throw new Error("Known-gaps Jira bullet not found");
}
const jiraKeys = (proof.externalIds ?? []).map((key) => `\`${key}\``).join(", ");
const gapBullet =
  "- The GitHub board intake in step 208 is a real `POST /board/intake/github` against " +
  "`decaf-ts/decaf-ts` (issues #8/#9, imported=2, idempotent by `(source, externalId)`). " +
  "The Jira half is recorded live in steps 214-215: with a real project, " +
  "`secretRef:ATLASSIAN_MCP_API_TOKEN` credential and Jira integration bound, and " +
  "`/board?projectId=…` open, the **Intake Jira** chip forwards the project scope and " +
  "`POST /board/intake/jira?projectId=…` returns HTTP 201 importing " +
  `${proof.imported} real \`DECAF-*\` issues (${jiraKeys}). Every imported task carries the ` +
  "project `projectId` (fixed by **SAA-3933**), so `GET /tasks?projectId=…` returns " +
  `${proof.afterCount ?? proof.imported} and the project board renders all ${proof.imported} ` +
  "Jira cards with their keys (evidence " +
  "`workdocs/screenshots/saa-3872/board-intake-jira-ui.json`).";
guide = `${guide.slice(0, gapStart)}${gapBullet}${guide.slice(gapEnd)}`;

await writeFile(GUIDE, guide, "utf8");

// Step log: drop any prior Jira entries, then insert the two live steps between
// the base chapters and the residual chapter and keep counts consistent.
const runLog = JSON.parse(await readFile(RUN_LOG, "utf8")) as Record<string, any>;
const allSteps = (runLog.steps as Array<Record<string, any>>) ?? [];
const baseSteps = allSteps.filter((step) => !String(step.id ?? "").startsWith("jira-"));
const jiraSteps = rows.map((row) => ({
  id: `jira-${row.rowId.toLowerCase()}-${stepFor(row.rowId)}`,
  chapter: CHAPTER_KEY,
  route: row.route,
  target: row.target,
  image: `live/${imageName(row.screenshot)}`,
  engine: "completed",
  imageStatus: "copied",
  source: `workdocs/user-guide/live/${imageName(row.screenshot)}`,
  rowId: row.rowId,
  title: row.title,
  action: row.action,
  status: row.status,
  number: stepFor(row.rowId),
}));
runLog.steps = [...baseSteps, ...jiraSteps];
runLog.stepCount = runLog.steps.length;
runLog.walked = runLog.steps.length;
runLog.imageStatus = { copied: runLog.steps.length };
runLog.chapters = {
  ...runLog.chapters,
  [CHAPTER_KEY]: jiraSteps.length,
};
runLog.generatedAt = new Date().toISOString();
runLog.saa3882 = {
  issue: "SAA-3882",
  evidence: "workdocs/screenshots/saa-3872/board-intake-jira-ui.json",
  steps: jiraSteps.map((step) => step.number),
  imported: proof.imported,
  externalIds: proof.externalIds ?? [],
  importedProjectIds: proof.importedProjectIds ?? [],
  boardCards: proof.afterCount ?? proof.imported,
  consoleErrors: evidence.console.reduce((count, page) => count + page.errors.length, 0),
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
if (runLog.stepCount !== lastStep) {
  throw new Error(`run-log stepCount ${runLog.stepCount} != guide last step ${lastStep}`);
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
  (runLog.warnings as string[]).length ? (runLog.warnings as string[]).map((w) => `- ${w}`).join("\n") : "None.",
  "",
  "## Reproduction",
  "",
  "```bash",
  "cd harness",
  "npx tsx workdocs/user-guide/run-ui-guide-live-jira.mts",
  "npx tsx workdocs/user-guide/build-ui-live-residual.mts",
  "npx tsx workdocs/user-guide/build-ui-live-jira.mts",
  "```",
  "",
].join("\n");
await writeFile(RUN_LOG_MD, runLogMd, "utf8");

console.log(
  `jira guide: steps ${jiraSteps.map((step) => step.number).join(", ")}; imported=${proof.imported}; ` +
    `board cards=${proof.afterCount ?? proof.imported}; guide last step ${lastStep}, ${chapterCount} chapters; ` +
    `run-log ${runLog.stepCount} walked/copied`
);
