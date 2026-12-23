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
- implementer (batch B): not available
- implementer (batch C): not available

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

### Batch B

**Commits**

- `426ca7f9` test: close the notes of the review of batch A (`npm --prefix plugins/chat test` exits 0; C1 asserts the session id and the error; C3 tries the generated UI action with a running chat and with no transcript). The C9 note went with the move.
- `ef23ae8a` refactor: move the chat into its plugin (195 renames, `git diff -M` shows them as moves, lowest similarity of a spec 82%). The names and import paths were rewritten by a script.
- `7b7dd14d` test: prove the move (C10-C13, C15, C17).
- `c9ac1fe1` feat: `provideHarnessChat` (door 5).
- the report commit.

**Done**

- 27 components, 11 services, both token files, `agentMediaUrl` and the fallback pipe in `plugins/chat/src/ui`; `types`, `markdown`, `modelKey`, `providerMark` in `plugins/chat/src/shared`.
- `harness-workspace-chat` is `DcfHarnessWorkspacesChatComponent` (`ngx-decaf-harness-workspaces-chat`) in `plugins/workspaces/src/ui/components/chat/`, mounted by `WorkspacePageModel`.
- `src/ui/agent` and `at-file-composer` only had imports, names and tags changed. The sole deletion is `skill-source-panel.registration.ts`, replaced by the panel of the chat plugin.
- Lint rules: `src/ui` takes only `/shared` (the two frozen places apart); the chat `ui` imports no `backend` nor `src/frontend`.

**Checks closed**

- C10, C11, C12, C13, C15, C17: run jest, `tests/unit/structure/chat-move.test.ts`, 6 `✓` (titles as in `checks.md`).
- C14: run fe, `plugins/chat/src/ui/plugin.spec.ts`, `✓ C14 the skill chip opens skill.source`, `✓ C14 the chat plugin contributes skill.source hidden from the launcher`.
- C16: run fe, `workspaces/.../chat.component.spec.ts`, `✓ C16 the composer shows the voice microphone, or the disabled button without it (C33)`.

**Gates at the end**

- `tsc` x3 exit 0; `eslint` of the `Build:` line: 0 errors, the 1 old warning of `src/ui/gen-ui/schedule-data.ts`.
- `npm --prefix plugins/chat run build|test|lint`: exit 0.
- `Run fe`: `Test Files  2 failed | 297 passed (299)`, the 4 tests of the baseline and nothing else.
- `Run jest`: `Tests: 1 failed, 497 passed, 498 total`, the baseline `usage plugin structure > C48`.
- Live `chat-plugin.test.ts`, `harness-agent-chat-transport`, `tests/unit/plugins/gen-ui`: 174 passed.
- `ng build` of the client, to a temporary folder: exit 0, no warning.

**Decisions**

- DECISION FLAGGED FOR REVIEW: C15 compares each moved folder with the commit before the move (`426ca7f9`) vs the base of the standards tests (`11ac144`), as the text of C15 says - several old folders do not exist at `11ac144`, so the clause "a pair whose old path holds no file fails" could never pass; AC 13 names the commit before the move. The standards tests `b7`, `b8`, `b14`, `b15`, `b16` do read the old path at `11ac144`.
- DECISION FLAGGED FOR REVIEW: the proof of C16 is the existing C33 test of the screen with its title changed vs a new duplicate test - it already asserts both states.
- DECISION FLAGGED FOR REVIEW: the `skill.source` entry is a `@panel` of the chat plugin, loaded on demand, with `registrant` `chat` (was `skill-source`) vs keeping the registration file in `src/frontend` - C14 asks for the contribution, and C8 does not let that file name the plugin.
- DECISION FLAGGED FOR REVIEW: `provideHarnessChat` done in this batch vs later - no slice lists door 5, and the move already rewrote those lines.
- DECISION FLAGGED FOR REVIEW: `settings-empty-state.test.ts` excepts the model selector, the slash commands and the telemetry templates of the chat vs changing their empty states - they are menus and lists that moved as they were, and no visual edit is allowed.
- DECISION FLAGGED FOR REVIEW: C9 skips the icon names, the glyph map and `statusIcon` of the themes vs treating them as classes - they are data.
- DECISION FLAGGED FOR REVIEW: `plugins/chat/tsconfig.json` maps `@decaf-ts/harness/shared` to `lib/types/shared` vs moving `BuiltinCommandName` - the chat now builds only after the root build.
- DECISION FLAGGED FOR REVIEW: `workspace.service.spec.ts` got an `afterEach` that clears the approval token vs leaving it - the token leaked to `harness-api.approval.spec.ts` once the move changed which specs share a worker (3 new failures in the whole run).

