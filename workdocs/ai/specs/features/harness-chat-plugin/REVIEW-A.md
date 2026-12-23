# Review A - harness chat plugin, batch A (S1, S2; C1-C9)

**APPROVED**

Range: `git diff -M bb3fad03..ad1624b1`, at head `ad1624b1`. No refusing finding. No sensitive data found in the diff.
The look was not seen in a browser: the owner checks it.

## Runs

| Run | Result | Against the baseline |
| --- | --- | --- |
| `tsc` x3 (`./node_modules/.bin`) | exit 0 | same |
| `eslint` of the `Build:` line, with `plugins/chat` | 0 errors, 1 warning (`src/ui/gen-ui/schedule-data.ts`) | same |
| `npm run test:frontend` | 298 files (2 failed), 4 tests failed | exactly the 4 baseline tests (`chat-message-editor`, 3 `harness-path-input`); `buffers.spec.ts` passed this time |
| jest `structure|frontend|ui` | 69 suites (1 failed), 492 tests (1 failed) | the baseline one (`usage plugin structure > C48`) |
| jest live `chat-plugin.test.ts` | 3 passed | - |
| jest `server|plugins` | 4 failed, 4 skipped, 1523 passed | as `REPORT.md`; `boot-config.test.ts` (touched) passes; the failures are `creator-scaffold` (service key of the workspace settings) and `with-ai-dependency-edge` (vendored package absent), neither caused by this diff (`BUG-23-12-2026-20`) |
| `npm --prefix plugins/chat run build` and `lint` | exit 0 | - |

`npm run build` of the root was not rerun: `lib/` was built at 14:09 and no file of `src/backend` is newer.

## Findings

Blocker: none. Major: none.

## Notes

- `plugins/chat/package.json:44` - `npm --prefix plugins/chat test` fails: the plugin has `jest.config.cjs` but no `tests/` folder. Proof: the run prints `testRegex: /tests/... - 0 matches`; expected exit 0. Fix: add `--passWithNoTests` to `test`, as `test:unit` has.
- `tests/unit/structure/chat-plugin-structure.test.ts:100` - C9 is vacuous for the chat half today: `plugins/chat/src/ui` has no theme file, so removing its `@source` line would not fail it. Fix in batch B: assert at least one theme of each of the two folders.
- `src/ui/harness/workspaces/workspace.service.spec.ts:465` - C1 does not assert `sessionId` nor `error`, although the coverage table of `checks.md` gives both to C1. `tsc` and the absence of an `AgentChatService` provider do cover the wiring. Fix: assert the id a send without an active session uses, and one error written to the engine.
- `src/ui/harness/workspaces/workspace.service.spec.ts:477` - C3 tries "running chat" only for a command and a reopened session, and "no transcript" only for a command; the generated UI action is not tried in either state.
- `README.md:42` and `:134` - still say 35 plugin packages, and the `build:plugins` row does not list `chat` (the row already lacked other plugins). Batch E.
- `PARITY.md` - no line for the new plugin yet; `AGENTS.md` asks for it on every change, the plan moves it to the close (C37).
- `POST /plugins/chat/disable` answers 500 `No installed harness plugin named "chat"`: the route is keyed by package name, `core` answers the same, and the package name answers 409 as AC 6 asks. Not from this diff.
- The lock of the chat is still `Confirmed: n` in the plan, and `instructions.md` now records it. The skill `harness-plugin` says a new locked name needs the owner's word: confirm it before closing.
- AC 1 is met for `WorkspaceService`; "no file of `src/ui/harness` names `AgentChatService`" is met only after the screen leaves in S3.

## Flagged decisions of `REPORT.md`

| Decision | Verdict |
| --- | --- |
| C2 skips the chat screen folder | Sound. Temporary; batch B must remove the exception (already in the handoff). |
| C7 proves removal with `loader.remove` | Sound. The controller has no remove route, and `harness_plugins` calls the loader. |
| `at-file-composer` takes the pipe of the library | Sound. An import-only edit; AC 3 counts 8 with it. The library pipe resolves as the old one (`instant`, fallback when the result is the key or there is no `TranslateService`). |
| `restoreSessionHistory` takes a `HarnessChatEngine` | Sound. No caller, and nothing may be deleted. Its `null` guard has no test. |
| The plugin declares the capability `panels` | Sound. S3 adds the panel. |

## Extra cases tried

1. Real boot with `enabledPlugins: []`, a patch that disables and uninstalls the chat, and `PLUGINS__DISABLED__0` set on the first run: `chat` stays `enabled`, `active`, `locked`; the disable route answers 409 by package name and the state does not change.
2. Regexes of C2, C4 and C8 against planted strings: a multi-line relative import of the pipe, a dynamic `import()` of the chat and an `import("@harness/agent").AgentChatService` type are all caught. C4 misses a deep alias such as `@harness/agent/i18n/x`, which no file uses.
3. Against the base: `GraphTranslateService.key` compared with the library pipe (above); `AgentChatService.reset()` keeps the same `Chat` instance, so a held `transcript()` stays valid.

## Checks

| Check | Verdict |
| --- | --- |
| C1 | weak - `sessionId` and `error` not asserted |
| C2 | proven, with the screen folder excepted until S3 |
| C3 | proven, with the two gaps in the notes |
| C4 | proven |
| C5 | proven |
| C6 | proven |
| C7 | proven |
| C8 | proven |
| C9 | weak for the chat (no theme yet); proven for the workspaces themes and the planted theme |

## Method

`code-reviewer` skill (universal and TypeScript rules). Scripts: score 85, "approve with suggestions"; the only item is a loose `any` in `fallback-pipe.spec.ts`. Skills of the plan read: `harness-plugin`, `harness-ui-components`, `decaf-angular-testing`; the others (styling, component, code smells, pages) were not read, as batch A changes no component look, structure or page. The plugin follows the layout of `plugins/dummy` and `plugins/voice` (no `tests/` folder is the one gap) and cannot be turned off.

Tokens: not available.

VERDICT A: APPROVED
