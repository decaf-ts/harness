# At-file UI into harness UI - report

**Base commit:** 643417fee1230fcb7db67973cf0afee0fb9820cc

## Playbook

Refactoring, spec route. Copy the 33 files of `for-angular/src/files` verbatim into `src/ui/files`, add the `@harness/files` alias next to `@harness/ui` in both tsconfigs, point the workspace chat consumer at it, update the seven docs. No behaviour change. Slices: S1 pin (verbatim copy + Jest bridge), S2 reshape (doc paths, alias, consumer), S3 docs.

## Decision

DECISION FLAGGED FOR REVIEW: the four moved components keep their `@decaf-ts/for-angular/agent` imports instead of `@harness/agent`; the composer output names differ (`send`/`stop`/`atQuery` vs `sendEvent`/`stopEvent`/`atQueryEvent`), so switching would change the moved composer. Follow-up: `TICKET-21-12-2026-12`.

## Complexity

5/10 - a 33-file verbatim copy, two alias lines, one consumer import and seven doc updates; no behaviour change and no stored data.

## Regression test

Required: `tests/unit/frontend/harness-ui/at-file-utils.test.ts`, a Jest bridge over the moved `utils.spec.ts` (imports it; its 23 cases cover the picker ranking, query detection, row naming and paste markers).

## Tokens

- planner: not available

## Implementer completion

### What changed and why

- **S1 `3319b84` (`DECAF-895 refactor: copy the at-file files entry into src/ui`)**: verbatim copy of the 33 files of `/home/demerson/development/pdm/decaf/for-angular/src/files` to `src/ui/files` (`cp -r`), plus the Jest bridge `tests/unit/frontend/harness-ui/at-file-utils.test.ts` importing `../../../../src/ui/files/utils.spec`. No consumer touched on that commit.
- **S2 `689ed44` (`DECAF-895 refactor: resolve the moved at-file files from @harness/files`)**:
  - doc-comment module paths and README consumer-API prose in `src/ui/files` retargeted from `@decaf-ts/for-angular/files` / `for-angular.files` to `@harness/files` / `harness-ui/files` (plus `index.ts` `@memberOf module:for-angular` -> `module:harness-ui`); 57 changed lines, all doc/README/import-specifier lines allowed by C2;
  - `"@harness/files": ["../ui/files/public-api.ts"]` added next to `@harness/ui` in `src/frontend/tsconfig.json` and `src/frontend/src/app/plugins/tsconfig.browser-app.json`;
  - `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:47-53` imports the same five helpers from `@harness/files`.
  - The four `@decaf-ts/for-angular/agent` imports and the 12 `@decaf-ts/for-angular` root imports stay as decided (`TICKET-21-12-2026-12`).
- **S3 (this commit, `DECAF-895 docs: point the at-file docs at src/ui/files`)**: seven docs updated to name `src/ui/files` / `@harness/files`; untracked artifacts (`TICKET-21-12-2026-11`, `TICKET-21-12-2026-12`, `BUG-21-12-2026-11`) and this flow folder committed with it. `src/frontend/src/environments/environment.ts` (generated, pre-existing working-tree modification) was never staged or committed.

### Deviations and flagged decisions

