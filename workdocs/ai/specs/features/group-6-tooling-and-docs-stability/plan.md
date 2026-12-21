# Group 6 - Frontend test/runner stability, lint, docs map and token inventory

**Approved**: 2026-12-21 - user: "usa spec lean" and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

Six tooling/documentation defects block or mislead verification (this group runs LAST, after the
feature groups):

- Frontend unit tests cannot start: `src/frontend/angular.json` `test` uses
  `@angular/build:unit-test` whose inherited `buildTarget` is
  `@angular-builders/custom-esbuild:application` (not supported by the unit-test builder) and the
  spec run fails with `NG0203: The EnvironmentInjector token injection failed` on every
  `TestBed.createComponent`; the root-shell spec fails earlier on `Could not resolve "echarts"`
  imported by `@decaf-ts/for-angular` because `src/frontend/src/vitest.config.ts` has no
  resolution for the chart packages even though `echarts`, `apexcharts` and
  `@cortex-js/compute-engine` are declared in root `package.json:240,246,249` (`BUG-17-12-2026-04`,
  `BUG-17-12-2026-05`). The development build resolves `@decaf-ts/for-angular/harness-ui` chart
  imports only if the packages are present; the earlier manual symlink workaround must not be
  needed (`BUG-17-12-2026-06`).
- `npm run lint` (`eslint .`) exits 2 before linting any file:
  `src/frontend/eslint.config.mjs:2` imports `angular-eslint`, which is in neither the root nor the
  frontend dependency tree (`grep angular-eslint package-lock.json` is 0) (`BUG-20-12-2026-02`).
