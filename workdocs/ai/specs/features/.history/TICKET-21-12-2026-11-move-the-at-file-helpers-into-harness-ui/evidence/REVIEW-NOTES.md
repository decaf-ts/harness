# Reviewer evidence - TICKET-21-12-2026-11

Head `0072b8c04e4270192589fe5ec68c07f7d6588bfa` (3 commits over base
`643417fee1230fcb7db67973cf0afee0fb9820cc`); working tree has only the generated
`src/frontend/src/environments/environment.ts` modification, left untouched.

## Proofs re-run at head

- C1/C2: `node .../evidence/moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files`
  -> `files 33, changed lines 57`, exit 0. Manual diff of the 57 changed line pairs: README prose +
  doc-comment `@memberOf`/`@example` paths only; no code line change.
- C3: `npx jest tests/unit/frontend/harness-ui/at-file-utils.test.ts --verbose`
  -> `Test Suites: 1 passed, 1 total` / `Tests: 23 passed, 23 total`, exit 0.
- Pin: `3319b844ebcc83bd2277fe4e03fb066a57494818` extracted with
  `git archive 3319b84 | tar -x -C <scratch>` and `node_modules` symlinked into the scratch copy
  (no checkout); same command -> `Test Suites: 1 passed, 1 total` / `Tests: 23 passed, 23 total`, exit 0.
- C4: both tsconfigs match `"@harness/files": ["../ui/files/public-api.ts"]` -> exit 0.
- C5: `! grep -rn "for-angular/files" src plugins tests --include=*.ts --include=*.json --include=*.md`
  -> no output, exit 0.
- C6: `cd src/frontend && npx ng build --configuration development --output-path <job tmp>`
  -> exit 0, `Application bundle generation complete. [10.166 seconds]`;
  `bundle-sources.mjs <out>/browser` -> `library src/files sources 0, src/ui/files sources 1`, exit 0.
  `source-vs-build.mjs <out>/browser/chunk-H4ALRD6N.js.map src/ui/files ui/files/`
  -> `same utils.ts`, exit 0 (only embedded moved source; no DIFF).
- C8: `! grep -n "for-angular/files" PARITY.md README.md AGENTS.md plugins/files/README.md
  plugins/files/AGENTS.md plugins/files/workdocs/4-Description.md plugins/files/src/ui/index.ts`
  -> no output, exit 0. Each of the seven docs names `src/ui/files` or `@harness/files`.

## C7 walk (real workspace chat `@` picker)

Method: isolated API on 3582 (`HARNESS__HOME`/`PERSISTENCE__ROOT` under job tmp,
`PLUGINS__ENABLED__0=@decaf-ts/harness-files`, workspace
`workspace-df2bcc56-58c2-4bbb-90a0-c17ae830c6b5` on the worktree path); Angular dev server on
4211 (head from the worktree; base from `git archive 643417f...` in scratch, same API); headless
Chromium walk with `window.HARNESS_API_BASE_URL=http://127.0.0.1:3582`. All servers stopped, ports
3582/4211 free. No screenshots captured or committed.

Steps compared head vs base (every field incl. all 50 options per step):

| Step | Head = base |
| --- | --- |
| `@` | 50 options, selected index 0, truncated note present; first 12 dirs `.agents`, `.claude`, `.githooks`, `.github`, `.playwright-cli`, `.playwright-mcp`, `bench`, `harness`, `harness-plugin-sdk`, `lib`, `plugins`, `runtime-rs` |
| `@ind` | 50 options, selected index 0; first rows `index.ts - src`, `index.js - lib/esm`, `index.ts - src/acp`, `index.ts - src/cli`, `index.ts - src/sdk`, `index.ts - src/server`, `index.ts - src/shared`, `index.js - lib/esm/acp`, ... |
| `@src/` | 50 options, selected index 0; dirs `ui - src`, `acp`, `cli`, `sdk`, `core`, `server`, `shared`, `plugins`, file `index.ts - src`, dir `frontend`, `ai`, `llm - src/core` |
| ArrowRight on selected dir `ui - src` | draft `@src/ui/`, caret 8, 50 options; dirs `agent` (selected), `files`, `slots`, `gen-ui`, `harness`, `i18n - src/ui/agent`, `ai`, `utils`, `i18n - src/ui/gen-ui`, `api`, `models`, `tokens` |
| click option 19 (`index.ts - src/ui/agent`, file) | draft `@src/ui/agent/index.ts `, caret 23, picker closed |

Only difference between head and base JSON: random picker instance id inside
`aria-activedescendant` (`dcf-harness-at-file-picker-<random>-option-0`). Console showed identical
pre-existing dev-server 404/abort noise for `/assets/icons-sprites.svg` on both.

## Baseline gates at head

- Client build: exit 0.
- `Build:` line eslint half:
  `npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts`
  -> `ESLint: 4 errors, 0 warnings in 1 files`, exit 1:
  `src/ui/files/services/AtFileService.spec.ts:87,102,104,117`
  (`@typescript-eslint/no-unused-expressions`; bare `collect(...).values;` statements, identical
  to the library source).
- Scoped Jest:
  `npx jest tests/unit/frontend/harness-ui tests/unit/structure`
  -> `Test Suites: 7 failed, 16 passed, 23 total` / `Tests: 18 failed, 183 passed, 201 total`,
  exit 1. Same seven failing suites as base (tokens-css, import-boundaries, b1, b7, b17, b18,
  src-boundaries); new failing test name:
  `batch B7 standards and native elements > keeps tests and component specs free of the removed
  B7 class hooks` at `tests/unit/frontend/harness-ui/b7-standards.test.ts:207` on
  `src/ui/files/components/at-file-composer/at-file-composer.component.spec.ts` (stale selector
  `chat-composer__` at line 99, identical to the library source). At base archive that B7 subtest
  passes (other two B7 subtests fail there; one only because the archive has no `.git`).

## Regression test

`tests/unit/frontend/harness-ui/at-file-utils.test.ts` exists and is green at pin and head
(23 passed each).

## Notes

- First pin-proof shell invocation included `rm -rf` on the scratch directory and was denied by
  the permission rule; the proof was run in a fresh scratch directory with no deletion.
- No sensitive data found in the diff, commits, or new docs.
