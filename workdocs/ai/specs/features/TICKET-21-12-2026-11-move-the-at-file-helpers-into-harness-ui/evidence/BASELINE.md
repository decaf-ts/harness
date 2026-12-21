# Baseline at 643417fee1230fcb7db67973cf0afee0fb9820cc

Measured by the planner on 2026-12-20/21 in the worktree `task/genui-2f58d598`
(`src/frontend/src/environments/environment.ts` generated and uncommitted, as at every run).

| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Client build (the real typecheck of `src/ui`) | `cd src/frontend && npx ng build --configuration development --output-path <scratch>/ngout` | exit 0, no error or warning lines | 12 s |
| Client tsc | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 2, 321 errors, all `TS6059` (rootDir); known, `TICKET-17-12-2026-12` - not a gate | 3 s |
| Scoped lint | `npx eslint src/ui/harness/workspaces/harness-workspace-chat src/ui/harness/chat/harness-at-file-picker src/ui/harness/public-api.ts` | exit 0 (`src/ui/files` does not exist yet) | < 1 min |
| Scoped Jest | `npx jest tests/unit/frontend/harness-ui tests/unit/structure` | exit 1: 22 suites (7 failed), 178 tests (17 failed) | 3 s |
| Full suite | not run | local change; the moved code has one consumer | - |

Failing at base (not caused by this task; a new failing test name at the head is a finding, these
are not):

- `tests/unit/frontend/harness-ui/tokens-css.test.ts` (suite fails to run; `BUG-20-12-2026-01`)
- `tests/unit/structure/import-boundaries.test.ts` (suite fails to run; `BUG-20-12-2026-02`)
- `b1-standards` (B1 page split), `b7-standards` (BEM/state hooks), `b17-standards`, `b18-standards`
  (`@Dynamic()` selector rule)
- `src-boundaries` C3, C5, C6, C7, C8, C9, C10, C11, C11b, C19, C22, C25, C29. C22 and C25 fail
  because `src/ui` already holds 152 `*.spec.ts`; the owner-requested specs moved into
  `src/ui/files` add offenders to the same two already-failing tests (plan Assumptions).

## Equivalence at base

- `evidence/source-vs-build.mjs <base chunk .js.map> for-angular/src/files` prints `same` for all 16
  library sources the client bundle embeds (utils, locales, AtFileService, index, the four components'
  `.ts`, `.html` and `theme.ts`): the library source equals the build the app runs today, so a
  verbatim copy is behaviour-preserving.
- `evidence/equivalence.mjs` (transpiled `utils.ts` vs the `angular-lib` fesm bundle): `true 5609 5609`.
- `evidence/bundle-sources.mjs <base out>/browser`: `library src/files sources 17, src/ui/files sources 0`, exit 1 (C6 must turn it to exit 0).
- `evidence/moved-vs-library.mjs <lib> <lib>` (self-check of the C1/C2 script): `files 33, changed lines 0`, exit 0.

## Library imports to retarget (33 files)

- `@decaf-ts/for-angular/agent` (4 component `.ts`: `AgentTranslateFallbackPipe`, and
  `DcfChatComposerComponent` in the composer) stays: `src/ui/agent`'s composer names its outputs
  `send`/`stop`/`atQuery`/`atNavigate`/`atPick`/`atDismiss`, while `at-file-composer.component.html`
  binds `sendEvent`/`stopEvent`/`atQueryEvent`/`atNavigateEvent`/`atPickEvent`/`atDismissEvent`, so
  a switch to `@harness/agent` changes the moved composer. The base bundle already holds 166 library
  `src/agent/` sources. Follow-up: `TICKET-21-12-2026-12`.
- `@decaf-ts/for-angular/files` appears only in doc comments (`index.ts`, `public-api.ts`,
  `services/AtFileService.ts`, `utils.ts` `@example` lines) -> `@harness/files`.
- `@decaf-ts/for-angular` root (12 imports) stays: the library root is not removed.
