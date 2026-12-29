# Board: columns, sources and the whole bar

**Requested**: 2026-12-29, owner; not read by him yet

What that line is: the owner ordered the specs left for later by the team mode to be written, with no gap, to be delivered one after the other. Every screen here follows `workdocs/ai/specs/features/teams/SCREENS.md`.

## Problem

The board has six fixed columns, one for each status. A person who works with "Blocked on design" or "QA" has no place for it: the plugins announce columns and nobody reads the announcement (`plugins/board/src/index.ts`, `BOARD_COLUMN_CONTRIBUTIONS`), and the page takes one column for each status (`harness-board-page.component.ts`, `statusToColumn`). Tickets of Jira and GitHub enter only by hand, with an address and a key typed in environment variables or by a route: no screen sets them. Two issues with the same number in two repositories become one card, because only the number is compared (`BoardService.intake`, `plugins/board-github/src/provider.ts`). Every card is read and sent each time, finished ones too.

Who pays is the person: he keeps the finer state in his head, connects a source by editing files, and copies status and results back to the ticket by hand. The product plan (5.4, 5.7.2, 7.1) names all of it. The source gives no measured number.

When this ships, a person has the columns he wants in each project, moves a card among them with the drag or the keyboard, finds cards by agent, source, label or text, connects Jira, GitHub, GitLab, Linear and Zendesk in the settings, sees the ticket and the card say the same, and is told in Slack when something needs him.

## Shape

This reuses the six columns, the task store, the task flow, the board page, the source registry, the scoped bindings, the vault of keys and the settings page; it writes two services, one that owns the columns and one that owns the talk with a source. The rules that change an outcome run in `src/backend/core/board`, tested with the real services on the RAM adapter.

1. a person drops a card -> `TaskController` (exists) - names the column, never the status
2. `BoardColumnService` (door 1) - answers the columns of the project of the card, and the status the column holds
3. `TaskFlowService` (exists) - moves the card to that status as always; for the same status it changes the place only
4. `TaskService` (exists) - stores the status and the chosen column (door 2)
5. a ticket changes -> `BoardSyncService` (door 4) - reads the source, creates or refreshes cards through `BoardService` (exists), writes its log
6. `BoardSyncService` (door 4) - later writes status and results back to the ticket
7. out: `UpdateSourceService` (exists) tells the page that the board changed

```mermaid
sequenceDiagram
    participant C as TaskController
    participant K as BoardColumnService
    participant F as TaskFlowService
    participant T as TaskService
    participant Y as BoardSyncService
    participant B as BoardService
    participant U as UpdateSourceService
    C->>K: 1. which status does this column hold
    K-->>C: 2. the column
    C->>F: 3. move, with the column
    F->>T: 4. status and place
    Y->>B: 5. tickets of the source
    B->>T: 5. cards
    T->>Y: 6. a card moved: write back
    T->>U: 7. the board changed
```

### Who owns each decision

| Decision | Owner after this | What the present callers do |
| --- | --- | --- |
| which columns a board has, their order, title and the status each holds | `BoardColumnService` (`src/backend/core/board/BoardColumnService.ts`), new | `BOARD_COLUMNS` of `TaskService.ts` becomes its list of base columns; `TaskService.columns` goes away and `BoardService.view` asks it |
| in which column a card is drawn | `placeOf` in `src/backend/core/board/columns.ts`, a pure function | the page stops deciding it |
| what happens when a card changes status | `TaskFlowService` (Teams), unchanged | receives the column with the order |
| when a source is read and written, and what is remembered of it | `BoardSyncService` (`src/backend/core/board/BoardSyncService.ts`), new | the button of the board and the route of the intake call it |
| what a card will cost | `projectCost` (`src/backend/core/task/cost.ts`, Teams 15B) | the card reads it, and makes no calculation |
| which project a folder is of | `ProjectService.projectOf` (`projects-page` 1) | the board asks it |
| the address and the key of a source | `IntegrationBindingService`, `CredentialBindingService` and `HarnessSecretStore` (exist) | unchanged |