- DECISION FLAGGED FOR REVIEW: kept the four `@decaf-ts/for-angular/agent` imports (plan Assumptions / `TICKET-21-12-2026-12`) instead of switching to `@harness/agent`; the composer output names differ and the switch would change the moved composer.
- New failing Jest test name beyond the base list (unavoidable under C1/C2): `batch B7 standards and native elements › keeps tests and component specs free of the removed B7 class hooks` fails on `src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts:99` (`.chat-composer__input` matches B7's stale `chat-composer__` regex; the spec is now under the scanned `src/ui` tree). At base this subtest passes (verified by temporarily removing `src/ui/files`); fixing it needs a code line edit in the verbatim spec, which C2 forbids. Same class of pre-existing-pattern collision the plan Assumptions record for `src-boundaries` C22/C25. Flagged for the owner/reviewer; no code line was changed.
- Scoped eslint exits nonzero on the verbatim copy: 4 errors `@typescript-eslint/no-unused-expressions` in `src/ui/files/services/AtFileService.spec.ts:87,102,104,117` (bare `collect(...).values;` statements in the library spec). Base had 0 because `src/ui/files` did not exist; fixing needs code-line edits, forbidden by C2. Flagged.
- Gate counts after S1/S2/S3: `npx jest tests/unit/frontend/harness-ui tests/unit/structure` -> 23 suites (7 failed), 201 tests (18 failed) vs base 22 suites (7 failed), 178 tests (17 failed); the +1 failing test is the B7 subtest above; the failing suites are the same seven base ones (`b1/b7/b17/b18-standards`, `tokens-css`, `import-boundaries`, `src-boundaries`).
- Implementation interrupted once by a machine freeze after S2; state re-read from disk/git and the remaining S3 + proofs + C7 walk completed as recorded here.

### Changed files

- `src/ui/files/**` (new, 33 files verbatim from `for-angular/src/files`)
- `tests/unit/frontend/harness-ui/at-file-utils.test.ts` (new)
- `src/frontend/tsconfig.json`
- `src/frontend/src/app/plugins/tsconfig.browser-app.json`
- `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts`
- `AGENTS.md`
- `PARITY.md`
- `README.md`
- `plugins/files/README.md`
- `plugins/files/AGENTS.md`
- `plugins/files/workdocs/4-Description.md`
- `plugins/files/src/ui/index.ts`
- `workdocs/ai/artifacts/{BUG-21-12-2026-11,TICKET-21-12-2026-11,TICKET-21-12-2026-12}`
- `workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/` (flow folder, including this report)

### Proofs (before -> after, verbatim)

**C1/C2** (`moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files`):
- Before (BASELINE self-check `lib lib`): `files 33, changed lines 0`, exit 0 (script self-check only; `src/ui/files` absent).
- After: `files 33, changed lines 57`, exit 0.

**C3** (`npx jest tests/unit/frontend/harness-ui/at-file-utils.test.ts --verbose`):
- Before: `src/ui/files` absent; no case ran.
- After: `Test Suites: 1 passed, 1 total` / `Tests: 23 passed, 23 total` (all 23 cases listed PASS, including `ranks exact matches ahead of prefix, substring and subsequence matches`, `ignores pasted/protected tokens`).

**C4** (`test "$(grep -l '"@harness/files": \["../ui/files/public-api.ts"\]' src/frontend/tsconfig.json src/frontend/src/app/plugins/tsconfig.browser-app.json | wc -l)" = 2`):
- Before: only `@harness/ui`, `@harness/slots`, `@harness/gen-ui`, `@harness/agent` mapped in both files.
- After: `C4 exit=0` (2 files match).

**C5** (`! grep -rn "for-angular/files" src plugins tests --include=*.ts --include=*.json --include=*.md`):
- Before: matches in `src/ui/harness/workspaces/.../harness-workspace-chat.component.ts:53` and docs/moved library refs.
- After: no output, `C5 exit=0`.

**C6** (`cd src/frontend && npx ng build --configuration development --output-path /tmp/at-file-ui-check` + `bundle-sources.mjs /tmp/at-file-ui-check/browser`):
- Before (BASELINE): `library src/files sources 17, src/ui/files sources 0`, exit 1.
- After: build `exit=0`, `Application bundle generation complete. [10.464 seconds]`; `library src/files sources 0, src/ui/files sources 1`, `C6 exit=0`.

**C7** (browser walk, head on `http://127.0.0.1:4211/workspace/workspace-ec5cfad7-ffa1-4da7-a717-a7a31160f066` against API `3582` with `PLUGINS__ENABLED__0=@decaf-ts/harness-files`, isolated `PERSISTENCE__ROOT`/`HARNESS__HOME` under job tmp; base app served from `git archive 643417f` on the same port and API; all servers stopped, ports free):
- Head and base identical at every step, same order, names, kinds, titles, selection and inserted path:
  - `@` -> 50 options (truncated note), dirs `.agents, .claude, .githooks, .github, .playwright-cli, .playwright-mcp, bench, harness, harness-plugin-sdk, lib, plugins, runtime-rs, src, tests, workdocs`, then files `.aiignore, .dockerignore, .env.template, .git, .gitignore, ...`; index 0 selected.
  - `@ind` -> 50 options (truncated note), first rows `index.ts - src` (selected), `index.js - lib/esm`, `index.ts - src/acp`, `index.ts - src/cli`, `index.ts - src/sdk`, ... (same 12 first rows head/base).
  - `@src/` -> 50 options, first rows dirs `ui - src` (selected), `acp`, `cli`, `sdk`, `core`, `server`, `shared`, `plugins`, file `index.ts - src`, dir `frontend`, `ai` (src/core), `llm - src/core` (same 12 head/base).
  - ArrowRight on selected dir row -> draft `@src/ui/`, caret 8; rows dirs `agent` (selected), `files`, `slots`, `gen-ui`, `harness`, then `i18n - src/ui/agent`, `ai`, `utils`, `i18n - src/ui/gen-ui`, `api`; 50 rows, 18 files; first file option index 19 `index.ts - src/ui/agent` (identical head/base).
  - Click option 19 -> draft `@src/ui/agent/index.ts `, picker closed (identical head/base).

**C8** (`! grep -n "for-angular/files" PARITY.md README.md AGENTS.md plugins/files/README.md plugins/files/AGENTS.md plugins/files/workdocs/4-Description.md plugins/files/src/ui/index.ts`):
- Before: matches in all seven docs.
- After: no output, `C8 exit=0`.

**Gates at head:**
- `npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts`: `ESLint: 4 errors, 0 warnings in 1 files` (`src/ui/files/services/AtFileService.spec.ts`, `@typescript-eslint/no-unused-expressions`) - deviation above.
- `npx jest tests/unit/frontend/harness-ui tests/unit/structure`: `Test Suites: 7 failed, 16 passed, 23 total` / `Tests: 18 failed, 183 passed, 201 total` - same 7 base suites; +1 new failing test name (B7 subtest, deviation above).

### Documented symbols

JSDoc/doc updated in the same change:
- `src/ui/files/index.ts`: namespace `files` header (`@summary`, `@memberOf module:harness-ui`).
- `src/ui/files/public-api.ts`: barrel header.
- `src/ui/files/utils.ts`: `MAX_CANDIDATES`, `INDEX_TTL_MS`, `PASTED_MENTION_MARKER`, `basenameOf`, `dirnameOf`, `protectPastedMentions`, `isProtectedMentionToken`, `stripPastedMentionMarkers`, `activeAtQuery`, `scanMentions`, `draftMentions`, `withoutToken`, `insertReference`, `candidateRows`, `rankEntries`, `toIgnoreRule`, `ignoreRuleKey` (`@memberOf module:harness-ui/files` and `@example` imports).
- `src/ui/files/types.ts`: `AtFileEntry`, `AtFileSearchResult`, `AtFileIgnoreRule`, `AtFileIgnoreRuleInput`, `AtFileWorkspaceIgnoreFiles`, `AtFileSettings`, `AtFileSettingsUpdate`, `AtFileCandidate`, `AtFileDraftMention`, `AtFileQuery`, `AtFileSettingsScope` (`@memberOf`).
- `src/ui/files/locales.ts`: `AT_FILE_NAMESPACE`, `AT_FILE_EN`, `AtFileTranslations`, `AtFileKey`, `AT_FILE_PT` (`@memberOf`).
- `src/ui/files/services/AtFileService.ts`: `AtFileService` `@example` import.
- READMEs: `src/ui/files/components/at-file-{composer,dock,picker,settings}/README.md` (Consumer API entry location and import examples).

### Tokens

- implementer: not available
- planner: not available

STATUS: DONE

## Review

Reviewed at head `0072b8c04e4270192589fe5ec68c07f7d6588bfa` (base `643417fee1230fcb7db67973cf0afee0fb9820cc`); the working tree holds only the generated `src/frontend/src/environments/environment.ts` modification (left untouched). Evidence and C7 walk details: `evidence/REVIEW-NOTES.md`.

Skills loaded: `decaf-angular-component`, `decaf-angular-consumer`, `harness-plugin`, global `code-reviewer` (with `rules/universal.md` and `languages/typescript.md`), `safe-refactor`.

Playbook (refactoring): pin green on pin commit `3319b84` and at head (23/23 via `tests/unit/frontend/harness-ui/at-file-utils.test.ts`, run in a `git archive` scratch copy with symlinked `node_modules`); no behaviour change (C1/C2 `files 33, changed lines 57`; C6 sourcemap `same utils.ts`; C7 walk identical head vs base on the real workspace chat `@` picker); C4, C5, C8 greps exit 0; client build exit 0; seven docs updated; regression test green on pin and head.

### Refusing findings

#### F1 (Major) - `Build:` gate scoped eslint fails at head

Command (at head):

```
npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts
```

Output: `ESLint: 4 errors, 0 warnings in 1 files`, exit 1 - `@typescript-eslint/no-unused-expressions` at `src/ui/files/services/AtFileService.spec.ts:87,102,104,117` (`collect(...).values;`, copied verbatim from the library source).

Required: the `Build:` gate of `checks.md` exits 0 (baseline: exit 0 when `src/ui/files` did not exist). The change copies the offending lines into the linted tree, so the refusal rule applies. C2 forbids editing those code lines; fixing needs a planner decision (allow the minimal spec-line edits, exclude the moved library specs from the lint scope, or drop/adjust them with the owner).

#### F2 (Major) - new failing Jest test name in the scoped suite

Command (at head):

```
npx jest tests/unit/frontend/harness-ui tests/unit/structure
```

Output: `Test Suites: 7 failed, 16 passed, 23 total` / `Tests: 18 failed, 183 passed, 201 total`, exit 1. New failure outside the base list: `batch B7 standards and native elements > keeps tests and component specs free of the removed B7 class hooks` (`tests/unit/frontend/harness-ui/b7-standards.test.ts:207`) on `src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts` (stale `chat-composer__` selector at line 99, copied verbatim). Base: 22 suites (7 failed), 178 tests (17 failed); that subtest passes at base.

Required: no failing test name outside the base list (more offenders only in `src-boundaries` C22/C25 are the allowed note). Same C2/planner-decision dependency as F1.

### Notes (non-refusing)

- Flagged decision (kept `@decaf-ts/for-angular/agent` imports in the four moved components) reviewed and sound: the composer template binds `sendEvent`/`stopEvent`/`atQueryEvent`/... while `src/ui/agent`'s composer outputs `send`/`stop`/`atQuery`/..., so switching would change behaviour; follow-up `TICKET-21-12-2026-12` is filed.
- The diff is a verbatim folder move; it does not simplify code inside the moved folder (refactoring note; no run proof).
- Flow folder and three artifacts were committed in the S3 docs commit `0072b8c`; the orchestrator's closing archive move is still pending.
- No stale tracked docs found; no `DOC FIXED` entries.
- No sensitive data found in diff/commits/docs. Commit subjects all `DECAF-895 ...`; no AI attribution; no images committed.
- Permission denial recorded: first pin-proof command included `rm -rf` on its scratch dir and was denied; rerun in a fresh scratch dir without deletion.

### Token report

- reviewer: not available (harness exposes no token counts)

VERDICT: CHANGES REQUESTED

## Decision (round 1)

The planner allows exactly five spec-line edits (`AtFileService.spec.ts` lines 87, 102, 104, 117 drop `.values`; `at-file-composer.component.spec.ts:99` queries `'textarea'` instead of `'.chat-composer__input'`; no production line).

DECISION FLAGGED FOR REVIEW: edit the 5 copied spec lines vs exclude or drop the moved specs.

### Fix round 1 completion

Applied in one commit `DECAF-895 test(ui-files): fit moved specs to the repo gates`, with the planner's uncommitted `plan.md`, `checks.md`, `evidence/moved-vs-library.mjs` and the reviewer's `evidence/REVIEW-NOTES.md`; `environment.ts` untouched and uncommitted.

Changed code lines (only these five, no production line):
- `src/ui/files/services/AtFileService.spec.ts:87,102,104,117`: `collect(...).values;` -> `collect(...);`.
- `src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts:99`: `querySelector('.chat-composer__input')` -> `querySelector('textarea')`.

Documented symbols: none (spec-only edits; no doc comments changed).

Proofs (verbatim):

C1/C2 (`node .../evidence/moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files`):
```
files 33, changed lines 62
C1/C2 exit=0
```

Build gate eslint (`npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts`):
```
eslint exit=0
```
(no output)

Build gate client (`cd src/frontend && npx ng build --configuration development --output-path /tmp/at-file-ui-check`; `bundle-sources.mjs /tmp/at-file-ui-check/browser`):
```
build exit=0
Application bundle generation complete. [10.158 seconds] - 2026-12-21T03:48:00.505Z
Output location: /tmp/at-file-ui-check
library src/files sources 0, src/ui/files sources 1
C6 exit=0
```

Scoped Jest (`npx jest tests/unit/frontend/harness-ui tests/unit/structure`):
```
jest exit=1
Test Suites: 7 failed, 16 passed, 23 total
Tests:       17 failed, 184 passed, 201 total
```
Failing suites are the same seven base ones (`b1/b7/b17/b18-standards`, `tokens-css`, `import-boundaries`, `src-boundaries`); 17 failed tests, same count/names as the base list (the new `batch B7 standards and native elements > keeps tests and component specs free of the removed B7 class hooks` is gone).

Tokens:
- implementer: not available

FIX1: DONE

## Re-review (round 1)

Reviewed only `git diff 0072b8c..HEAD` = commit `17ba0ee` (`DECAF-895 test(ui-files): fit moved specs to the repo gates`): exactly the five spec-line edits of plan AC 2 (`src/ui/files/services/AtFileService.spec.ts:87,102,104,117` `collect(...).values;` -> `collect(...);`; `src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts:99` `'.chat-composer__input'` -> `'textarea'`) plus flow docs and the `moved-vs-library.mjs` update; no production line changed. Planner decision (`## Decision (round 1)`) accepted.

Checks re-run at head `17ba0ee`:
- C1/C2: `node .../evidence/moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files` -> `files 33, changed lines 62`, exit 0 (script inspected: accepts only those two `.spec.ts` rewrites).
- F1: `npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts` -> `ESLint: No issues found`, exit 0. FIXED.
- F2: `npx jest tests/unit/frontend/harness-ui tests/unit/structure` -> `Test Suites: 7 failed, 16 passed, 23 total` / `Tests: 17 failed, 184 passed, 201 total`; 17 failing tests, same names/count as the base list; the new B7 stale-hooks failure is gone. FIXED.
- C3: `npx jest tests/unit/frontend/harness-ui/at-file-utils.test.ts --verbose` -> `Tests: 23 passed, 23 total`, exit 0.
- C4, C5, C8: exit 0.
- C6: `npx ng build --configuration development` exit 0 (`Application bundle generation complete. [9.708 seconds]`); `bundle-sources.mjs` -> `library src/files sources 0, src/ui/files sources 1`, exit 0. No production source changed, so the round-0 C7 walk stands.

No refusing findings. No new notes.

Token report:
- reviewer: not available (harness exposes no token counts)

VERDICT1: APPROVED
