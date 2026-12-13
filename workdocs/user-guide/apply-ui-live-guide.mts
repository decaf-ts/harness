#!/usr/bin/env node
/**
 * @module workdocs/user-guide/apply-ui-live-guide
 * @description Merge the SAA-3871 UI/flow chapters into `live/live-guide.md`,
 * refresh the header step/chapter counts, extend the table of contents, and
 * replace the stale `/terminal` `.filter` troubleshooting and known-gap note
 * with the current live console state. Idempotent through HTML markers.
 *
 * @summary Applies the generated UI live chapters and current console state to
 * the live guide.
 */

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const GUIDE = resolve(ROOT, "workdocs/user-guide/live/live-guide.md");
const CHAPTERS = resolve(ROOT, "workdocs/user-guide/live/ui-live-chapters.md");
const MAPPING = resolve(ROOT, "workdocs/screenshots/saa-3871/ui-live-guide-mapping.json");

const START = "<!-- UI-LIVE-CHAPTERS:START -->";
const END = "<!-- UI-LIVE-CHAPTERS:END -->";

interface Row {
  rowId: string;
  chapter: string;
  step: number;
  stepTitle: string;
  status: string;
}

const mapping = JSON.parse(await readFile(MAPPING, "utf8")) as { rows: Row[] };
const chaptersMarkdown = await readFile(CHAPTERS, "utf8");
let guide = await readFile(GUIDE, "utf8");