**A column holds one status.** The seven statuses and their rules do not change. A column is a finer place inside one status. A card is always in one column: the one a person chose, while it exists, is visible and holds the status of the card; else the visible column of that status that receives the cards of its source; else the first visible column of that status.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a column was a name for one status; now several columns may hold the same status. The page (`onMoved`, `kanbanConfig`) branches on it today |
| domain | "In progress" by a drop starts the agent; between two columns of that same status nothing starts nor stops |
| stored data | rows of `harness_tasks` without the new fields are drawn as today; nothing to migrate. A card of GitHub stored with a bare number gets the full id at the next reading of that same address |
| readers | the board page, the bar and the views that call `GET /board` receive columns with `status`, `origin` and `total`, and cards by page |
| readers | the triggers of the spec `workflow-triggers` name a column by its id and listen to the changes this spec announces |

```mermaid
erDiagram
    Project ||--o{ BoardColumnRow : "has its own"
    BoardColumnRow }o--o{ Task : "is the place of"
    IntegrationBinding ||--o{ BoardSyncRow : "leaves a log"
    IntegrationBinding }o--|| CredentialBinding : "uses the key of"
    Task ||--o{ BoardSyncRow : "is told in"
```

New: `BoardColumnRow`, `BoardSyncRow`, and the fields of door 2. One-way constraints: one row for each column and scope (door 3); one card for each source and external id (door 5).

## Surface

