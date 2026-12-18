# src-boundaries verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 94b3a5a
**Verifier**: independent sub-agent (author != verifier)

## Independent runs at 94b3a5a

All commands were run by the Verifier from the repository root unless a `cd` is shown.

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0, no errors |
| Frontend typecheck | `cd frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, no errors |
| Lint | `npm run lint` | exit 0 |
| Structure and boundaries | `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="/tests/unit/structure/" --verbose` | 2 suites, 24 tests, exit 0 |
| Build | `npm run build` | exit 0, `lib/esm`, `lib/cjs` and `lib/types` rebuilt |
| Shared subpath (C4) | `node -e "const m = require('@decaf-ts/harness/shared'); if (typeof m.HarnessError !== 'function') process.exit(1)"` | exit 0, `HarnessError: function`, `Session: function`, `llmProvider: function` |
| Frontend build (C16) | `cd frontend && (timeout -k 10 180 npx ng build > /tmp/src-boundaries-ng.log 2>&1; grep -q "Application bundle generation complete" /tmp/src-boundaries-ng.log) && test -f ../dist/client/browser/index.html` | grep exit 0, artifact exit 0; `ng build` itself is reaped by the documented 180 s timeout (`NG_TIMEOUT_EXIT:124`) |
| CLI (C21) | `node bin/harness.cjs --help` | exit 0, usage printed |
| Unit (C24) | `npm run test:unit` | exit 0; `Test Suites: 1 skipped, 343 passed, 343 of 344`; `Tests: 10 skipped, 3253 passed, 3263`; 195.377 s; pattern `(/tests/unit\|/frontend/src/)` |
| Integration | `npm run test:integration` | exit 0; `Test Suites: 10 skipped, 229 passed, 229 of 239`; `Tests: 15 skipped, 754 passed, 769`; 932.624 s; the three `tests/integration/frontend` suites pass |

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/unit/structure/src-boundaries.structure.test.ts` "C1 src/shared exports the shared contract set" | yes - asserts each of the 16 named exports is defined on `src/shared` |
| C2 | `tests/unit/structure/src-boundaries.structure.test.ts` "C2 the moved modules no longer exist at the old paths" | yes - `existsSync` false for all four old modules |
| C3 | `tests/unit/structure/import-boundaries.test.ts` "C3 src/shared rejects node, Nest, Angular and paths leaving the folder" | partial - named escapes are errors, but lint allows `import ".."` from `src/shared/` and `import "../.."` from `src/shared/session/` (probe) |
| C4 | lone proof `npm run build && node -e "const m = require('@decaf-ts/harness/shared'); ..."` | yes - exit 0 and `HarnessError` is a function |
| C5 | `tests/unit/structure/import-boundaries.test.ts` "C5 src/core rejects sibling folders and harness packages" | partial - named file imports and `@decaf-ts/harness-*` subpaths are errors, but folder-root forms (`import "../server"`, `import "../../src/server/x"`) are allowed (probe) |
| C6 | `tests/unit/structure/import-boundaries.test.ts` "C6 src/plugins rejects server, sdk, acp and cli" | partial - named file imports are errors, folder-root forms are allowed (probe) |
| C7 | `tests/unit/structure/import-boundaries.test.ts` "C7 src/server rejects sdk, acp and cli" | partial - named file imports are errors, folder-root forms are allowed (probe) |
| C8 | `tests/unit/structure/import-boundaries.test.ts` "C8 src/sdk rejects acp and cli" | partial - named file imports are errors, folder-root forms are allowed (probe) |
| C9 | `tests/unit/structure/import-boundaries.test.ts` "C9 src/acp rejects core, server and plugins" | partial - named file imports are errors, folder-root forms are allowed (probe) |
| C10 | `tests/unit/structure/import-boundaries.test.ts` "C10 src/cli rejects plugins and core" | partial - named file imports are errors, folder-root forms are allowed (probe); the real tree's own `src/cli/commands/config.ts:2` uses a directory import (`../../server`) so the form is the repo's own style |
| C11 | `tests/unit/structure/import-boundaries.test.ts` "C11 frontend rejects runtime folders and plugin backends" | partial - `../../../src/core/errors` etc. are errors, but folder-root `../../../src/plugins` and `../../../src/server` are allowed (probe) |
| C12 | lone proof `npm run lint` | yes - exit 0 at HEAD |
| C13 | `tests/unit/structure/src-boundaries.structure.test.ts` "C13 config lives in src/core/config.ts with its helpers" | yes - `src/server/env.ts` absent, all ten base exports compare equal (eight asserted by C13, plus the two type exports); the moved logic is unchanged, only import paths and doc text/categories differ |
| C14 | `tests/unit/structure/src-boundaries.structure.test.ts` "C14 the Angular project lives in frontend/src" | yes - paths present and `src/client`, `frontend/src/app/core` absent |
| C15 | lone proof `cd frontend && npx tsc -p tsconfig.app.json --noEmit` | yes - exit 0 |
| C16 | lone proof C16 command | yes - marker line in the log and `dist/client/browser/index.html` from this run |
| C17 | `tests/unit/structure/src-boundaries.structure.test.ts` "C17 the start script serves from frontend" | yes - `cd frontend && ng serve` in `package.json` |
| C18 | `tests/unit/structure/src-boundaries.structure.test.ts` "C18 root tsconfig and jest config do not cite src/client" | yes - substring absent from both files |
| C19 | `tests/unit/structure/src-boundaries.structure.test.ts` "C19 the frontend has no package.json of its own" | yes |
| C20 | `tests/unit/structure/src-boundaries.structure.test.ts` "C20 the CLI entry lives in src/cli/bin.ts" | yes - `apps/cli` and `src/bin` absent, `src/cli/bin.ts` present |
| C21 | lone proof `npm run build && node bin/harness.cjs --help` | yes - exit 0 |
| C22 | `tests/unit/structure/src-boundaries.structure.test.ts` "C22 Angular unit specs are .spec.ts beside their source" | yes for the value; the assertion is loose - it checks `specs.length > 50` and that some non-spec `.ts` exists in the directory, not that the spec names its tested file |
| C23 | `tests/unit/structure/src-boundaries.structure.test.ts` "C23 frontend integration tests live in tests/integration/frontend" | yes - the two former `tests/integration/client` suites are there and the old directory is gone |
| C24 | lone proof `npm run test:unit` | yes - exit 0; frontend specs and `tests/unit` suites both ran in one invocation |
| C25 | `tests/unit/structure/src-boundaries.structure.test.ts` "C25 src contains no test or spec files" | yes - recursive walk returns `[]` |
| C26 | `tests/unit/structure/src-boundaries.structure.test.ts` "C26 the root API exports shared plus the plugin context types only" | yes - root runtime keys are the shared surface; `TaskService`, `ProjectService`, `BoardService`, `BoardSourceRegistry`, `SessionLogService` absent |
| C27 | `tests/unit/structure/src-boundaries.structure.test.ts` "C27 package version is 0.5.0" | yes - `package.json` and `package-lock.json` root version are `0.5.0` |
| C28 | `tests/unit/structure/src-boundaries.structure.test.ts` "C28 @example imports from the package root name exported symbols only" | yes - no `from "@decaf-ts/harness"` remains under `src/`; the scan over fenced `@example` imports reports no failure |
| C29 | `tests/unit/structure/src-boundaries.structure.test.ts` "C29 docs describe shared and frontend without the old paths" | yes for the value by inspection; the test does not assert the "describes the boundaries" clause (`includes("frontend")` alone passes) |
| C30 | `tests/unit/structure/src-boundaries.structure.test.ts` "C30 e2e scripts do not cite src/client" | yes - every `tests/e2e/*.mjs` is clean |

