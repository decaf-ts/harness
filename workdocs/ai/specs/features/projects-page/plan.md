# Projects page

**Requested**: 2026-12-29, owner; not read by him yet

## Problem

The product has projects and no address opens them. A project is stored with one folder, so a client with three repositories is three projects or one project that knows a third of its work. What an ordinary conversation spends belongs to no project, because the conversation knows its folder and nobody asks which project the folder is of. Nothing stops the work of one client while the others go on. The page that exists reads every task and only the calls made since the server started, and adds them up in the browser.

Who pays is the person with more than one repository or client: the money and the open tasks of each are counted by hand. The product plan says it: "The moment a user has two repos or two clients, a single-project shell breaks."

When this ships, a person opens Projects, sees for each one what is open, what runs, what waits for him and what was spent this month, stops and resumes one with a switch, and opens it to see its tasks, conversations, folders, keys and defaults.

## Shape

This reuses the projects page, the project settings, the folder picker, the scoped keys and integrations, the board, the cost rows and the budget the repository has; it writes one service for what a person changed and one reading that adds up on the server. The rules that change an outcome run in `src/backend/core/project` and `src/backend/server/services`, tested with the real services on the RAM and file adapters.

1. a person creates a project and gives it folders -> `ProjectService` (exists) - one write at a time; a folder is of one project (door 1)
2. a conversation of a folder calls a model -> `CostService` (exists) - asks `ProjectService.projectOf` and stores the call with its project
3. a person pauses a project -> `ProjectActionsService` (door 4) - stores the pause (door 2), then stops what the person asked to stop
4. `ProjectService` (exists) answers whether a scope is stopped to `SessionsApiService`, `AgentLoopService` before the first call of a turn, `TaskFlowService`, `AgenticRunService` and `WorkflowService` (all exist)
5. `ChangeLogService` (door 3) - keeps who changed what
6. `ProjectOverviewService` (door 4) - adds tasks, calls and budget of each project
7. out: `GET /projects/overview` for the page, and `UpdateSourceService` (exists) says that projects changed

```mermaid
sequenceDiagram
    participant U as Person
    participant P as ProjectService
    participant A as ProjectActionsService
    participant G as SessionsApiService, TaskFlowService, AgenticRunService, WorkflowService
    participant C as CostService
    participant L as ChangeLogService
    participant O as ProjectOverviewService
    participant N as UpdateSourceService
    U->>P: 1. create, folders
    C->>P: 2. project of this folder?
    U->>A: 3. pause
    G->>P: 4. is this scope stopped?
    A->>L: 5. who, when, what
    U->>O: 6. numbers of each project
    P->>N: 7. projects changed
```

### Who owns each decision

| Decision | Owner after this | What the present callers do |
| --- | --- | --- |
| which folders a project has, and of which project a folder is | `ProjectService` (`src/backend/core/project/ProjectService.ts`): `projectOf`, `holds` | `TaskService.create`, `BoardService.intakeProjectId`, `IntegrationBindingService`, `EffectiveBindingResolver` and `CostService` ask it; none looks at `workspaceId` by itself |
| whether work may start in a project | `ProjectService.stopped` | five callers ask it, none reads `pausedAt` |
| pausing with a stop, resuming with a start | `ProjectActionsService` (new) | the core service cannot call the task flow, which asks it |
| who changed what, and when, in projects and budgets | `ChangeLogService` (new) | the audit plugin receives the same facts as an event and stays optional |
| numbers of projects | `ProjectOverviewService` (new) | the page adds nothing up |
| which checks of a folder fail now | `TaskChecksService.last` (`harness-task-checks`, spec `workspace-checks-screen`) | `ProjectOverviewService` asks it once for each folder and counts nothing by itself |
| what a project may spend | `BudgetService` (exists) | read here; its screen is of the spec `usage-budgets` |
| keys and integrations of a project | `CredentialBindingService`, `IntegrationBindingService` (exist) | their two panels exist and gain a screen |

### The screens

The rule of every screen is `workdocs/ai/specs/features/teams/SCREENS.md`. The base is `projects` (`workdocs/ui-ux-proposal/images/projects.png`, `workdocs/ui-ux-proposal/mockups/projects.html`). The page of one project and the lists of tasks are in no image: they take the arrangement of `projects`, with the main region changed and the list at the left and the inspector at the right as they are. The settings of a project take the same arrangement.

