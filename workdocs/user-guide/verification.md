# Guide verification log

Commands run for SAA-3585 (P8 gate) on the final Phase-2 tree after the P8
residual controls landed (`harness` @ `572229e` + P8 working changes). No
commit was made; the CTO assembles the single user-approved commit.

> **Current state — 2026-12-12, SAA-3963 re-record on the final SAA-3962 UI:**
> 121/121 live steps, 0 blocking console errors; assembled guide **227 steps /
> 31 chapters**, 0 Defect/Missing chapters, every image reference present, all
> screenshots captured against the mockup-conformant build. The dated sections
> below are historical logs; where they show older counts (72, 104, 110) they
> are superseded by the SAA-3963 entry at the end of this file.

## 1. P8 residual-control e2e (screenshots regenerated)

```bash
cd harness
npx playwright test -c tests/e2e/playwright.phase2-r1-r3.config.ts
```

Result: **6 passed** (5.3s), 0 failed.

- R1 create agent → test bench → publish (`published · v1`)
- R2 run workflow → block states/logs → resume the human gate (`succeeded`)
- R3 export attributed usage rows as CSV and JSON
- R1/R2/R3 control absent when the owning plugin is disabled

This regenerated `workdocs/screenshots/phase2-r1-r3-controls/`:
`r1-studio-agents-published.png`, `r2-workflow-run-succeeded.png`,
`r3-usage-export.png`.

## 2. Storyboard guide run

```bash
cd harness
npx tsx workdocs/user-guide/run-guide.mts
```

Result:

```text
storyboard: completed (72/72 steps); images: {"copied":71,"ok":1}; smoke: ok
```

- Real `StoryboardTutorialEngine` (`@decaf-ts/for-angular/storyboard`) walked all
  72 steps to `completed`.
- 72 PNGs in `images/` verified non-empty; 71 refreshed from the final-UI
  captures (including the three P8 residual-control screenshots), 1
  (`live-smoke.png`) captured live this run.
- Built client (`dist/client/browser`) booted through the fixture host; `/chat`
  shell + composer rendered; dark attribute applied.
- Full detail: [`run-log.md`](./run-log.md) / [`run-log.json`](./run-log.json).
- Observation: the live smoke records one pre-existing console error from the
  chat-decisions fixture (`interactions.map is not a function` in the fixture
  mock for `at-file-fixture`). It is unrelated to the P8 residual controls and
  does not affect the shell/composer smoke, but it is noted for Tester/QA.

## 3. Real-backend chapters (recorded P6 evidence, not re-executed here)

Boot, dummy plugin lifecycle and creator runtime need the compiled harness
backend. Their screenshots are the verified P6 real-backend captures under
`workdocs/screenshots/phase2-p6/{boot,dummy,creator}/`; the guide runner copies
and validates them. The e2e suites for those live in
`tests/e2e/phase2-{boot,dummy-install,creator-runtime}.e2e.ts` with
`playwright.p6-*.config.ts`.

## Gaps carried forward

- **D-P5 (still open):** the start gate is workspace-aware — `npm run
  check:deps` reports `27 workspace link(s) allowed; one physical copy each of
  50 @decaf-ts runtime package(s)` (plus nested copies under the dev-only
  `@decaf-ts/cli` ignored) — but a clean boot from **published registry**
  packages is not proven until the ordered releases in SAA-4286 land (stale
  registry artifacts / unpublished `harness-evals`). `npm run
  check:deps:strict` is the zero-symlink gate for a published install.
- **Graph:** `/graph` mounts the real `GraphCanvas` task DAG; the former board
  fallback is gone (live guide steps 15–21 and UI-103).
- **Evals:** guide captures use seeded fixtures, not a live provider run.
- **Workflow pause/cancel:** the pinned workflow contract exposes
  `run`/`runs`/`get`/`resume` only; the UI renders `awaiting_human`/`cancelled`
  states and resumes but has no pause/cancel mutation buttons.

## 2026-12-11 — live recorder run (P9-F / SAA-3617)