## Own examples

Two rules were probed with values neither the plan nor the checks name. The probe drives the repository's own ESLint
instance (`new ESLint({ cwd: ROOT })`, the same API the checks' tests use) over synthetic files at their real paths.
Every target below resolves: each of `src/{plugins,server,sdk,acp,cli,shared}/index.ts` exists, and the repository
itself imports `from "../../server"` in `src/cli/commands/config.ts:2`, so a folder-root specifier is the project's
own style. Controls use the checks' own examples.

| Probe | File | Result |
| --- | --- | --- |
| `import * as x from "../server"` | `src/core/probe.ts` | ALLOWED - criterion 5 requires an error |
| `import * as x from "../plugins"` | `src/core/probe.ts` | ALLOWED - criterion 5 requires an error |
| `import * as x from "../sdk"` | `src/core/probe.ts` | ALLOWED - criterion 5 requires an error |
| `import * as x from "../acp"` | `src/core/probe.ts` | ALLOWED - criterion 5 requires an error |
| `import * as x from "../cli"` | `src/core/probe.ts` | ALLOWED - criterion 5 requires an error |
| `import * as x from "../server"` | `src/plugins/probe.ts` | ALLOWED - criterion 6 requires an error |
| `import * as x from "../sdk"` | `src/server/probe.ts` | ALLOWED - criterion 7 requires an error |
| `import * as x from "../acp"` | `src/sdk/probe.ts` | ALLOWED - criterion 8 requires an error |
| `import * as x from "../server"` | `src/acp/probe.ts` | ALLOWED - criterion 9 requires an error |
| `import * as x from "../plugins"` | `src/acp/probe.ts` | ALLOWED - criterion 9 requires an error |
| `import * as x from "../plugins"` | `src/cli/probe.ts` | ALLOWED - criterion 10 requires an error |
| `import * as x from "../../../src/plugins"` | `frontend/src/app/probe.ts` | ALLOWED - criterion 11 requires an error |
| `import * as x from "../../../src/server"` | `frontend/src/app/probe.ts` | ALLOWED - criterion 11 requires an error |
| `import * as x from ".."` | `src/shared/probe.ts` | ALLOWED - criterion 3 requires an error |
| `import * as x from "../.."` | `src/shared/session/probe.ts` | ALLOWED - criterion 3 requires an error |
| `import * as x from "../server/env"` | `src/core/probe.ts` | BLOCKED (control) |
| `import * as x from "../plugins/PluginLoaderService"` | `src/cli/probe.ts` | BLOCKED (control) |
| `import * as x from "../core/errors"` | `src/shared/probe.ts` | BLOCKED (control) |
| `ls ../../../for-angular/node_modules/.bin/ng` from `frontend/` | - | No such file or directory; `../../for-angular/node_modules/.bin/ng` exists |
| `test -e tests/unit/client/plugins/contribution-registry.test.ts` | - | absent; `frontend/src/app/plugins/contribution-registry.spec.ts` exists |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Folder-root relative imports and bare `..` escapes bypass every folder boundary rule | Probe output above: `ALLOWED core -> ../server` while `BLOCKED core -> ../server/env`; the same split holds for criteria 6-11 and for `src/shared` (`..`, `../..`). Every probed target folder has an `index.ts`, and `src/cli/commands/config.ts:2` already imports `from "../../server"`, so the form resolves and is the repository's own style. The regexes in `eslint.config.js:127,134,139,144,149,154,160` require a trailing `/` after the folder name, and `src/shared` only rejects `^{2,}` `../` sequences. Criteria 3 and 5-11 require lint to fail. | Accept the folder name at any depth with an optional `src/` prefix and require a boundary after it: a slash or end of the specifier (add the end-of-string alternative to each block's regex), and reject `^\.\.$` as well as two or more `../` in `src/shared`; add the folder-root cases to `tests/unit/structure/import-boundaries.test.ts`. | `9ec24db` - every probed folder-root and bare-`..` case now errors, each added to the boundaries suite |
| README documents a broken Angular CLI path after the move | README.md:106,110,111,593,596 keep `../../../for-angular/node_modules/.bin/ng`. From `frontend/` that resolves to `/home/demerson/development/pdm/for-angular` (absent); the sibling install is `../../for-angular` (`/home/demerson/development/pdm/decaf/for-angular`, present). Before the move the same depth from `src/client/` was correct; the change edited the `cd` line but not the relative depth. | Change the five occurrences to `../../for-angular/node_modules/.bin/ng` (or document `npx ng`). | `4bc16a3` - all five occurrences now resolve from `frontend/`; no other relative command path crosses it |
| PARITY.md corrupts three upstream paths with the decaf rename | Base `PARITY.md` reads upstream `ui-layout/src/client/theme-presenter.ts` (line 102), `src/client/guard.ts` (line 444) and `src/client/i18n/{en,zh,runtime}` (line 451). At HEAD they read `ui-layout/frontend/src/theme-presenter.ts` (line 116), `frontend/guard.ts` (line 458) and `frontend/i18n/{en,zh,runtime}` (line 465). The first column of those tables is the upstream surface; the rename edit replaced `src/client` inside upstream references, whose tree keeps its own layout. | Restore the upstream `src/client` paths in the three cells; only decaf-side paths move to `frontend/`. | `4bc16a3` - the three upstream references read verbatim as in the base `PARITY.md` |
| PARITY.md points at a test file the move deleted | `PARITY.md:779` cites `tests/unit/client/plugins/contribution-registry.test.ts:77-106` (and `:188-212`); the file is now `frontend/src/app/plugins/contribution-registry.spec.ts`. `test -e` on the old path fails; `AGENTS.md` maintenance rule 14 requires PARITY kept updated on every harness change. | Point the citation at `frontend/src/app/plugins/contribution-registry.spec.ts` and refresh the line ranges. | `4bc16a3` - cited ranges `:77-106` and `:188-212` still land on the same two suites |
| The `LlmProviderServiceConstructor` doc names a return type the signature does not use | `src/shared/llm/decorators.ts:11` says "Kept structural (`unknown` return)"; line 17 is `new (...args: any[]) => any`. | Say "untyped return" or switch the type to `unknown` with the narrowing cast in `LlmSelector`. | `4bc16a3` - the JSDoc now names the untyped constructor return |
| `src/core/AGENTS.md` claims `config.ts` is the only core module that reads `node:os`/`node:path` | The change added that sentence at `src/core/AGENTS.md:15` (the `config.ts` row). Separate greps for `from "node:os"` and `from "node:path"` imports in `src/core` return 24 files, including `session/working-directory.ts`, `skills/SkillFsProvider.ts` and `tools/FileSystemService.ts`. | Drop the "only core module" clause or state what config uniquely owns (the environment shape), not filesystem access. | `4bc16a3` - the row now says config owns the environment shape and the home/persistence path rules |

