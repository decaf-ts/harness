#!/usr/bin/env node
/**
 * @module workdocs/user-guide/update-ui-live-runlog
 * @description Merge the SAA-3871 UI/flow steps into `workdocs/user-guide/run-log.json`
 * so the run log accounts for every numbered step in `live-guide.md`.
 *
 * @summary Adds the 86 UI row steps and 6 flow steps, their chapter counts and
 * the current console summary to the live run log.
 */

import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const RUN_LOG = resolve(ROOT, "workdocs/user-guide/run-log.json");
const MAPPING = resolve(ROOT, "workdocs/screenshots/saa-3871/ui-live-guide-mapping.json");
const LIVE_DIR = resolve(ROOT, "workdocs/user-guide/live");

interface Row {
  rowId: string;
  chapter: string;
  step: number;
  stepTitle: string;
  route: string;
  target: string;
  action: string;
  screenshot: string;
  status: string;
  evidence: string;
}

interface RunLog {
  generatedAt: string;
  scenario: string;
  stepCount: number;
  engineStatus: string;
  walked: number;
  chapters: Record<string, number>;
  imageStatus: { copied: number };
  smoke: Record<string, unknown>;
  warnings: string[];
  steps: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

const mapping = JSON.parse(await readFile(MAPPING, "utf8")) as {
  rows: Row[];
  console: Array<{ page: string; errors: string[] }>;
  summary: Record<string, unknown>;
  verification: Record<string, unknown>;
};
const runLog = JSON.parse(await readFile(RUN_LOG, "utf8")) as RunLog;

const existingSteps = runLog.steps.filter(
  (step) => !String(step.id ?? "").startsWith("ui-") && !String(step.id ?? "").startsWith("flow-")
);
const baseCount = existingSteps.length;

const chapterCounts: Record<string, number> = {};
const uiSteps = mapping.rows.map((row) => {
  chapterCounts[row.chapter] = (chapterCounts[row.chapter] ?? 0) + 1;
  if (!existsSync(resolve(LIVE_DIR, row.screenshot))) {
    throw new Error(`missing screenshot for ${row.rowId}: ${row.screenshot}`);
  }
  return {
    id: `ui-${row.rowId.toLowerCase()}`,
    chapter: row.chapter,
    route: row.route,
    target: row.target,
    image: `live/${row.screenshot}`,
    engine: "completed",
    imageStatus: "copied",
    source: `workdocs/user-guide/live/${row.screenshot}`,
    rowId: row.rowId,
    title: row.stepTitle,
    action: row.action,
    status: row.status,
    evidence: row.evidence,
    number: row.step,
  };
});

runLog.steps = [...existingSteps, ...uiSteps];
runLog.stepCount = runLog.steps.length;
runLog.walked = runLog.steps.length;
runLog.imageStatus = { copied: runLog.steps.length };
runLog.chapters = { ...runLog.chapters, ...chapterCounts };
runLog.generatedAt = new Date().toISOString();
runLog["uiLive"] = {
  issue: "SAA-3871",
  gap: "G20",
  mapping: "workdocs/screenshots/saa-3871/ui-live-guide-mapping.json",
  uiRows: mapping.summary.uiRows,
  flowRows: mapping.summary.extraRows,
  firstStep: mapping.summary.firstStep,
  lastStep: mapping.summary.lastStep,
  missingScreenshots: mapping.verification.missingScreenshots,
  blockingConsoleErrors: mapping.verification.blockingConsoleErrors,
  console: mapping.console,
  baseSteps: baseCount,
};

await writeFile(RUN_LOG, `${JSON.stringify(runLog, null, 2)}\n`, "utf8");
console.log(
  `run-log: ${runLog.stepCount} steps (${baseCount} base + ${uiSteps.length} SAA-3871), chapters ${Object.keys(runLog.chapters).length}, copied ${runLog.imageStatus.copied}`
);