- **Command:** `GUIDE_BASE_URL=http://127.0.0.1:4498 GUIDE_API_URL=http://127.0.0.1:3191 npx tsx workdocs/user-guide/run-guide-recorder.mts`
- **Stack:** built `dist/client/browser` served on `:4498` with `window.HARNESS_API_BASE_URL=http://127.0.0.1:3191`; API on `:3191` with 23 plugins, DeepSeek `DeepSeek-V4.1-Flash`, RAM persistence, seeded workspace/project/agents/hierarchy/workflow/credentials/tasks.
- **Result (final):** `104/104 steps recorded; console errors: 39 (blocking: 9)`.
- **Blocking errors:** 8× `TypeError: Cannot read properties of undefined (reading 'filter')` from the `/terminal` interactions surface (chunk `6U3QW6MP`), reported in Known gaps.
- **Benign errors:** 30× `HarnessThemeService - Plugin theme "creator" stylesheet rules are unreadable (cross-origin)` — static client and API were on different origins.
- **Outputs:** `live/live-guide.md` (TOC, 13 chapters, generated plugin catalogue, troubleshooting, known gaps), `live/guide-NN-*.png` (104 annotated screenshots), `images/` copies.
- **Delegation proof:** the created hierarchy (`Guide Review Team`) runs with the research-shaped request and shows a delegated child at depth 1 (`guide-41`, `guide-42`); the seeded agentic run shows the same tree and child transcript (`guide-46`, `guide-47`).
- **Headless companion:** `npx tsx workdocs/user-guide/run-guide.mts` → `storyboard: completed (104/104 steps); images: {"copied":104}; smoke: ok` (0 warnings), recorded in `run-log.md` / `run-log.json`.
- **Checks:** `npx tsc --noEmit -p tsconfig.json` exit 0; `npx eslint` on the recorder + scenario exit 0 (files are in the lint-ignore set).

## 2026-12-11 — SAA-3805 residual live guide (chapter 14 with-ai)

- **Command:** `GUIDE_BASE_URL=http://127.0.0.1:4318 GUIDE_API_URL=http://127.0.0.1:3195 GUIDE_ONLY_CHAPTER=ch13-with-ai GUIDE_OUT=live/chapter-14-with-ai.md npx tsx workdocs/user-guide/run-guide-recorder.mts`
- **Stack:** real compiled `lib/esm` harness (`tests/e2e/harness-p9v-server.mjs`) with the creator plugin enabled, RAM persistence, live DeepSeek configured from `harness/.provider` + `harness/.apiKey`; built client served by `tests/e2e/harness-client-static-server.mjs` and pointed at the real API through `HARNESS_API_BASE_URL`.
- **Result:** `6/6 chapter steps recorded; 0 blocking console errors`. The only console errors were the benign `HarnessThemeService` cross-origin stylesheet warnings (static client and API on different ports).
- **with-ai proof (recorder-asserted, counts only):** locked **5** skills → enter repo `.with-ai` key (never logged) → **123** decrypted skills → lock → **5**. Recorded in `live/with-ai-unlock.json`; screenshots `live/guide-105..110-*.png`.
- **Merge:** `node workdocs/user-guide/merge-chapter.mjs workdocs/user-guide/live/live-guide.md workdocs/user-guide/live/chapter-14-with-ai.md "with-ai: unlock, decrypt and lock the private skill catalogue"` → `110 steps across 14 chapters`.
- **Mapping:** `live/residual-live-guide-mapping.md` maps all 154 SAA-3800 residual API rows and the 10 newly exercised flows to a chapter / step / screenshot; machine copy at `workdocs/screenshots/saa-3805/residual-live-guide-mapping.json`.
- **Constraint:** test/doc artifacts only; no `src/**` edits and no commit.

## 2026-12-11 — SAA-3911 UI-124 budget/cap docs (evidence dependency)