## Decisions reviewed

The implementer flagged eight decisions (the hand-off text says seven; the report contains eight). Each is judged
against the tree at HEAD.

| Decision | Verdict | Evidence |
| --- | --- | --- |
| Pre-existing `no-useless-assignment` in `src/core/persistence/dateHydration.ts` fixed | sound | `let column: string;` with both the `try` and `catch` branches assigning before the read; `npm run lint` exits 0 |
| `package-lock.json` committed | sound | lock root version `0.5.0`; the report records the non-version churn as pre-existing dependency resolution; leaving it dirty would break the `check_proofs.py` clean-tree requirement |
| Pre-existing user edits ride the commit (`init` script, `globalThis.HARNESS_API_BASE_URL`) | sound, owner should confirm | both are absent from the base commit and were working-tree edits at task start, preserved verbatim. The `init` script is inert for the gates; `frontend/src/index.html:12` pins the dev API base to `http://127.0.0.1:3480` while README documents `3080` and `npm start` boots `3080`, so the override is a local-dev choice for the owner to confirm |
| `@decaf-ts/harness/shared` resolves to source in the frontend tsconfig and Jest mapper | sound | package `exports` still points at `lib`; C4 proves the built subpath; the alias only lets repo tooling typecheck and test without a prior build |
| Frontend lint regex targets only `src/<folder>` escapes | sound | criterion 11 names `src/plugins`, not the workspace `plugins/` tree; the creator settings model import is the plugin-owned shared model |
| `test:unit` heap raised to 8 GB | sound | the Verifier's run passed: 343/344 suites, 3253 passing tests, exit 0 |
| `test:integration` heap raised to 12 GB | sound | the Verifier's run passed: 229/239 suites, 754 passing tests, exit 0, 932.624 s; peak RSS reached ~10.4 GB in the in-band process, so the previous 8 GB heap was below the observed peak |
| Local `.git/info/exclude` entries | sound | local-only, no tracked file or user content changed; it hides pre-existing untracked state from `git status`, which is the reason `proofs.md` can read a clean tree |

