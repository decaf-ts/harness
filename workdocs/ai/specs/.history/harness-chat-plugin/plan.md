# Harness chat plugin

**Approved**: 2026-12-23 - user: "a spec já está aprovada, depois você cria um worktree e delega subagents para implementar"

Waivers of the owner for this delivery: no planner (user: "Nem de planner, porque você já está mandando a spec planejada") and no browser validation by the agents (user: "não precisa de validação em browser, não. Validação em browser eu vou fazer").

Target repository: `/home/demerson/development/pdm/harness`. Written in `for-angular` and moved there before the build starts; every path below is relative to the harness repository unless it says otherwise.

## Problem

The chat of the harness is spread over three places and none of them owns it. Its elements live in `src/ui/agent`, a folder the owner calls an abandoned start ("o Thiago começou e flopou"): 24 of its components are on screen, and about 30 others are on no screen at all. The screen itself, `src/ui/harness/workspaces/harness-workspace-chat` (exists), is one component of about 1,700 lines with no input and no output. It draws the conversation, the composer, the `/` menu, the `@file` search, the approvals and the token form, and it also reads the workspace, the branch, the router and the models from `WorkspaceService`. No other screen can show a chat.

It breaks two standing rules of the repository: a plugin owns its UI (`workdocs/ai/project/instructions.md`, 2026-12-21), and the names and tags of new UI carry the plugin. Its tool rows and its skill row also paint cards and chips by hand, where the owner wants the library card, list and line with a light touch on top ("o ideal seria usar o card do DECAF e dar só uma personalizada em cima").

When this ships, the chat is one plugin, `plugins/chat`, with one chat component that any page can place. The Workspace page places it. The tool rows look like the skill row, and everything else on screen looks and behaves as it does today.

## Shape

It reuses the plugin layout of `plugins/dummy` and `plugins/voice`, the components that exist today, moved with `git mv`, and `ngx-decaf-card` and `ngx-decaf-badge` of the library; it writes no new chat element. The rules that change an outcome (what to send, which command runs, which approval is answered, what a tool row shows) stay in component and service classes with an Angular spec beside them, and the boundary rules in `tests/unit/structure`.

1. the Workspace page opens -> `WorkspacePageModel` (exists) mounts `DcfHarnessWorkspacesChatComponent` (door 4) in its `main` slot
2. `DcfHarnessWorkspacesChatComponent` (door 4), in `plugins/workspaces/src/ui/components/chat/`, builds the host object from `WorkspaceService` (exists), the workspace API and the router, and projects the footer, the approval selector and the microphone seat
3. `DcfHarnessChatComponent` (door 3), in `plugins/chat/src/ui/components/chat/`, draws the conversation and the composer from that host object and from `AgentChatService` (exists, moved), and hands every action back to the host
4. `WorkspaceService` (exists) stays in `src/ui/harness/workspaces` and drives the running chat through the token `HARNESS_CHAT_ENGINE` (door 2), which the application binds to `AgentChatService`
5. out: the same HTTP and event traffic as today, through `HarnessAgentChatTransport` (exists) and `HarnessAgentCommandTransport` (exists), bound by `provideHarnessChat` (door 5)

```mermaid
flowchart LR
    P["1. WorkspacePageModel"] --> A["2. DcfHarnessWorkspacesChatComponent"]
    A -->|host object| C["3. DcfHarnessChatComponent"]
    A --> W["4. WorkspaceService"]
    W -->|HARNESS_CHAT_ENGINE| S["AgentChatService"]
    C --> S
    S --> T["5. HarnessAgentChatTransport and HarnessAgentCommandTransport"]
    B["5. provideHarnessChat"] --> T
    B --> S
```

**Order of the build.** The order is part of the plan, because another order makes `src/ui` import a plugin halfway. Each step is one or more commits and ends green.

1. *Decouple, still in `src/ui`*: door 2; `DcfAgentChatComponent` stops being the source of a type (`['service']['chat']`); the users of `AgentTranslateFallbackPipe` outside `src/ui/agent` take the pipe of `@decaf-ts/for-angular`.
2. *Scaffold* `plugins/chat` and its wiring, empty.
3. *Move* everything in one mechanical slice: folders, classes, tags, imports, `harness-workspace-chat` included. No visual change and no change of behaviour.
4. *Redo* the tool rows and the skill row.
5. *Split* the moved screen into the chat and its Workspace binding.
6. *Close*: the list of what may be deleted, documents, structure and e2e tests.

