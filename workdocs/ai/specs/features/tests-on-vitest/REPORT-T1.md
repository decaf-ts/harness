# REPORT T1 — remove the Playwright suites of the previous frontend

- Branch: `tmp/tests-vitest`
- Commits:
  - `a76bd985` `DECAF-895 test(tests): remove Playwright suites of the previous frontend`
  - `df01962b` `DECAF-895 docs(tests): drop removed Playwright suites from living docs`
- Result: 99 of the 104 files under `tests/e2e` removed; 5 kept because something outside still uses them. No server proof moved: every server rule the removed suites proved already has an integration or unit proof.

## Classification

| Kind | Count | What |
|:--|:--|:--|
| Screen suite (`.e2e.ts`) | 50 | Drives the browser and the built client (`dist/client/browser`) on pages `AppRoutes` no longer has (`/chat`, `/plugins`, `/board`, `/studio`, `/projects`, ...). |
| Server suite (`.e2e.ts`) | 1 | `dummy-plugin.e2e.ts`: request-only, no browser. Its proof already exists elsewhere (see below). |
| Playwright config (`playwright.*.config.ts`) | 34 | Each served one or more removed suites (webServer pointing at removed `.mjs` servers or `harness-fixture-server.mjs`). |
| Helper / server / mock (`.ts`, `.mjs`) | 19 | 14 removed (no user left), 5 kept (parity and user-guide tooling still use them). |

## Server checks kept and where they already live

No server test was added or moved: each server rule found in the removed suites is already proven in `tests/integration/server` or `tests/unit`, with the same or stronger assertions.

| Server rule proved by a removed suite | Existing proof |
|:--|:--|
| `dummy-plugin.e2e.ts`: `GET /dummy/ping` answers `200 text/plain` `DUMMY PLUGIN OK`; disabled plugin answers `404`, enabled again answers `200` | `tests/unit/plugins/plugin-http-registry.test.ts` (exact `DUMMY PLUGIN OK` reply); `tests/integration/server/live-route-coverage.test.ts` FLOW-6 (`/dummy/ping` 404 after disable, 200 after enable); `tests/integration/server/p9v-plugin-contributions-live.test.ts` (`/dummy/ping` 200/404) |
| `creator-unlock` / `creator-unlock.real-backend`: `/creator/status`, `/creator/unlock`, `/creator/lock`, skill catalog grows without restart, key rejected and never echoed | `tests/integration/server/creator-routes-boot.test.ts`, `creator-plugin-boot.test.ts` |
| `phase2-creator-runtime`: creator request -> plan -> build -> approve -> apply registers a live route/catalogue; rollback removes it | `tests/integration/server/creator-plugin-runtime-apply.test.ts` (create/plan/build/approve/apply, runtime enable and rollback) |
| `saa-4385-rewind`: idle and running-turn rewind, archived source child, disabled plugin route 404 | `tests/integration/server/rewind-plugin.test.ts` (boot-disabled 404, idle rewind + archive, running-turn rewind) |
| `saa-4390-recovery-card`: `session-auto-resume` view, decision, SSE stream, disabled routes absent | `tests/integration/server/session-auto-resume-plugin.test.ts`, `session-auto-resume-inactive.test.ts` |
| `saa-4622-first-open-flow` setup: `POST /providers` stores the raw key, returns `hasCredential` and `${credential:...}`, never returns the key; `GET/PUT /providers/default` | `tests/integration/server/providers-plugin-boot.test.ts`, `providers-registration.test.ts`, `tests/integration/core/providers/provider-credential-*.test.ts` |
| `saa-4622` / `workspace-sidebar-journey`: workspace file routes reject `../` and absolute escapes; picker create/adopt registers the workspace as active | `tests/integration/server/files-workspace-*.test.ts`, `tests/unit/core/workspace/*` |
| `p9v-plugin-contributions.real-client` / `phase2-plugin-matrix`: `GET /plugins/ui-contributions` reflects enable/disable per plugin | `tests/integration/server/p9v-plugin-contributions-live.test.ts`, `tests/integration/server/plugins-v2-catalog.test.ts` |
| `phase2-boot`, `workflow-live-run`, `saa-4061`: `/sessions`, `/plugins`, workflow validate/save/publish/run/stream/cancel routes | `tests/integration/server/live-route-coverage.test.ts`, `session-http-routes.test.ts`, `workflow-*.test.ts` |
| `terminal`, `terminal-tabs-journey`: terminal interaction answer/cancel and PTY routes | `tests/integration/server/terminal-*.test.ts`, `pty-service-boot.test.ts` |

## `tests/parity`