Every route keeps the guards of its controller. A limited remote device gets `403` where it is written; the readings are open to it.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /board` | the filters of today, `agentId?`, `source?`, `label?`, `text?`, `archived?`, `limit?` | columns with `status`, `origin`, `total` and the first cards; sources; cost of today | `200`, `400`, `401` | person |
| `GET /board/columns/:columnId/tasks` | the same filters, `page`, `limit?` | cards, total | `200`, `400`, `401`, `404` | person |
| `POST /board/archive` | `archived`, `taskIds?` or `columnId?` with the scope | `count` | `201`, `400`, `401`, `403` | person |
| `POST /tasks/:id/column` | `columnId` | the task | `201`, `400`, `401`, `403` limited device, for the statuses that stay on the computer, `404`, `409` | person |
| `GET /board/columns` | `projectId?` | columns, hidden ones too, with their revision | `200`, `401` | person |
| `POST /board/columns` | `projectId?`, `title`, `status`, `source?` | the column | `201`, `400`, `401`, `403`, `409` when there are 24 | person |
| `PATCH /board/columns/:columnId` | `projectId?`, `title?`, `hidden?`, `source?`, `expectedRevision?` | the column | `200`, `400`, `401`, `403`, `404`, `409` | person |
| `PUT /board/columns/order` | `projectId?`, `ids` | columns | `200`, `400`, `401`, `403` | person |
| `DELETE /board/columns/:columnId` | `projectId?` | `id`, `reset` | `200`, `401`, `403`, `404`, `409` | person |
| `GET /board/sources/settings` | `projectId?` | one line for each source, never its key | `200`, `401` | person |
| `PUT /board/sources/:sourceId/settings` | `projectId?`, `enabled`, `config`, `key?` | the line | `200`, `400`, `401`, `403`, `404` | person |
| `DELETE /board/sources/:sourceId/settings` | `projectId?` | `removed` | `200`, `401`, `403`, `404` | person |
| `POST /board/sources/:sourceId/test` | `projectId?` | `ok`, `why?` | `201`, `401`, `403`, `404` | person |
| `POST /board/intake/:sourceId` | as today | as today, with the reason of each one skipped | `201`, `401`, `404`, `502` when the source fails | person |
| `POST /board/intake/links` | `links`, `workspaceId?`, `projectId?` | cards, and each address refused with its reason | `201`, `400`, `401`, `403` | person |
| `GET /board/sources/:sourceId/log` | `projectId?`, `page`, `limit?` | rows, total | `200`, `400`, `401`, `404` | person |
| `GET /slack/settings` | - | the settings, never the key | `200`, `401` | person |
| `PUT /slack/settings` | the fields | the settings | `200`, `400` also when Slack refuses, `401`, `403` | person |

## Landing

Each slice that makes a door true writes it in `workdocs/ai/specs/STATE.md` with the next free number.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. who owns the columns | service `harness-board-columns`: `list`, `find`, `create`, `change`, `order`, `remove`, `onChange`, `useContributed(reader)`; ids: a base column has the id of its status, one of a plugin `<pluginId>:<id>`, one of a person `own:<uuid>`; a plugin gives `{ kind: "boardColumn", id, title, order, accepts: "<one status>", sourceId? }` | the page joins the columns - the server and each page would disagree on where a card is |
| 2. what is stored of a card | `harness_tasks` gains `columnId?: string`, `labels?: string[]`, `externalStatus?: string`, `startedAt?: number`, `archivedAt?: number`, `workedMs?`, `standing?`, `comments?` | a status for each column - every rule of the flow, the graph and the budget branches on the seven statuses |
| 3. the columns of a person | table `harness_board_columns`, one row for each column and scope, id `<projectId or "all">:<columnId>`, with `columnId`, `projectId?`, `title?`, `status?`, `order?`, `hidden?`, `sourceId?`, `revision`; a row over a base or plugin column has only what was changed | a list inside the settings of the plugin - two changes at once would lose one, and a project could not have its own |
| 4. who talks with a source | service `harness-board-sync`: `sync`, `links`, `test`, `log`, `start`, `stop`; table `harness_board_syncs`, one row for each thing done or refused, kept 30 days | each caller of the intake writes its own log - it is how a wrong mapping cannot be found today |
| 5. the id of a ticket | `externalId` of GitHub is `<owner>/<repo>#<number>`; of Jira the key; the id of a card that enters from a source is `ticket-<first 32 hex of sha256("<source>:<externalId>")>` | a random id - two readings at once make two cards |
| 6. the settings of a source | in `IntegrationBinding.config`: `everyMinutes`, `direction: "pull" \| "both" \| "push"`, `createTasks`, `statusMap: { from, columnId, action }[]`, `fieldMap`, `writeStatus`, `statusBack: { columnId, to }[]`, `writeEvidence`; the key only in the vault, named `<SOURCE>_BOARD_<8>`; later `writeChange`, `network` and the fields of each new source | a second model of settings - the binding already is the owner, by project and for all |
| 7. what is told of a card | `TaskService.onTask(listener)` with `{ type: "created" \| "moved" \| "changed", task, from?: { status, columnId?, waitingWho? } }`; `beganToWaitForPerson(event)`; `TaskFlowService.settled(taskId)` before the column of a card is read | `onChange`, which says nothing - each listener would compare the whole list |
| 8. the button of a plugin on the board | the slot `board.toolbar`, with the inputs `projectId`, `workspaceId`, `sessionId` | the contribution kind `toolbarAction` with a `handler` - it is a text of the server and cannot draw nor run in the page |
| 9. what Slack is told | plugin `slack`, table `harness_slack_settings`, one row, with `channel`, `credential` (a reference), `waits`, `done`, `failed`, `notify` | a source of the board - it brings no ticket |

- Nothing else in this change is hard to reverse

## Criteria

### S1: one owner of the columns (P1)

The server answers the columns of plugins and the place of each card.

**Acceptance Criteria**

1. WHEN a plugin that is on gives a column with one valid status THEN `GET /board` SHALL answer it among the base ones, by order, and each card in exactly one column
2. WHEN a card is dropped in a column that holds another status THEN the system SHALL do what a move to that status does and keep the card in that column
   - the start is refused → the card stays where it was, with no column stored; the approval leaves it in review → no column stored
