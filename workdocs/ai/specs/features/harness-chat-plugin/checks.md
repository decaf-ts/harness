# Harness chat plugin checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p src/frontend/tsconfig.app.json --noEmit`; `npx tsc -p src/frontend/tsconfig.spec.json --noEmit`; `npx eslint src tests/unit/structure tests/unit/frontend plugins/workspaces plugins/providers plugins/voice $(ls -d plugins/chat 2>/dev/null)`
Run fe: `npm run test:frontend`
Run jest: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/(structure|frontend|ui)/" --verbose`
Run live: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/integration/server/chat-plugin.test.ts --verbose`
Plan: `.specs/features/harness-chat-plugin/plan.md`

Base commit: `4c8f1a73` (`refactoring`), worktree `.claude/worktrees/harness-chat-plugin`, branch `spec/harness-chat-plugin`.

The title of every new test starts with the id of its check (`C5 ...`), so the proof lines below are the titles to write. Before the first change, the implementer runs the `Build:` line and `Run fe` at the base commit and records every failure in `REPORT.md`: known at 2026-12-23 are 4 frontend failures (3 in `harness-path-input`, 1 in `chat-message-editor`, `BUG-23-12-2026-02`) and `npm run lint`, which scans the built `angular-lib` (`BUG-23-12-2026-18`): the `Build:` line lints the folders this work touches instead, and it was green on 2026-12-23. A failure that is not in that record is new.

40 checks in 6 slices · 6 one-way doors · 0 open, of which 0 block

## Checks

### S1 - the workspace no longer depends on the agent folder

**C1** - `WorkspaceService` works with a fake `HARNESS_CHAT_ENGINE` and no `AgentChatService` provided: sending, cancelling, resetting and configuring reach the fake with the same arguments as before (AC 1)
Proof: run fe | ✓ C1 the workspace service drives the chat through HARNESS_CHAT_ENGINE

**C2** - No file of `src/ui/harness` names `AgentChatService` or `DcfAgentChatComponent` (AC 1)
Proof: run jest | ✓ C2 src/ui/harness names no chat service nor chat screen class

**C3** - A reopened session, a command answer and a generated UI action each write their messages through `transcript()`; a running chat keeps its messages; `transcript()` returning `null` writes nothing and does not throw (AC 2)
Proof: run fe | ✓ C3 transcript writes: reopened session, command, generated UI action, running chat, no transcript

**C4** - With an untranslated key each of the 8 components outside the agent folder that use the fallback pipe shows its fallback text, and none imports the pipe from the chat (AC 3)
Proof: run fe | ✓ C4 the fallback pipe of the library shows the fallback text
Proof: run jest | ✓ C4 no file outside the chat imports the fallback pipe from it

### S2 - the chat is a plugin

**C5** - The booted server lists `chat` as active in `GET /plugins`, with no model, controller or tool registered by it (AC 4)
Proof: `npm --prefix plugins/chat run build`
Proof: run live | ✓ C5 the chat plugin is active and registers no table, route or tool

**C6** - With `PLUGINS__DISABLED__0=@decaf-ts/harness-chat` the plugin stays active (AC 5)
Proof: run live | ✓ C6 the disabled list does not reach the chat plugin

**C7** - The disable route and the remove route answer 409 for `chat` (AC 6)
Proof: run live | ✓ C7 disabling and removing the chat plugin answer 409

**C8** - `plugins.generated.ts` holds `ChatPlugin`, and only `app.config.ts` and the two transports name `@decaf-ts/harness-chat` in `src/frontend/src/app` (AC 7)
Proof: run jest | ✓ holds the plugins that have src/ui/plugin.ts
Proof: run jest | ✓ C8 only app.config and the two transports name the chat plugin

**C9** - Every Tailwind class of every `theme.ts` under the `ui` of the chat and workspaces plugins has a rule in the compiled global stylesheet; the test also fails on a planted theme folder that no `@source` covers (AC 8)
Proof: run jest | ✓ C9 the compiled stylesheet holds every class of the chat and workspaces themes
Proof: run jest | ✓ C9 a theme outside the sources is reported

### S3 - everything on screen moves and nothing changes

**C10** - Table-driven over the 27 components: folder, class, tag and export of `@decaf-ts/harness-chat/ui` match the table of the plan (AC 9)
Proof: run jest | ✓ C10 the 27 chat components have the folder, class, tag and export of the plan

**C11** - No `.ts`, `.html`, `.scss`, `.css` or `.mjs` file under `src`, `plugins/*/src` and `tests` names an old tag or class of the 26 that change, `tests/fixtures` apart (AC 10)
Proof: run jest | ✓ C11 no file names an old chat tag or class

**C12** - The lint rule reports `src/ui` importing `@decaf-ts/harness-chat/ui` and `/ui/shell`, accepts `/shared`, accepts both in the two frozen places only, and reports the chat `ui` importing a `backend` folder or `src/frontend` (AC 11)
Proof: run jest | ✓ C12 import rules between src/ui and the chat plugin

**C13** - At the last commit of slice 3, the specs of the moved components and of the screen differ from the base only in import lines, class names, tags and paths, and pass; the reviewer reads that diff with `git diff -M <base>..<slice 3>` (AC 12)
Proof: run fe | ✓ C14 the skill chip opens skill.source
Proof: run jest | ✓ C13 the moved specs hold at least the tests they had

**C14** - A click on a `/name` chip calls the opener with that name, and the entry `skill.source` is contributed by the chat plugin with `showInLauncher` false (AC 14)
Proof: run fe | ✓ C14 the skill chip opens skill.source
Proof: run fe | ✓ C14 the chat plugin contributes skill.source hidden from the launcher

**C15** - Each moved folder has at least as many `data-testid` hooks as its old folder had at the base commit of the standards tests, read through a map of the 27 pairs of paths; a pair whose old path holds no file fails (AC 13)
Proof: run jest | ✓ C15 no moved folder lost a data-testid hook

**C16** - With the microphone entry of the voice plugin the composer shows its component; without it, the disabled button (AC 15)
Proof: run fe | ✓ C16 the composer shows the voice microphone, or the disabled button without it

**C17** - The two components of the providers plugin and the model selector resolve the mark with `resolveProviderMark` of `@decaf-ts/harness-chat/shared` (AC 16)
Proof: run jest | ✓ C17 provider marks come from the shared contracts of the chat

### S4 - tool rows look like the skill row

**C18** - A closed tool row has the icon, the label, the target and then the chevron, in that order in the DOM, on the shared line classes; the edit row has its two counters; running and failed show their status text (AC 17)
Proof: run fe | ✓ C18 the closed tool row is the shared line, for every kind

**C19** - Opened, each kind renders one `ngx-decaf-card` with its title and a bounded text block: shell, edit, read, search and generic (AC 18)
Proof: run fe | ✓ C19 the opened tool row is a library card with a bounded text block, for every kind

**C20** - The open skill row has one `ngx-decaf-card` and its name in one `ngx-decaf-badge`; its theme holds no border, radius or background of a card or chip of its own (AC 19)
Proof: run fe | ✓ C20 the skill card and its chip are library components

**C21** - `skill-row`, `tool` and `telemetry` import the line and the block from `ui/theme/line.ts`, and no theme of the chat repeats either string (AC 20)
Proof: run jest | ✓ C21 one source for the line and the text block

**C22** - Enter and Space on a tool row and on a skill row open and close it; `aria-expanded` follows, and `aria-controls` is the id of an element in the page while it is open (AC 21)
Proof: run fe | ✓ C22 rows open with Enter and Space and name their card

**C23** - A failed call shows the failed status in the row and the error text in the danger token inside the card, for shell, edit and generic (AC 22)
Proof: run fe | ✓ C23 a failed call shows its status and its error

**C24** - `harnessWorkspaceToolTheme`, wherever it lives after the split, overrides none of the slots of the line, the card or the text block (AC 23)
Proof: run jest | ✓ C24 the screen theme does not repaint the tool rows

### S5 - the chat stands alone

**C25** - No file under `plugins/chat/src` names `WorkspaceService`, `HARNESS_WORKSPACE_API` or `Router` (AC 24)
Proof: run jest | ✓ C25 the chat plugin does not know the workspace nor the router

**C26** - With a host written in the test and no `WorkspaceService`, the chat renders two messages, and sending "hello" calls `sendMessage` once with "hello" (AC 25)
Proof: run fe | ✓ C26 the chat renders and sends with any host

**C27** - Allow calls `answerApproval('a1', true, undefined)`; the text "use pnpm" calls `answerApproval('a1', false, 'use pnpm')`; a poll with the same request keeps the typed text (AC 26)
Proof: run fe | ✓ C27 approval answers: allow, deny with text, text kept across a poll

**C28** - With `approvalSecret` set to `token` or to `pin`, the form of that secret shows and saving "secret" calls `submitApprovalSecret('secret')` once (AC 27)
Proof: run fe | ✓ C28 the secret form saves through the host

**C29** - Table-driven over the 8 actions - model, provider, effort, fast mode, auto-compact, favourite, rollback, fork - each gesture calls its host action once with its argument (AC 28)
Proof: run fe | ✓ C29 every choice of the user calls its host action once

**C30** - `/` opens the command menu and `@` the file search; arrows move, Enter chooses and Escape closes, on both (AC 29)
Proof: run fe | ✓ C30 the slash menu works with the keyboard
Proof: run fe | ✓ C30 the file search works with the keyboard

**C31** - `/model`, `/permission`, `/feedback`, a skill and a typed command each reach the same service or host action as before the split (AC 29)
Proof: run fe | ✓ C31 every kind of command reaches its action

**C32** - `DcfHarnessWorkspacesChatComponent` shows the folder, the branch seat, the counters, the approval selector, the microphone and the missing-provider message with its link (AC 30)
Proof: run fe | ✓ C32 the workspace binding fills the footer and the composer

**C33** - The chat column keeps a chosen width across a new instance and returns to the default when it is cleared (AC 31)
Proof: run fe | ✓ C33 the chat width is kept and restored

**C34** - `WorkspacePageModel` mounts `DcfHarnessWorkspacesChatComponent` in `main`, and `HarnessWorkspaceChatComponent` is named nowhere (AC 30)
Proof: run jest | ✓ C34 the page mounts the workspace binding

**C35** - The two components have at most 900 lines each, and the classes of the `/` and `@` logic each have a spec beside them (AC 32)
Proof: run jest | ✓ C35 the chat is split

### S6 - nothing is left behind

**C36** - No file outside `src/ui/agent` imports it or `@harness/agent`; `UNUSED.md` names every folder and file left there and `at-file-composer`, and names nothing that does not exist (AC 33)
Proof: run jest | ✓ C36 the agent folder holds only what UNUSED.md lists

**C37** - `AGENTS.md`, `DESIGN.md`, the two skills and `plugins/chat/AGENTS.md` name no old path, tag or class, and `PARITY.md` has a line for the plugin (AC 34)
Proof: run jest | ✓ C37 the documents name the chat plugin

**C38** - Every moved component folder has a README that names its new tag (AC 34)
Proof: run jest | ✓ C38 every chat component README names its tag

**C39** - The e2e and parity files name no old tag and transpile without errors (AC 35)
Proof: run jest | ✓ C39 e2e files are valid and name no old chat tag

**C40** - The whole frontend suite has no failure that is not in the baseline of `REPORT.md` (AC 12)
Proof: run fe | Test Files

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| doors (6) | shared contracts C12, C17 · chat engine C1, C3 · chat component C25, C26 · page binding C32, C34 · wiring C8 · locked C6, C7 | - |
| moved components (27) | C10, C15 and C38, table-driven over all 27 | - |
| engine members (8) | `running` C3 · `error` C1 · `sessionId` C1 · `configure` C1 · `send` C1 · `cancel` C1 · `reset` C1 · `transcript` C3 | - |
| host actions (16) | `sendMessage` C26 · `adoptSession` C31 · `selectModel` C29 · `selectProvider` C29 · `selectEffort` C29 · `selectFastMode` C29 · `selectAutoCompact` C29 · `toggleFavorite` C29 · `selectApprovalMode` C31 · `answerApproval` C27 · `submitApprovalSecret` C28 · `rollbackToMessage` C29 · `forkFromMessage` C29 · `refreshCommandTranscript` C31 · `loadFileIndex` C30 · `openProviders` C32 | - |
| tool kinds (6) | shell C19 · edit C19 · read C19 · search C19 · generic C19 · subagent C18 | - |
| transcript, AC 2 (5 examples) | reopened session C3 · command C3 · generated UI action C3 · running chat C3 · no transcript C3 | - |
| approval, AC 26 (3 examples) | allow C27 · deny with text C27 · poll while typing C27 | - |
| outside users of the agent folder (4) | providers C17 · voice C16 · `src/frontend` C8 · `src/ui/harness` C2 | - |
| startup assemblies (3) | application C8 · server boot C5 · spec `TestBed` C26 | - |

## Swept

- validation: existing - the 512-character limit of a denial reason stays in `WorkspaceService`, with its spec
- failure modes: C23, C28; a failed approval answer keeps the dock, existing spec of the screen
- idempotency: C27, C29 - one gesture, one call
- authorization: C7; C28 - the secret form
- concurrency: C3 - a running chat is not overwritten; C27 - a poll while the user types
- data lifecycle: C33; browser keys keep their names, existing specs of the queue and the favourites
- dependency failure: C3 - no transcript; C16 - the voice plugin off; C32 - no provider
- state transitions: C18, C22
- observability: n/a - no new log or metric in this change

## Handoff

- **Settled mid-build:** nothing is deleted; the unused parts are listed in `src/ui/agent/UNUSED.md` - user, 2026-12-23: "Não, não. Mas você deixa uma lista lá da raiz dele, ou uma análise com os componentes que a gente pode deletar e depois deleta"
- **Dispatched:** batch A
- **Boundary:** batch A done (S1, S2; C1-C9). Batch B starts with S3. Notes for it: the C2 test skips `src/ui/harness/workspaces/harness-workspace-chat/` (remove the exception after the move); `AgentChatService.transcript()` moves with the service; `plugin-list.test.ts` will need a chat contract for the imports of `app.config.ts` and the two transports.
- **Abandoned:** nothing