`tests/parity` is untouched (`parity:ui*`, its config and `.github/workflows/parity-gates.yml` included). **It depends on the previous client:** `tests/parity/ui/playwright.parity.config.ts` boots `node tests/e2e/harness-fixture-server.mjs`, which serves `dist/client/browser` by default, and `tests/parity/ui/capture.e2e.ts` captures the pre-merge surfaces (chat, trajectory, workspace, terminal tabs, attachments, workflow state, settings, composer). The Angular application now builds `dist/client2`, so that UI gate is stale until it is repointed. `harness-fixture-server.mjs` was kept for this reason.

## Files kept under `tests/e2e`

- `harness-fixture-server.mjs` — used by `tests/parity/ui/playwright.parity.config.ts` and `workdocs/user-guide/run-guide*.mts`.
- `harness-api-mock.ts` — imported by `workdocs/user-guide/run-guide.mts` and `run-guide-recorder.mts`.
- `harness-client-static-server.mjs` — spawned by `workdocs/user-guide/run-ui-guide-live-*.mts`.
- `harness-p9v-server.mjs` — spawned by the user-guide scripts and documented in `workdocs/user-guide/README.md` / `verification.md`.
- `plugin-dirs.mjs` — imported by the kept `harness-p9v-server.mjs`.

## Docs corrected

- `workdocs/5-HowToUse.md` and `README.md`: removed the paragraph naming the removed `saa-4622-first-open-flow` gate. `README.md` is generated from the numbered `workdocs/` files with `npx markdown-include ./workdocs/readme-md.json`; running it produced 98 lines of unrelated drift because the committed `README.md` is already behind `workdocs/`, so the generator output was discarded and the same paragraph removed by hand so both files stay consistent on this point.
- `plugins/dummy/README.md`: replaced the removed `tests/e2e/harness-dummy-server.mjs` reference with the allowlist/`pluginDirs` wording.
- `src/ui/agent/UNUSED.md`: dropped the removed `tests/e2e/at-file-composer.e2e.ts` mention and the `tests/e2e` path from the general sentence.
- `PARITY.md`: kept as is — its `tests/e2e/harness-fixture-server.mjs` reference is still valid because the file is kept for `tests/parity/ui`.
- No `AGENTS.md`, lint, tsconfig, Jest, `bin/`, `package.json` or `.github` entry named `tests/e2e`.

## Stale under `workdocs/ai` (not edited, per task)

Living files:
- `workdocs/ai/project/TESTING.md` (lines 23, 33: says e2e harness servers live in `tests/e2e/*.mjs`; only the 4 kept `.mjs` files remain, and the removed suites/configs are gone).
- `workdocs/ai/analisys/ANALYSIS-18-12-2026-sessions-list-parity.md` (lines 546, 949: names `tests/e2e/workspace-sidebar-journey.e2e.ts`).
- `workdocs/ai/artifacts/TICKET-22-12-2026-57-first-run-onboarding-collects-the-first-settings.md` (line 43 lists `saa-4622-first-open-flow.e2e.ts`, its config and servers as present).
- `workdocs/ai/artifacts/TICKET-23-12-2026-02-e2e-suites-use-pages-the-client-no-longer-has.md` (lists the removed suites as present; this ticket is now resolved by this run).

Archival `.history` files also name `tests/e2e` (specs, evidence, closed artifacts); left untouched.

## Deviations and flagged decisions

- DECISION FLAGGED FOR REVIEW: removed the tests whose subject deleted files were, instead of rewriting them — `at-file-migration.test.ts` C8 (`E2E_SPECS` read four removed suites), `b6-standards.test.ts` / `b7-standards.test.ts` "e2e spec syntactically valid" cases (`walk("tests/e2e")` was empty and asserted `> 0`), and `p9m-catalogue-live.test.ts` P6 matrix inventory check (read `phase2-plugin-matrix.e2e.ts`) — vs keeping them against replacement fixtures. Reasoning: the assertions had no subject left; every remaining assertion in those files stays untouched. The other B-series scans over `tests/e2e` stay and still pass over the 5 kept helpers.
- DECISION FLAGGED FOR REVIEW: `chat-docs.test.ts` C39 replaced `expect(files.length).toBeGreaterThan(40)` with `expect(files).toContain("tests/parity/ui/capture.e2e.ts")` vs lowering the numeric floor. Reasoning: the count was a glob smoke check for dozens of e2e files; asserting the remaining parity spec is present keeps the check pointed at a real file while the transpile/no-old-tag assertions still run on every tracked `.ts`/`.mjs` in `tests/e2e` and `tests/parity`.
- DECISION FLAGGED FOR REVIEW: kept the 4 helper scripts/mocks used by the stale pre-merge `workdocs/user-guide` scripts and `tests/parity/ui` vs deleting them with the suites. Reasoning: the task says delete only what nothing else uses, and `tests/parity` must stay as is; the user-guide scripts still import them. They can leave when `tests/parity/ui` and `workdocs/user-guide` are retired or repointed.
- `README.md` regeneration skips unrelated `workdocs/` drift, as described above.