**Names.** Class and tag follow `harness-ui-components`; a folder never repeats `chat`. Names of services, tokens and types (`AgentChatService`, `AgentChatModel`, `AGENT_CHAT_TRANSPORT`) do not change, nor do i18n keys, storage keys, `data-testid` and `data-slot` hooks.

| From `src/ui/agent/components/` | To `plugins/chat/src/ui/components/` | Class `DcfHarnessChat…Component` | Tag `ngx-decaf-harness-chat-…` |
| --- | --- | --- | --- |
| `chat-attachment-input` | `attachment-input` | `AttachmentInput` | `attachment-input` |
| `chat-attachment-preview` | `attachment-preview` | `AttachmentPreview` | `attachment-preview` |
| `chat-code-block` | `code-block` | `CodeBlock` | `code-block` |
| `chat-composer` | `composer` | `Composer` | `composer` |
| `chat-context-meter` | `context-meter` | `ContextMeter` | `context-meter` |
| `chat-conversation` | `conversation` | `Conversation` | `conversation` |
| `chat-greeting` | `greeting` | `Greeting` | `greeting` |
| `chat-icon` | `icon` | `Icon` | `icon` |
| `chat-markdown` | `markdown` | `Markdown` | `markdown` |
| `chat-message` | `message` | `Message` | `message` |
| `chat-message-actions` | `message-actions` | `MessageActions` | `message-actions` |
| `chat-mic-button` | `mic-button` | `MicButton` | `mic-button` |
| `chat-model-selector` | `model-selector` | `ModelSelector` | `model-selector` |
| `chat-navigation` | `navigation` | `Navigation` | `navigation` |
| `chat-reasoning` | `reasoning` | `Reasoning` | `reasoning` |
| `chat-reference-text` | `reference-text` | `ReferenceText` | `reference-text` |
| `chat-slash-commands` | `slash-commands` | `SlashCommands` | `slash-commands` |
| `chat-telemetry` | `telemetry` | `Telemetry` | `telemetry` |
| `chat-thinking-message` | `thinking-message` | `ThinkingMessage` | `thinking-message` |
| `chat-tool` | `tool` | `Tool` | `tool` |
| `harness-command-claim-chip` | `command-claim-chip` | `CommandClaimChip` | `command-claim-chip` |
| `harness-command-popup-select` | `command-popup-select` | `CommandPopupSelect` | `command-popup-select` |
| `harness-feedback-dialog` | `feedback-dialog` | `FeedbackDialog` | `feedback-dialog` |
| `harness-skill-source-preview` | `skill-source-preview` | `SkillSourcePreview` | `skill-source-preview` |

From `src/ui/harness`, into the same folder: `chat/skill-row` to `skill-row` (class and tag stay as they are), `chat/harness-at-file-picker` to `at-file-picker` (`DcfHarnessChatAtFilePickerComponent`), `workspaces/harness-composer-reference-chip` to `reference-chip` (`DcfHarnessChatReferenceChipComponent`).

The services, tokens and utilities these need go to `plugins/chat/src/ui/{services,tokens,helpers}` and to `plugins/chat/src/shared` (door 1). What stays in `src/ui/agent` is listed in Assumptions; its imports of what moved are pointed at `@decaf-ts/harness-chat/ui`, and nothing else changes in it.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `@harness/agent` keeps only what no screen uses and nobody outside it imports it; its users read `@decaf-ts/harness-chat/shared`, `/ui` or `/ui/shell`: `plugins/providers` (`resolveProviderMark`, 2 files), `plugins/voice` (mic button), `src/frontend` (`app.config.ts`, the 2 transports, the skill source panel), `src/ui/harness` (`harness-file-preview`, `preview-content`, `model-choice`, `workspace-queue-state`, `workspace.service`, `harness-session-transcript`) |
| stored data | nothing to migrate: the plugin remembers nothing on the server, and the browser keys (`dcf-harness-workspace-queue:<sessionId>`, `dcf-harness.chat.model-favorites` and the chat width) keep their names |
| readers | `WORKSPACE_FILES_CHAT` of the files plugin, the branch and microphone registries and `DcfHarnessComposerInsertService` stay in `@harness/ui` and keep working |