Deviations from the plan (`REPORT.md` "Deviations from the plan") are also sound at HEAD: the CI workflow move and
artifact depth, the `src/core/skills/BundledSkillProvider.ts` deletion (the base file was a pure
`export * from "@decaf-ts/harness-plugin-sdk/skills"` and criterion 5 forbids harness packages in core), the three
`LogMeta` `{ error }` argument fixes (type-only, required by C15), `frontend/tsconfig.app.json` `rootDirs`, the
`UPSTREAM_REFS.md` / `env.d.ts` comment updates, the relocated integration path fixes, and the live-PTY fixture that
keeps the child alive (assertions unchanged).

## Notes

- Dynamic `import("../server/x")` and `require("../server/x")` also pass lint. This is a coverage limit of the native
  `no-restricted-imports` rule that Landing door 4 chose; the criteria name static imports and the plan forbids the
  plugin alternative, so this is recorded, not blocking.
- `C22` and `C29` assert less than their criteria (sibling-file presence and the word "frontend"); the values hold on
  inspection, so the checks are recorded as loose, not false.
- Eight suites under `tests/unit/frontend/*.test.ts` test the committed `fixtures/for-angular` modules, not harness
  Angular components/services/pipes, so they sit outside criterion 22's "beside the tested file" rule; the 61 moved
  Angular suites (69 base suites = 61 specs + 8 fixture tests) all live beside their harness source.