## Invalidated / leftover references

- `tests/e2e/harness-api-mock.ts` still registers a fixture entry `/workspace/src/client` (test data, not a code import); the structure rule C30 checks `.mjs` files only and passes.
- `workdocs/user-guide/*` scripts, `workdocs/user-guide/README.md` and `verification.md` still name `tests/e2e/harness-*.mjs`; the four kept files above resolve, the rest were removed. They are stale pre-merge UI tooling, not edited here.

## Changed files

Removed (99):
- 51 suites `tests/e2e/*.e2e.ts`
- 34 configs `tests/e2e/playwright.*.config.ts`
- 14 helpers: `extensions-api-mock.ts`, `harness-dummy-server.mjs`, `harness-first-open-https-fixture.mjs`, `harness-first-open-server.mjs`, `harness-message-proof-server.mjs`, `harness-mock-server.mjs`, `harness-p6-server.mjs`, `harness-real-server.mjs`, `harness-rewind-server.mjs`, `harness-routing-commands-server.mjs`, `harness-workflow-live-server.mjs`, `p9v-plugin-contributions-server.mjs`, `p9v-live-support.ts`, `reported-frontend-harness.ts`

Modified (9):
- `tests/unit/structure/chat-docs.test.ts`
- `tests/unit/frontend/harness-ui/at-file-migration.test.ts`
- `tests/unit/frontend/harness-ui/b6-standards.test.ts`
- `tests/unit/frontend/harness-ui/b7-standards.test.ts`
- `tests/integration/server/p9m-catalogue-live.test.ts`
- `README.md`
- `workdocs/5-HowToUse.md`
- `plugins/dummy/README.md`
- `src/ui/agent/UNUSED.md`

Created (outside the worktree):
- `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/tests-on-vitest/FLOWS-FOR-LATER.md`
- `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/tests-on-vitest/REPORT-T1.md`

Documented symbols: none added or changed; no source documentation comment was touched.

## Gates (at the final commit, clean tree)

1. `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="tests/unit/(structure|bin)|tests/unit/design-md"`:
```
Test Suites: 34 passed, 34 total
Tests:       348 passed, 348 total
Snapshots:   0 total
Time:        25.68 s
Ran all test suites matching tests/unit/(structure|bin)|tests/unit/design-md.
```
2. Touched unit suites (`at-file-migration`, `b6-standards`, `b7-standards`):
```
Test Suites: 3 passed, 3 total
Tests:       17 passed, 17 total
Snapshots:   0 total
Time:        0.642 s
Ran all test suites matching tests/unit/frontend/harness-ui/at-file-migration.test.ts|tests/unit/frontend/harness-ui/b6-standards.test.ts|tests/unit/frontend/harness-ui/b7-standards.test.ts.
```
3. Touched integration suite `tests/integration/server/p9m-catalogue-live.test.ts` (`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest ...`):
```
P9-M live plugin catalogue (SAA-3622)
  ✓ discovers every live plugin package and reports its manifest id (139 ms)
  ✕ renders every live catalogue contribution and nothing stale, for every plugin (1106 ms)
  ● P9-M live plugin catalogue (SAA-3622) › renders every live catalogue contribution and nothing stale, for every plugin
    @decaf-ts/harness-chat must register at least one contribution
      at Object.<anonymous> (tests/integration/server/p9m-catalogue-live.test.ts:316:15)
Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 passed, 2 total
```
The failure is in the remaining live catalogue test against `lib/esm` (built chat plugin registers zero contributions in this checkout), unrelated to the removed P6 matrix assertion; the removed assertion was the other test and this suite is not in the gate list.

4. `npx eslint . --ignore-pattern 'angular-lib/**'`:
```
EXIT=0 (0 errors, 0 warnings; JSON report: 3448 files, err 0, warn 0)
```
5. `npx tsc -p tsconfig.json --noEmit`:
```
TypeScript: No errors found
TSC_EXIT=0
```

## Tokens

- planner: not available
- implementer: not available

## Disposition of every file of `tests/e2e` (104 files)