The present page compared with the base:

| Part of the base | The present page (`plugins/projects/src/ui/components/harness-projects-page`) | Ends as |
| --- | --- | --- |
| left list: search, Pinned, All projects, Views, foot with the total and New | search, All projects, Views as dead text, foot with the total | stays; Pinned and an Archived group are new; the three views get an action; New at the foot is not repeated, the title line has it |
| title line: Projects, project, period, spend of budget, Export, New project | title and New project | the chosen project and the period are new, Export in slice 7; the spend of the budget is the third tile |
| four tiles: active, open tasks, spend, budget left | four tiles: projects, open, blocked, done | same four places, content of the base |
| card: mark, name, folder, state; three small numbers; budget bar; health | the same, with no bar, two facts repeated and visibility | the bar is new; the repeated facts and the visibility leave |
| dashed card New project | absent | new, with the card and the button that exist |
| table Cross-project activity: period, agent; seven columns | five columns and no filter | filters, budget and last run are new |
| inspector: chips, members, scope of keys, defaults, budget, paused, open | chips, agents, a fixed picture of the scope of keys, folder, branch, spend, edit | the fixed picture becomes a line that leads to the keys; defaults, budget and the switch are new |
| rail and frame | not of the page | those of the application |

### New components

| Name | What it draws | Ready ones looked at | Why none serves |
| --- | --- | --- | --- |
| none | - | - | - |

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a project had one folder; now it has a main one, `workspaceId`, and others - `TaskService`, `BoardService`, `EffectiveBindingResolver`, `IntegrationBindingService` and `AgenticRunService` branch on it today |
| domain | `visibility` has no effect in a program of one person: it stays stored and accepted, and no screen offers it |
| stored data | rows of `harness_projects` without the new fields read with defaults and are written whole at the next change; nothing to migrate |
| stored data | calls stored before this keep no project; nothing is written over them |
| readers | `GET /projects` answers the new fields; the usage page shows more calls under a project |
| readers | an ordinary conversation asks the keys of its project before the ones of its folder |

```mermaid
erDiagram
    Project ||--o{ WorkspaceRecord : "has folders"
    Project ||--o{ Task : "owns"
    Project ||--o{ CostRow : "is spent on"
    Project ||--o{ ChangeRecord : "was changed by"
    Project ||--o{ CredentialBinding : "has keys"
```

New: `ChangeRecord`, and the fields of door 1 and door 2. One-way constraints: a folder asked for through the new routes is of one project (door 1).

```mermaid
stateDiagram-v2
    [*] --> active : created
    active --> paused : pause
    paused --> active : resume
    active --> archived : archive
    paused --> archived : archive
    archived --> active : restore
```

## Surface