- `AGENTS.md`'s module map omits `src/ui/` and lists 8 plugin packages while `ls plugins/` shows 27
  directories; LLM provider descriptions disagree across `AGENTS.md` (deepseek/custom/mock),
  `README.md:47` (`DeepSeekLlmService`, `OpenAiLlmService`, `MockLlmService`) and `.env.template:76`
  while `src/core/llm/LlmService.ts` has four classes (`DeepSeekLlmService`, `OpenAiCompatibleLlmService`,
  `OpenAiLlmService`, `MockLlmService`) (`BUG-18-12-2026-01`).
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` fails to load: `TOKEN_MAP_REL` points at the
  archived `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md` (moved
  to `.history`); with the path fixed it expects 548 tokens and imports, while `tokens.css` declares
  550 `:root` `--dcf-harness-*` names, `variables.css` has four `@import` lines (tokens.css and
  menu.css) and Table B lacks `--dcf-harness-color-text-danger` and
  `--dcf-harness-shadow-chat-composer` (`BUG-20-12-2026-01`).

Who pays: every implementer and reviewer after this round cannot run frontend specs, lint, or the
token guard, and new agents read a stale module map and provider description.

When this ships, `ng test` runs the root-shell specs green, `ng build --configuration development`
exits 0 without manual symlinks, `npm run lint` exits 0 and still reports real rule violations,
`AGENTS.md`/`README.md`/`.env.template` describe the current tree and provider set, and the
tokens-css suite passes against a live `TOKEN-MAP.md` and the current 550-token catalogue.

## Shape

This reuses the existing Angular build/test configuration, the existing `eslint.config.mjs`,
`AGENTS.md`/`README.md`/`.env.template`, and the existing `tokens-css.test.ts`/`TOKEN-MAP.md`
inventory; it adds no new dependency (drops the missing `angular-eslint` import instead of
installing one) and no new runtime module.

1. frontend test/build -> `angular.json` (exists) - point the `test` target at an
   `@angular/build:application` build target; `vitest.config.ts` (exists) - alias the chart packages
   to the declared root dependencies so `ng test` and Vite resolve them; `ng build` resolves the
   same packages from declared dependencies with no symlink workaround
2. lint -> `eslint.config.mjs` (exists) - remove the `angular-eslint` import/configs and keep the
   TypeScript rules so `npm run lint` loads and reports real errors; root `eslint.config.js` (exists)
   boundary rules stay intact
3. docs -> `AGENTS.md` (exists) module map lists `src/ui/` and every `plugins/` directory, and
   `AGENTS.md`, `README.md` (exists) and `.env.template` (exists) name the same provider set and
   model defaults
4. token guard -> `tokens-css.test.ts` (exists) reads the live `src/ui/harness/styles/TOKEN-MAP.md`
   (new live copy), `src/ui/harness/styles/README.md` (exists) points to it, and Table B/counts
   match the current `tokens.css` (550 names, four imports)
5. out: `ng test`/`ng build`/`npm run lint`/`tokens-css` run green; docs match the tree

```mermaid
flowchart LR
    A["angular.json (exists)"] --> B["vitest.config.ts (exists)"]
    B --> C["ng test and ng build (exists)"]
    D["eslint.config.mjs (exists)"] --> E["npm run lint works"]
    F["AGENTS.md (exists)"] --> G["README.md (exists)"]
    G --> H[".env.template (exists)"]
    I["tokens-css.test.ts (exists)"] --> J["TOKEN-MAP.md (exists)"]
    J --> K["src/ui/harness/styles/README.md (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the frontend unit-test runner uses a supported build target and chart package aliases; the frontend eslint config drops the missing Angular plugin; the token map becomes a live file under `src/ui/harness/styles/` |
| stored data | none - no persisted entity or schema change |
| readers | frontend specs (`root-shell` and others), `npm run lint`, `tokens-css.test.ts`, humans/agents reading `AGENTS.md`/`README.md`/`.env.template` and `src/ui/harness/styles/README.md` |

Data: none - no persisted entity, schema, event or HTTP contract change.

## Surface

None - no HTTP route is added or changes signature.

## Landing

None - no persisted schema, consumed external contract, new dependency or new architecture pattern; the changes adjust existing project configuration, docs and the existing test inventory (the missing lint dependency is dropped rather than added).

- Nothing else in this change is hard to reverse

## Criteria

### S1: Frontend unit-test target and chart resolution (BUG-17-12-2026-04/05/06)

**Acceptance Criteria**

1. WHEN a developer runs `cd src/frontend && npx ng test --watch=false --include='**/root-shell/top/top.component.spec.ts'` THEN Angular SHALL build the unit test with an `@angular/build:application` build target and every test SHALL pass with no NG0203 error.
2. WHEN the same unit-test target runs `root-shell/root-shell.component.spec.ts` (importing `@decaf-ts/for-angular` chart dependencies) THEN `echarts`, `apexcharts` and `@cortex-js/compute-engine` SHALL resolve to the declared root dependencies and the spec SHALL pass.
3. WHEN `cd src/frontend && npx ng build --configuration development` runs THEN it SHALL exit 0 with the three chart packages resolved from declared dependencies and no manual symlink or stub outside the repository.
4. WHEN the frontend test configuration is inspected THEN `src/frontend/angular.json` SHALL configure the unit-test target with an `@angular/build:application` build target and `src/frontend/src/vitest.config.ts` SHALL alias or resolve the three chart packages to the root `node_modules`.

### S2: Lint loads and reports real errors (BUG-20-12-2026-02)

**Acceptance Criteria**

5. WHEN `npm run lint` runs at the repository root THEN ESLint SHALL load `src/frontend/eslint.config.mjs` without `ERR_MODULE_NOT_FOUND` and exit 0 on the current tree.
6. `src/frontend/eslint.config.mjs` SHALL not import `angular-eslint`; WHEN a frontend source file contains a rule violation (an import restricted by that config) THEN `npm run lint` SHALL exit non-zero and report the error.

### S3: Module map and provider documentation match the tree (BUG-18-12-2026-01)

**Acceptance Criteria**

7. The `AGENTS.md` module map SHALL include a `src/ui/` entry naming the harness-owned UI component areas (`harness/`, `gen-ui/`, `slots/`, `agent/`, `files/`) and SHALL list every directory present under `plugins/` (27 at this checkout).
8. WHEN the three provider documents are compared THEN `AGENTS.md`, `README.md` and `.env.template` SHALL describe the same LLM provider set: each implementation listing names `DeepSeekLlmService`, `OpenAiCompatibleLlmService`, `OpenAiLlmService` and `MockLlmService` (or documents `OpenAiLlmService` as code-only with the same reason), and the `.env.template` provider/model comments match `deepseek` defaulting to `deepseek-flash` and `custom` requiring `HARNESS__LLM__MODEL`.

### S4: Live token inventory and passing tokens-css suite (BUG-20-12-2026-01)

**Acceptance Criteria**

9. The token inventory SHALL exist at `src/ui/harness/styles/TOKEN-MAP.md` (moved/updated from the archived flow evidence), `tests/unit/frontend/harness-ui/tokens-css.test.ts` SHALL read that live path, and `src/ui/harness/styles/README.md` SHALL reference it.
10. WHEN the tokens-css suite runs THEN it SHALL pass: C2 expects the four `@import` lines in order (`main.no-core.scss`, `ionic.scss`, `tokens.css`, `menu.css`), C14/C26/C27 match the current 550 `--dcf-harness-*` names in `tokens.css`, and Table B includes `--dcf-harness-color-text-danger` and `--dcf-harness-shadow-chat-composer`.

## Out of scope

| Excluded | Why |
| --- | --- |
| adding `angular-eslint` as a dependency (network/install) | the bug accepts dropping the nested config's Angular rules; no new dependency and no lockfile change |
| rewriting the frontend app build target (`@angular-builders/custom-esbuild:application` with `esbuild.config.mjs`) | the app build works and the peer-dedup plugin is needed; only the unit-test target gets the supported build target |
| installing chart packages or changing their versions | they are already in root `package.json`; only resolution/aliases are configured |
| updating historical archived flow evidence | the live copy lives under `src/ui/harness/styles/`; `.history/` stays untouched |
| fixing failing integration suites outside this group | those belong to Group 5 / their filed `BUG-*.md` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| frontend unit-test build | add a dedicated `@angular/build:application` build target (e.g. `test-build`) mirroring the app build options needed for tests and point the `test` target's `buildTarget` at it; alias `echarts`, `apexcharts`, `@cortex-js/compute-engine` in `vitest.config.ts` to the root packages | unit-test builder only supports `@angular/build:application`/`ng-packagr`; root packages are already installed | n |
| lint fix | remove `angular-eslint` import/configs from `src/frontend/eslint.config.mjs` and keep `@eslint/js` + `typescript-eslint` (+ unused-imports) rules | no dependency install; the nested config currently applies only outside `src/app/**`, so dropping Angular rules restores `npm run lint` without lockfile edits | n |
| live token inventory | copy/deduplicate the archived `TOKEN-MAP.md` into `src/ui/harness/styles/TOKEN-MAP.md`, update Table B with the two new tokens and count 550, update tests/README to the live path | keeps the inventory next to the tokens it describes and the tests read a tracked live file | n |
| provider docs wording | name all four service classes consistently in the three docs, or mark `OpenAiLlmService` code-only in all three; keep `.env.template` comments describing provider ids (`deepseek`, `custom`, `mock`) | docs must match `LlmService.ts` without changing runtime | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product goals match the six tooling/docs findings.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - frontend application configuration and consumer rules.
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - Angular unit-test target and spec runner expectations.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - config and JS/TS lint rules.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - documentation accuracy for the module map/provider docs.
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - reviewer method.

## Sources

- `workdocs/ai/artifacts/BUG-17-12-2026-04-frontend2-vitest-cannot-resolve-echarts.md`
- `workdocs/ai/artifacts/BUG-17-12-2026-05-frontend2-testbed-ng0203-every-component.md`
- `workdocs/ai/artifacts/BUG-17-12-2026-06-frontend2-dev-server-build-fails-missing-chart-deps.md`
- `workdocs/ai/artifacts/BUG-18-12-2026-01-agents-md-module-map-drifts-from-the-act.md`
- `workdocs/ai/artifacts/BUG-20-12-2026-01-tokens-css-test-invariants-stale-after-c.md`
- `workdocs/ai/artifacts/BUG-20-12-2026-02-npm-run-lint-crashes-missing-angular-esl.md`
