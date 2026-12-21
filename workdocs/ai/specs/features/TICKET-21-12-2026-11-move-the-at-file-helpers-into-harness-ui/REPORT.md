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
