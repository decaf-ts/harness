# The session info opens from an icon in a floating box

**Approved**: 2026-12-26 - user: "Essa parte aqui de session info, que está no sidebar right, eu também tiraria ela daí, colocaria ela como um ícone lá do lado, entre o botão de abrir o botão e o de mostrar o side, e ele fica desativado e só ativa quando de fato estiver dentro de uma sessão." and "Pronto, então entra tudo na fila, já faz também, pô." (team mode: plan review waived; verification is the team reviewer's)

## Problem

"Session info" is a card of the right panel, among tools such as files and terminal, although it is information of the conversation. To read it a person opens the panel and gives up a tab. Two of its six sections hold a fixed text saying
that the branch and the account are not available, although the server has both. The commands and agents that run in the background, the connectors and the instruction files appear nowhere, and a connector that failed to start fails in silence.

After this, one icon at the top right, there only to be used inside a conversation, opens a small box with what is true of that conversation now. A command or an agent left running is seen and stopped from there. The card leaves the panel.

## Shape

It reuses the hand-over of panels to the owner of a slot (`registerPanelSlots`), the lazy loading of the bottom part of the page, the `[dcfOverlayPanel]` directive of the library, and the services that already know the jobs, the agents and the connectors.
The rules (which task belongs to the conversation, who may stop it, what a failure may say) run in `src/backend/core`, reached by Vitest without a screen.

1. a person opens the box -> `RootShellComponent` (exists) - gets one more region (door 1) between its two buttons; it does not know what is in it
2. `WorkspacePageModel` (exists) - puts `DcfHarnessWorkspacesInfoComponent` in that region
3. `DcfHarnessWorkspacesInfoComponent` (new) - icon and box; draws the entries of `info.registry` (new) and gives them the session, the workspace and the provider
4. `WORKSPACE_SLOTS` (exists) - gains the two slots of door 2; `WorkspacesPlugin` (exists), `GitPlugin` (exists), `UsagePlugin` (exists) and `MemoryPlugin` (exists) each give their groups with `@panel`
5. the groups of the workspaces plugin -> `SessionInfoController` (new, door 3) - instructions, connectors, tasks, stop
6. `SessionInfoService` (new) - asks `SubagentService` (exists), `HarnessJobService` (exists), `registerMcpBundle` (exists) and `registerContextLoaders` (exists); decides owner, state and reason
7. `SessionTaskSource` (new) -> `UpdateSourceService` (exists) - says "changed" when a task starts, stops or ends; the box reads step 5 again
8. out: the groups, each with its own loading, empty and failed state

```mermaid
flowchart LR
    P((person)) -- 1 --> R[RootShellComponent]
    W[WorkspacePageModel] -- 2 --> R
    R -- 3 --> B[DcfHarnessWorkspacesInfoComponent]
    REG[info.registry] -- 3 --> B
    L[WorkspacesPlugin, GitPlugin, UsagePlugin, MemoryPlugin] -- 4 --> S[WORKSPACE_SLOTS]
    S -- 4 --> REG
    B -- 5 --> C[SessionInfoController]
    C -- 6 --> I[SessionInfoService]
    I -- 6 --> X[SubagentService, HarnessJobService, registerMcpBundle, registerContextLoaders]
    X -- 7 --> T[SessionTaskSource]
    T -- 7 --> U[UpdateSourceService]
    U -- 8 --> B
```

**What the box shows, in this order.** A thin line between groups. A group that has nothing to do with the conversation draws neither line nor title.

| Group | Lines | Given by | Source | New data arrives |
| --- | --- | --- | --- | --- |
| Environment | folder (name, path) | workspaces | `WorkspaceService` | by itself (signal) |
| | branch | git, slot `workspace.info.environment` | `GET /workspaces/:id/git/status` | opening; branch and commits by `observe(GitWorkspace)` |
| | instruction files | workspaces | `GET /sessions/:id/instructions` | opening: they are read once, when the server starts |
| | memory on or off, link to its settings | memory, same slot, no component | the list of active plugins the page has | by itself |
| Connectors | name, state, reason of a failure; "show more" past 3 | workspaces | `GET /sessions/:id/connectors` | opening: they start with the server |
| Changes | files, lines added and removed | git, slot `workspace.info.group` | the same read as the branch | opening, and with the branch |
| Background tasks | name, kind, time running, stop; how many ended | workspaces | `GET /sessions/:id/tasks` | by itself, `observe(SessionTasks)` |
| Conversation | title, id, state, last change, model, provider, reasoning, approval mode | workspaces | `WorkspaceService` | by itself |
| Cost | total, tokens in and out, calls, budget and caps by provider | workspaces | `GET /ai/cost/totals`, `GET /ai/budget` | opening |
| Account | what is left at the provider of the conversation | usage, slot `workspace.info.group` | `GET /usage/accounts/:id` | opening |

**A plugin that is off.** The entry says it in its `props`, and the box knows no plugin by name: with `settingsKey` the line stays, says "Off" and links to `/settings/<key>` (memory); without it, nothing is drawn (git, usage).
An entry with no component is only that line: "On" or "Off". So the memory plugin writes a `@panel` and two texts, no component and no request.

**The floating box: what was searched.**

| Existing | Why not | Taken from it |
| --- | --- | --- |
| `[dcfOverlayPanel]`, library | **used**: top layer, follows the icon, turns when it does not fit, scrolls | all of it |
| `ngx-decaf-dropdown`, `ngx-decaf-harness-menu` | `role="menu"`: arrows walk rows and a click closes; wrong for text with buttons and links | the look: `panel` of `harnessMenuTheme` |
| `ngx-decaf-harness-gen-ui-popover` | its content is one text, its trigger a word, and it belongs to another plugin | the rules of Escape, focus and click outside (`popover.component.ts`) |
| `ngx-decaf-harness-modal` | covers the page and holds the focus | nothing |

So there is no new floating engine, only a box with that directive. One new shared component, `ngx-decaf-harness-info-group` in `plugins/core`: title, waiting, empty text, failure with "try again", and the class map of the rows. Three plugins draw groups;
the settings card was refused because it is a card with a border and the switch of a plugin.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a connector that fails no longer stops the ones after it: today the first failure ends the loop of `registerMcpBundle`, and the rest never start. `enabled: false` in a server of `HARNESS__MCP__SERVERS` now means off; today it is ignored |
| stored data | nothing to migrate. The tabs of the right panel live only in the memory of the page, so no saved tab points at the entry that leaves |
| readers | the card "Session info" leaves the launcher of the right panel. Nothing else opens `workspace.inspector`; one text of it, `inspector.noWorkspace`, is used by the bottom part and stays for it under another key |

Data: none - nothing stored is touched

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /sessions/:id/instructions` | the session | `{ files: [{ name, path? }] }`; `path` is relative to the folder of the conversation, only for a file inside it | `200`, `401`, `404` | the callers of `/sessions` (`RemoteMethodGuard`); the rest `401` |
| `GET /sessions/:id/connectors` | the session | `{ connectors: [{ name, state, reason?, status? }], failed? }` | `200`, `401`, `404` | same |
| `GET /sessions/:id/tasks` | the session | `{ running: [{ id, kind, label, startedAt, stopping }], ended }` | `200`, `401`, `404` | same |
| `POST /sessions/:id/tasks/:taskId/stop` | the session and one task of it | `{ stopped }`, `false` when it had already ended | `200`, `401`, `404` | same; a task of another conversation is `404` |

`state`: `connecting`, `connected` (it started; the manager does not tell of one that dies later), `failed`, `off`. `reason`: `timeout`, `connection`, `protocol`, `refused`, `unavailable`, `unknown`; `status` is the HTTP number when the server answered one. `failed`: `configuration`, when the setting cannot be read.
`kind`: `command`, `subagent`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. a region of the shell between its two buttons | `SHELL_SLOTS` gains `'actions'`; `HarnessPageModel` gains `actions!: string`; `@uislot(DcfHarnessWorkspacesInfoComponent) override actions!: string` | `registerWorkspaceTopbarEntry` - it draws beside the tabs, before the two buttons, not between them; the icon inside the shell - the shell would know the Workspace |
| 2. the two slots of the box | `@panel({ slot: "workspace.info.group" \| "workspace.info.environment", order, component?, props: { settingsKey?, hostInputs? } })`; `hostInputs`: `sessionId`, `workspaceId`, `provider`, `apiBaseUrl`, `apiToken` | one slot - branch and memory would each be a group with a line and a title of its own; the box importing the plugins - it would know them by name |
| 3. the routes | the four of `Surface`, in one controller | the page joining `GET /jobs` with a list of agents - it would decide who owns a task, and `/jobs` also gives the ones of no conversation |
| 4. the item of the updates | `SessionTasks`, id = the session (`SESSION_TASKS_UPDATES` in `src/shared`) | asking again on a timer - forbidden, and wrong while nothing changes |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the server says which connectors there are (P1)

A connector that failed is seen, and does not take the others with it.

**Acceptance Criteria**

1. WHEN a conversation asks for its connectors THEN the system SHALL answer each server of the setting once, with its name and one of the four states
2. IF a connector fails to start THEN the system SHALL answer it as `failed` with a reason of the closed list, and SHALL still start the ones after it
   - first of two exits at once → `failed`, second `connected` with its tools registered; an HTTP one that answers 401 → `refused`, `status: 401`
3. The system SHALL not answer, nor write to the log, a header, an environment value, a command, an address or the text of an error of a connector
   - a server whose error text repeats its own token → neither the answer nor the log holds the token
4. WHERE a server has `enabled: false` the system SHALL answer `off` and start nothing
5. IF the setting is not valid THEN the system SHALL answer no connector and `failed: "configuration"`, and SHALL write one line of error to the log without the value

### S2: the server says what runs in the background, and stops it (P1)

One list for commands and agents.

**Acceptance Criteria**

6. WHEN a conversation asks for its tasks THEN the system SHALL answer the running commands it owns and every running agent below it, with the time each one started, and how many of both ended
   - a command of another conversation, or of none → absent; an agent of an agent → present; an agent continued after it ended → running, since the continuation
7. WHEN a task is stopped THEN the system SHALL stop only that one, answer `stopped: true`, and show it as `stopping` until it ends
   - already ended → `200`, `stopped: false`; a command of another conversation or of none, an agent that is not below this one, or an unknown task → `404`, and nothing stops
8. WHEN a command or agent starts, is being stopped or ends THEN the system SHALL say `SessionTasks` changed to each page that listens to that conversation, and SHALL not say it for the output of a command
9. IF the conversation does not exist THEN the update source SHALL refuse the item

### S3: the server says which instructions entered (P1)

**Acceptance Criteria**

10. WHEN a conversation asks for its instructions THEN the system SHALL answer exactly the files whose text the loader put in the prompt, in that order, and none it left out
    - a second file in the same folder with the same text → absent; one left out because the total limit was reached → absent; one cut to fit → present; none → an empty list
11. The system SHALL give `path` only to a file that is really inside the folder of the conversation, links followed; for the others the name says where they are, with the home folder as `~`

### S4: the icon and the box (P1)

The card leaves the panel in the same commit, and everything it showed is in the box.

**Acceptance Criteria**

12. WHILE the Workspace page is open the system SHALL show the icon between the button of the bottom part and the button of the side panel, also at 390 px, where the first one does not exist; and on no other page
13. WHILE no conversation is open, a new one without its first message included, the icon SHALL be off: it opens nothing, still takes the keyboard focus, and its name and its tooltip say that a conversation has to be open
14. WHEN a person uses the icon in a conversation, by click, Enter or Space, THEN the system SHALL open the box next to it with the focus inside, and the icon SHALL say it is expanded
15. WHEN the person presses Escape or uses the icon again THEN the system SHALL close the box and give the focus back to the icon; the turn that is running goes on
16. WHEN the person clicks outside or leaves the box with Tab THEN the system SHALL close it and leave the focus where the person put it
17. WHEN another conversation comes on screen THEN the open box SHALL show the new one, and an answer that arrives late for the old one SHALL be dropped; IF no conversation is left THEN the box SHALL close
18. The box SHALL show all that the old card showed and was real: folder, title, id, state, last change, model, provider, reasoning, approval mode, cost, tokens, calls, budget and caps
19. IF one group cannot be read THEN the system SHALL say so inside that group, with "Try again", and SHALL show the others
20. The right panel SHALL not offer "Session info", and the old component, its registration and its texts SHALL not exist
21. WHILE the plugin of an entry is off, the box SHALL show the name, "Off" and the link to its settings when the entry gives `settingsKey`, and nothing when it does not
22. The text of the box SHALL have at least 4.5:1 of contrast in light and dark, the icon that is off included, and SHALL follow the text size of the kit; every text SHALL exist in en and pt

### S5: instructions, connectors and tasks in the box (P1)

**Acceptance Criteria**

23. WHEN the person uses an instruction file that is in the folder of the conversation THEN the system SHALL open it in a tab of Files and close the box; a file outside it, or with Files off, SHALL be text and not a button
24. WHEN there are more than 3 connectors THEN the system SHALL show 3, those that failed first, and a button with how many are left that shows them all
25. WHILE a task runs, its time SHALL go on each second without a request; its button SHALL name the task it stops
26. WHEN the person stops a task THEN its button SHALL be off and say "Stopping" until the task leaves the list; IF the server refuses THEN the button SHALL come back and the row SHALL say why it did not stop
27. WHERE the conversation runs on a program installed on this computer (provider `*-cli`), the box SHALL not show the instruction files nor the connectors: that program does not receive them

### S6: branch and changes (P1)

**Acceptance Criteria**

28. The box SHALL show the branch in Environment, and in Changes the number of files with the lines added and removed
    - staged and not staged lines are added; a new or binary file counts as a file with no lines; cut by the limit → the numbers say "more than"; clean → "No changes"; no branch checked out → no branch line; no repository → neither line nor group
29. WHEN the box opens THEN both lines SHALL come from one read, and WHEN git says that the workspace changed THEN the system SHALL read again

### S7: account and memory (P1)

**Acceptance Criteria**

30. WHEN the provider of the conversation has a reader THEN the box SHALL show its plan, balance or quotas, with the renewal date, and how old the numbers are when they are old; only that provider is asked, never with `refresh`
    - `unsupported`, or unknown to the usage plugin → no group; `unauthorized`, `timeout` and the others → the group says it in words
31. The box SHALL show in Environment whether memory is on, with the link to its settings; WHEN the plugin is turned on or off in Settings THEN the line SHALL change without a reload

## Out of scope

| Excluded | Why |
| --- | --- |
| create a pull request | `TICKET-26-12-2026-06` |
| remote control | `TICKET-26-12-2026-07` |
| loading the instructions of the folder of each conversation | it changes what every model receives; see the open question |
| connectors, files and agents of a program installed on this computer | the providers plugin would have to ask that program; the box says nothing instead of something false |
| turning a connector on or off, and editing the list | the request is to see the state |
| reading the output of a command | the request is name, time and stop |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| "dentro de uma sessão" | a conversation with a first message; a new empty one keeps the icon off | before it nothing is saved and the routes have nothing to answer | n |
| what "ended" counts | commands since the server started, agents since the conversation began | commands live in memory, agents in the log | n |
| stop asks for no confirmation | one click | the chat stops a turn with one click too; the command can be started again | n |
| commands started by an agent | not listed; the agent is | they belong to the conversation of the agent | n |
| the provider of the conversation | the one stored in the conversation (`activeSession().provider`), for the account and for the rule of `*-cli` | what the last message used, not what the composer shows for the next | n |
| order of the groups | the table of `Shape` | environment first, as in the look the owner showed | n |

**Open questions:** one, and it does not block.

- `open` - today the server reads `AGENTS.md` and `CLAUDE.md` once, from the folder where the server started, and gives them to **every** conversation. A conversation in another project receives those and not its own. The box will show it as it is.
  Should each conversation receive the instructions of its own folder? Recommended: yes, as the tools people already use do, in a task of its own.

## Differences from the source

None - the product matches the source

## Skills

In this order, for the implementer and the reviewer; the first six are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/updates.md` and `references/decorators.md` | two slots, panels of four plugins, one source of updates |
| `harness-ui-components`, with its three references | where each component lives, names, transport |
| `decaf-angular` | the entry to the library |
| `decaf-angular-component` | files, `theme.ts`, `@Dynamic` |
| `decaf-angular-styling` | tokens, dark mode, contrast |
| `decaf-angular-testing` | the specs |
| `decaf-code-smells` (reviewer) | templates and class strings |
| `frontend-design` | craft only; the kit wins |
| `spec-fast` | how this folder is used |

## Sources

- request of the owner, 2026-12-26 - binding - icon, place, when it is off, floating box
- `workdocs/ai/artifacts/TICKET-26-12-2026-05-session-info-leaves-the-right-panel.md` - binding - the data, and what the server lacks