Data: none - no stored entity is read or written differently.

## Surface

None - no route is added or changed.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. contracts `src/ui` may import | `plugins/chat/src/shared/index.ts`, aliased `@decaf-ts/harness-chat/shared` in the three client tsconfigs: the model types, `AgentChatStagedAttachment`, `modelKey`, `resolveProviderMark`, `parseChatMarkdown` and the `ChatMarkdown*` types. No `@angular/*`, `node:*` or `@nestjs/*`. It is the only path of the plugin that `src/ui` may import, as `open-with` already does with `plugins/open-with/src/shared/contracts`; the frozen `src/ui/agent` and `src/ui/files/components/at-file-composer` are the only exceptions, until they are deleted | keep these files in `src/ui`: the chat would again be split in two folders |
| 2. how `WorkspaceService` reaches the chat | `src/ui/harness/workspaces/chat-engine.ts`: `HARNESS_CHAT_ENGINE: InjectionToken<HarnessChatEngine>`, with `running: Signal<boolean>`, `error: WritableSignal<string \| null>`, `sessionId: string`, `configure(c)`, `send(...)`, `cancel()`, `reset()` as `AgentChatService` declares them, and `transcript(): { messages: UIMessage[] } \| null` in place of the cast to `service.chat` | move `WorkspaceService` too: the right panel, the sidebar, the top bar and the terminal and files plugins use it from `@harness/ui`, and they would import a plugin |
| 3. the chat component | `<ngx-decaf-harness-chat [host]="host">` (`DcfHarnessChatComponent`). `HarnessChatHost` holds the signals `sessionId`, `models`, `selectedModel`, `selectedEffort`, `fastMode`, `autoCompact`, `favorites`, `contextReading`, `noProvider`, `queued`, `turns`, `approvalMode`, `pendingApproval`, `approvalSecret`, and the actions `sendMessage`, `adoptSession`, `selectModel`, `selectProvider`, `selectEffort`, `selectFastMode`, `selectAutoCompact`, `toggleFavorite`, `selectApprovalMode`, `answerApproval`, `submitApprovalSecret`, `rollbackToMessage`, `forkFromMessage`, `refreshCommandTranscript`, `loadFileIndex`, `openProviders`, each with the signature `WorkspaceService` has today. Projected places: `[chatComposerEnd]` and `[chatFooter]` | about 30 inputs and outputs: several actions return a promise the chat waits for, which an output cannot give |
| 4. who binds it to the page | `plugins/workspaces/src/ui/components/chat/`, `DcfHarnessWorkspacesChatComponent`, tag `ngx-decaf-harness-workspaces-chat`, exported by `@decaf-ts/harness-workspaces/ui` and mounted by `WorkspacePageModel` | keep it in `src/ui/harness`: `src/ui` would import the chat plugin |
| 5. application wiring | `provideHarnessChat({ transport, commands, skills, openSkill })` in `@decaf-ts/harness-chat/ui/shell`, called once in `app.config.ts`; it binds the four `AGENT_*` tokens, `AgentChatService` and `HARNESS_CHAT_ENGINE` | one provider per token in `app.config.ts`: the application would name the insides of the plugin |
| 6. the plugin cannot be turned off | `@decaf-ts/harness-chat` (id `chat`) in `DEFAULT_ENABLED_PLUGINS` and in `LOCKED_PLUGINS` | a switch: with the chat off the main page is empty |

- Nothing else in this change is hard to reverse
- On landing, the harness `workdocs/ai/specs/STATE.md` gets one `AD-NNN` per door, numbered after the last one there. The entry of door 4 supersedes the host component that `AD-066` names, and the entry of door 1 says that `ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` (chat inside one `plugins/harness-ui`) no longer holds for the chat

## Criteria

### S1: The workspace no longer depends on the agent folder (P1)

`src/ui` outside `agent` reaches the chat only through door 2.

**Acceptance Criteria**