3. WHEN a card is dropped in another column of its own status THEN the system SHALL change the place only: no run starts, stops or loses its holder
4. WHEN anything changes the status of a card with no column named THEN the system SHALL forget the chosen column
5. IF the chosen column is hidden, deleted, or its plugin is off THEN the card SHALL be in the first visible column of its status, and return when the column returns; IF no visible column holds that status any more THEN the base one SHALL be shown until another does
6. WHERE a column receives the cards of one source, a card of that source with no chosen column SHALL be there, and a card of another source SHALL not
7. IF a plugin gives a column with no valid status THEN the system SHALL leave it out with one warning in the log, and draw the others
8. IF the column does not exist in the project of the card THEN the system SHALL answer `404` and change nothing; a limited device gets `403` for a column that holds `in_progress`, `done` or `cancelled`
9. WHEN two moves of one card arrive together THEN the system SHALL do one after the other, and the stored column SHALL hold the stored status

### S2: the board draws the columns it receives (P1)

**Acceptance Criteria**

10. WHEN a person moves a card with the drag or the keyboard to any column THEN the page SHALL send that column; a refusal shows its reason in the alert and the card stays
11. WHEN the column holds `cancelled` THEN the page SHALL ask first, with the question of Cancel task
12. The page SHALL draw a card in the column the server put it in, also when two columns hold one status

### S3: the columns of a person (P1)

**Acceptance Criteria**

13. WHEN a person creates a column for one project THEN only the boards of that project SHALL have it; for all projects, every board SHALL
14. WHEN a person renames, hides, orders or gives a source to a column, base and plugin ones included THEN the boards of that scope SHALL show it, and "reset" SHALL give a base or plugin column back as it was
15. IF a change would leave a status other than `cancelled` with no visible column THEN the system SHALL refuse it with `409`, naming the status
16. WHEN a person deletes his column THEN its cards SHALL stay, in the first visible column of their status
17. IF the title is empty or over 60 characters, the status is unknown, or there are 24 columns already THEN the system SHALL refuse with `400`, or `409` for the number; IF `expectedRevision` is not the present one THEN `409`
18. WHEN columns change THEN every open board SHALL be told, with no reading on a timer

### S4: the page of the columns (P1)

**Acceptance Criteria**

19. WHEN a person opens Settings, Board THEN the system SHALL list the columns of the chosen scope with title, status, source and origin, and let him add, change, hide, order and delete
20. WHEN a person opens the "..." of a column on the board THEN the system SHALL offer Rename, Move left, Move right, Hide and All columns, and apply them to the project of the board, or to all when it has none
21. WHILE the board plugin is off THEN the settings page SHALL show only its switch, and the sources SHALL not be read nor written

### S5: the bar, the card and long columns (P1)

**Acceptance Criteria**

22. WHEN a person filters by agent, source, label or text THEN the server SHALL answer only those cards, the address SHALL keep the filter, and "Clear" SHALL take it away; with no result the board says so
23. WHEN a column has more than 50 cards THEN the board SHALL show 50 and its whole number, and "Show more" SHALL bring the next ones; finished and cancelled ones come newest first
24. The bar SHALL show the cost of today of the cards of the scope, the calls of their leads included; two currencies are two amounts, and a price unknown is said
25. The card SHALL show its labels, the subtasks done of the total counted by the server, and, while it runs, for how long
26. WHEN the address names a card that is not among the ones on screen THEN its drawer SHALL open all the same
47. WHEN a person puts finished cards away, one column at a time THEN they SHALL leave the board with the finished ones below them, keep all they have, and be found and brought back in "Put away"; an open card SHALL not go

### S6: the settings and the providers of the sources (P1)

**Acceptance Criteria**

