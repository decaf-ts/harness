# Harness chat plugin - report

**Base commit:** 4c8f1a73

## Playbook

refactoring with two redone components. Route: spec. No planner run: the orchestrator session wrote the plan from the conversation with the owner.

## Trace

- Of the 137 source files of `src/ui/agent`, 69 are needed (about 11,800 lines): 24 components, 11 services, the 2 token files, `types.ts`, the fallback pipe and 4 utilities. The rest serves `agent-chat`, which no screen draws and which the harness used only as a type.
- Users outside the folder: `plugins/providers` (2 files), `plugins/voice` (1), `src/frontend` (4), `src/ui/files` (4), `src/ui/harness` (13).
- `src/ui/harness` reaches the running chat from `WorkspaceService`, which stays: the right panel, the sidebar, the top bar and the terminal and files plugins read it from `@harness/ui`.

## Decision

Decouple first, then one mechanical move, then the visual change, then the split. Moving component by component would make `src/ui` import a plugin between two commits, and mixing the move with the split would leave no way to prove that nothing changed.

## Complexity

**9** - 40 checks, 6 one-way doors, about 11,800 lines moved and a 1,700-line component split; the main screen of the product. It runs in batches with a handoff between them.

## Tokens

- implementer (batch A): not available

## Execution

### Batch A

**Baseline** (at `bb3fad03`, docs only on top of base `4c8f1a73`, before any change)

- `Build:` line (without `plugins/chat`, which did not exist): all four commands exit 0.
- `Run fe`: 297 files (2 failed, 295 passed), 3914 tests (4 failed, 3910 passed).
  - `DcfChatMessageEditorComponent > renders library components for every control and state`
  - `DcfHarnessPathInputComponent > [C1] writes the typed text to value and emits it, clearing included`
  - `DcfHarnessPathInputComponent > [C40] closes the list before the modal after the clear button of the field`
  - `DcfHarnessPathInputComponent > [C27] empties the name with the clear button of its input, and only the name`
- `Run jest`: 68 suites (1 failed), 487 tests (1 failed): `usage plugin structure > C48 uses the library and the tokens` (not in the 2026-12-23 record; it is in this one).
- Setup: the worktree had no `src/frontend/node_modules` link (git-ignored), so no stylesheet compiled and both runs failed at first. Created `src/frontend/node_modules -> ../../node_modules`, as the main checkout has it.

**Commits**

- `143d66dd` refactor: reach the running chat through `HARNESS_CHAT_ENGINE` (S1)
- `a1c5f11e` feat: scaffold the chat plugin, on and locked (S2)
- `921e9374` test: keep the fallback pipe tests where the structure rules want them
- the report commit

**Done**

- S1: `src/ui/harness/workspaces/chat-engine.ts` (door 2); `WorkspaceService` and `harness-session-transcript.ts` use it; `AgentChatService.transcript()` added; `app.config.ts` binds the token; the 8 components outside the agent folder take `AgentTranslateFallbackPipe` from `@decaf-ts/for-angular` (4 in `src/ui/harness`, 4 in `src/ui/files`; `skill-row` already did).
- S2: `plugins/chat` with an empty bundle and `ChatPlugin`; three client tsconfigs, `tailwind.css`, `build:plugins`, root `package.json` and `package-lock.json` (by hand), `node_modules/@decaf-ts/harness-chat` link, default and locked lists, `AGENTS.md` module map.

**Checks closed**

- C1, C3: run fe, `workspace.service.spec.ts` `✓ C1 the workspace service drives the chat through HARNESS_CHAT_ENGINE`, `✓ C3 transcript writes: ...`
- C2, C4 (jest), C8, C9: run jest, `tests/unit/structure/chat-plugin-structure.test.ts`, all `✓`; `✓ holds the plugins that have src/ui/plugin.ts`
- C4 (fe): `src/ui/harness/workspaces/fallback-pipe.spec.ts`, 8 cases `✓`
- C5, C6, C7: run live, `Tests: 3 passed, 3 total` (needs `npm run build` and `npm --prefix plugins/chat run build`)

**Gates at the end**

- `Build:` line with `plugins/chat`: three `tsc` and `eslint` exit 0 (one old warning in `src/ui/gen-ui/schedule-data.ts`). The four commands were run from `./node_modules/.bin`, because the shell hook of this machine rewrites `npx tsc`.
- `Run fe`: 298 files (3 failed), 3924 tests (5 failed): the 4 of the baseline and `plugins/files/src/ui/helpers/buffers.spec.ts`, which passes alone (`BUG-23-12-2026-21`).
- `Run jest`: 69 suites (1 failed), 492 tests (1 failed): the one of the baseline (`BUG-23-12-2026-19`).
- `tests/unit/(server|plugins)/`, run because shared config changed: 1531 tests, 4 failed, 4 skipped; none in a file this batch touched (`BUG-23-12-2026-20`, not run at the base commit).

**Decisions**

- DECISION FLAGGED FOR REVIEW: the C2 test skips the chat screen folder vs failing until S3 - AC 1 and C2 ask that `src/ui/harness` name no `AgentChatService`, and the screen that injects it only leaves in S3. Batch B removes the exception.
- DECISION FLAGGED FOR REVIEW: C7 proves removal with `loader.remove` vs a remove route - the server has no plugin remove route; the `harness_plugins` tool calls the loader.
- DECISION FLAGGED FOR REVIEW: `at-file-composer` also takes the pipe of the library vs leaving the frozen folder - AC 3 counts 8 components only with it.
- DECISION FLAGGED FOR REVIEW: `restoreSessionHistory` (no caller) now takes a `HarnessChatEngine` vs deleting it - nothing is deleted in this delivery.
- DECISION FLAGGED FOR REVIEW: the chat plugin declares the capability `panels` only vs none - S3 adds the `skill.source` panel.
- Still open from the plan: the lock of the chat (`Assumptions`, confirmed `n`); `instructions.md` now names it among the locked plugins.

**Deviations (files outside the plan, assertions changed)**

- `tests/unit/frontend/harness-ui/at-file-migration.test.ts` C5: asserted the pipe from `@harness/agent`; AC 3 moves it to the library. Title and import path changed, nothing removed.
- `tests/unit/structure/agents-module-map.test.ts`: 35 plugin folders to 36. `plugin-list.test.ts`, `boot-config.test.ts`: `chat` added to the expected lists.
- `workspace.service.spec.ts`, `harness-workspace-chat.component.spec.ts`: the fake is provided on `HARNESS_CHAT_ENGINE`.
- `workdocs/ai/project/instructions.md`, `AGENTS.md`: locked and default lists, module map.
- `npm run build` rewrites `src/frontend/src/environments/environment.ts` (port 3480 to 3080); restored, not committed.

**Not done or not verified**

- Nothing was opened in a browser and no `ng build` of the application ran.
- `PARITY.md`, `STATE.md` (the `AD-NNN` entries) and the skills: batch E.
- A server already running needs `npm run build` and `npm run build:plugins` before it lists `chat`.

**Documented symbols:** `HarnessChatEngine`, `HARNESS_CHAT_ENGINE`, `AgentChatService.transcript`, `WorkspaceService` (header), `restoreSessionHistory` (param), `chatBundle`, `ChatPlugin`, the module comments of `plugins/chat/src`, `DEFAULT_ENABLED_PLUGINS` and the config type.

**Tokens:** not available.

STATUS A: DONE