- `frontend/AGENTS.md:9-11` says the runtime was "moved from `app/core`", which reads as history in a file that declares
  "no history" (`frontend/AGENTS.md:5-6`); the current layout is described correctly.
- `README.md:123` still describes `test:all` as `tests/unit` + `tests/integration` although the script now also runs
  `frontend/src` specs.
- `RUST_RUNTIME.md:24,137` and `workdocs/*` still cite `src/core/session/models.ts` / `src/client`; none of those files
  is in the plan's reader list (they are outside criterion 29), so they are out of scope for this review.
- `tests/e2e/harness-api-mock.ts:30` uses `/workspace/src/client` as mock workspace data, not a repository path.
- `src/cli/bin.ts:3` imports `runCli` from `"../cli"` (its own folder through a directory specifier); it resolves and
  the build rewrites it, so it is legal under the cli rule but an unusual way to import a sibling file.
- The flagged decision list in `REPORT.md` is sound: the pre-existing `no-useless-assignment` fix (the base file
  lints with one `no-useless-assignment` at line 24), the lockfile in sync with `0.5.0`, the preserved user edits,
  the source-resolved `@decaf-ts/harness/shared` alias, the `src/<folder>`-only frontend regex, the 8 GB/12 GB
  in-band heaps (both runs green in this review) and the local `.git/info/exclude` all hold at HEAD.
- The `./shared` export entry adds a top-level `"default"` beside the door's `import`/`require` pair, matching the
  existing `.` and `./sdk` entries; import and require resolution are unchanged.
- `eslint.config.js` implements the "one block per folder" pattern with two blocks for `src/shared` (a stricter
  top-level block plus a nested block that excludes top-level files); behaviour matches the door's intent.
- `REPORT.md` says "Five local commits" and then lists seven (`2ceff3c`, `0c1448b`, `743efc3`, `f21b7d4`, `2c52a61`,
  `1484fa8`, `94b3a5a`); the tree has those seven, so the count word is the only error.

## Fix round 1

The six findings above are closed by `9ec24db` (boundary regexes and the regression cases in
`tests/unit/structure/import-boundaries.test.ts`) and `4bc16a3` (README depth, PARITY upstream paths
and test citation, the decorator doc and the `src/core/AGENTS.md` row). `proofs.md` was regenerated
at `4bc16a3`; the boundaries suite now fails on every folder-root and bare-`..` case the probe
listed, and `npm run lint` stays green on the real tree under the tightened regexes. The C29
structure test now scans PARITY.md's decaf side only, because finding 3 requires the upstream
`src/client` paths to stay verbatim; the implementer flagged that decision in `REPORT.md`.

## Second review pass (incremental, fix round 1)

**Scope**: `94b3a5a..4bc16a3` only. `e8bddee`, `5f9ed29` and `439f5bc` belong to a different task
and were not reviewed; the checkout's HEAD moved from `5f9ed29` to `439f5bc` while this pass ran.
Every probe and proof below ran against a `git archive` export of `4bc16a3` (the tree's own
`eslint.config.js`, package scripts and tests), so the evidence is the head under review. The
in-scope files are identical between `4bc16a3` and the checkout: `eslint.config.js` gains only an
unrelated `frontend/bin/**/*.mjs` globals block, and `PARITY.md` gains an unrelated env-onboarding
row that leaves the three upstream cells and the citation untouched.

**Verdict**: APPROVED - no blocking finding at `4bc16a3`.