27. WHEN a person saves the address, the account and the key of a source, for a project or for all THEN the key SHALL go to the vault and no answer, log or error SHALL have it
28. WHEN a source is tested THEN the system SHALL answer yes, or no with the reason, and create nothing
### S6B: the sources read by themselves (P1)

**Acceptance Criteria**

29. WHEN a source is read THEN each new ticket SHALL become a card in the column of its mapped status, and no agent SHALL start by that; IF there is a mapping and the status is not in it THEN the ticket SHALL be left out, with the reason in the log
30. WHILE a source has minutes above 0 THEN one server of the data folder SHALL read it at that interval, and stop when the source, its binding or its plugin is off
31. WHEN two readings of a source arrive together THEN the system SHALL make one card for each ticket; the same number in two repositories SHALL make two cards
32. WHEN the status of a ticket that is already a card changes THEN the system SHALL store and log it and not move the card; WHERE the person mapped an action, `run` SHALL start the agent of the card, `stop` SHALL stop its run and `archive` SHALL put a finished card away
   - a card with no agent → logged as left out, "The card has no agent"
33. The labels of a ticket, and its sprint as `sprint: <name>` where the field is named, SHALL be the labels of the card
34. WHEN a person gives addresses of tickets THEN the system SHALL bring each one that a connected source knows, and answer the reason of each other
35. IF a source fails THEN the cards SHALL stay as they were, the log SHALL say why with no key in it, and the next interval SHALL try again
36. The log SHALL be answered by page and keep 30 days; the same reason for the same ticket is stored once in a row

### S7: the sources on the screen (P1)

**Acceptance Criteria**

37. WHEN a person opens Settings, Board sources THEN the system SHALL show Jira and GitHub with their state, and for the chosen one connection, reading rules, mapping of statuses, mapping of fields and what was done lately
38. The key SHALL never be shown again: the field says that one is saved, and "Replace" takes a new one
39. WHEN a source is connected THEN the bar of the board SHALL have "Sync <source>" with the time of the last one; with none connected it leads to the settings
40. WHEN a person pastes addresses in "Bring tickets" THEN the board SHALL show the new cards and the window SHALL list what was refused
41. WHILE the plugin of a source is off THEN its line SHALL say Off and offer to turn it on

### S8: writing back (P2)

**Acceptance Criteria**

42. WHERE the direction writes, WHEN a card of Jira moves to a column with a name mapped THEN the system SHALL move the ticket to it; no such step in Jira → logged, the card stays
43. WHERE results are written, WHEN a card begins to wait for the person in review, after its checks and its reviewer, or is done THEN the system SHALL comment on the ticket once, with the checks, the files changed and the cost, masked
44. WHEN a reading brings a status that the system itself wrote THEN the system SHALL not take it as a change of the ticket
45. IF the server stops in the middle of a writing THEN the next start SHALL finish it, once for a status
46. WHILE the direction is "only read" THEN the system SHALL write nothing to the ticket

### S9: the card complete, and buttons of plugins (P2)

**Acceptance Criteria**

48. WHERE a card that waits has an agent and no cost, it SHALL say what is left to spend by the one rule of the graph and of the drawer (`projectCost`), and nothing when that is not known
49. The card SHALL say how long its work took, how its checks and reviews stand and how many comments its ticket has, each only when there is one
50. WHILE a card runs THEN it SHALL have a mark of work that stops for who asked for less motion
51. WHEN a plugin gives a button to the board THEN the bar SHALL draw it with the scope of the board; turned off, it SHALL be gone, and one that fails SHALL leave the bar whole
52. WHEN a person presses Cmd or Ctrl with the arrow up or down on a card THEN the system SHALL move it to the column before or after, as a drop does

### S10: GitHub follows, and the change in the comment (P2)

**Acceptance Criteria**

