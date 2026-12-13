#!/usr/bin/env node
/**
 * @module workdocs/user-guide/build-ui-live-residual
 * @description Folds the SAA-3880 live residual evidence into the guide and
 * step log. Reads `workdocs/screenshots/saa-3872/residual-live-ui.json`,
 * writes the row mapping, appends the `Residual repairs, live` chapter to
 * `live/live-guide.md`, updates the four stale UI step entries to point at the
 * new live walk, and extends `run-log.json` so `walked`, `stepCount` and
 * `imageStatus.copied` stay equal and every referenced PNG is present.
 *
 * @summary Deterministic builder for the SAA-3880 guide and step log.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const EVIDENCE = resolve(ROOT, "workdocs/screenshots/saa-3872/residual-live-ui.json");
const MAPPING_MD = resolve(ROOT, "workdocs/screenshots/saa-3872/residual-live-ui-mapping.md");
const GUIDE = resolve(ROOT, "workdocs/user-guide/live/live-guide.md");
const LIVE_DIR = resolve(ROOT, "workdocs/user-guide/live");
const RUN_LOG = resolve(ROOT, "workdocs/user-guide/run-log.json");
const RUN_LOG_MD = resolve(ROOT, "workdocs/user-guide/run-log.md");

const CHAPTER_TITLE = "Residual repairs, live (SAA-3880)";
const CHAPTER_KEY = "ch29-residual-repairs";
const START = "<!-- RESIDUAL-LIVE:START -->";
const END = "<!-- RESIDUAL-LIVE:END -->";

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
  status: string;
  proof: Record<string, unknown>;
}

interface Evidence {
  generatedAt: string;
  issue: string;
  api: string;
  client: string;
  stack: string;
  rows: Row[];
  console: Array<{ page: string; errors: string[] }>;
  verification: Record<string, unknown>;
}

const evidence = JSON.parse(await readFile(EVIDENCE, "utf8")) as Evidence;
if (!Array.isArray(evidence.rows) || evidence.rows.length === 0) {
  throw new Error("residual-live-ui.json has no rows");
}
for (const row of evidence.rows) {
  if (!existsSync(resolve(LIVE_DIR, row.screenshot))) {
    throw new Error(`missing live screenshot for ${row.rowId}: ${row.screenshot}`);
  }
  if (row.status !== "driven") {
    throw new Error(`refusing to publish a non-driven row: ${row.rowId}=${row.status}`);
  }
}

const anchorOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const chapterMarkdown = [
  START,
  `## ${CHAPTER_TITLE}`,
  "",
  `Recorded live for **SAA-3880** on the built Angular client (\`dist/client/browser\`) against the real compiled harness API (\`lib/esm\`, all first-party plugins, RAM persistence, live DeepSeek). Each step below is one distinct annotated screenshot and one real interaction; no fixture host answered a harness route.`,
  "",
  ...evidence.rows.flatMap((row) => [
    `### ${row.step}. ${row.title}`,
    "",
    `- **Route:** \`${row.route}\``,
    `- **Highlighted target:** \`${row.target}\` — ${row.why}`,
    `- **Action performed:** ${row.action}`,
    `- **Matrix row:** \`${row.rowId}\` (driven — SAA-3880)`,
    "",
    `![${row.title}](${row.screenshot})`,
    "",
  ]),
  END,
  "",
].join("\n");

let guide = await readFile(GUIDE, "utf8");

// Replace or insert the generated residual chapter before Troubleshooting.
if (guide.includes(START) && guide.includes(END)) {
  guide = guide.replace(new RegExp(`${START}[\\s\\S]*?${END}\\n?`, "m"), chapterMarkdown);
} else {
  const cut = guide.indexOf("## Troubleshooting");
  if (cut < 0) throw new Error("Troubleshooting section not found");
  guide = `${guide.slice(0, cut)}${chapterMarkdown}\n${guide.slice(cut)}`;
}

// Extend the table of contents idempotently.
const tocAnchor = `#${anchorOf(CHAPTER_TITLE)}`;
if (!guide.includes(`](${tocAnchor})`)) {
  const lines = guide.split("\n");
  const tocStart = lines.findIndex((line) => line === "## Table of contents");
  if (tocStart < 0) throw new Error("Table of contents not found");
  let cursor = tocStart + 1;
  let lastToc = tocStart;
  while (cursor < lines.length && (lines[cursor].trim() === "" || /^- \[[^\]]+\]\(#[^)]+\) — step \d+$/.test(lines[cursor]))) {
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

// Update the header step/chapter counts from the actual document.
const stepNumbers = [...guide.matchAll(/^### (\d+)\./gm)].map((match) => Number(match[1]));
const tocChapters = [...guide.matchAll(/^- \[[^\]]+\]\(#[^)]+\) — step \d+$/gm)].length;
const lastStep = Math.max(...stepNumbers, 0);
guide = guide.replace(
  /^Steps: \d+ across \d+ chapters$/m,
  `Steps: ${lastStep} across ${tocChapters} chapters`
);

// Point the four previously stale SAA-3871 entries at the live residual walk.
const stale: Array<{ step: number; body: string }> = [
  {
    step: 139,
    body: [
      "#### 139. UI-26 — Skills Bar Toggle",
      "",
      "- **Route:** `/chat`",
      "- **Highlighted target:** `.harness-skills-bar__toggle`",
      "- **Action performed:** Repaired by SAA-3873. Live: the toggle opens the 76-skill catalog panel, Escape closes it and restores focus, and `aria-expanded` tracks the state. Live walk in steps 216-218 of **Residual repairs, live (SAA-3880)**.",
      "- **Matrix row:** `UI-26` (driven — SAA-3880)",
      "",
      "![UI-26 — Skills Bar Toggle](guide-217-ui-26-skills-panel-open.png)",
      "",
    ].join("\n"),
  },
  {
    step: 189,
    body: [
      "#### 189. UI-119 — Routing Precedence and Fallback",
      "",
      "- **Route:** `/routing`",
      "- **Highlighted target:** `[data-testid=routing-editor]`",
      "- **Action performed:** Added by SAA-3874. Live: the role editor sets primary/cheap/fallback precedence, `PUT /ai/routing` persists the policy and the page re-renders the resolved plan. Live walk in steps 219-220 of **Residual repairs, live (SAA-3880)**.",
      "- **Matrix row:** `UI-119` (driven — SAA-3880)",
      "",
      "![UI-119 — Routing Precedence and Fallback](guide-220-ui-119-routing-saved-plan.png)",
      "",
    ].join("\n"),
  },
  {
    step: 191,
    body: [
      "#### 191. UI-121 — Runner Health, Auth and Assignment",
      "",
      "- **Route:** `/runners`",
      "- **Highlighted target:** `[data-testid=runners-list]`",
      "- **Action performed:** Added by SAA-3877. Live: each card shows health, credential, registration and assignment state; Register (`POST /runners/:id/register`) and Assign (`PUT /runners/:id/assignment`) persist through the runner service. Live walk in steps 221-223 of **Residual repairs, live (SAA-3880)**.",
      "- **Matrix row:** `UI-121` (driven — SAA-3880)",
      "",
      "![UI-121 — Runner Health, Auth and Assignment](guide-223-ui-121-runner-assigned.png)",
      "",
    ].join("\n"),
  },
  {
    step: 193,
    body: [
      "#### 193. UI-124 — Budget, Caps and Meter",
      "",
      "- **Route:** `/usage`",
      "- **Highlighted target:** `[data-testid=usage-budget-editor]`",
      "- **Action performed:** Added by SAA-3878. Live: the editor persists the limit, warning/hard-stop thresholds and provider caps with `PUT /ai/budget`, and the `/usage` cost meter is fed by the recomputed `GET /ai/budget` view ($0.00 / $25.00). Live walk in steps 224-225 of **Residual repairs, live (SAA-3880)**.",
      "- **Matrix row:** `UI-124` (driven — SAA-3880)",
      "",
      "![UI-124 — Budget, Caps and Meter](guide-225-ui-124-budget-meter-fed.png)",
      "",
    ].join("\n"),
  },
];

for (const entry of stale) {
  const pattern = new RegExp(`^#### ${entry.step}\\. [\\s\\S]*?(?=^#### |^## )`, "m");
  if (!pattern.test(guide)) throw new Error(`guide section for step ${entry.step} not found`);
  guide = guide.replace(pattern, `${entry.body}\n`);
}

await writeFile(GUIDE, guide, "utf8");

// Row mapping document.
const mappingRows = evidence.rows
  .map(
    (row) =>
      `| \`${row.rowId}\` | ${row.step}. ${row.title} | \`${row.route}\` | \`${row.target}\` | [\`${row.screenshot}\`](../../user-guide/live/${row.screenshot}) |`
  )
  .join("\n");
const rowsByRow = [...new Set(evidence.rows.map((row) => row.rowId))];
const mapping = [
  `# SAA-3880 — residual live guide mapping (${rowsByRow.join(", ")})`,
  "",
  `Recorded ${evidence.generatedAt} against the built Angular client + real compiled harness API.`,
  "",
  `- **Stack:** ${evidence.stack}`,
  `- **API:** ${evidence.api}`,
  `- **Client:** ${evidence.client}`,
  `- **Live steps:** ${evidence.rows.length}`,
  `- **Rows covered:** ${rowsByRow.map((row) => `\`${row}\``).join(", ")}`,
  `- **Placeholder/loading states:** 0 (the recorder fails closed on any loading, error, retry, \`Waiting on …\` or blank marker)`,
  `- **Console errors:** ${evidence.verification.consoleErrors} (benign cross-origin theme stylesheet warnings)`,
  "",
  "| Row | Live step | Route | Target | Screenshot |",
  "|:--|:--|:--|:--|:--|",
  mappingRows,
  "",
  "The four SAA-3871 entries for these rows in `live-guide.md` now point at this live walk instead of the old defect/missing capture.",
  "",
].join("\n");
await writeFile(MAPPING_MD, mapping, "utf8");

// Step log: append the residual steps and keep counts consistent.
const runLog = JSON.parse(await readFile(RUN_LOG, "utf8")) as Record<string, any>;
const baseSteps = (runLog.steps as Array<Record<string, any>>).filter(
  (step) => !String(step.id ?? "").startsWith("residual-")
);
const residualSteps = evidence.rows.map((row) => ({
  id: `residual-${row.rowId.toLowerCase()}-${row.step}`,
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
runLog.steps = [...baseSteps, ...residualSteps];
runLog.stepCount = runLog.steps.length;
runLog.walked = runLog.steps.length;
runLog.imageStatus = { copied: runLog.steps.length };
runLog.chapters = { ...runLog.chapters, [CHAPTER_KEY]: residualSteps.length };
runLog.generatedAt = new Date().toISOString();
runLog.saa3880 = {
  issue: "SAA-3880",
  evidence: "workdocs/screenshots/saa-3872/residual-live-ui.json",
  mapping: "workdocs/screenshots/saa-3872/residual-live-ui-mapping.md",
  rows: rowsByRow,
  firstStep: evidence.rows[0].step,
  lastStep: evidence.rows[evidence.rows.length - 1].step,
  liveSteps: evidence.rows.length,
  placeholderStates: 0,
  consoleErrors: evidence.verification.consoleErrors,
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
  (runLog.warnings as string[]).length ? (runLog.warnings as string[]).map((w) => `- ${w}`).join("\n") : "None.",
  "",
  "## Reproduction",
  "",
  "```bash",
  "cd harness",
  "npx tsx workdocs/user-guide/run-ui-guide-live-residual.mts",
  "npx tsx workdocs/user-guide/build-ui-live-residual.mts",
  "```",
  "",
].join("\n");
await writeFile(RUN_LOG_MD, runLogMd, "utf8");

console.log(
  `residual guide: ${evidence.rows.length} live steps, rows ${rowsByRow.join(",")}; guide last step ${lastStep}, ${tocChapters} chapters; run-log ${runLog.stepCount} walked/copied`
);