1. WHEN `WorkspaceService` sends, cancels, resets, configures or reads the error, the session or the running state of the chat THEN it SHALL do it through `HARNESS_CHAT_ENGINE`, and no file of `src/ui/harness` SHALL name `AgentChatService` or `DcfAgentChatComponent`
2. WHEN a session is reopened, a command answers or a generated UI action finishes THEN `WorkspaceService` SHALL write the same messages into the chat as before the change, through `transcript()`
   - the chat is running → the messages are left alone; `transcript()` is `null` → nothing is written and nothing throws
3. WHEN a text key has no translation THEN the components of `src/ui/harness` and `src/ui/files` that use `AgentTranslateFallbackPipe` SHALL show the fallback text, with the pipe imported from `@decaf-ts/for-angular`

### S2: The chat is a plugin (P1)

`plugins/chat` exists in the layout of the repository, always on.

**Acceptance Criteria**

4. WHEN the server starts THEN `GET /plugins` SHALL list the plugin `chat` as active, and it SHALL register no table, no route and no tool
5. IF `PLUGINS__DISABLED__0=@decaf-ts/harness-chat` is set THEN the plugin SHALL stay active
6. IF a client asks to disable or remove the plugin THEN the server SHALL refuse it with 409, as it does for `core`
7. WHEN `npm run plugin-list` runs THEN `plugins.generated.ts` SHALL hold `ChatPlugin`, and the files that `src/frontend/src/app` lets name the plugin SHALL be only `app.config.ts` and the two transports
8. The compiled stylesheet of the application SHALL hold a rule for every Tailwind class of every `theme.ts` under `plugins/chat/src/ui` and `plugins/workspaces/src/ui`
   - `max-h-52`, used only in the chat → present; a class of a theme file whose folder no `@source` line covers → the test fails

### S3: Everything on screen moves and nothing changes (P1)

The components, their tags and the screen live in the plugin.

**Acceptance Criteria**

9. The 24 components of the table under Shape and the 3 from `src/ui/harness` SHALL exist at their new folder with the class and the tag of the table, exported by `@decaf-ts/harness-chat/ui`
10. The templates, TypeScript, styles and tests of the repository SHALL not name an old tag or class of that table, with `tests/fixtures`, the `.history` folders and the records of `PARITY.md` as the only exceptions
11. The files of `src/ui`, except the frozen `src/ui/agent` and `src/ui/files/components/at-file-composer`, SHALL import `@decaf-ts/harness-chat` only by `/shared`, and the files of `plugins/chat/src/ui` SHALL not import a `backend` folder nor `src/frontend`
    - `src/ui/harness/x.ts` importing `@decaf-ts/harness-chat/ui` → the lint rule reports it; importing `/shared` → it does not
12. WHEN the specs of the moved components and of the screen run at the end of this slice THEN they SHALL pass with only imports, class names, tags and paths edited
13. The number of `data-testid` hooks of each moved folder SHALL not be lower than that of its old folder in the commit before the move, and the standards tests `b7`, `b8`, `b11`, `b13`, `b14`, `b15` and `b16` SHALL read the old path as the baseline of the new one
14. WHEN the user clicks a `/name` skill chip THEN the right panel SHALL open the entry `skill.source` with the source of that skill, now contributed by the chat plugin and still absent from the launcher cards
15. WHILE the voice plugin is on the composer SHALL show its microphone, and WHILE it is off the disabled button SHALL show in its place
16. WHEN the providers page and the model selector draw the mark of a provider THEN both SHALL resolve it with `resolveProviderMark` of `@decaf-ts/harness-chat/shared`

### S4: Tool rows look like the skill row (P1)

One line, one card and one text block for skills and tools, on library components.

**Acceptance Criteria**

17. The closed row of a tool SHALL be the borderless line of the skill row: icon, label, target, then the chevron right after the text; the file edit row SHALL keep its `+N` and `-N` counters and a running or failed call its status text
18. WHEN the user opens a tool row THEN its content SHALL render inside `ngx-decaf-card`, with the title on top and the text in a monospace block that scrolls inside a bounded height
    - shell → the command on top, the output below; file edit → the path and the counters on top, the removed and added lines below; any other tool → the arguments and then the result
