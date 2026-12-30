# Review B - harness chat plugin, batch B (S3; C10-C17; notes of REVIEW-A)

**APPROVED**

Range: `git diff -M 0c40a588..2d8b344f`, at head `2d8b344f`, clean tree before this file. No refusing finding. No sensitive data found.
The look was not seen in a browser: the owner checks it.

## Runs

| Run | Result | Against the baseline |
| --- | --- | --- |
| `tsc` x3 (`./node_modules/.bin`) | exit 0 | same |
| `eslint` of the `Build:` line, with `plugins/chat` | 0 errors, 1 warning (`src/ui/gen-ui/schedule-data.ts`) | same |
| `npm run test:frontend` | 299 files (2 failed), 3926 tests (4 failed) | exactly the 4 baseline tests |
| jest `structure\|frontend\|ui` | 70 suites (1 failed), 498 tests (1 failed) | the baseline one (`usage plugin structure > C48`) |
| `npm --prefix plugins/chat run build\|test\|lint` | exit 0 | - |
| `ng build` of the client, head and base `0c40a588`, outside the repository | both succeed; initial total 14.38 MB at base, 14.31 MB at head | - |

The live suite was not rerun: no check of C10-C17 names it.

## Silent-failure probes

- **Hunks of moved files** (specs included), with names, tags and import paths normalised: only class names, tags and JSDoc names differ. No template, style, i18n key, storage key, `data-testid` or `data-slot` changed beyond that.
- **Compiled stylesheet, base against head:** the only class selectors missing are `.claude` (a path in a source comment, not a rule) and `.ordinal` (a word of `markdown.ts`, which left the scanned text). No class of a template or theme was lost.
- **Old tags and classes:** none in `src`, `tests` (fixtures apart), e2e, SCSS or `global.scss`. `global.scss` selects the screen by `data-testid="workspace-chat"`, kept. The mask icons use absolute `/assets/...` addresses, unaffected by the move.
- **Providers:** `provideHarnessChat` holds the same six providers, in the same environment injector, as the lines it replaced. `AgentChatService` is provided once (the other `providers: [AgentChatService]` is the unused `agent-chat`, as before). The plugin injector of `chat` has no providers, so `skill.source` resolves the root instances.
- **`skill.source`:** the `components` key matches `component`; the right panel passes the request data (`name`) to a loaded component the same way; nothing reads the old registrant `skill-source`.
- **First load:** no component of `plugins/chat` is reachable from `ui/shell.ts`.

## Findings

Blocker: none. Major: none.

## Notes

Not fixed here: the dispatch allows this file only.

- `eslint.config.js:182` and `plugins/chat/eslint.config.js:25` - the new rules match package specifiers and `../backend|frontend` only. Proof (ESLint API, `no-restricted-imports` reported?): from `src/ui/harness`, `import ... from "../../../plugins/chat/src/ui/public-api"` -> false, `import("@decaf-ts/harness-chat/ui")` -> false (`export * from` -> true); from the chat `ui`, `@decaf-ts/harness-chat/backend` -> false. Expected by AC 11: true. No such import exists at this head. Fix: add `plugins/chat/src/(ui|backend)` to the `src/ui` pattern and `@decaf-ts/harness[^/]*/backend` to the chat one.
- `plugins/chat/src/ui/provide.ts:11` - `shell.ts` reaches components through the `@harness/ui` barrel, although its comment says nothing there may import one. No effect on the bundle: `app.config.ts` already imported that barrel.
- `plugins/chat/src/ui/panels.ts:33` - the `import()` of the preview makes no separate chunk, as the `./ui` barrel imports it statically. It was static before, too.
- `README.md:1205` - still says `ngx-decaf-chat-composer`; `README.md:750` still says `@harness/agent` chat composer. The root README is not in the list C37 checks, so batch E will not be caught by a test.
- `plugins/voice/src/ui/components/mic-button/README.md:5,7,31` - host `harness-workspace-chat`, `@harness/agent` beside the new tag, and the old spec name.
- `plugins/chat/src/ui/components/reference-chip/README.md:17` - names `harness-composer-reference-chip.component.spec.ts`.
- `src/ui/harness/workspaces/harness-file-preview/theme.ts:6` - comment says the parser is in `@harness/agent`.
- `@module` comments of the moved files name the old folders (already in `REPORT.md`, batch E).
- No spec calls `provideHarnessChat`; the types and the reading above are its only proof.
- The quality scripts print `BLOCK, 0/100`: they do not follow renames (+34084 lines), and the "secrets" and "SQL injection" hits are unchanged lines of moved files. A scan of the added lines of the diff found nothing.

## Flagged decisions of batch B

| Decision | Verdict |
| --- | --- |
| C15 compares with the commit before the move | Sound. AC 13 says so, and old folders do not exist at `11ac144`; the standards tests still read the old paths there. |
| C16 is the existing screen test, retitled | Sound. It asserts voice on, off and none. |
| `skill.source` as a `@panel` of the chat | Sound. Same id, order, icon, keys and launcher flag. |
| `provideHarnessChat` in this batch | Sound. |
| `settings-empty-state.test.ts` excepts three chat templates | Sound. Exact files, moved as they were. |
| C9 skips icon names, glyphs and `statusIcon` | Sound. They are data, and the base/head stylesheet comparison agrees. |
| The chat `tsconfig.json` maps `@decaf-ts/harness/shared` to `lib/types/shared` | Sound, with its stated cost: root build first. |
| `afterEach` clears the approval token | Sound. Test isolation only. |

## Notes of REVIEW-A

Closed: `npm --prefix plugins/chat test` exits 0; C9 asserts a theme in each plugin; C1 asserts session id and error; C3 tries the generated UI action with a running chat and with no transcript; the C2 exception is gone. Still open for batch E: `README.md` package count, `PARITY.md` line.

## Extra cases tried

1. Base and head client builds compared by the class selectors of the compiled stylesheet.
2. Lint rules against a relative path, a dynamic import and a `/backend` specifier (first note).
3. Static import graph from `ui/shell.ts` in the build stats.

## Checks

| Check | Verdict |
| --- | --- |
| C10 | proven |
| C11 | proven for code; documents are outside it (notes) |
| C12 | weak - relative, dynamic and `/backend` imports pass |
| C13 | proven by the diff reading; the test alone only counts the tests |
| C14 | proven - chip to opener, and the contribution; the loader and the `app.config.ts` opener were checked by reading |
| C15 | proven |
| C16 | proven |
| C17 | proven |

## Method

`code-reviewer` skill; skills of the plan read: `harness-plugin`, `harness-ui-components` (the styling, component, testing and pages skills were not, as batch B changes no look or structure). CodeGraph answered from the main checkout's index, so it was used for orientation only.

Tokens: not available.

VERDICT B: APPROVED
