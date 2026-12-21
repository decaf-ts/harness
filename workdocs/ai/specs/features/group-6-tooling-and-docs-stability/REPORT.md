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

## Tokens
- planner: not available

PLANNER: DONE