Every route keeps the guard of its controller: with a credential configured and none sent, `401`. A limited remote device reaches only the readings marked "device"; every other route gives it `403`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /projects/:id/workspaces` | `workspaceId`, `move?` | the project | `201`, `400`, `401`, `404`, `409` when another project has the folder | person |
| `DELETE /projects/:id/workspaces/:workspaceId` | - | the project | `200`, `401`, `404` | person |
| `POST /projects/:id/pause` | `stop?` | the project and what was stopped | `201`, `401`, `404` | person |
| `POST /projects/:id/resume` | - | the project and what started | `201`, `401`, `404`, `409` when it is archived | person; an agent with a wide mode asks the credential or PIN before anything is stored |
| `POST /projects/:id/archive` and `POST /projects/:id/restore` | - | the project | `201`, `401`, `404` | person |
| `GET /projects/overview` | `days?`, `agentId?` | totals and one line for each project | `200`, `400`, `401` | person, device |
| `GET /projects/tasks` | `view`, `projectId?`, `page?`, `limit?` | rows and total | `200`, `400`, `401` | person, device |
| `GET /projects/:id/overview` | - | one project with its folders, tasks and conversations | `200`, `401`, `404` | person, device |
| `GET /changes` | `subject`, `subjectId?`, `page?`, `limit?` | rows and total | `200`, `400`, `401` | person |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the folders of a project | `harness_projects` gains `workspaceIds?: string[]`, the folders other than the main one, which stays in `workspaceId`; absent is none | the project on the folder - the row of a folder is rewritten by the registry at each conversation, and the callers read the project |
| 2. what stops and orders a project | `harness_projects` gains `pinned?: boolean`, `pausedAt?: number`, `archivedAt?: number`, `stoppedTaskIds?: string[]`, `defaults?: { provider?: string; model?: string; approvalMode?: "agent" \| "edits" \| "auto" \| "full" }`, `billingCode?: string` | a `status` text - paused and archived are two facts, and one is not lost when the other ends |
| 3. who changed what | service `harness-changes`, table `harness_changes`: `id`, `at`, `by` (`person` or `device:<label>`), `subject` (`project` or `budget`), `subjectId`, `action`, `before?`, `after?`; event `change/recorded` | the audit plugin - it is optional and off, and a pause has to leave a trace always |
| 4. services of the server | `ProjectActionsService` and `ProjectOverviewService` in `src/backend/server/services` | in the core - it may not know the server, where the budget is |
| 5. addresses | `/projects?view=tasks\|attention&project=<id>`, `/projects/:projectId?view=overview\|tasks\|settings`; update item `Project`, id `all` | one path for each view - the chosen view has to survive the change of project |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a project has folders, and its conversations count (P1)

**Acceptance Criteria**

1. WHEN a person gives a second folder to a project THEN the system SHALL store it and answer `workspaceIds` with the main one first
2. IF the folder is of another project THEN the system SHALL refuse it with `409` naming that project and change nothing; WHERE `move` is given it SHALL leave the other project
3. WHEN two folders are given to one project at the same time THEN the system SHALL keep both
4. WHEN the main folder is taken out THEN the next one SHALL be the main one; with no other the project SHALL have none
5. WHEN a project stored before this change is read THEN the system SHALL answer `workspaceIds` with its one folder, and not rewrite the row
6. WHEN a task names any folder of its project THEN the system SHALL accept it; a folder of another project is `422`
7. WHEN a conversation calls a model THEN the stored call SHALL have the project of its folder
   - a folder that is a linked worktree → the project of its main checkout; a folder of two projects, or of none → no project
8. IF the project cannot be read THEN the call SHALL be stored with no project and the conversation SHALL go on

### S2: pause, archive and who did it (P1)

**Acceptance Criteria**

9. WHILE a project is paused or archived, WHEN a person sends a message in a conversation of one of its folders THEN the system SHALL refuse it with `409`, "This project is paused. Resume it in Projects.", make no model call and keep the text in the composer
10. WHILE a project is paused, WHEN a schedule, a goal or a recovery starts a turn in such a conversation THEN the system SHALL make no model call; the message of a schedule stays in the conversation
11. WHILE a project is paused THEN no task of it that waits in `todo` or `blocked` SHALL start, a start, a message or a try again by a person SHALL be refused with `409`, and a task already at work SHALL go on to its review
12. WHILE a project is paused THEN a new team run or workflow of it SHALL be refused with `409`; a workflow at work SHALL go on to its end
13. WHEN a person pauses and asks to stop what runs THEN the tasks at work, by an agent or by a workflow, SHALL go back to `todo`, and the running conversations of its folders and the workflows started by hand SHALL stop
   - a workflow that waits for an answer → it goes on waiting, and takes the answer after the resume
14. WHEN a person resumes THEN the tasks that the pause stopped SHALL start again in the same conversation, and the ones whose needs are done SHALL start
   - a task cancelled meanwhile → it is left as it is; a task of a workflow → from its first block
   - an agent with a wide mode and no approval → `401`, and the project stays paused
15. IF the server stops after the pause was stored and before everything stopped THEN the project SHALL still be paused, and the same pause asked again SHALL stop the rest; a resume that was cut SHALL be finished when the server starts
16. WHEN a project is archived THEN it SHALL start nothing and leave the list of projects in use; restored, it SHALL work again, and the tasks that became ready meanwhile SHALL start by themselves
17. WHEN a project is created, changed, paused, resumed, archived or restored THEN the system SHALL keep who, when, before and after, also after a restart, and answer it by page
18. WHEN a project changes, from any page THEN an open page of projects SHALL be told

### S3: the numbers (P1)

**Acceptance Criteria**

19. WHEN the overview is read THEN the system SHALL answer for each project its folders, open, running, blocked and waiting tasks, agents, last run, spend and budget
20. The spend SHALL be the stored calls of the present month, one amount for each currency, and say when a call had no known price
21. The health SHALL be `paused` or `archived` first; `attention` with a blocked task, one that waits for the person, a check of a folder whose last run failed, a budget at its alert or no folder, with the reasons; else `healthy`
22. WHEN the tasks of all projects are read THEN the system SHALL answer them by page, the last changed first, with the total of the filter
   - 250 open tasks, page 2 of 50 → rows 51 to 100, total 250, none repeated
23. WHEN one project is read THEN the system SHALL answer its line, its folders, its last 8 tasks and last 8 conversations, its integrations and agents; an unknown id is `404`
24. IF a folder of a project is not registered any more THEN the system SHALL say so for that folder and count it in no number
25. WHERE the visitor is a limited remote device THEN it SHALL read the three readings, and every change SHALL be `403`

### S4: the page Projects (P1)

**Acceptance Criteria**

26. WHEN a person uses "Projects" in the side menu THEN the system SHALL open `/projects` with the regions of the base; WHILE the plugin is off the address SHALL lead to Home and the item SHALL not be there
27. WHEN a person searches THEN the cards, the list and the table SHALL show the projects whose name, key or description has the text; with none, "No projects match the search."
28. WHEN a person chooses a project in the list or by its card THEN the inspector SHALL show it and the address SHALL keep it
29. WHEN a person uses "New project", fills name and key, chooses folders, registered or found on the disk, and confirms THEN the system SHALL create it with them; a key in use is refused beside the field and what was typed stays
30. WHEN a person uses the switch Paused THEN the system SHALL ask, saying how many tasks run, with "Pause" and "Pause and stop what runs"; turned off it SHALL resume
31. WHEN a person changes the period or the agent of the table THEN the system SHALL read the table again with that filter; the tiles, the cards and the inspector SHALL stay those of the month
32. WHILE the numbers are read, failed, or there is no project THEN the page SHALL show its loading, its failure with Retry, or its empty state

### S5: the views and one project (P1)

**Acceptance Criteria**

33. WHEN a person uses "All open tasks" or "Needs attention" THEN the main region SHALL list those tasks (attention: blocked, or in review waiting for the person; its number is the total of the list) with project, agent and what they wait for, 50 first, then "Show more"
34. WHEN a person uses a task THEN the system SHALL open its card in the page of orchestration of its folder; a task with no folder SHALL say so
35. WHEN a person uses "Portfolio spend" THEN the system SHALL open the usage page; WHILE the usage plugin is off the row SHALL not be there
36. WHEN a person opens a project THEN the system SHALL show at `/projects/<id>` its tiles, folders, last tasks and last conversations
37. WHEN a person changes the project in the title line or in the list THEN the same view SHALL stay
38. IF the address names a project that does not exist THEN the page SHALL say so and lead to the list

### S6: the settings of a project (P1)

**Acceptance Criteria**

39. WHEN a person changes name, key, description, branch or billing code THEN the system SHALL store them; a refusal SHALL be shown and what was typed SHALL stay
40. WHEN a person adds, moves or takes out a folder THEN the list SHALL show it; a move SHALL be asked first, naming the other project
41. WHEN a new conversation opens in a folder of a project with defaults THEN the composer SHALL start with their model and mode; a conversation that has a message SHALL keep its own
   - a default model that is no longer offered → the last one used in the folder, as with no default; a mode wider than the one of the server → asked with the first message, as a choice by hand
42. WHEN a conversation of a folder calls a provider whose key is set for its project THEN the system SHALL use that key; with none, the one of the folder, then the general one
43. WHEN a person opens the settings of a project THEN the system SHALL show its keys and integrations, its budget with the way to change it, Pause, Archive and the last changes

### S7: many at once, and the end (P2)

**Acceptance Criteria**

44. WHEN a person chooses projects and uses Pause, Resume or Archive THEN the system SHALL do it to each and name the ones that failed; the others SHALL stay done
45. WHEN a person uses "Export" THEN the system SHALL give a CSV with one line for each project shown, with its numbers of the month, and no cell that a spreadsheet runs
46. The documentation, `PARITY.md` and the skills SHALL describe what exists, and the whole suite SHALL pass

## What was looked for and cannot happen

| Case | Why |
| --- | --- |
| a project is deleted while something points to it | there is no delete: `src/backend/server/controllers/projects.controller.ts` has none, and `src/backend/server/module.ts` closes the generated routes of `Project` (`Project: false`) |
| the list of projects grows without end | a person makes each one by hand: the list is read whole, by section 4 of the settings standard |
| git is off | a folder with no repository is a folder; the linked worktree of criterion 7 is read from the file `.git`, with no git program |
| two servers change the same project | the folder of data has one owner at a time (`src/backend/core/schedule/schedulerLease.ts` for schedules); as every other row, the last write stands |

## Out of scope

| Excluded | Why |
| --- | --- |
| people as members, with roles | the program has one person and no accounts; the inspector lists the agents. Told to the owner |
| deleting a project for good | archiving takes it out of sight and loses nothing. Told to the owner |
| a theme for each project | one page shows many projects at once and has one theme. Told to the owner |
| exchanging the secrets of many projects in one action | a project keeps a reference to a secret, never the secret; the reference is changed in its settings. Told to the owner |
| the window that changes the budget | spec `usage-budgets`, slice 4 |
| columns of the board for each project | spec `board-columns` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| what "stop all new runs" does to the work that runs | it goes on to its review; the person may ask to stop it | the product plan: "stop all new runs but keep history"; stopping is a choice in the same window | n |
| a paused lead | its message by the person is refused; a wake for the end of a task passes, and starts no new task | a wake that is refused would be lost | n |
| calls stored before this | stay with no project | writing over the past by a guess of today is worse than a gap | n |
| the project of a folder of two projects | none | the present rule of the import of tasks (`BoardService.intakeProjectId`) | n |
| the default of the project comes before the last model used in the folder | yes | a default that never shows is not a default | n |
| the switch of projects | the list at the left and the field in the title line of the page | the rail and the menu are those of the application | n |
| "active" | neither paused nor archived | the words of the base | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no source binds by capture: `SCREENS.md` settles the regions, and each prompt has the map of its screen, with the reason of each part that is not drawn.

## Slices

The specs go one after the other, in this order: `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets`, `agents-talk`, `board-columns`, `workflow-triggers`. The slices here start after slice 4 of `workspace-checks-screen`, one after the other: each touches the files of the one before.

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | folders of a project, and its calls | `workspace-checks-screen` 4 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | pause, archive, who did it | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | the numbers | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the page Projects | 3 | - | `IMPLEMENTER-PROMPT-4.md` |
| 5 | the views and one project | 4 | - | `IMPLEMENTER-PROMPT-5.md` |
| 6 | the settings of a project | 5 | - | `IMPLEMENTER-PROMPT-6.md` |
| 7 | many at once, documentation, whole suite | 6 | - | `IMPLEMENTER-PROMPT-7.md` |

The spec `usage-budgets` starts after slice 7: it uses `projectOf`, `ChangeLogService` and `billingCode` made here.

## Skills

Of the repository, mandatory: `harness-plugin` with `decorators.md`, `persistence.md` and `updates.md` (every slice); `harness-ui-components`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (4 to 7); `decaf-angular-pages` (4, 5); `harness-settings` (6). Global: `typescript` (1 to 3), `accessibility-audit` (4 to 6), `spec-lean`.

## Sources

- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.3, 5.3.1, 4.1 to 4.4 - what must not be lost
- `workdocs/ui-ux-proposal/images`: projects - the base of the regions, by `SCREENS.md`
- `workdocs/ai/specs/features/teams/plan.md` - the owners of the task, the run and the page of orchestration
- `workdocs/ai/specs/features/teams/SCREENS.md` - the rule of the screens
- `workdocs/ai/specs/features/workspace-checks-screen/plan.md` - the last run of each check