- **Docs updated (current-state):** `workdocs/architecture.md`
  (`/usage` destination now names `HarnessBudgetEditorComponent`; new
  AI-budget/caps capability row), `workdocs/5-HowToUse.md` (budgets/caps
  endpoints and validation), and this guide's Chapter 8
  (`UI-124 — Budgets and caps (/usage)` with the `usage-budget-*` selectors).
- **Live evidence dependency:** UI-124 stays `missing` in
  `workdocs/screenshots/saa-3803/ui-live-coverage.json` and
  `workdocs/screenshots/saa-3871/ui-live-guide-mapping.json|.md` until the
  Tester's live row lands on SAA-3910. This document does not flip the matrix
  verdict; QA/Tester owns the `missing → covered` decision and the live
  screenshot (`guide-193-*` / `saa-3803/UI-124-*`) that replaces
  `UI-124-budget-missing.png`.
- **Flip checklist after SAA-3910:** regenerate `ui-live-coverage.json` from the
  live e2e, run `npx tsx workdocs/user-guide/build-ui-live-guide.mts` then
  `npx tsx workdocs/user-guide/apply-ui-live-guide.mts`, and confirm the UI-124
  row reads `covered` with the new screenshot and the live `usage-budget-*`
  evidence.

## 2026-12-12 — SAA-3963 clean-boot reproduction + guide reconciliation

All commands ran against the live stack (built `dist/client/browser` on
`:4718`, compiled API on `:3595`, RAM persistence, 23 first-party plugins, live
DeepSeek `DeepSeek-V4.1-Flash`).

- **Seed (idempotent provisioning):**
  `GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/guide-seed.mts`
  → workspace/project/credentials/integrations/agents/hierarchy/workflow/task
  DAG + board created or reconciled; dummy disabled; extra hierarchies and the
  guide reviewer removed. Re-running returns the same ids.
- **Live recorder (full clean-boot run, final SAA-3962 UI):**
  `GUIDE_SEED=1 GUIDE_BASE_URL=http://127.0.0.1:4718 GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/run-guide-recorder.mts`
  → `guide recorder: 121/121 steps recorded; console errors: 38 (blocking: 0)`.
  Build under test: rebuilt `dist/client/browser` after SAA-3962 (`main.js`
  `f2c679a0…`), served from an immutable snapshot so concurrent rebuilds cannot
  change the assets mid-run. The 38 errors are the benign `HarnessThemeService`
  cross-origin stylesheet warnings; the with-ai proof reported `76 → 194 → 76`.
- **Headless companion:**
  `npx tsx workdocs/user-guide/run-guide.mts`
  → `storyboard: completed (121/121 steps); images: {"copied":121}; smoke: ok`.
- **Assembled guide:** `build-ui-live-guide` (92 rows, steps 122-213) →
  `apply-ui-live-guide` → `update-ui-live-runlog` → `build-ui-live-residual`
  (steps 216-225) → `build-ui-live-jira` (214-215) → `build-ui-live-g24c`
  (226-227) → `reconcile-guide`.
  Final: `live/live-guide.md` = **227 steps / 31 chapters**, no Defect/Missing
  chapters; `run-log.json` = 227 walked/copied, 0 warnings, 0 blocking console
  errors.
- **Screenshots refreshed against the redesigned UI:**
  `run-ui-guide-live-residual.mts` re-captured the 10 residual-repair shots
  (UI-26 skills bar, UI-119 routing, UI-121 runner health, UI-124 budget) and
  `run-ui-guide-live-jira.mts` re-captured the real Jira board intake
  (`imported=10`, `boardKeys=10`) on the rebuilt client. Every step's referenced
  PNG now post-dates the SAA-3962 redesign; 0 images older than the redesign and
  0 missing.
- **Fixes proven by this run:** seeded task DAG makes `.harness-graph__stage`
  resolve from a clean boot; `ensureDummyForPluginDemo` re-enables the dummy
  guard for `/plugin-demo` contributions; explicit delegation prompts produce
  the depth-1 hierarchy node; `POST /creator/lock` before the with-ai chapter
  restores the locked baseline; screenshots commit only on success.