**Deviations (files outside the plan, assertions changed)**

- `telemetry.component.spec.ts`: the upper-case tag name it expects is the new one.
- `at-file-migration.test.ts`, `file-preview-markdown.test.ts`, `CliLayoutModel.spec.ts` (C57), `plugin-list.test.ts`: the specifiers they expect or allow are those of the plugin; `plugin-list.test.ts` gained the chat contract and the one of `WorkspacePageModel`.
- `eslint.config.js` of the chat and workspaces plugins: unused names starting with `_` are allowed, as at the root, for the moved files.
- `src/ui/harness/public-api.ts`: the chat exports left, `turnTelemetryByMessage` entered.
- `jest.config.cjs`: the three aliases of the chat. `package.json` of chat and workspaces: optional peers, `package-lock.json` by hand.
- New: `plugins/chat/src/ui/{panels,provide}.ts`, `plugin.spec.ts`, `tests/unit/frontend/harness-ui/chat-moved-folders.ts`.

**C13, tests in each moved spec before / after** (34 specs, 603 / 603)

- `components/attachment-input/attachment-input`: 27 / 27
- `components/attachment-preview/attachment-preview`: 27 / 27
- `components/code-block/code-block`: 16 / 16
- `components/command-claim-chip/command-claim-chip`: 2 / 2
- `components/command-popup-select/command-popup-select`: 4 / 4
- `components/composer/composer`: 43 / 43
- `components/context-meter/context-meter`: 2 / 2
- `components/conversation/conversation`: 19 / 19
- `components/feedback-dialog/feedback-dialog`: 3 / 3
- `components/greeting/greeting`: 15 / 15
- `components/icon/icon`: 14 / 14
- `components/message-actions/message-actions`: 38 / 38
- `components/message/message`: 32 / 32
- `components/model-selector/model-selector`: 16 / 16
- `components/reasoning/reasoning`: 14 / 14
- `components/reference-chip/reference-chip`: 2 / 2
- `components/reference-text/reference-text`: 17 / 17
- `components/skill-row/skill-row`: 15 / 15
- `components/skill-source-preview/skill-source-preview`: 8 / 8
- `components/slash-commands/command-menu`: 9 / 9
- `components/slash-commands/slash-commands`: 28 / 28
- `components/telemetry/telemetry`: 23 / 23
- `components/thinking-message/thinking-message`: 15 / 15
- `components/tool/tool`: 20 / 20
- `helpers/agent-translate-fallback.pipe`: 5 / 5
- `helpers/agentMediaUrl`: 3 / 3
- `services/AgentChatLegacyChatTransportAdapter`: 8 / 8
- `services/AgentChatService`: 28 / 28
- `services/GraphRunAgentChatTransport`: 15 / 15
- `services/agentEnvelopeChunks`: 24 / 24
- `services/agentEnvelopeFold`: 49 / 49
- `services/harness-client-commands.service`: 2 / 2
- `services/harness-command-directory.service`: 6 / 6
- `workspaces:components/chat/chat`: 54 / 54

**Not done or not verified**

- Nothing was opened in a browser.
- The `@module` paths in the comments of the moved files still name the old folders; `AGENTS.md`, `PARITY.md`, the skills and the READMEs beyond names and tags are batch E.
- Services keep their `harness-` file names.

**Documented symbols:** `SKILL_SOURCE_PANEL_ID`, `SkillSourcePanel`, `ChatPlugin`, `provideHarnessChat`, `HarnessChatProviderOptions`, `MOVED_FROM`, `baselineOf`, the module comments of the new files.

**Tokens:** not available.

STATUS B: DONE

### Batch C

**Commits**

- `2fa9c6c6` fix: the first note of `REVIEW-B.md`. The rules catch a relative path into `plugins/chat/src/(ui|backend)`, `import()` (`no-restricted-syntax`, as `no-restricted-imports` does not see it) and `@decaf-ts/harness*/backend` from the chat `ui`. C12 tries the three.
- `064d7ce7` feat: tool and skill rows (S4), tests in the same commit.
- the report commit.

**What changed and why**

