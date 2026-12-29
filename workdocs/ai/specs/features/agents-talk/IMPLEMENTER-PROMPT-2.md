# Implementer, slice 2: the agents in the side menu

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec is approved and merged in your base, and so is slice 7 of Teams (`plugins/workspaces/src/ui/components/pinned/pinned.component.ts` has the inputs `rows`, `titleKey`, `folded`, `testId` and `hideEmpty`, and `services/session-pages.ts` has the signal `orchestrations`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The side menu of the Workspace has a section "Agents": the conversations the person keeps with agents, each with what its agent does now, and a button to talk to any agent. The composer of such a conversation shows the model of the agent.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit. Also `accessibility-audit` (global).

1. `workdocs/ai/specs/features/teams/SCREENS.md`, whole.
2. The base, before the first line, in this order: `workdocs/ui-ux-proposal/images/workspace-light.png` and `workdocs/ui-ux-proposal/mockups/workspace.html` (the list of sessions at the left); `workdocs/ui-ux-proposal/images/studio-agents.png` and `workdocs/ui-ux-proposal/mockups/studio-agents.html` (the library at the left).
3. `workdocs/ai/specs/features/agents-talk/plan.md`: criteria 11 to 18, "Screens".
4. `plugins/workspaces/src/ui/components/pinned/`, whole: since slice 7 of Teams it draws the sections "Pinned" and "Orchestrations", by its inputs `rows`, `titleKey`, `folded`, `testId` and `hideEmpty`. In this page it is **the section component**; `components/conversations/conversations.component.html`; `components/list/harness-session-list.model.ts` (`buildGroup`); `services/session-pages.ts`, whole: the list is read by page, and the browser holds only the pages it read; `components/row/row.component.html`; `services/session-list.store.ts` (`sessions`, `handleShowMore`, `requestRowFocus`); `helpers/session-list-theme.ts`.
5. `plugins/core/src/ui/components/menu/README.md`.
6. `plugins/agents/src/ui/components/pane/pane.component.ts`, `menuItems` (179) and `services/agents.service.ts`.
7. `plugins/chat/src/ui/components/chat/host.ts` and `chat.component.html`, lines 436 to 460; `plugins/workspaces/src/ui/components/chat/chat.component.ts`, where `chatHost` is made.

## Map of the screen

| Part of the base | Region | Component, and its props | Classes | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- | --- |
| `workspace-light`: title of a group ("Today") | side menu, after "Pinned", before "Orchestrations" | `ngx-decaf-harness-workspaces-pinned` `[sessionGroup]="group" [rows]="group.agentRows" titleKey="harness.sessionsList.section.agents" [folded]="store.foldedAgents()" (toggleEvent)="store.handleToggleAgents()" testId="sessions-list-agents" [agents]="true"`; inside, `ngx-decaf-button` `[unstyled]="true"` and `ngx-decaf-icon` as it already has | `sectionHeader`, `sectionHeaderButton`, `sectionChevron`, `sectionTitle` | `harness.sessionsList.section.agents` | `plugins/workspaces/src/ui/components/pinned/pinned.component.html:4-17` |
| `studio-agents`: the "+" beside the title of the library | right end of that heading | `ngx-decaf-button` `type="button" [unstyled]="true" [className]="theme.iconButtonCompact" [ariaLabel]`, with `ngx-decaf-icon name="message-circle-plus" [size]="16" aria-hidden="true"`, `[ariaHasPopup]="'menu'"`, `[ariaExpanded]`, `data-testid="sessions-list-agents-add"` | `iconButtonCompact` | `harness.sessionsList.agents.talk` | `plugins/workspaces/src/ui/components/list/list.component.html:67-77` |
| `studio-agents`: "Filter agents" and the rows of the library (initials, name, line of the role) | the menu under that button | `ngx-decaf-harness-menu` `[open]`, `[anchor]`, `[searchable]="true"`, `label`, `[items]`, `testId="sessions-list-agents-menu"`, `(selectEvent)`, `(closeEvent)`; a row is `{ id: agentId, label: name, literal: true, icon: "robot", title: role }` | the ones of the menu | `label="harness.sessionsList.agents.choose"` | `plugins/workspaces/src/ui/components/row/row.component.html:106-117`; differs: the menu draws an icon in place of the initials, and the role is the tooltip, because the menu has one line for each row |
| `workspace-light`: a row (mark of the state, title, time) | the section | `ngx-decaf-harness-workspaces-row` `[sessionRow]` | the ones of the row | the title is the name of the agent | `pinned.component.html:31` |
| `workspace-light`: "running · 3 agents" under the title | the place of the state at the left of the row (`statusSlot`) | the ones of `statusSlot`: `statusSpinner` for works, `statusDot` with `statusDotWarning` for waits, nothing drawn for rests | the same | hidden text, table below | `row.component.html:123-138`; differs: our row has one line, so what it is busy with is the `title` of the row |
| `workspace-light`: "New session" at the foot | - | not drawn: the action of the side menu exists | - | - | - |
| more rows | under the 5th row | `ngx-decaf-button` `[unstyled]="true" [className]="theme.overflowButton"` | `overflowButton` | `harness.sessionsList.sessions.more`, which exists | `plugins/workspaces/src/ui/components/conversations/conversations.component.html`, the button `sessions-list-more` |
| the model beside the composer (`chat-decisions`: the name of the model) | the composer | `ngx-decaf-harness-chat-model-selector`, the one there, with `[disabled]` | the same | - | `plugins/chat/src/ui/components/chat/chat.component.html:444` |
| `studio-agents`: the actions of the chosen agent, at the right of the head | Settings, Agents, the `...` menu of the head | one more item of `menuItems`, the first: `{ id: "talk", icon: "message-circle", label: "agents.talk.action", disabled, run }` | - | `agents.talk.action` | `plugins/agents/src/ui/components/pane/pane.component.ts:179-198` |

States of the section: reading for the first time → nothing is drawn, as the section of the orchestrations; no agent → no section; agents and no conversation → the heading, the button and the text `harness.sessionsList.agents.empty` in the slot `emptySection`; failure → under the heading `ngx-decaf-alert` with `color="danger" [closable]="false" [animated]="false" [translatable]="false" [message] [buttons]` as `agents-load-error` in `plugins/agents/src/ui/components/list/list.component.html:3-12`, the button "Try again", and the rows stay; an archived conversation → in no part of the menu, which shows none; collapsed rail → the side menu is not there; the agents plugin cannot be turned off.

## What to build

**The section component**, `ngx-decaf-harness-workspaces-pinned`, gains **one** input, `agents = input(false)`. Everything else comes by the inputs of slice 7 of Teams, with the values of the map. With `agents`, and only then, it draws also, in this order:
1. in the heading, at the right, the button of the map and its menu, with `store.agentItems()` and `(selectEvent)="store.talkTo($event.id)"`;
2. the question of the approval, while there is one;
3. the alert of the failure, with `store.agentsError()`;
4. with no row, the text `harness.sessionsList.agents.empty` in `emptySection`, in place of the one of the pinned;
5. the rows, the first 5 of them while `expanded` is false: `expanded` is a signal of the component and the cut a `computed` of it. With more than 5 and `expanded` false, under them the button "Show more", `data-testid="sessions-list-agents-more"`: it sets `expanded` and gives the focus to the last row that was drawn, as `handleShowMore` of the store does with `requestRowFocus`. There is no way back to 5, as in the ordinary list.
With `agents` false nothing changes: the specs of the pinned and of the orchestrations pass unchanged. The slots `iconButtonCompact` and `overflowButton` come into `pinned/theme.ts` from the themes that have them, by reference, as `filter/theme.ts` takes `iconButton`.

**`harness-session-list.model.ts`**: `SessionSummary` (`plugins/core/src/ui/api/types.ts`) and both `HarnessSession` declarations that Teams changed gain `agentMain?: boolean` and `agentProfileId?: string`. `IHarnessSessionRow` gains `agentId?: string` and `agent?: { state: AgentActivity; on?: string }`. `IHarnessSessionGroup` gains `agentRows`. In `buildGroup`: the rows of `partitioned.rest` with `agentMain` go to `agentRows`, beside `orchestrationRows` and in the same way, and never to `unpinnedRows`: also the open conversation, which the store reads alone when no page has it, passes here. `rows` does not change.

**`session-pages.ts`**, as slice 7 of Teams did for `orchestrations`: `SessionPageAnswer` gains `agents?`; a signal `agents`, filled in `take` when `query.page === 1`; `has`, `remove` and `put` look at it too, and `put` of a new row with `agentMain` goes there and does not raise `total`. Where the store joins `rows()`, `pinned()` and `orchestrations()`, it joins this one. So archive, rename, pin, delete and the live marks of a row work with nothing more.

**`session-list.store.ts`**: `readonly agents = signal<readonly AgentConversationRow[]>([])`, `readonly agentsError = signal<string | null>(null)`, `readonly foldedAgents = signal(false)`, `handleToggleAgents()` copied from `handleTogglePinned`, `loadAgents()`, `talkTo(agentId)`.
- `loadAgents`: `HarnessUiApi.agentConversations(workspaceId)`; an older answer never replaces a newer one (a counter); a failure sets `agentsError` and leaves the rows. It runs when the workspace of the list changes and at each change of `HARNESS_UPDATES.observe(AGENT_CONVERSATION_UPDATES, workspaceId, ...)`; on another workspace observe the new one before leaving the old one; stop on destroy.
- `agentRows` of the scoped group, completed by the store where it makes the groups: each with `agent` from the answer of its `agentId`, and `title` replaced by the present name of the agent when it is known.
- `agentItems`: a row of the menu for each agent, in the order of the answer.
- `talkTo`: `HarnessUiApi.openAgentConversation({ agentId, workspaceId }, approval)`, then the output `sessionSelected` with the session and the workspace, and `refresh()`. On `401` ask as `openOrchestration` of the page of Teams does, with `DcfHarnessApprovalService.owner()` and `ngx-decaf-harness-approval-question` (`@decaf-ts/harness-core/ui`, `testId="sessions-list-agents-approval"`) drawn under the heading of the section; Cancel leaves everything as it was. Another failure → `getNgxToast().error(harnessErrorMessage(error))`.

**`list.component.html`**, in the mode of one workspace, between the pinned and the orchestrations: `<ngx-decaf-harness-workspaces-pinned [sessionGroup]="group" [rows]="group.agentRows" titleKey="harness.sessionsList.section.agents" [folded]="store.foldedAgents()" (toggleEvent)="store.handleToggleAgents()" testId="sessions-list-agents" [agents]="true" />`, only while `store.agents().length`, `store.agentsError()` or `group.agentRows.length`. In the mode of all workspaces there is no section: a main conversation is a row of its workspace there, as an orchestration is.

**`row.component.html`**, `statusSlot`, only when `row.agent`: the mark comes from `row.agent.state` in place of `row.status`; `row.waiting` wins over it. `[attr.title]` of the title is `row.agent.on` when there is one.

**`plugins/core/src/ui/api/harness-api.service.ts`**: `agentConversations(workspaceId)` → `GET /agent-conversations`; `openAgentConversation(body, approval?)` → `POST /agent-conversations`, with `approvalOptions` as `createOrchestration`.

**The composer.** `HarnessChatHost` gains `/** Whether the model may be chosen: `agent` shows the one of the agent and lets no other be picked. Absent is `choose`. */ readonly modelSeat?: Signal<"choose" | "agent">;`. In `chat.component.html` the selector gets `[disabled]="running() || host().modelSeat?.() === 'agent'"`. In the workspaces plugin `chatHost` gives `computed(() => active session has agentProfileId ? "agent" : "choose")`: it holds for the conversation of a lead too. The model shown is the one of the session, as today.

**The settings of the agents.** The item "Talk" of the menu of the head: the workspace is `HARNESS_WORKSPACE_PAGE.activeWorkspaceId()`, else the first of its `workspaces()` (`@decaf-ts/harness-core/ui/common`, injected with `{ optional: true }`); with none the item is `disabled`. It calls `HarnessUiApi.openAgentConversation` and then `router.navigate(["/workspace", workspaceId], { queryParams: { sessionId } })`. A `401` uses the question the pane already has (`state.approvalPrompt()`, `agents-approval`); another failure goes to `agents-action-error`.

### Texts

| Key (`src/frontend/src/assets/i18n`, in `harness.sessionsList`) | en | pt |
| --- | --- | --- |
| `harness.sessionsList.section.agents` | Agents | Agentes |
| `harness.sessionsList.agents.talk` | Talk to an agent | Falar com um agente |
| `harness.sessionsList.agents.choose` | Choose an agent | Escolha um agente |
| `harness.sessionsList.agents.empty` | No conversation with an agent yet | Ainda não há conversa com um agente |
| `harness.sessionsList.agents.error` | The agents could not be read. | Não foi possível ler os agentes. |
| `harness.sessionsList.agents.works` | Working | Trabalhando |
| `harness.sessionsList.agents.waits` | Waiting | Esperando |
| `harness.sessionsList.agents.rests` | Resting | Descansando |

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.talk.action` | Talk | Falar |

"Try again" is `harness.workspace.common.retry`, which exists. 

## Tests first

`components/pinned/pinned.component.spec.ts` (add): "chooses an agent and opens its conversation" (through the store, with a fake `HarnessUiApi`); "shows five and then the rest"; "a failure keeps the rows and offers to try again"; "a wide agent asks before it opens, and Cancel opens nothing"; "with no agent there is no section".
`components/list/harness-session-list.model.spec.ts` (add): "a main conversation is only in its section" (ordinary, pinned, the open one that no page has, a fork of it).
`components/list/list.component.spec.ts` (add): "the agents are between the pinned and the orchestrations"; "a main conversation of the first page is in the section and the count of the others does not change" (an answer of the server with `agents`; then a new one by a notice, one archived and one renamed).
`components/row/row.component.spec.ts` (add): "says what the agent does" (the three states, and a change).
`plugins/chat/src/ui/components/chat/chat.component.spec.ts` (add): "the model of an agent cannot be changed"; "a host without modelSeat is as before".
`plugins/agents/src/ui/components/pane/pane.component.spec.ts` (add): "talk opens the main conversation"; "with no workspace talk is off".

## Checks

```bash
npm --prefix plugins/workspaces run build && npm --prefix plugins/chat run build && npm --prefix plugins/agents run build
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/chat/src/ui/components/chat/*.spec.ts' '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
git diff <base>..HEAD -- plugins | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
git diff --diff-filter=A --name-only <base>..HEAD | grep "component.ts$"   # prints nothing: no new component
```

## Documentation in the same change

README of `pinned` (three sections), of `list`, `row`, the chat (`modelSeat`) and the pane; `workdocs/ai/skills/harness-ui-components/SKILL.md` where the sections of the side menu are named, and if none is, one line; `PARITY.md`.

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

- A change of the ordinary conversations, their order or their limit.
- A second list of agents kept in the browser.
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
3. Write `workdocs/ai/reports/REPORT-agents-talk-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
