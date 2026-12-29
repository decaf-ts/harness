# Implementer, slice 7B: opening the conversation between two agents

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 7 of this spec is approved and merged in your base, and so is slice 11 of Teams (`DcfHarnessAgentsRunConversationComponent` has the input `sessionId`, and `plugins/agents/src/ui/panels.ts` exists). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** From the row that says whom an agent asked, the person opens the conversation in which the other one answers, and reads it while it goes on.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit.

1. `workdocs/ai/specs/features/teams/SCREENS.md`, whole; `workdocs/ai/specs/features/agents-talk/plan.md`, criteria 75 to 78.
2. The base, before the first line: `workdocs/ui-ux-proposal/images/chat-decisions.png` and `workdocs/ui-ux-proposal/mockups/chat-decisions.html`: the row of a tool, and the transcript.
3. How Teams opens the conversation of a card: `orchestration.conversation` in `plugins/board/src/ui/slots.ts`, its registry, the window in the board page, and the panel in `plugins/agents/src/ui/panels.ts`. This slice does the same for the Workspace.
4. `plugins/workspaces/src/ui/slots.ts` (`entryOf`, `WORKSPACE_SLOTS`) and `components/harness-workspace-topbar-host/workspace-topbar.registry.ts`; `components/chat/chat.component.ts` and `.html`.
5. `plugins/chat/src/ui/components/tool/tool.component.html` (75 to 115) and `.ts`; `message/message.component.html` (88 to 156); `chat/chat.component.html` (123 to 145); `chat/host.ts`.

## Map of the screen

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `chat-decisions`: the tool row, opened | the end of the body of the row of an agent | `ngx-decaf-button` `type="button" fill="outline" size="small"`, `data-testid="chat-tool-open-talk"`, in a row `flex justify-end`, a new slot `bodyActions` of the theme of the tool | `bodyActions` | `harness.workspace.tools.openTalk` | the button of `plugins/agents/src/ui/components/pane/pane.component.html:29-40` |
| `chat-decisions`: the transcript | a window over the page | `ngx-decaf-harness-modal` `size="large" [(open)] [title]`, `data-testid="workspace-talk-window"`, with no footer | none | the title is the name of the agent | the window "Open conversation" of the board page (Teams, slice 11) |
| the messages in it | the body of the window | `ngx-decaf-harness-agents-run-conversation`, by the slot `workspace.conversation`, with `ngComponentOutlet` and the input `sessionId` | of the component | - | the same |
| "Run inspector" at the side | - | not drawn: the box of the conversation has what runs | - | - | - |

States: reading → the component says it, as in the board; no message yet → the text of the component; the task or the conversation is gone, or the reading failed → `ngx-decaf-alert` `color="danger" [closable]="false" [animated]="false" [translatable]="false"` with the button "Try again" (`harness.workspace.common.retry`); a limited device reads it as it reads any conversation; the agents plugin cannot be turned off.

## What to build

**The action, in the chat.** It emits the id of the task and knows nothing else.
- `tool.component.ts`: `readonly openTalk = output<string>()` and `talkTaskId = computed(...)`: for a row of kind `subagent` that did not fail, `taskId` of its parsed output when it is a text, else `null`. The button is there only with an id **and** the input `readonly canOpenTalk = input(false)`. So the row of `task_talk`, of `task_code` and of `subagent_spawn` with an agent have it, and one of before, with no `taskId`, has none.
- `message.component`: the input `canOpenTalk` and the output `openTalk` pass through to its two `ngx-decaf-harness-chat-tool`.
- `HarnessChatHost` gains `/** Opens the conversation in which an asked agent works; absent: the action is not drawn. */ openTalk?(taskId: string): void;`. `chat.component.html` gives `[canOpenTalk]="!!host().openTalk"` and `(openTalk)="host().openTalk?.($event)"`.

**The slot, in the workspaces plugin.** `components/chat/conversation.registry.ts` (new), a copy of `workspace-topbar.registry.ts` with one entry, the last one registered. `WORKSPACE_SLOTS` gains `"workspace.conversation": (entry) => entry.injector === null ? undefined : registerWorkspaceConversationEntry(entryOf(entry))`; the comment of the file and `README.md` name it.

**The window**, in `plugins/workspaces/src/ui/components/chat/chat.component.*`: `openTalk(taskId)` reads `GET /tasks/:id` by `HarnessUiApi.task(id)` (add it to `harness-api.service.ts` when it is not there: `Observable<TaskView>`), takes `sessionId`, `kind` and `agentProfileId`, and opens the window with the component of the slot and `{ sessionId }`. The title is the name of the agent, from `HARNESS_CHAT_AGENTS` or the profiles the API gives, else `harness.workspace.tools.openTalk`. An older answer never replaces a newer one. `Escape` and the button of the window close it, and the focus goes back to the button that opened it. Another conversation on the page closes it.
The window writes nothing: it has no composer, and the only requests are readings.

**The agents plugin**: one more `@panel` in `plugins/agents/src/ui/panels.ts`, `id: "agents.talk-conversation"`, `pluginId: "agents"`, `slot: "workspace.conversation"`, the `title` of the panel of `orchestration.conversation` beside it, `component: "DcfHarnessAgentsRunConversationComponent"`, with the same `components` entry; listed in `panels` of `plugin.ts`.

| Key (`src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `harness.workspace.tools.openTalk` | Open the conversation | Abrir a conversa |
| `harness.workspace.tools.openTalkFailed` | This conversation cannot be read. | Não foi possível ler esta conversa. |

## Tests first

`tool.component.spec.ts` (add): "opens the conversation only of an agent that was asked" (the three tools with a `taskId`, one with none, a refused one, a host that cannot).
`plugins/chat/src/ui/components/chat/chat.component.spec.ts` (add): "a host without openTalk draws no action".
`plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` (add): "opens the conversation of the asked agent"; "the window only reads" (0 text boxes; a fake API that fails on any method that is no reading); "says that it cannot be read" (`404`, a failure, then Try again); "another conversation closes the window"; "Escape gives the focus back".
`plugins/workspaces/src/ui/plugin.spec.ts` and `plugins/agents/src/ui/plugin.spec.ts` (add): the slot and the panel are there, in the way these files prove the others.
`tests/integration/server/agent-talk.test.ts` (add): "a limited device reads the conversation of a talk as it reads any other".

## Checks

```bash
npm --prefix plugins/chat run build && npm --prefix plugins/workspaces run build && npm --prefix plugins/agents run build
npm run test:frontend -- '../../../plugins/chat/src/ui/components/**/*.spec.ts' '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/integration/server/agent-talk.test.ts tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts   # all pass
git diff <base>..HEAD -- plugins | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing
```

## Documentation in the same change

README of the tool, the message, the chat (`openTalk`) and the chat of the Workspace; `workdocs/ai/skills/harness-plugin/SKILL.md`, the slot `workspace.conversation` beside `orchestration.conversation`; `PARITY.md`.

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

- A new component that draws messages.
- Writing to the conversation of an asked agent from the window.
- A link of a plugin to another: the component comes by the slot.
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
3. Write `workdocs/ai/reports/REPORT-agents-talk-7B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