- `plugins/chat/src/ui/theme/line.ts`: the line and the text block, used by `skill-row`, `tool` and `telemetry`.
- Skill row: the hand-made card and chip are `ngx-decaf-card` and `ngx-decaf-badge`.
- Tool row (`variant="row"` only): the borderless line, the chevron after the text, one library card for every kind, with the title on top. The card variant is untouched.
- `harnessWorkspaceToolTheme`: only `diffAdd` and `diffRemove` remain, so the diff lines keep the tint of the screen.
- Fixed on the way: every tool row built its content id from the last value of a global counter, so rows could share one id.
- The group "Ran N tool calls" was not changed: nothing in the specs showed it broken (spacing not seen in a browser).

**Checks closed**

- C18, C19, C22, C23: run fe, `tool.component.spec.ts`, 4 `✓` (titles as in `checks.md`).
- C20: run fe, `skill-row.component.spec.ts`, `✓ C20 the skill card and its chip are library components`.
- C21, C24: run jest, `tests/unit/structure/chat-tool-rows.test.ts`, 2 `✓`.
- Contrast: `tests/unit/frontend/harness-ui/chat-rows-contrast.test.ts` `✓`: `fg`, `fg-muted`, danger and success on `bg-1`, `fg` on `bg-2` and on both diff tints, 4.5:1 or better in both palettes. Computed from the tokens; the badge colours come from the library and the global stylesheet and are not in it.
- Before the change, the two new jest files: `Tests:       2 failed, 1 passed, 3 total`.

**Gates at the end**

- `tsc` x3 exit 0; `eslint` of the `Build:` line with `plugins/chat`: 0 errors after one fix in the new test, the 1 old warning of `src/ui/gen-ui/schedule-data.ts`.
- `Run fe`: `Test Files  2 failed | 297 passed (299)`, `Tests  4 failed | 3927 passed (3931)`: the 4 of the baseline.
- `Run jest`: `Tests:       1 failed, 500 passed, 501 total`: the baseline `usage plugin structure > C48`. C12 needs the `NODE_OPTIONS` of the `Run jest` line (dynamic import of the ESLint config).
- `ng build` of the client, to the job temporary folder: exit 0.

**Decisions**

- DECISION FLAGGED FOR REVIEW: `line.ts` also holds the two card class strings (`chatCardHost`, `chatCard`) vs the line and block only - the three rows use the same card surface.
- DECISION FLAGGED FOR REVIEW: the badge paints the chip (`color="light"`, `shape="rounded"`) vs overriding its theme to copy the old chip - C20 forbids an own chip surface. The background stays `bg-2` through the gray rule of `global.scss`; corner and vertical padding are those of the badge.
- DECISION FLAGGED FOR REVIEW: tool text blocks are now `max-h-52` and `text-sm` (were `max-h-80`, `text-xs`) vs keeping the old sizes - AC 20 asks for one block with the skill row.
- DECISION FLAGGED FOR REVIEW: the subagent row loses its warning-coloured icon, its 22 px height and the status pushed to the right vs keeping them - they repaint the shared line.
- DECISION FLAGGED FOR REVIEW: the chevron of a tool row is always visible (was on hover) and label, icon and target take the muted colour of the line, the target in monospace - the look of the skill row.
- DECISION FLAGGED FOR REVIEW: the error of a failed call has its own block at the bottom of the card (`data-slot="error"`) and `resultText` no longer falls back to it vs showing it in the output or result pane - AC 22 for every kind, without printing it twice.

**Deviations (files outside the plan, assertions changed)**

- `skill-row.component.spec.ts`: the theme slot table gained `cardHost`, `cardContent` and `chipText`; nothing removed.
- The 22 px subagent height and the old body classes had no assertion.
- New tests: `chat-rows-contrast.test.ts`, `chat-tool-rows.test.ts`.
- `workdocs/ai/artifacts/BUG-23-12-2026-22`: the class of the telemetry count badge does not reach the badge (not fixed, the telemetry keeps its look).

**Not done or not verified**

- Nothing was opened in a browser: the look, the spacing inside the tool group and both palettes are for the owner.
- The skill row README still has the old test command and place (batch E).

**Documented symbols:** `chatLine`, `chatBlock`, `chatCardHost`, `chatCard`, `IHarnessChatSkillRowTheme` (new slots), `DcfHarnessChatSkillRowComponent`, `DcfHarnessChatToolComponent`, `resultText`, `harnessWorkspaceToolTheme`, `dynamicImportRule`, the headers of the two new tests.

**Tokens:** not available.

STATUS C: DONE

