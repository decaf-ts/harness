#!/usr/bin/env node
/**
 * @module workdocs/user-guide/reconcile-guide
 * @description Reconcile the assembled `live/live-guide.md` after the UI
 * builders run. It rewrites the three matrix-row steps that the later
 * live captures superseded or excluded, so the guide never claims a stale
 * result and never presents an out-of-scope surface as a missing chapter.
 *
 * Rules applied (idempotent):
 *   - step 140 (`UI-27`) becomes the coverage-matrix anchor and points at the
 *     detailed SAA-3953 capture in step 226;
 *   - step 161 (`UI-85`) becomes an explicit out-of-scope note (SAA-3954) with
 *     no screenshot, because the contribution-only inspector tab has no route;
 *   - step 195 (`UI-130`) becomes the coverage-matrix anchor and points at the
 *     detailed SAA-3953 capture in step 227;
 *   - the step-227 prose no longer says the empty compare panel was step 196
 *     (that number is the Integrations row); it points at step 195.
 *
 * @summary Reconcile superseded / out-of-scope matrix rows in the live guide.
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const GUIDE = resolve(HERE, "live/live-guide.md");

const REPLACEMENTS: Record<string, string> = {
  "UI-27": `#### 140. UI-27 — Deliverables (matrix row)

- **Route:** \`/chat\`
- **Matrix row:** \`UI-27\` (driven — SAA-3953)
- **Live capture:** the populated list and preview-dialog evidence is recorded in **step 226**; this row stays as the coverage-matrix anchor and points there rather than repeating the interaction.

![UI-27 — Deliverables matrix row](guide-140-ui-27-deliverables-present.png)
`,
  "UI-85": `#### 161. UI-85 — out of scope (no live step)

- **Matrix row:** \`UI-85\` (out of scope — SAA-3954)
- **Why no step:** the workspace-files inspector tab is contribution-only and is not mounted by any route in this build; its browse/preview flows are covered by the UI-83 file-tree steps. This row is retained only to record the exclusion.

`,
  "UI-130": `#### 195. UI-130 — Prompt eval compare (matrix row)

- **Route:** \`/evals/prompt\`
- **Matrix row:** \`UI-130\` (driven — SAA-3953)
- **Live capture:** the resolved variant × model comparison is recorded in **step 227**; this row stays as the coverage-matrix anchor and points there rather than repeating the interaction.

![UI-130 — Prompt eval matrix row](guide-195-ui-130-prompt-eval-compare.png)
`,
};

const lines = (await readFile(GUIDE, "utf8")).split("\n");
const stepHeading = /^(#{3,4}) (\d+)\. (.+)$/;
const anyHeading = /^#{2,4} /;

const headingIndex = lines
  .map((line, index) => ({ line, index, match: stepHeading.exec(line) }))
  .filter((entry) => entry.match);

let replaced = 0;
for (const { index, match } of [...headingIndex].reverse()) {
  const title = match![3];
  const row = Object.keys(REPLACEMENTS).find((key) => title.includes(key));
  if (!row) continue;
  let end = index + 1;
  while (end < lines.length && !anyHeading.test(lines[end])) end += 1;
  const body = REPLACEMENTS[row];
  const bodyLines = body.replace(/\n+$/, "").split("\n");
  bodyLines.push("");
  lines.splice(index, end - index, ...bodyLines);
  replaced += 1;
}

let guide = lines.join("\n");
guide = guide.replace(
  "The compare matrix previously did not resolve (step 196)",
  "The compare matrix previously did not resolve (step 195)"
);
if (!guide.endsWith("\n")) guide += "\n";

const stale = guide
  .split("\n")
  .filter((line) => /^#{3,4} \d+\./.test(line))
  .filter((line) => /(defect|missing)/i.test(line));
if (stale.length) {
  throw new Error(`Reconciled guide still has stale chapters:\n${stale.join("\n")}`);
}

await writeFile(GUIDE, guide);
console.log(
  `guide reconciled: ${replaced} matrix rows rewritten; stale chapters=${stale.length}`
);