| File | What became of it and why |
|:--|:--|
| `at-file-composer.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `board-routing-chat-commands.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `chat-command-catalogue.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `client-core-boot.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `creator-unlock.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `creator-unlock.real-backend.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `dummy-plugin.e2e.ts` | Removed — server suite; proof already exists in `tests/unit/plugins/plugin-http-registry.test.ts` (exact plain-text reply) and `tests/integration/server/live-route-coverage.test.ts` FLOW-6 (disable 404, enable 200) |
| `extensions-api-mock.ts` | Removed — API mock imported only by `extensions-surfaces.e2e.ts` |
| `extensions-surfaces.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `harness-api-mock.ts` | Kept — imported by `workdocs/user-guide/run-guide.mts` and `run-guide-recorder.mts` |
| `harness-client-static-server.mjs` | Kept — spawned by `workdocs/user-guide/run-ui-guide-live-*.mts` and named in `workdocs/user-guide/README.md` |
| `harness-dummy-server.mjs` | Removed — booted only by `dummy-plugin.e2e.ts`, its config and `harness-p6-server.mjs` |
| `harness-first-open-https-fixture.mjs` | Removed — used only by `playwright.saa-4622-first-open.config.ts` |
| `harness-first-open-server.mjs` | Removed — used only by `playwright.saa-4622-first-open.config.ts` |
| `harness-fixture-server.mjs` | Kept — `webServer` of `tests/parity/ui/playwright.parity.config.ts` and used by `workdocs/user-guide/run-guide*.mts` |
| `harness-message-proof-server.mjs` | Removed — used only by `playwright.message-roundtrip.config.ts` |
| `harness-mock-server.mjs` | Removed — used only by removed screen suites and configs |
| `harness-p6-server.mjs` | Removed — used only by `playwright.p6-creator-runtime.config.ts` |
| `harness-p9v-server.mjs` | Kept — spawned by the user-guide scripts and named in `workdocs/user-guide/README.md` / `verification.md` |
| `harness-real-server.mjs` | Removed — used only by `creator-unlock.real-backend.e2e.ts`, its config and the removed dummy server |
| `harness-rewind-server.mjs` | Removed — used only by `playwright.saa-4385-rewind.config.ts` and its suite |
| `harness-routing-commands-server.mjs` | Removed — used only by `playwright.board-routing-chat-commands.config.ts` |
| `harness-workflow-live-server.mjs` | Removed — used only by the workflow configs and `workflow-live-run.e2e.ts` |
| `m0-shell-fixes.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `message-roundtrip.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9m-plugin-states.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-live-support.ts` | Removed — helper imported only by the removed `p9v-ui-live-*.e2e.ts` suites |
| `p9v-plugin-contributions-server.mjs` | Removed — used only by `playwright.p9v-plugin-contributions.config.ts` |
| `p9v-plugin-contributions.real-client.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-chat-advanced.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-chat.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-extensions.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-inbox-audit.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-p9a-redesign.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-projects-board-graph.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-residual.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-settings.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-shell.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-studio.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `p9v-ui-live-workspaces.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-boot.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-creator-runtime.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-p6-screens.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-p6-user-tasks.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-plugin-matrix.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-r1-r3-controls.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-screens-set1.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `phase2-screens-set2.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `playwright.board-routing-chat-commands.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.dummy-plugin.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.extensions-surfaces.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.i18n.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.message-roundtrip.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p6-boot.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p6-creator-runtime.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p6-plugin-matrix.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p6-screens.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p6-user-tasks.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p9m-plugin-states.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p9v-plugin-contributions.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.p9v-ui-live.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.phase2-r1-r3.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.phase2-screens-set1.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.phase2-screens-set2.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.plugin-readme-catalogue.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.real-backend.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4061-workflow-canvas.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4084-workflow-a11y.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4148-plugin-detail-verify.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4149-dark-sweep.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4149-plugin-detail-depth.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4362-session-activities.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4385-rewind.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4390-recovery-card.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.saa-4622-first-open.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.session-panel.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.settings-plugins.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.studio-hierarchy.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.terminal-tabs.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.workflow-live-run.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.workspace-bindings.config.ts` | Removed — Playwright config that served only removed screen suites |
| `playwright.workspace-sidebar.config.ts` | Removed — Playwright config that served only removed screen suites |
| `plugin-config-cards.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `plugin-demo-contributions.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `plugin-dirs.mjs` | Kept — imported by the kept `harness-p9v-server.mjs` |
| `plugin-readme-catalogue.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `reported-frontend-harness.ts` | Removed — no importer left in `src`, `plugins`, `tests`, `bin`, `package.json`, `.github` or docs |
| `saa-4061-workflow-canvas.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4084-workflow-a11y.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4148-plugin-detail-verify.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4149-plugin-detail-depth.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4385-rewind.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4390-recovery-card.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `saa-4622-first-open-flow.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `session-activities.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `session-panel-journey.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `settings-plugins-ui.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `studio-hierarchy-builder.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `terminal-tabs-journey.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `terminal.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `ui-i18n-screenshots.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `workflow-live-run.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `workspace-bindings.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |
| `workspace-sidebar-journey.e2e.ts` | Removed — screen suite driving the browser and the previous client (`dist/client/browser`, old routes) |

STATUS: DONE