53. WHERE the direction writes, WHEN a card of GitHub moves to a mapped column THEN its issue SHALL be closed or opened again; a key that may not → logged, the card stays
54. WHERE the person asked for it, the comment with the result SHALL have the change and the last lines of the checks, masked and cut; without it, never

### S11: GitLab and the list of integrations (P2)

**Acceptance Criteria**

55. WHEN a person connects GitLab THEN it SHALL be tested, read, mapped, logged and written as the others
56. The page SHALL list every source the program knows by group, with its state, also with its plugin off, and find one by its name
57. IF the address of a source is inside the network THEN the system SHALL refuse it, unless the person said that it is his; an address of the machine that keeps cloud keys SHALL always be refused

63. WHERE the person names labels, only the issues of GitHub and GitLab that have all of them SHALL be read

### S12: Linear and Zendesk (P2)

**Acceptance Criteria**

58. WHEN a person connects Linear THEN it SHALL be tested, read, mapped, logged and written as the others
59. WHEN a person connects Zendesk THEN it SHALL be tested, read, mapped, logged and written as the others, and no comment SHALL reach the customer

### S13: Slack tells (P2)

**Acceptance Criteria**

60. WHEN something the person chose happens, that a card or a workflow waits, ends, fails or has something to say, THEN Slack SHALL be told once, in the channel
61. IF Slack does not answer THEN no card SHALL be held; the message is tried again three times, and the settings SHALL say why it failed
62. WHEN the settings of Slack are saved THEN a first message SHALL prove them; refused, nothing is stored; the key SHALL be shown nowhere

## Out of scope

| Excluded | Why |
| --- | --- |
| a limit of cards for each column | the product plan does not name it; the library has it when the owner wants it |
| members of a project and "no permission" for who is not one | the program has one person and no accounts, so there is nobody who is not a member; the refusal that exists, a remote device with limited access, is drawn with its reason (C8, C10, C17) |
| the pull request linked to an issue, and its checks | the spec `pull-request-follow` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| issues or pull requests of GitHub | only issues are cards; a pull request is the delivery of a card | the spec `pull-request-follow` follows it | n |
| what `accepts` of a plugin column means | the one status it holds | a list would make a drop ambiguous | n |
| a chosen column when the status changes | forgotten | the next status has its own place; keeping it would bring a card back to an old column | n |
| the sprint of the bar | a label `sprint: <name>` | a task has no sprint, and one more field would serve one source only | n |
| where the cards are cut in pages | in the server, after each card got its column | the column depends on which plugins are on, which the store does not know; the ceiling is some thousands of cards of one project | n |
| "pause" and "stop" of the mapping of the plan | one, `stop` | a stopped agent keeps its conversation, so the two are the same | n |
| finished cards put away | by a person, never by time | a long column comes by page, so nothing forces it | n |
| direction of a new source | only read | writing in the ticket of a team is seen by others: the person turns it on | n |
| where a key lives | the vault that keeps the keys of the providers | one place for every key | n |
| 24 columns, 50 cards, 30 days | as written | wide enough for the use of the plan; each is one constant | n |
| the estimate of a card | `projectCost` of the team mode | one owner: the card, the graph and the drawer say the same number | n |
| where Slack is set | a page of its own | it brings no card, and a plugin has its own settings | n |
| the plugins of GitLab, Linear, Zendesk and Slack | in the catalogue, off until the person turns them on | the product plan calls them entries of the marketplace | n |

**Open questions:** none - all resolved or logged above.

## New components

| Component | What it draws | Looked at | Why it does not serve |
| --- | --- | --- | --- |
| `DcfHarnessBoardColumnsComponent`, `ngx-decaf-harness-board-columns` | the rows of the settings page of the columns; joins `settings-card`, `settings-rows`, `settings-item`, menu and window | `plugins/commands/src/ui/components/list/list.component.html:1`, `plugins/core/src/ui/components/settings/group/README.md` | a settings page needs one component that gives its own rows (`MOULD.md`, section 1); the group draws the fields of a model, not a list, and the list of the commands reads commands |
| `DcfHarnessBoardSourcesComponent`, `ngx-decaf-harness-board-sources` | the five cards of a source; joins the settings cards, the form renderer, the rows and the badges | `plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.component.ts`, `plugins/providers/src/ui/components/pane` | the undrawn one lists bindings with a free name and no fields, test, mapping or log, and would need all of it as inputs; the pane of the providers reads providers and models |