const chapterTitles: Array<{ title: string; step: number }> = [
  ...chaptersMarkdown.matchAll(/^### (.+)$\n(?:[\s\S]*?)^#### (\d+)\./gm),
].map((match) => ({ title: match[1].trim(), step: Number(match[2]) }));
const totalSteps = Math.max(
  ...[...guide.matchAll(/^## (\d+)\./gm)].map((match) => Number(match[1])),
  0
);
const lastStep = mapping.rows[mapping.rows.length - 1]?.step ?? 121;
const newChapterCount = chapterTitles.length;
const originalChapters = 15;
const totalChapters = originalChapters + newChapterCount;

// Header counts are recomputed from the final document below so this step
// never clobbers chapters appended by later builders (residual, Jira).
const chapter15Note = `Chapter 15+ (steps 122-${lastStep}) were recorded live for SAA-3871: ${mapping.rows.length} residual UI/flow rows on the built Angular client, the real compiled harness API and live DeepSeek — including a real GitHub board intake (issues #8/#9) and terminal question/approval answer-approve-cancel.`;
if (!guide.split("\n").some((line) => line.startsWith("Chapter 15+ (steps 122-"))) {
  guide = guide.replace(
    /^(Chapter 14 \(with-ai\) was re-recorded live.*)$/m,
    `$1\n${chapter15Note}`
  );
}

// Extend the table of contents, in chapter order and idempotently.
const anchorOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const tocLine = `- [Plugin contribution surfaces and residual flows, live](#plugin-contribution-surfaces-and-residual-flows-live) — step 111`;
const newAnchors = new Set(chapterTitles.map((entry) => anchorOf(entry.title)));
const lines = guide.split("\n");
const tocIndex = lines.findIndex((line) => line === tocLine);
if (tocIndex >= 0) {
  const next = [...lines];
  let cursor = tocIndex + 1;
  while (cursor < next.length) {
    const match = next[cursor].match(/^- \[[^\]]+\]\(#([^)]+)\) — step \d+$/);
    if (match && newAnchors.has(match[1])) {
      next.splice(cursor, 1);
      continue;
    }
    if (!match) break;
    cursor += 1;
  }
  const additions = chapterTitles.map(
    (entry) => `- [${entry.title}](#${anchorOf(entry.title)}) — step ${entry.step}`
  );
  next.splice(tocIndex + 1, 0, ...additions);
  guide = next.join("\n");
}

// Insert (or replace) the generated chapter block before Troubleshooting.
if (guide.includes(START) && guide.includes(END)) {
  const pattern = new RegExp(`${START}[\\s\\S]*?${END}\\n?`, "m");
  guide = guide.replace(pattern, chaptersMarkdown);
} else {
  guide = guide.replace("## Troubleshooting", `${chaptersMarkdown}\n## Troubleshooting`);
}

const troubleshooting = `## Troubleshooting

The current live run recorded **zero blocking console errors**. The only logged console errors are 4 benign \`HarnessThemeService\` cross-origin stylesheet warnings per page: the built client was served from a different origin than the API, so the browser blocks reading the \`creator\` plugin theme's CSS rules. They do not affect rendering, and the terminal interaction surface no longer logs the former \`Cannot read properties of undefined (reading 'filter')\` \`TypeError\` (fixed by SAA-3819; see \`terminal.page.ts\` \`loadInteractions()\`).

- If a step's target does not resolve, confirm the plugin that owns it is enabled on \`/plugins\`.
- If a live model call fails, check \`/providers\` and the model selection on \`/settings\`.
- If a route redirects to \`/chat\`, the owning plugin is disabled; re-enable it and reload.
- Routes that need the live backend will be empty on the fixture host; run with \`GUIDE_BASE_URL\` and \`GUIDE_API_URL\`.

## Known gaps

- The feature-by-feature coverage matrix is owned by **P9-V** (\`SAA-3632\`); this guide covers the required stories end to end and the remaining matrix rows are tracked there rather than claimed here.
- The creator chapter records the full request → plan → preview → approve → apply → roll back cycle on a disposable scaffolded plugin. Apply and roll back mutate the running install; this run proves both and ends rolled back.
- The \`/terminal\` interaction surface is recorded live in steps 210-213: a pending approval, an approval that resumes the parked tool, a cancellation, and a question answered through the real controller. The former \`.filter\` \`TypeError\` is fixed (SAA-3819) and is no longer present in the current console output.
- The GitHub board intake in step 208 is a real \`POST /board/intake/github\` against \`decaf-ts/decaf-ts\` (issues #8/#9, imported=2, idempotent by \`(source, externalId)\`). The Jira half is recorded live in steps 214-215: with a real project, \`secretRef:ATLASSIAN_MCP_API_TOKEN\` credential and Jira integration bound, and \`/board?projectId=…\` open, the **Intake Jira** chip forwards the project scope and \`POST /board/intake/jira?projectId=…\` returns HTTP 201 importing 10 real \`DECAF-*\` issues (\`DECAF-895\`, \`DECAF-874\`, \`DECAF-833\`, \`DECAF-832\`, \`DECAF-822\`, \`DECAF-821\`, \`DECAF-817\`, \`DECAF-816\`, \`DECAF-809\`, \`DECAF-808\`). Every imported task carries the project \`projectId\` (fixed by **SAA-3933**), so \`GET /tasks?projectId=…\` returns 10 and the project board renders all 10 Jira cards with their keys (evidence \`workdocs/screenshots/saa-3872/board-intake-jira-ui.json\`).
- Graph, workflow and agentic chapters execute against the live seeded environment (project, workspace, agents, hierarchy, workflow, scoped credentials). Re-running the recorder resets the ephemeral guide state first so the same steps stay executable.
- Live model output varies by run. Steps assert that a result appears, not an exact token, except where the prompt pins the expected string.
`;

const cut = guide.indexOf("## Troubleshooting");
if (cut < 0) throw new Error("Troubleshooting section not found");
guide = `${guide.slice(0, cut)}${troubleshooting}`;

// Collapse the duplicated chapter-15 header note (it was appended on every
// prior run) so regeneration is idempotent. Scoped to that prefix only, so
// real repeated document lines are never touched.
guide = guide
  .split("\n")
  .filter(
    (line, index, lines) =>
      !(line.startsWith("Chapter 15+ (steps 122-") && line === lines[index - 1])
  )
  .join("\n");

// Recompute the header from the final document (all chapters, including the
// residual and Jira blocks appended by other builders).
const finalStepNumbers = [...guide.matchAll(/^### (\d+)\./gm)].map((match) => Number(match[1]));
const finalLastStep = Math.max(...finalStepNumbers, 0);
const finalChapters = [...guide.matchAll(/^- \[[^\]]+\]\(#[^)]+\) — step \d+$/gm)].length;
guide = guide.replace(
  /^Steps: \d+ across \d+ chapters$/m,
  `Steps: ${finalLastStep} across ${finalChapters} chapters`
);

await writeFile(GUIDE, guide, "utf8");
console.log(
  `live-guide: ${mapping.rows.length} UI/flow steps, last step ${lastStep}, ${totalChapters} chapters, stale terminal note replaced`
);
