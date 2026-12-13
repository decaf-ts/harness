#!/usr/bin/env node
/**
 * @module workdocs/user-guide/build-ui-live-guide
 * @description Build the SAA-3871 UI-row guide mapping from the live P9-V UI
 * e2e manifest (SAA-3803) plus the SAA-3871 live extras evidence. Every
 * `UI-*` row gets one numbered live guide step and one distinct screenshot
 * copied into `live/`; the FLOW-15 terminal interaction and FLOW-18 GitHub
 * intake steps come from `workdocs/screenshots/saa-3871/live-extras.json`.
 *
 * Outputs:
 *   workdocs/screenshots/saa-3871/ui-live-guide-mapping.json
 *   workdocs/screenshots/saa-3871/ui-live-guide-mapping.md
 *   workdocs/user-guide/live/ui-live-chapters.md
 *   workdocs/user-guide/live/guide-122..207-<row>.png
 *
 * @summary Deterministic builder for the SAA-3871 live guide mapping and
 * chapter prose.
 */

import { copyFile, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS_ROOT = resolve(HERE, "../..");
const MANIFEST = resolve(
  HARNESS_ROOT,
  "workdocs/screenshots/saa-3803/ui-live-coverage.json"
);
const EXTRAS = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3871/live-extras.json");
const SHOT_DIR = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3803");
const OUT_DIR = resolve(HARNESS_ROOT, "workdocs/screenshots/saa-3871");
const LIVE_DIR = resolve(HARNESS_ROOT, "workdocs/user-guide/live");

const FIRST_STEP = 122;

interface ManifestRow {
  rowId: string;
  spec: string;
  route: string;
  detail: string;
  status: "driven" | "defect" | "missing" | "out-of-scope" | "residual";
  screenshot: string;
}

interface ExtraRow {
  rowId: string;
  flow?: string;
  title: string;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  status: "driven" | "defect" | "residual";
  proof: Record<string, unknown>;
}

interface GuideRow {
  rowId: string;
  chapter: string;
  step: number;
  stepTitle: string;
  route: string;
  target: string;
  action: string;
  why: string;
  screenshot: string;
  source: string;
  status: string;
  evidence: string;
}

const CHAPTERS: Array<{ id: string; title: string; why: string; match: (route: string) => boolean }> = [
  {
    id: "ch15-ui-shell",
    title: "Shell, chat and settings, live",
    why: "The shell and settings prove the app frame, session controls and persisted account state against the real backend.",
    match: (route) => /^\/(chat|settings)(\/|$)/.test(route) || route.startsWith("/chat"),
  },
  {
    id: "ch16-ui-extensions",
    title: "Extensions, plugins and the creator console, live",
    why: "Extensions and the creator console are plugin-contributed; the live inventory and runtime state must render without a fixture.",
    match: (route) => /^\/(extensions|plugins|creator)(\/|$)/.test(route),
  },
  {
    id: "ch17-ui-inbox-audit",
    title: "Inbox and audit, live",
    why: "Inbox and audit read the live projections; filters and read state must call the real endpoints.",
    match: (route) => /^\/(inbox|audit)(\/|$)/.test(route),
  },
  {
    id: "ch18-ui-workspaces",
    title: "Workspaces, live",
    why: "Workspaces browse real host directories and stream real file content; the picker, tree and viewer are the live surfaces.",
    match: (route) => /^\/workspaces(\/|$)/.test(route),
  },
  {
    id: "ch19-ui-projects",
    title: "Projects, live",
    why: "Projects are durable data; the portfolio, create/edit form and server validation must reflect the live registry.",
    match: (route) => /^\/projects(\/|$)/.test(route),
  },
  {
    id: "ch20-ui-board",
    title: "Board, live",
    why: "The board is the task control surface; cards, drawers and transitions act on live tasks.",
    match: (route) => /^\/board(\/|$)/.test(route),
  },
  {
    id: "ch21-ui-graph",
    title: "Graph, live",
    why: "The graph is a projection of the live task DAG; zoom, selection and empty/loading states must come from the backend.",
    match: (route) => /^\/graph(\/|$)/.test(route),
  },
  {
    id: "ch22-ui-studio",
    title: "Studio agents and workflows, live",
    why: "Studio edits and publishes real agent and workflow documents through the live services.",
    match: (route) => /^\/studio\/(agents|workflows)(\/|$)/.test(route),
  },
  {
    id: "ch23-ui-features",
    title: "Providers, runners, usage and evals, live",
    why: "Providers, runners, usage and evals read the live catalog and ledger; missing controls are recorded honestly rather than faked.",
    match: (route) => /^\/(providers|runners|usage|evals)(\/|$)/.test(route),
  },
  {
    id: "ch24-ui-integrations",
    title: "Integrations, live",
    why: "Integrations render the live provider bindings and status mapping for the active project/workspace.",
    match: (route) => /^\/integrations(\/|$)/.test(route),
  },
  {
    id: "ch25-ui-hierarchy",
    title: "Hierarchy builder, live",
    why: "The hierarchy builder creates and edits a real org tree through the service, not a local mock.",
    match: (route) => /^\/studio\/hierarchy(\/|$)/.test(route),
  },
];

const EXTRA_CHAPTERS: Array<{ id: string; title: string; why: string; flow: string }> = [
  {
    id: "ch26-ui-board-github",
    title: "Board intake: GitHub, live",
    why: "FLOW-18's GitHub half runs the real GithubBoardSourceProvider against the configured repository and imports issues into the board.",
    flow: "FLOW-18",
  },
  {
    id: "ch27-ui-terminal",
    title: "Terminal interactions: answer, approve and cancel, live",
    why: "FLOW-15's terminal surface answers a question, approves a tool call and cancels a pending interaction through the real controller.",
    flow: "FLOW-15",
  },
];

function slugWords(slug: string): string {
  return slug
    .replace(/^UI-\d+-/, "")
    .replace(/\.png$/, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/\bUi\b/g, "UI");
}

function numericRow(rowId: string): number {
  return Number(rowId.replace(/^UI-/, ""));
}

const selectorCache = new Map<string, string>();

async function selectorFor(spec: string, rowId: string): Promise<string> {
  const key = `${spec}#${rowId}`;
  if (selectorCache.has(key)) return selectorCache.get(key)!;
  const path = resolve(HARNESS_ROOT, spec);
  let selector = "";
  if (existsSync(path)) {
    const source = await readFile(path, "utf8");
    const start = source.indexOf(`test("${rowId}`);
    if (start >= 0) {
      const end = source.indexOf("\n  });", start);
      const block = source.slice(start, end >= 0 ? end : start + 6000);
      const selectors = [
        ...block.matchAll(/\.locator\(\s*'([^']+)'\s*\)/g),
        ...block.matchAll(/\.locator\(\s*"([^"]+)"\s*\)/g),
        ...block.matchAll(/\.locator\(\s*`([^`]+)`\s*\)/g),
        ...block.matchAll(/data-testid=\\?"([^"\\]+)\\?"/g),
      ].map((match) => match[1]);
      selector =
        selectors.find((entry) => entry.includes("data-testid")) ??
        selectors.find((entry) => !/harness-shell/.test(entry)) ??
        selectors[0] ??
        "";
    }
  }
  selector = selector.trim();
  if (/^[A-Za-z0-9_-]+$/.test(selector)) selector = `[data-testid=${selector}]`;
  selectorCache.set(key, selector);
  return selector;
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(LIVE_DIR, { recursive: true });
  const manifest = JSON.parse(await readFile(MANIFEST, "utf8")) as { rows: ManifestRow[] };
  const extras = existsSync(EXTRAS)
    ? (JSON.parse(await readFile(EXTRAS, "utf8")) as { rows: ExtraRow[]; console: Array<{ page: string; errors: string[] }>; github: Record<string, unknown>; llmLive: boolean })
    : undefined;

  const chapterOrder = new Map(
    [...CHAPTERS, ...EXTRA_CHAPTERS].map((chapter, index) => [chapter.id, index])
  );
  const rows = [...manifest.rows]
    .map((row) => ({
      row,
      chapter: CHAPTERS.find((entry) => entry.match(row.route)) ?? CHAPTERS[CHAPTERS.length - 1],
    }))
    .sort(
      (a, b) =>
        (chapterOrder.get(a.chapter.id) ?? 0) - (chapterOrder.get(b.chapter.id) ?? 0) ||
        numericRow(a.row.rowId) - numericRow(b.row.rowId)
    );
  const guideRows: GuideRow[] = [];
  let step = FIRST_STEP;
  for (const { row, chapter } of rows) {
    const slug = slugWords(row.screenshot.split("/").pop() ?? row.screenshot);
    const sourceFile = join(SHOT_DIR, row.screenshot.split("/").pop() ?? "");
    const liveName = `guide-${step}-${row.rowId.toLowerCase()}-${slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}.png`;
    if (!existsSync(sourceFile)) {
      throw new Error(`missing live screenshot for ${row.rowId}: ${sourceFile}`);
    }
    await copyFile(sourceFile, join(LIVE_DIR, liveName));
    guideRows.push({
      rowId: row.rowId,
      chapter: chapter.id,
      step,
      stepTitle: `${row.rowId} — ${slug}`,
      route: row.route,
      target: (await selectorFor(row.spec, row.rowId)) || `${chapter.title} surface`,
      action: row.detail,
      why: chapter.why,
      screenshot: liveName,
      source: row.screenshot,
      status: row.status,
      evidence: `${row.spec} → ${row.screenshot}`,
    });
    step += 1;
  }

  const extraRows: GuideRow[] = [];
  if (extras) {
    const byId = new Map(extras.rows.map((row) => [row.rowId, row]));
    const pick = async (id: string, chapter: (typeof EXTRA_CHAPTERS)[number], stepNumber: number, title?: string): Promise<GuideRow> => {
      const row = byId.get(id);
      if (!row) throw new Error(`missing extras row ${id}`);
      const sourceName = row.screenshot.split("/").pop() ?? "";
      const sourceFile = join(OUT_DIR, sourceName);
      if (!existsSync(sourceFile)) {
        throw new Error(`missing extras screenshot for ${id}: ${sourceFile}`);
      }
      const slug = sourceName.replace(/^guide-[0-9a-z]+-/, "").replace(/\.png$/i, "");
      const filename = `guide-${stepNumber}-${slug}.png`;
      await copyFile(sourceFile, join(LIVE_DIR, filename));
      return {
        rowId: row.rowId,
        chapter: chapter.id,
        step: stepNumber,
        stepTitle: title ?? row.title,
        route: row.route,
        target: row.target,
        action: row.action,
        why: row.why,
        screenshot: filename,
        source: row.screenshot,
        status: row.status,
        evidence: `workdocs/screenshots/saa-3871/live-extras.json → ${id}`,
      };
    };
    extraRows.push(await pick("FLOW-18-github-intake", EXTRA_CHAPTERS[0], step));
    step += 1;
    extraRows.push(await pick("FLOW-18-github-intake-result", EXTRA_CHAPTERS[0], step));
    step += 1;
    extraRows.push(await pick("FLOW-15-terminal-pending", EXTRA_CHAPTERS[1], step));
    step += 1;
    extraRows.push(await pick("FLOW-15-terminal-approved", EXTRA_CHAPTERS[1], step));
    step += 1;
    extraRows.push(await pick("FLOW-15-terminal-cancelled", EXTRA_CHAPTERS[1], step));
    step += 1;
    extraRows.push(await pick("FLOW-15-terminal-question-pending", EXTRA_CHAPTERS[1], step));
    step += 1;
  }

  const all = [...guideRows, ...extraRows];

  const mapping = {
    issue: "SAA-3871",
    gap: "G20",
    specification: "DECAF-895",
    generatedAt: new Date().toISOString(),
    recording: {
      client: extras ? (extras as any).client ?? "http://127.0.0.1:4320" : "built dist/client/browser",
      api: extras ? (extras as any).api ?? "real compiled harness" : "real compiled harness",
      llmLive: extras?.llmLive ?? true,
      uiRows: "Captured live by the SAA-3803 P9-V UI e2e driver against the built Angular client + real compiled harness API + live DeepSeek; the SAA-3871 extras script added the FLOW-15/FLOW-18 steps on the same stack.",
      github: extras?.github ?? null,
      note: "Every UI row maps to one numbered live guide step with a distinct screenshot. No fixture-host capture is used. New steps start at 122 so the SAA-3805/SAA-3818 steps 1-121 keep their numbers.",
    },
    rows: all,
    summary: {
      uiRows: guideRows.length,
      extraRows: extraRows.length,
      steps: all.length,
      firstStep: FIRST_STEP,
      lastStep: all[all.length - 1]?.step ?? FIRST_STEP,
      missingScreenshots: 0,
      statusCounts: all.reduce<Record<string, number>>((acc, row) => {
        acc[row.status] = (acc[row.status] ?? 0) + 1;
        return acc;
      }, {}),
    },
    console: extras?.console ?? [],
    verification: {
      rowsMapped: all.length,
      screenshotsPresent: all.filter((row) => existsSync(join(LIVE_DIR, row.screenshot))).length,
      missingScreenshots: all.filter((row) => !existsSync(join(LIVE_DIR, row.screenshot))).length,
      blockingConsoleErrors: (extras?.console ?? [])
        .flatMap((entry) => entry.errors)
        .filter((message) => !/stylesheet rules are unreadable \(cross-origin\)/i.test(message)).length,
    },
  };

  await writeFile(
    join(OUT_DIR, "ui-live-guide-mapping.json"),
    `${JSON.stringify(mapping, null, 2)}\n`,
    "utf8"
  );

  // Chapter markdown, consumed by live-guide.md (inserted via markers).
  const orderedChapters = [
    ...CHAPTERS.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      rows: guideRows.filter((row) => row.chapter === chapter.id),
    })),
    ...EXTRA_CHAPTERS.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      rows: extraRows.filter((row) => row.chapter === chapter.id),
    })),
  ].filter((chapter) => chapter.rows.length > 0);

  const md: string[] = [
    "<!-- UI-LIVE-CHAPTERS:START -->",
    "## UI chapters and terminal/board flows, live",
    "",
    `Every row below was captured against the built Angular client, the real compiled harness API and the live DeepSeek provider. Each row owns one distinct screenshot and one numbered guide step; the full evidence manifest is [\`saa-3871/ui-live-guide-mapping.json\`](../../screenshots/saa-3871/ui-live-guide-mapping.json).`,
    "",
  ];
  for (const chapter of orderedChapters) {
    md.push(`### ${chapter.title}`, "");
    for (const row of chapter.rows) {
      md.push(
        `#### ${row.step}. ${row.stepTitle}`,
        "",
        `- **Route:** \`${row.route}\``,
        `- **Highlighted target:** \`${row.target}\` — ${row.why}`,
        `- **Action performed:** ${row.action}`,
        `- **Matrix row:** \`${row.rowId}\` (${row.status})`,
        "",
        `![${row.stepTitle}](${row.screenshot})`,
        ""
      );
    }
  }
  md.push("<!-- UI-LIVE-CHAPTERS:END -->", "");
  await writeFile(join(LIVE_DIR, "ui-live-chapters.md"), md.join("\n"), "utf8");

  // Human-readable mapping table.
  const table = [
    "# SAA-3871 — G20 live guide mapping: residual UI rows + board intake + terminal interactions",
    "",
    `Generated: ${mapping.generatedAt}`,
    "",
    "Every row maps to a numbered step in [`workdocs/user-guide/live/live-guide.md`](../../user-guide/live/live-guide.md) with a distinct live screenshot. UI rows are captured by the SAA-3803 P9-V live UI driver (built client + real compiled harness + live DeepSeek); the FLOW-15/FLOW-18 rows are captured by `run-ui-guide-live-extras.mts` on the same stack.",
    "",
    `- Rows mapped: **${all.length}** (${guideRows.length} UI + ${extraRows.length} flow)`,
    `- Missing screenshots: **${mapping.verification.missingScreenshots}**`,
    `- Blocking console errors: **${mapping.verification.blockingConsoleErrors}**`,
    "",
    "| Row | Flow | Step | Chapter | Route | Screenshot |",
    "|:--|:--|--:|:--|:--|:--|",
    ...all.map(
      (row) =>
        `| \`${row.rowId}\` | ${row.rowId.startsWith("FLOW") ? row.rowId.split("-").slice(0, 2).join("-") : "UI"} | ${row.step}. ${row.stepTitle.replace(/\|/g, "\\|")} | ${row.chapter} | \`${row.route}\` | [\`${row.screenshot}\`](../../user-guide/live/${row.screenshot}) |`
    ),
    "",
  ];
  await writeFile(
    join(OUT_DIR, "ui-live-guide-mapping.md"),
    table.join("\n"),
    "utf8"
  );

  console.log(
    `SAA-3871 mapping: ${all.length} rows (${guideRows.length} UI + ${extraRows.length} flow), steps ${FIRST_STEP}-${all[all.length - 1]?.step}, missing=${mapping.verification.missingScreenshots}, blockingConsole=${mapping.verification.blockingConsoleErrors}`
  );
}

await main();