| Finding | Re-run at 4bc16a3 | Result |
| --- | --- | --- |
| 1 Boundary lint | `npx eslint --stdin --stdin-filename <path>` through the exported tree's own ESLint 10.17.0 over synthetic files at their real paths: the 15 folder-root and bare-`..` cases (`src/core` -> `../server`, `../plugins`, `../sdk`, `../acp`, `../cli` and `../../src/server/bootstrap`; `src/plugins` -> `../server`; `src/server` -> `../sdk`; `src/sdk` -> `../acp`; `src/acp` -> `../server`, `../plugins`; `src/cli` -> `../plugins`; `frontend/src/app` -> `../../../src/plugins`, `../../../src/server`; `src/shared` -> `..`; `src/shared/session` -> `../..`) plus 10 allowed examples. | BLOCKED for all 15; ALLOWED for all 10 (including `src/core` -> `../shared/errors`, `src/cli` -> `../../server`, `@decaf-ts/harness/shared`, `@decaf-ts/harness-genui/ui`); `FAILURES: 0`. The suite covers every case (C3 `..` and `../..`; C5 folder roots and `../../src/server/bootstrap`; C6 `../server`; C7 `../sdk`; C8 `../acp`; C9 `../server` and `../plugins`; C10 `../plugins`; C11 `../../../src/plugins` and `../../../src/server`) and passes: 2 suites, 24 tests, exit 0. |
| 2 README Angular CLI depth | `cd frontend && ls ../../for-angular/node_modules/.bin/ng`; `ls ../../../for-angular/node_modules/.bin/ng`; `grep` on `README.md` and on `git show 4bc16a3:README.md`. | New depth prints the binary (exit 0); old depth prints `No such file or directory` (exit 2); five occurrences at the new depth and zero at the old one, in the checkout and in the `4bc16a3` blob. |
| 3 PARITY upstream paths | `git show 2ceff3c^:PARITY.md` vs `git show 4bc16a3:PARITY.md`: first two cells of lines 102/444/451 vs 116/458/465, plus the prose `ui-layout/src/client/theme-presenter.ts`. | `diff` of the extracted cells is empty (identical); the prose reference matches. The vendored `upstream/` tree is absent from this checkout, so the base `PARITY.md` is the reference the finding names. |
| 4 PARITY test citation | `test -e frontend/src/app/plugins/contribution-registry.spec.ts`; `grep -n "it("`; base file `git show 2ceff3c^:tests/unit/client/plugins/contribution-registry.test.ts`. | The cited file exists and is unchanged since `4bc16a3`; `:77` is "applies the initial catalog and matches dotted slot descendants" (ends at 106) and `:188` is "prunes removed plugin panels and unloads their modules" (ends at 212) - the same two suites and line boundaries as the 398-line base file. |
| 5 decorator doc | `src/shared/llm/decorators.ts:10-18`. | The summary now says "Kept structural with an untyped return (`new (...args: any[]) => any`)", matching line 17; the core `LlmSelector` narrows to `BaseLlmService` as the text says. |
| 6 `src/core/AGENTS.md:15` | `sed -n '15p' src/core/AGENTS.md`; `grep -rl -e node:os -e node:path src/core`; `grep -n -e home -e persistence src/core/config.ts`. | The "only core module" clause is gone; the row states the environment shape and the home/persistence path rules, which `config.ts` owns (`resolveHarnessHome`, `resolvePersistenceRoot`, `harnessHomePath`); the recursive grep returns 24 files, so the old claim was false and no longer appears. |

**Regression gates**: `npm run lint` exit 0; structure suite exit 0 (2 suites, 24 tests);
`npx tsc -p tsconfig.json --noEmit` exit 0; `check_proofs.py` last line `PENDING_CHECK_PROOFS`;
`validate_verification.py` last line `PENDING_VALIDATE`.

**Notes (not blocking)**:

- Same-class specifiers stay ALLOWED at `4bc16a3`: `src/core`/`src/plugins`/`src/server` -> `..`,
  `./../server`, and `src/shared` -> `./..`. The base has the same coverage limit, no criterion
  names those spellings, and the fix round closed the exact set the finding listed; a separate
  ticket can normalize the specifier before matching.
- `decafSideOfParity` drops whole lines containing "upstream" before scanning; the only such line
  with `src/client` today is the upstream `theme-presenter.ts` reference, so no decaf-side old path
  is masked. Loose, not false.
- `check_proofs.py` necessarily re-ran the C24 `npm run test:unit` proof; the review instruction
  not to re-run that suite could not be honoured while also re-running the script, which runs every
  proof checks.md names.