19. WHEN the user opens a skill row THEN its card SHALL be `ngx-decaf-card` and the name of the skill an `ngx-decaf-badge`, with the look the skill row has today
20. The line and the text block SHALL be one pair of class strings, in `plugins/chat/src/ui/theme/line.ts`, used by `skill-row`, `tool` and `telemetry`
21. WHEN the user presses Enter or Space on a row THEN it SHALL open or close, with `aria-expanded` following it and `aria-controls` naming the id of the card in the page
22. IF a tool call failed THEN its row SHALL show the failed status, and its open card the error text in the danger colour
23. The theme the screen passes to the tool rows (`harnessWorkspaceToolTheme`) SHALL not repaint the line, the card or the text block: every slot it still overrides is named in its JSDoc with the reason

### S5: The chat stands alone (P1)

Any page can place the chat; the Workspace page only binds it.

**Acceptance Criteria**

24. The files of `plugins/chat/src` SHALL not name `WorkspaceService`, `HARNESS_WORKSPACE_API` or `Router`
25. WHEN a component places `<ngx-decaf-harness-chat [host]="host">` with a host written in the test, and no `WorkspaceService` provided, THEN the chat SHALL render the messages, and sending "hello" SHALL call `host.sendMessage` once with that text
26. WHEN the user answers an approval THEN the chat SHALL call `host.answerApproval` once
    - Allow → `(id, true, undefined)`; the text "use pnpm" → `(id, false, 'use pnpm')`; the same request arriving again from a poll while the user types → the typed text stays
27. IF `host.answerApproval` leaves `approvalSecret` set THEN the chat SHALL show the form of that secret (`token` or `pin`), and saving SHALL call `host.submitApprovalSecret` with the typed text
28. WHEN the user picks a model, an effort, fast mode, auto-compact or a favourite, rolls back or forks THEN the chat SHALL call the matching action of the host once with the same arguments as today
29. WHEN the user types `/` or `@` THEN the menu of commands or the file search SHALL open, move with the arrows, choose with Enter and close with Escape, as today
30. The Workspace page SHALL show, through `DcfHarnessWorkspacesChatComponent`, the folder, the branch seat and the counters in the footer, the approval selector and the microphone in the composer, and the message for a missing provider with its link to the settings
31. WHEN the user resizes the chat column THEN the width SHALL be kept and restored as today
32. The two components SHALL each hold at most 900 lines: the `/` and `@` logic each lives in its own class under `plugins/chat/src/ui/services` or `helpers`, with a spec

### S6: Nothing is left behind (P2)

What is left is listed, and the documents and the tests agree with the code.

**Acceptance Criteria**

33. The folder `src/ui/agent` SHALL hold only the parts listed under Assumptions, still compiling and with their specs passing, no file outside it SHALL import it or `@harness/agent`, and `src/ui/agent/UNUSED.md` SHALL list every folder and file left there plus `at-file-composer`, each with who imports it, the tests and the texts that would leave with it, and the order in which to delete them
34. The files `AGENTS.md`, `DESIGN.md`, `PARITY.md`, the skills `harness-ui-components` and `harness-plugin`, `plugins/chat/AGENTS.md` and the README of each moved component SHALL name the new paths, classes and tags; the skill `harness-ui-components` SHALL give the components of the chat as an example of what a plugin owns
35. The e2e and parity files that name an old tag or path SHALL name the new one and still be valid TypeScript

## Out of scope