Nothing else is new: the board, the drawer, the bar, the window and the menu are the ones that exist, with inputs added.

## Differences from the source

None of ours: what a part of the base does not have, and why, is a row of the map in the prompt of its slice.

## Preconditions and what else is moving

- Order of the specs, one after the other: `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets`, `agents-talk`, this one, `workflow-triggers`. Slice 1 starts after `agents-talk` 10, and each slice runs alone, in the worktree and branch the orchestrator gives: the files of these slices (`TaskService`, `TaskFlowService`, `BoardService`, the board page, `device-routes.ts`) are the ones the other specs change.
- Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams. A symbol wins over a line. What another slice of Teams makes is named with its number.
- No browser in these slices; the owner looks after the last one.
- Slices 11 to 13 add packages to the repository. The implementer links them by hand, with no install; each other checkout needs `npm install` after the merge.

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | one owner of the columns | `agents-talk` 10 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | the board draws the columns it receives | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | the columns of a person | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the page of the columns | 3 | - | `IMPLEMENTER-PROMPT-4.md` |
| 5 | bar, card and long columns | 4 | - | `IMPLEMENTER-PROMPT-5.md` |
| 6 | the settings and the providers of the sources | 5 | - | `IMPLEMENTER-PROMPT-6.md` |
| 6B | the sources read by themselves | 6 | - | `IMPLEMENTER-PROMPT-6B.md` |
| 7 | the sources on the screen | 6B | - | `IMPLEMENTER-PROMPT-7.md` |
| 8 | writing back | 7 | - | `IMPLEMENTER-PROMPT-8.md` |
| 9 | the card complete, buttons of plugins | 8 | - | `IMPLEMENTER-PROMPT-9.md` |
| 10 | GitHub follows, the change in the comment | 9 | - | `IMPLEMENTER-PROMPT-10.md` |
| 11 | GitLab and the list of integrations | 10 | - | `IMPLEMENTER-PROMPT-11.md` |
| 12 | Linear and Zendesk | 11 | - | `IMPLEMENTER-PROMPT-12.md` |
| 13 | Slack tells | 12 | - | `IMPLEMENTER-PROMPT-13.md` |

After each slice the board works and its tests are green: slice 1 keeps the answer of `GET /board` compatible with the page of Teams (`statuses` stays), slice 2 changes the page.

## Skills

Of the repository, and mandatory: `harness-plugin` with `decorators.md`, `persistence.md`, `updates.md` (every slice: owner, models, live data); `harness-ui-components` (2, 4, 5, 7 to 13: every screen); `harness-settings` (4, 7, 8, 10 to 13: settings pages); `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (2, 4, 5, 7 to 13). Global: `typescript` (1, 3, 6, 8 to 13: server), `accessibility-audit` (2, 4, 7: keyboard and names), `spec-lean`, `references/build.md`.

## Sources

- `workdocs/ai/specs/features/board-columns/COVERAGE.md` - it settles where each row of the product plan lands
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.3.1, 5.4, 5.7.2, 7.1, 8.3 - it settles what must not be lost
- `workdocs/ui-ux-proposal/images/board.png` and `integrations.png`, with `workdocs/ui-ux-proposal/mockups/board.html` and `integrations.html` - the base of the screens, by `workdocs/ai/specs/features/teams/SCREENS.md`: what each screen has and where; the look is our kit
- `workdocs/ai/specs/features/teams/plan.md` - its owners and doors hold here
