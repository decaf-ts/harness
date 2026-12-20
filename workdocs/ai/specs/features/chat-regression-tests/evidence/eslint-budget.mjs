#!/usr/bin/env node
/**
 * Scoped lint gate of the chat-regression-tests flow.
 *
 * `npm run lint` crashes at base (BUG-20-12-2026-02), so the flow lints the touched area only and
 * holds it to the 18 errors that exist at base `e8e0544`: no new error may appear.
 *
 * Usage: node workdocs/ai/specs/features/chat-regression-tests/evidence/eslint-budget.mjs
 * Exit: 0 when the error count is at most 18, 1 otherwise; the count is printed either way.
 */
import { spawnSync } from "node:child_process";

const BUDGET = 18;
const PATHS = [
  "src/ui/agent",
  "src/ui/harness/workspaces",
  "src/shared",
  "src/core/session",
  "src/server/services",
  "tests/unit/frontend",
  "tests/unit/core/session",
  "tests/integration/server",
];

const run = spawnSync("npx", ["eslint", ...PATHS, "--no-warn-ignored", "-f", "json"], {
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
});
let results;
try {
  results = JSON.parse(run.stdout);
} catch {
  process.stderr.write(`eslint did not produce JSON (exit ${run.status}): ${run.stderr}\n`);
  process.exit(1);
}
const errors = results.reduce((sum, file) => sum + file.errorCount, 0);
for (const file of results.filter((entry) => entry.errorCount > 0)) {
  console.log(`${file.filePath}: ${file.errorCount}`);
}
console.log(`eslint errors ${errors} (budget ${BUDGET})`);
process.exit(errors > BUDGET ? 1 : 0);