| Excluded | Why |
| --- | --- |
| Any visual change to the components other than the tool rows and the skill row | the owner listed what is redone; the rest was redone in the last days ("Nada do que está lá precisa ser mexido. No máximo, vai ter que mover") |
| Moving `WorkspaceService`, the sidebar, the top bar, the right panel or the terminal, files and git plugins | they do not belong to the chat; door 2 makes the move unnecessary |
| Renaming `AgentChat*` services, tokens and types, i18n keys, storage keys | public names; the owner asked for the tags and the place |
| Deleting the unused components | the owner keeps the decision for later; this delivery leaves the list |
| Two live chats on one page | `AgentChatService` is one instance of the application, as today |
| `harness-decisions`, `harness-plan-table`, `harness-rewind-confirm` and `session-activities` of `src/ui/harness/chat` | they are not elements of the running chat screen; the owner plans a round for that folder |
| The non-row variant of the tool component | no screen draws it |
| The `strip` variant of the telemetry component | no screen draws it |
| A settings page for the chat | the plugin remembers nothing on the server; the general preferences keep the chat options |
| Browser validation and screenshots | the owner does it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| What happens to the parts of `src/ui/agent` that no screen uses | they stay, frozen, and `src/ui/agent/UNUSED.md` lists each one with why it may be deleted: `agent-chat`, `agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar`, the 7 `chat-artifact*`, `chat-agent-step`, `chat-approval`, `chat-attachment-part`, `chat-header`, `chat-history`, `chat-history-item`, `chat-knowledge-base-selector`, `chat-message-editor`, `chat-nested-agent`, `chat-notification`, `chat-progress`, `chat-structured-object`, `chat-suggested-actions`, `chat-suggestion-dialog`, `chat-tool-orders`, `chat-tool-tracker`, `chat-tool-weather`, `chat-visibility-selector`, `chat-workflow-status`, the 2 models, `AgentChatFakeTransport`, and `at-file-composer` of `src/ui/files`. Nothing is deleted in this delivery | user: "Não, não. Mas você deixa uma lista lá da raiz dele, ou uma análise com os componentes que a gente pode deletar e depois deleta" | y |
| The plugin is locked on | door 6 | the owner was told ("O plugin de chat fica travado, sem poder desligar") and did not object; `instructions.md` asks for the owner's word on a new name there | n |
| Icon of a tool row | the icons it has today | not part of the request | n |
| The order of the chevron in the turn line of the telemetry | stays before the label | it was left so on 2026-12-23 and the owner did not ask to change it | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no binding source: the look of the tool rows is that of the skill row already in the product

## Skills

Repository skills, read by the implementer and the reviewer before the area is touched (`workdocs/ai/skills/<name>/SKILL.md`):

- `harness-plugin` - the plugin layout, the manifest, the slots and the checklist
- `harness-ui-components` - names, folders, wiring files of a plugin `ui`, colours
- `decaf-angular-component` - component contract, `theme.ts`, reuse of library controls
- `decaf-angular-styling` - Tailwind and size tokens, for the tool rows
- `decaf-code-smells` - hand-made cards (S1)
- `decaf-angular-testing` - specs of moved and split components
- `decaf-angular-pages` - the page model that mounts the chat

Global skills: `angular`, `typescript`, `vitest`; `code-reviewer` for the reviewer.

## Traps already found

- `ngx-decaf-card` overwrites a bound `[id]` with its own `uid`: bind `[uid]` and point `aria-controls` at it. `size="blank"` is always transparent, so the background goes in `className`.
- `src/frontend/src/global.scss` has unlayered rules: they force `height: 100%` on cards of the chat page (`h-auto!` answers it) and repaint `.dcf-card`, bordered inputs and gray utilities over any Tailwind class without `!`.
- Tests of the client take one path form per folder: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'` for a plugin and `'../ui/harness/**/*.spec.ts'` for `src/ui`. A wrong path runs nothing: read the number of files in the output.
- `angular-lib/` is git-ignored and `node_modules/@decaf-ts/for-angular` links to it: a new worktree has neither. Copy `angular-lib/` from the main checkout and make the link after the install; the published package may lack `disableAlways` of the approval card.
- Never run `npm run lib:sync`: it stops the owner's server on port 4210.
- `src/ui` files are read by other sessions too: the base commit of this work is recorded in `checks.md` when the build starts.

## After the delivery

Asked by the owner, outside the criteria: open a chat of the harness on the workspace of `for-angular` and ask the agent for one of each - shell that passes and one that fails, file read, search, file edit, several tools in a row, skill, approval, long answer with a list, a table and code - so the owner checks every element on screen.

Then the last task, in the same worktree and in a commit of its own (user: "Traduz aquilo ali pra inglês"): translate `plugins/gen-ui/skills/genui/SKILL.md` from Chinese to English. Only the prose changes: the frontmatter keys, the fence languages, the names of nodes, props and tools, the JSON of the examples and every rule and number stay. The tests that read the skill are found first (`grep -rn "skills/genui" tests plugins/gen-ui`) and pass afterwards; a phrase the server or a test looks for in Chinese is reported, not guessed.

## Sources

- conversation with the owner, 2026-12-23 - binding - scope, names, order, waivers
- `workdocs/ai/analisys/gen-ui-usage-in-src-ui-harness-23-12-2026.md` - non-binding - the survey of the same day - chain from the chat screen to the generated UI
