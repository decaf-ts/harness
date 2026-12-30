# Implementer, slice 9: a room, on the screen

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 7B and 8 of this spec are approved and merged in your base (`openTalk` and the room routes exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The person makes a room in the section "Agents", names agents with `@`, and reads who answered. The menu of the room says who is there and who answers when nobody is named.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit. Also `accessibility-audit` (global).

1. `workdocs/ai/specs/features/teams/SCREENS.md`, whole; `workdocs/ai/specs/features/agents-talk/plan.md`, criteria 64 to 68.
2. The base, before the first line: `workdocs/ui-ux-proposal/images/workspace-light.png` and `workdocs/ui-ux-proposal/mockups/workspace.html`: the transcript where "Mara V.", "Harness" and "Browser QA" speak, each with its name and hour.
3. `plugins/chat/src/ui/components/message/message.component.html` (1 to 50) and `.ts` (143 to 208, `avatarName` 268), `theme.ts` (119 to 140); `plugins/chat/src/ui/components/chat/chat.component.html` (118 to 195) and `theme.ts` beside it (`messageTheme`).
4. `plugins/workspaces/src/ui/helpers/harness-session-transcript.ts` (`sessionTranscript`); `src/frontend/src/app/transport/harness-event-mapping.ts` (`foldEvent`, `foldAssistantMessage`); `plugins/chat/src/ui/services/AgentChatService.ts`, `agentChatMessagesFromUI` (570), and where an envelope becomes metadata of a message there; `plugins/chat/src/shared/types.ts` (262 to 302, 530 to 560).
5. `plugins/workspaces/src/ui/helpers/conversation-menu.ts`; the section "Agents" of slice 2; `plugins/chat/src/ui/components/greeting/`, its README.

## Map of the screen

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `workspace-light`: avatar, name and hour over an answer ("Browser QA 12:09") | over each answer in a room | `ngx-decaf-harness-chat-message`, the one there, with `[showMeta]="!!message.author"`, `[avatar]="message.author ? 'default' : 'none'"`, `[roleLabel]="message.author?.name ?? null"`, `[createdAt]` as today, `(openTalk)` | `avatar`, `meta`, `role` of the theme of the message | the name of the agent | `plugins/chat/src/ui/components/message/message.component.html:15-46`; differs: the avatar is the icon `robot`, because the component draws an icon and not initials |
| *ours:* what the agent did for this answer | right end of the name line | `ngx-decaf-button` `type="button" fill="clear" size="small"`, `data-testid="chat-message-open-talk"`, only with `author.taskId` | `meta` | `harness.workspace.tools.openTalk` (slice 7B) | the same button in the row of a tool, slice 7B |
| the badge beside the name (the name of the model, "passed") | - | not drawn: the model is in the information of the turn, and a room has no state of success | - | - | - |
| the message of the person ("Mara V.") | transcript | as in every conversation of ours, with no name | - | - | `chat.component.html:122` |
| the answer that is being written | under the last message | the turn header that exists ("Working for Ns"), by `turn/start` of the room | - | - | `ngx-decaf-harness-chat-telemetry`, `chat.component.html:190` |
| the empty conversation | the middle of the page | `ngx-decaf-harness-chat-greeting`, the one there, with its text replaced by the one of the room through the host | the same | `harness.workspace.room.empty` | the greeting of a new conversation |
| the composer: "@ files" | composer | the menu of `@` that exists: it already lists the agents | - | - | `plugins/chat/src/ui/components/at-file-picker/` |
| the composer: the model | - | not drawn in a room: `modelSeat` `none` | - | - | slice 2 |
| `workspace-light`: "Agent mode" | the approval mode, in the composer | `ngx-decaf-harness-workspace-approval-selector`, no change: it is the ceiling of every agent | - | - | `plugins/workspaces/src/ui/components/chat/chat.component.html:72` |
| `workspace-light`: a session in the list | the section "Agents" of the side menu, after the main conversations | `ngx-decaf-harness-workspaces-row`, with `ngx-decaf-icon name="users" [size]="14" aria-hidden="true"` before the title, in a copy of the template `forkMark`, `data-testid="sessions-list-room-icon"` | `forkIcon` | hidden text `harness.sessionsList.room.mark` | `plugins/workspaces/src/ui/components/row/row.component.html:140-151` |
| "+ New session" at the foot | the menu of the button of the section | first row of `store.agentItems()`: `{ id: "new-room", icon: "users", label: "harness.sessionsList.room.new" }`, and the first agent after it gets `separatorBefore: true` | - | the same | slice 2 |
| the menu of a session | the `...` menu of the row | two rows with `children`, before "Rename": `room-agents` and `room-lead` | - | keys below | `plugins/workspaces/src/ui/helpers/conversation-menu.ts` ("Open in") |

States: a room with nobody → the greeting text; the agents cannot be read → the two rows of the menu are `disabled` with the title `harness.sessionsList.agents.error`; an agent of the room that was deleted → its row has the text `harness.sessionsList.room.gone` and can be taken out; a refused message → its text stays in the composer and the reason is the error line of the chat; an archived room → as any archived conversation.

## What to build

**Who said it.** `AgentChatMessageView` and the metadata of a message gain `author?: { id: string; name: string; taskId?: string }`. The button of the name line gives the output `openTalk` of slice 7B with `author.taskId`. It comes from `payload.source` of an `assistant/message` when `source.kind` is `agent`, in the two paths:
- history: `sessionTranscript`, in the metadata of the message;
- live: `foldAssistantMessage` puts `author` in the payload of the envelope, and the service that turns the envelope into a message puts it in the metadata, where `durableMessageId` goes.
`agentChatMessagesFromUI` copies it to the row. A message with no `source` gives no `author`, and its markup does not change: prove it with the snapshot-free assertion of the spec that exists (`[showMeta]` false, `[avatar]` none).

**The host of the chat.** `modelSeat` takes `"none"` too: the selector is not drawn. `HarnessChatHost` gains `readonly emptyText?: Signal<string | null>` ("Text key of an empty conversation; absent is the greeting"), used by the greeting in place of its text. In the workspaces plugin: a session with `room` gives `none` and `harness.workspace.room.empty`.

**The list.** `room?: { members: string[]; lead?: string }` in `SessionSummary` and in the two `HarnessSession` declarations. The server gives the rooms in the group `agents` of page 1 (slice 8), and `put` of `session-pages.ts` sends a new row with `room` there too. `buildGroup`: the rows of `partitioned.rest` with `room` go to `agentRows`, after the ones of agents, each part in its order; never to `unpinnedRows`. `IHarnessSessionRow` gains `room?`. A room whose title is `ROOM_DEFAULT_TITLE` (`@decaf-ts/harness/shared`) is drawn with the text `harness.sessionsList.room.untitled`.
The section is drawn also when there is a room and no agent is left: its condition of slice 2 already counts `agentRows`.

**The store.** `newRoom()`: `HarnessUiApi.createRoom({ workspaceId })` → `sessionSelected` and `refresh()`. `updateRoom(row, patch)`: `HarnessUiApi.updateRoom(id, patch)`, then `refresh()`; a failure → the toast. The agents of the menu come from the answer of slice 2.
`conversationMenu(row, actions, options)`: `options` gains `roomAgents?: readonly { id: string; name: string; gone: boolean }[]`, and the actions `takeOut(row, agentId)` and `chooseLead(row, agentId)`. Only for a row with `room`:
- `room-agents`, icon `users`, label `harness.sessionsList.room.agents`; a child for each agent: `literal`, icon `robot`, `action: { icon: "x", label: "harness.sessionsList.room.takeOut", params: { name } }`; the click on the row itself does the same. With nobody: `disabled`;
- `room-lead`, icon `message-circle`, label `harness.sessionsList.room.lead`; a child for each agent with `checked` on the one that answers now (`lead`, else the first). With nobody: `disabled`.
Fork, export, archive, pin, unread, rename and delete stay as in any conversation.

**A refused message.** `conversation.service.ts`, `sendMessage`: when the server answers `400`, `403`, `404` or `409` for a room, the draft goes back to the composer by `keepDraft` as for a first message that failed, and `chat.error` has the text of the server. Names: `RoomEmptyError` (`400`), `AgentPausedError` (`409`), `ComputerOnlyError` (`403`: a limited device named an agent that is not in the room).

**`HarnessUiApi`**: `createRoom(body)`, `updateRoom(id, patch)`.

| Key (`src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `harness.sessionsList.room.new` | New room | Nova sala |
| `harness.sessionsList.room.untitled` | New room | Nova sala |
| `harness.sessionsList.room.mark` | Room | Sala |
| `harness.sessionsList.room.agents` | Agents in the room | Agentes na sala |
| `harness.sessionsList.room.takeOut` | Take {name} out | Tirar {name} |
| `harness.sessionsList.room.lead` | Who answers when nobody is named | Quem responde quando ninguém é chamado |
| `harness.sessionsList.room.gone` | Agent deleted | Agente excluído |
| `harness.workspace.room.empty` | Name an agent with @ to bring it into the room. | Chame um agente com @ para trazê-lo para a sala. |

## Tests first

`message.component.spec.ts` (add): "says who answers only when there is an author".
`chat.component.spec.ts` (add): "a room has no model to choose"; "an empty room says how to bring an agent".
`harness-session-transcript.spec.ts`, `harness-event-mapping.spec.ts` and `AgentChatService.spec.ts` (add): "the author of an answer, live and read again, is the same".
`plugins/workspaces/src/ui/components/pinned/pinned.component.spec.ts` (add): "makes an empty room". `harness-session-list.model.spec.ts` (add): "a room is only in the section of the agents" (pinned, fork, a new one by a notice). `row.component.spec.ts` (add): "the menu of a room" (taking out, choosing, nobody, one that was deleted).
`plugins/workspaces/src/ui/services/conversation.service.spec.ts` (add): "a refused message of a room keeps its text" (`400`, `403` and `409`).

## Checks

```bash
npm --prefix plugins/chat run build && npm --prefix plugins/workspaces run build
npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/**/*.spec.ts' 'src/app/transport/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
git diff <base>..HEAD -- plugins src/frontend | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing
```

## Documentation in the same change

README of the message (author), the chat (`modelSeat`, `emptyText`), the greeting, `pinned`, `row` and `list`; `workdocs/5-HowToUse.md`, in the section of slice 5, at most 15 lines about rooms; `PARITY.md`.

### Rules of a screen (all of them, always)

`workdocs/ai/specs/features/teams/SCREENS.md` holds whole; read it before the first line. In short:
- The base decides what is there, in which order and where. Colour, font, size and components are the ones that exist. This slice makes **no new component**: it uses, or gives one more input to, the ones of the map. A part you cannot draw with them is `STATUS: BLOCKED - <the part>`.
- Never a native `<input`, `<select`, `<textarea` or `<button` in a line you add. Never a class name of your own as a styling hook. Classes only in `theme.ts`, as Tailwind utilities and `var(--dcf-harness-*)` tokens copied from the slot the map names, with the `dark:` pair where that slot has one. No colour literal, no size of your own, no `style` attribute, no `styles:`.
- Action buttons at the right, the main one last. Every action works by keyboard. Text contrast of 4.5:1 or more in light and dark. It holds at 390 px.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A window to make or to change a room.
- A name over the messages of the person, or over the answers of an ordinary conversation.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-9.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
