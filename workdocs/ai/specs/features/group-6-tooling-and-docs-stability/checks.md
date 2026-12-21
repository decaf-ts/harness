# Group 6 - Frontend test/runner stability, lint, docs map and token inventory checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/structure/frontend-tooling-config.test.ts tests/unit/structure/agents-module-map.test.ts --verbose`
Run tokens: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts --verbose`
Run fe-top: `cd src/frontend && npx ng test --watch=false --include='**/root-shell/top/top.component.spec.ts'`
Run fe-shell: `cd src/frontend && npx ng test --watch=false --include='**/root-shell/root-shell.component.spec.ts'`
Plan: `workdocs/ai/specs/features/group-6-tooling-and-docs-stability/plan.md`

This group runs LAST, after the feature groups. Re-read `src/ui/harness/styles/tokens.css` before
updating the inventory (the expected count at base `cf7d325` is 550 `:root` names; no earlier
group is expected to add a token, but the live count wins if it changed). `Run fe-top`/`Run fe-shell`
run the Angular unit-test builder; `Run unit`/`Run tokens` are Jest. `npm run lint` and the
frontend development build are lone command proofs judged by exit code.

10 checks in 4 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Frontend unit-test target and chart resolution

**C1** - `ng test --include='**/root-shell/top/top.component.spec.ts'` builds with an `@angular/build:application` target and passes with no NG0203 error (AC 1)
Proof: run fe-top | passed

**C2** - `ng test --include='**/root-shell/root-shell.component.spec.ts'` resolves `echarts`, `apexcharts` and `@cortex-js/compute-engine` to declared root dependencies and passes (AC 2)
Proof: run fe-shell | passed

**C3** - `cd src/frontend && npx ng build --configuration development` exits 0 resolving the three chart packages from declared dependencies with no manual symlink or stub outside the repo (AC 3)
Proof: `bash -c 'd=$(mktemp -d) && (cd src/frontend && npx ng build --configuration development --output-path "$d"); rc=$?; rm -rf "$d"; exit $rc'`

**C4** - `angular.json` configures the unit-test target with an `@angular/build:application` build target, and `vitest.config.ts` aliases or resolves the three chart packages to the root `node_modules` (AC 4)
Proof: run unit | ✓ C4 angular test target uses an @angular/build application build target and vitest resolves chart packages

### S2 - Lint loads and reports real errors

**C5** - `npm run lint` loads `src/frontend/eslint.config.mjs` without `ERR_MODULE_NOT_FOUND` and exits 0 on the current tree (AC 5)
Proof: `npm run lint`

**C6** - `src/frontend/eslint.config.mjs` imports no `angular-eslint` and keeps TypeScript rules; a frontend file with a restricted import makes `npm run lint` exit non-zero with the rule error (AC 6)
Proof: run unit | ✓ C6 frontend eslint config imports no angular-eslint and keeps the typescript rules
Proof: `bash -c 'f=src/frontend/src/__lint_probe.ts; printf "%s\n" "import x from \"@decaf-ts/integrations/graph\"; void x;" > "$f"; npm run lint > /tmp/lint-probe.$$ 2>&1; rc=$?; rm -f "$f"; rm -f /tmp/lint-probe.$$; test "$rc" -ne 0'`

### S3 - Module map and provider documentation

**C7** - `AGENTS.md` module map includes a `src/ui/` entry naming `harness/`, `gen-ui/`, `slots/`, `agent/`, `files/` and lists every directory under `plugins/` (27 at this checkout) (AC 7)
Proof: run unit | ✓ C7 AGENTS module map lists src/ui and every plugins directory

**C8** - `AGENTS.md`, `README.md` and `.env.template` describe the same LLM provider set naming `DeepSeekLlmService`, `OpenAiCompatibleLlmService`, `OpenAiLlmService` and `MockLlmService` (or documenting `OpenAiLlmService` as code-only), and the env provider/model comments match deepseek/custom behavior (AC 8)
Proof: run unit | ✓ C8 provider docs agree on the four LLM service classes

### S4 - Live token inventory and tokens-css suite

**C9** - The token inventory exists at `src/ui/harness/styles/TOKEN-MAP.md`, `tokens-css.test.ts` reads that live path, `src/ui/harness/styles/README.md` references it, and C2 expects the four `@import` lines in order including `menu.css` (AC 9, AC 10)
Proof: run unit | ✓ C9 token tests read the live TOKEN-MAP.md and styles README links it
Proof: run tokens | ✓ has the for-angular sheets first, then tokens.css and menu.css, as the first non-comment statements

**C10** - `tokens-css` matches the current 550 `--dcf-harness-*` names and Table B includes `--dcf-harness-color-text-danger` and `--dcf-harness-shadow-chat-composer` (AC 10)
Proof: run tokens | ✓ renames tokens.css to 550 distinct --dcf-harness-* names with no legacy declarations
Proof: run tokens | ✓ declares only names referenced by variables.css or listed in Table B, and resolves all references
Proof: run tokens | ✓ matches the Table A + Table B union, light values on :root, no bare --dcf-* or --dcfh-*

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| frontend spec cases (2) | root-shell/top C1 · root-shell C2 | - |
| chart packages (3) | `echarts` C2, C3, C4 · `apexcharts` C2, C3, C4 · `@cortex-js/compute-engine` C2, C3, C4 | - |
| lint outcomes (3) | clean tree C5 · no angular-eslint import C6 · probe violation C6 | - |
| module map coverage (2) | `src/ui` entry C7 · all plugins directories C7 | - |
| provider documents (4) | `AGENTS.md` C8 · `README.md` C8 · `.env.template` C8 · four service classes C8 | - |
| token invariants (4) | live TOKEN-MAP path C9 · four imports C9 · 550 names C10 · two Table B additions C10 | - |
| config files (3) | `angular.json` C4 · `vitest.config.ts` C4 · `eslint.config.mjs` C6 | - |

## Swept

- validation: C4, C6, C8, C10
- failure modes: C1, C2, C3, C5, C6
- idempotency: existing - config/doc edits and test commands are idempotent
- authorization: n/a - no user-facing authorization change
- concurrency: n/a - no shared mutable state or ordering change
- data lifecycle: n/a - no persisted data change
- dependency failure: C2, C3
- state transitions: n/a - no state machine change
- observability: C5, C6, C10

## Handoff

- **Settled mid-build:** all 10 checks implemented and proven at head: C1/C2 pass with the current-tree include paths (`**/shell/top/top.component.spec.ts`, `**/shell/root-shell.component.spec.ts`) after the earlier shell folder rename; the literal `**/root-shell/...` include patterns find no tests. C4/C6/C9 in `tests/unit/structure/frontend-tooling-config.test.ts`; C7/C8 in `tests/unit/structure/agents-module-map.test.ts`; C10/Run tokens 39/39 pass against the live `src/ui/harness/styles/TOKEN-MAP.md` (550 names, Table B 433 rows). `npm run lint` exits 0 (one warning).
- **Dispatched:** none
- **Boundary:** none; all edits stay within the group-6 files plus test-only `root-shell.component.spec.ts`, `src/frontend/tsconfig.json` (`@angular/*` alias removal), and mechanical lint cleanup of pre-existing findings exposed once ESLint loads
- **Abandoned:** none
- **Walked:** deviations recorded in `REPORT.md` (stale check include paths after folder rename, `eslint-plugin-unused-imports` also absent, stale root-shell spec repaired, C12 narrowed to tailwind/theme, live TOKEN-MAP `--dcf-window-zoom` correction)
