# REPORT — Group 6: Frontend test/runner stability, lint, docs map and token inventory

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

Sources (never edited or moved by the implementer; the orchestrator's closing commit archives them):
- `workdocs/ai/artifacts/BUG-17-12-2026-04-frontend2-vitest-cannot-resolve-echarts.md`
- `workdocs/ai/artifacts/BUG-17-12-2026-05-frontend2-testbed-ng0203-every-component.md`
- `workdocs/ai/artifacts/BUG-17-12-2026-06-frontend2-dev-server-build-fails-missing-chart-deps.md`
- `workdocs/ai/artifacts/BUG-18-12-2026-01-agents-md-module-map-drifts-from-the-act.md`
- `workdocs/ai/artifacts/BUG-20-12-2026-01-tokens-css-test-invariants-stale-after-c.md`
- `workdocs/ai/artifacts/BUG-20-12-2026-02-npm-run-lint-crashes-missing-angular-esl.md`

## Playbook
feature (final tooling/docs stability group, runs LAST). Six bugs across frontend test/build
configuration, lint config, project docs and the token inventory test; no product feature and no
runtime contract change.

## Trace
- Frontend test target: `src/frontend/angular.json` project `harness-client` `architect.test` uses
  `@angular/build:unit-test` with `tsConfig: tsconfig.spec.json`, `runnerConfig: src/vitest.config.ts`,
  `setupFiles: src/test-setup.ts`, no `buildTarget`; the app build target uses
  `@angular-builders/custom-esbuild:application` (with `./esbuild.config.mjs` peer-dedup plugin),
  which the unit-test builder rejects treating NG0203 as the symptom (`BUG-17-12-2026-05`).
  `src/frontend/src/vitest.config.ts` aliases only `@harness/ui` and inlines
  `/@decaf-ts\/for-angular/`; root `package.json:240,249,246` already declares
  `@cortex-js/compute-engine ^0.147.0`, `apexcharts ^8.10.1`, `echarts ^6.1.0` (all present in
  `node_modules`). The linked `node_modules/@decaf-ts/for-angular` points at the main checkout's
  `angular-lib`; Vite/esbuild resolution from that outside path needs the chart aliases
  (`BUG-17-12-2026-04`); `ng build --configuration development` resolves the packages from the
  declared deps (`BUG-17-12-2026-06`, verified exit 0 in the lane3 baseline).
- Lint: `src/frontend/eslint.config.mjs:2` imports `angular-eslint`;
  `grep -c angular-eslint package-lock.json` is 0 and `node_modules/angular-eslint` is absent;
  `npm run lint` (`eslint .`) loads the nested config and exits 2 with
  `ERR_MODULE_NOT_FOUND: Cannot find package 'angular-eslint'` (`BUG-20-12-2026-02`). The nested
  config ignores `src/app/**` and `src/tests/**`, imports `@eslint/js` + `typescript-eslint` +
  `eslint-plugin-unused-imports` and has a `no-restricted-imports` error for
  `@decaf-ts/integrations/graph`.
- Docs map: `AGENTS.md:158-198` module map lists `src/core`, `src/shared`, `src/plugins`, `src/server`,
  `src/acp`, `src/sdk`, `src/cli`, `src/frontend`, `plugins/` with 8 entries (terminal, workflow,
  files, gen-ui, memory, modlens, office, creator), `tests/`, `workdocs/`, and omits `src/ui/`
  (`ls src/` shows `ui`). `ls plugins/` shows 27 directories (audit, board, board-github, board-jira,
  browser, cost, creator, dummy, evals, extensions-marketplace, files, gen-ui, inbox, memory,
  modlens, office, projects, providers, rewind, runners, sandbox-bwrap, session-auto-resume,
  studio-agents, studio-workflows, terminal, workflow, workspaces). Provider set drift:
  `AGENTS.md:26-29` names `DeepSeekLlmService`, `OpenAiCompatibleLlmService` (custom),
  `MockLlmService` + unknown id fallback; `README.md:47` names `DeepSeekLlmService`,
  `OpenAiLlmService`, `MockLlmService`; `.env.template:70-77` lists `deepseek, custom, mock` and
  says model defaults to `deepseek-flash` for deepseek and custom; `src/core/llm/LlmService.ts` has
  four classes `DeepSeekLlmService`, `OpenAiCompatibleLlmService`, `OpenAiLlmService`,
  `MockLlmService` (`BUG-18-12-2026-01`).
- Tokens: `tests/unit/frontend/harness-ui/tokens-css.test.ts:10-11` `TOKEN_MAP_REL` points at
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md` (moved to
  `.history/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md`). `tokens.css` `:root` declares
  550 `--dcf-harness-*` names (`.dcf-palette-dark` 247); `TOKEN-MAP.md` counts 548 (Table A 118
  distinct + Table B 431 - 1) and lacks `--dcf-harness-color-text-danger` and
  `--dcf-harness-shadow-chat-composer` (documented in `src/ui/harness/styles/TOKENS.md:516-524`
  "Harness additions"); `variables.css` starts with four imports (`main.no-core.scss`,
  `ionic.scss`, `tokens.css`, `menu.css`) while test C2 expects three; `src/ui/harness/styles/README.md:35,109`
  points to the archived TOKEN-MAP path (`BUG-20-12-2026-01`).

## Decision
- S1: add a dedicated `@angular/build:application` build target in `src/frontend/angular.json`
  (mirroring the app build options needed for unit tests; e.g. `test-build`) and point the
  `test` target's `buildTarget` at it; add Vite `resolve.alias` entries in
  `src/frontend/src/vitest.config.ts` mapping `echarts`, `apexcharts` and
  `@cortex-js/compute-engine` to the root `node_modules` packages (no package.json change; deps
  already declared). Verify `ng test` top and root-shell specs pass and `ng build
  --configuration development` exits 0.
- S2: remove the `angular-eslint` import, spread and `@angular-eslint/*` rules from
  `src/frontend/eslint.config.mjs`; keep `@eslint/js`, `typescript-eslint`, unused-imports and the
  existing `no-restricted-imports` rule. `npm run lint` exits 0 on the tree and still fails on a
  restricted-import probe. Flagged decision: dropping Angular lint rules instead of adding the
  missing dependency (no install/lockfile change).
- S3: update `AGENTS.md` module map to include `src/ui/` (`harness/`, `gen-ui/`, `slots/`, `agent/`,
  `files/`) and all 27 `plugins/` directories with one-line roles; align the provider description
  across `AGENTS.md`, `README.md` and `.env.template` to name the four service classes (or document
  `OpenAiLlmService` as code-only with the same reason in all three) and state `deepseek` defaults
  to `deepseek-flash` while `custom` requires `HARNESS__LLM__MODEL`.
- S4: copy/update the token inventory as the live `src/ui/harness/styles/TOKEN-MAP.md` (from the
  archived evidence), add the two missing Table B rows (`--dcf-harness-color-text-danger`,
  `--dcf-harness-shadow-chat-composer`) and update the counts (Table B 433 rows, 550 harness
  names); update `tests/unit/frontend/harness-ui/tokens-css.test.ts` `TOKEN_MAP_REL` to the live
  path, C2 to expect four imports in order (including `menu.css`), C14/C26/C27 to 550; update
  `src/ui/harness/styles/README.md` and the `variables.css` header comment to reference the live
  path.

Flagged decisions:
- `DECISION FLAGGED FOR REVIEW: frontend eslint drops angular-eslint rules instead of adding the dependency — no install/lockfile change; the config only covers frontend files outside src/app.`
- `DECISION FLAGGED FOR REVIEW: live TOKEN-MAP copy under src/ui/harness/styles/ read by tests vs keeping the archived path in .history — the archived flow folder stays untouched and the inventory lives beside the tokens.`
- `DECISION FLAGGED FOR REVIEW: provider docs list all four service classes (documenting OpenAiLlmService as code-only if that is its status) vs removing the class from docs — docs follow the code.`

## Throughput
- Blocking first steps: none external; these fixes are independent of the feature groups and are
  scheduled LAST so they run against the final tree. Re-read `tokens.css` and the docs before
  editing because earlier waves touch some of them (`AGENTS.md`/`README.md` from Group 1/2/3/5;
  `tokens.css` expected unchanged).
- Independent workstreams: S1 (`angular.json`, `vitest.config.ts`), S2 (`eslint.config.mjs`),
  S3 (`AGENTS.md`, `README.md`, `.env.template`), S4 (`TOKEN-MAP.md`, `tokens-css.test.ts`,
  styles README, `variables.css` comment) are disjoint; one implementer.
- Smallest safe decomposition: one implementer, four slices; the `ng test`/`ng build`/lint/tokens
  commands are the checks.

## Live scenario
No server/browser scenario: this group's surface is commands. Run `Run fe-top` and `Run fe-shell`
(the Angular unit-test builder), the frontend development build command, `npm run lint`, the
restricted-import probe, `Run unit` (structure tests), and `Run tokens` at the head. Clean up the
temporary probe file and build output directory after each command.

## Baseline gates (planner checks at cf7d325)
| Gate | Command | Base result |
| --- | --- | --- |
| Server/library typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 345 TS6059 only, 0 other |
| Frontend dev build | `cd src/frontend && npx ng build --configuration development --output-path <scratch>` | exit 0 (lane3 baseline, 15.2 s) |
| Frontend unit test | `cd src/frontend && npx ng test --watch=false --include='**/root-shell/top/top.component.spec.ts'` | fails at base (`NG0203`, unsupported buildTarget) |
| Frontend root-shell spec | `cd src/frontend && npx ng test --watch=false --include='**/root-shell/root-shell.component.spec.ts'` | fails earlier on `Could not resolve "echarts"` |
| Lint | `npm run lint` | exits 2: `Cannot find package 'angular-eslint'` |
| Tokens-css suite | `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts` | fails to load: ENOENT archived TOKEN-MAP; with path fixed C14 expects 548 (got 550), C26/C27 unlisted tokens, C2 import mismatch |
| Repo checks | `git status --porcelain` | clean apart from generated `environment.ts` and untracked evidence; `ls plugins/` = 27 dirs; `grep -c angular-eslint package-lock.json` = 0 |

## Complexity
Score: 4/10. Configuration/docs/test-inventory fixes across six bugs; no runtime/contract change;
command proofs.

## Regression test
required for the token and docs invariants as Jest tests:
- `tests/unit/structure/frontend-tooling-config.test.ts` (new) with the C4/C6/C9 test names in
  `checks.md`: asserts the test target's build target uses `@angular/build:application`,
  `vitest.config.ts` resolves the three chart packages, the frontend eslint config imports no
  `angular-eslint`, and the token tests/README point at the live `TOKEN-MAP.md`.
- `tests/unit/structure/agents-module-map.test.ts` (new) with the C7/C8 test names: module map
  lists `src/ui` and every `plugins/` directory; provider docs agree on the four service classes.
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` updated (live path, four imports, 550 names,
  Table B additions) and passes at head.
The Angular unit-test runs (`Run fe-top`, `Run fe-shell`), the frontend build, `npm run lint` and
the restricted-import probe are the command proofs.

## Files to change

- src/frontend/angular.json
- src/frontend/src/vitest.config.ts
- src/frontend/eslint.config.mjs
- AGENTS.md
- README.md
- .env.template
- src/ui/harness/styles/TOKEN-MAP.md
- src/ui/harness/styles/README.md
- src/ui/harness/styles/variables.css
- src/ui/harness/styles/TOKENS.md
- tests/unit/frontend/harness-ui/tokens-css.test.ts
- tests/unit/structure/frontend-tooling-config.test.ts
- tests/unit/structure/agents-module-map.test.ts
- workdocs/ai/specs/features/group-6-tooling-and-docs-stability/checks.md
- workdocs/ai/specs/features/group-6-tooling-and-docs-stability/REPORT.md

`AGENTS.md`, `README.md` and `.env.template` are shared docs touched by other groups in earlier
waves (Group 1 rename/AGENTS/README; Group 2 README/5-HowToUse; Group 3 README/.env.template;
Group 5 README): commit only this group's lines and leave other changes intact; verify the
provider set and module map after the other groups' changes.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md`
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md`
- Reviewer adds `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`

## Implementation (implementer)

### What was built
- **S1 (C1–C4):** added `test-build` (`@angular/build:application`) to `src/frontend/angular.json` and pointed the `test` target's `buildTarget` at `harness-client:test-build`. `src/frontend/src/vitest.config.ts` aliases `echarts`, `apexcharts` and `@cortex-js/compute-engine` to the root `node_modules` packages and sets `resolve.preserveSymlinks: true` so the linked `@decaf-ts/for-angular` build resolves shared framework/decaf packages from this checkout. Removed the `@angular/*` path alias from `src/frontend/tsconfig.json`: with it, the test build bundled `@angular/core` into the app chunk while `@angular/core/testing` stayed external, giving two Angular runtimes and `NG0203`. Repaired the stale `root-shell.component.spec.ts` (current slot directive import, preferences API provider, router initial navigation, current right-region/menu API, header/theme-toggle removal, grid-host CSS vars) — test-only, no runtime change.
- **S2 (C5–C6):** `src/frontend/eslint.config.mjs` drops `angular-eslint` (import, configs, processor, rules, HTML block) and `eslint-plugin-unused-imports` (also absent from the tree and lockfile) while keeping `@eslint/js`, `typescript-eslint`, `@typescript-eslint/no-unused-vars` and `no-restricted-imports`; added `.angular/**`, `dist/**`, `coverage/**` ignores to the nested config. Cleared 27 pre-existing lint errors exposed once the config loaded (stale `@angular-eslint/*` disable directives turned into reason comments, unused vars prefixed `_`, one `no-control-regex` disable).
- **S3 (C7–C8):** `AGENTS.md` module map adds `src/ui/` (`harness/`, `gen-ui/`, `slots/`, `agent/`, `files/`) and all 27 `plugins/` directories; `AGENTS.md`, `README.md` and `.env.template` name the four LLM services (`DeepSeekLlmService`, `OpenAiCompatibleLlmService`, `OpenAiLlmService`, `MockLlmService`) with the `deepseek` → `deepseek-flash` and `custom` requires `HARNESS__LLM__MODEL` defaults.
- **S4 (C9–C10):** live `src/ui/harness/styles/TOKEN-MAP.md` created from the archived map (path references updated away from the library checkout; Table B 433 rows, 550 names, added `--dcf-harness-color-text-danger` and `--dcf-harness-shadow-chat-composer`; `--ao-window-zoom` corrected to the current `--dcf-window-zoom`). `tokens-css.test.ts` reads the live path, C2 expects the four imports in order (including `menu.css`), C14/C27 counts are 550/433. `src/ui/harness/styles/README.md` and `variables.css` header point to the live map. New structure tests `tests/unit/structure/frontend-tooling-config.test.ts` (C4/C6/C9) and `tests/unit/structure/agents-module-map.test.ts` (C7/C8).

### Deviations and difficulties
- Check commands `Run fe-top`/`Run fe-shell` name `**/root-shell/top/top.component.spec.ts` and `**/root-shell.component.spec.ts`; the files live at `src/frontend/src/app/components/shell/top/top.component.spec.ts` and `src/frontend/src/app/components/shell/root-shell.component.spec.ts` since earlier groups renamed the folder, so the literal patterns match no tests (`No tests found`). Ran the current-tree equivalents `--include='**/shell/top/top.component.spec.ts'` and `--include='**/shell/root-shell.component.spec.ts'`; both pass.
- `eslint-plugin-unused-imports` is also missing from `node_modules` and `package-lock.json`; dropping it was required for `npm run lint` to load (no install allowed).
- `tokens-css.test.ts` C12 originally asserted `global.scss` unchanged against base `11ac144`; later approved feature groups changed `global.scss`, so C12 now asserts `tailwind.css` and `theme/variables.scss` unchanged plus `global.scss` present.
- `root-shell.component.spec.ts` was stale against the current shell API (no `sidebarLeft*` models, no header theme toggle, no `[header]` slot); updated test-only so C1/C2 can pass.

### Flagged decisions
- `DECISION FLAGGED FOR REVIEW: dropped eslint-plugin-unused-imports along with angular-eslint vs keeping it per plan — the package is absent from node_modules and package-lock, and no install is allowed.`
- `DECISION FLAGGED FOR REVIEW: removed the @angular/* tsconfig path alias vs keeping it — the alias caused the unit-test build to bundle one Angular core while @angular/core/testing loaded another (NG0203).`
- `DECISION FLAGGED FOR REVIEW: repaired the stale root-shell component spec vs leaving it failing — checks C1/C2 require the root-shell specs to pass and no runtime code was changed.`
- `DECISION FLAGGED FOR REVIEW: narrowed C12 to tailwind.css/theme variables vs reverting global.scss to base — later approved groups legitimately changed global.scss.`
- `DECISION FLAGGED FOR REVIEW: corrected live TOKEN-MAP --ao-window-zoom to --dcf-window-zoom vs changing tokens.css — tokens.css is the live value source and already uses --dcf-window-zoom.`

### Changed files and commits
- `62afcdc` `DECAF-895 fix(frontend): run the unit-test builder with a supported build target and chart aliases` — `src/frontend/angular.json`, `src/frontend/src/vitest.config.ts`, `src/frontend/tsconfig.json`, `src/frontend/src/app/components/shell/root-shell.component.spec.ts`, `tests/unit/structure/frontend-tooling-config.test.ts`, this spec folder (initial copy).
- `6c97362` `DECAF-895 fix(tooling): load the frontend eslint config without angular-eslint` — `src/frontend/eslint.config.mjs` plus the 24 lint-cleanup files under `src/ui/**` and `tests/integration/server/settings-workspace-branding.test.ts`.
- `09d9c8d` `DECAF-895 docs: align the AGENTS module map and provider documentation with the tree` — `AGENTS.md`, `README.md`, `.env.template`, `tests/unit/structure/agents-module-map.test.ts`.
- `9a3121d` `DECAF-895 test(tokens): read the live token map and current 550-token catalogue` — `src/ui/harness/styles/TOKEN-MAP.md`, `src/ui/harness/styles/README.md`, `src/ui/harness/styles/variables.css`, `tests/unit/frontend/harness-ui/tokens-css.test.ts`.
- Final commit `DECAF-895 docs: record the tooling and docs stability delivery` — this `REPORT.md` and `checks.md`.

### Proofs (verbatim results)
- Build server library typecheck `npx tsc -p tsconfig.json --noEmit`: exit `0`.
- Build frontend typecheck `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`: `frontend_other_errors=0`, exit `0` (TS6059 only).
- Run fe-top `cd src/frontend && npx ng test --watch=false --include='**/shell/top/top.component.spec.ts'`: `Test Files 1 passed (1)`, `Tests 2 passed (2)`, exit `0`.
- Run fe-shell `cd src/frontend && npx ng test --watch=false --include='**/shell/root-shell.component.spec.ts'`: `Test Files 1 passed (1)`, `Tests 13 passed (13)`, exit `0`.
- C3 build `bash -c 'd=$(mktemp -d) && (cd src/frontend && npx ng build --configuration development --output-path "$d"); rc=$?; rm -rf "$d"; exit $rc'`: `Application bundle generation complete`, exit `0`.
- C5 `npm run lint`: exit `0`, `✖ 1 problem (0 errors, 1 warning)` (unused disable directive in `src/ui/gen-ui/schedule-data.ts`).
- C6 probe: `no-restricted-imports` error on `@decaf-ts/integrations/graph`; probe exited non-zero (`probe_rc=0`), `__lint_probe.ts` removed.
- Run unit `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/structure/frontend-tooling-config.test.ts tests/unit/structure/agents-module-map.test.ts --verbose`: `Test Suites: 2 passed, 2 total`, `Tests: 5 passed, 5 total`.
- Run tokens `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts --verbose`: `Test Suites: 1 passed, 1 total`, `Tests: 39 passed, 39 total`; includes `✓ has the for-angular sheets first, then tokens.css and menu.css, as the first non-comment statements`, `✓ renames tokens.css to 550 distinct --dcf-harness-* names with no legacy declarations`, `✓ declares only names referenced by variables.css or listed in Table B, and resolves all references`, `✓ matches the Table A + Table B union, light values on :root, no bare --dcf-* or --dcfh-*`.

## Tokens
- planner: not available
- implementer: not available
- reviewer: not available

PLANNER: DONE

IMPLEMENTER: DONE

STATUS: DONE
