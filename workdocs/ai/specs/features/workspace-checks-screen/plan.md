# The checks of a workspace, with a screen

**Requested**: 2026-12-29, owner; not read by him yet

## Problem

The checks that prove the work of a team can only be written by a route or by a file in the repository: no screen shows them, changes them or runs them. A check that failed leaves 20 lines, and the rest of what it printed is lost. A person who changed a file by hand has no way to run the same checks that the agents must pass.

Who pays is the person, who writes JSON by hand to use the teams, and who reads 20 lines of a failure that began at line 300. The source gives no numbers.

When this ships, a person opens Settings, Checks, accepts what the program suggests for the project, changes it, and runs it. In the right panel of the Workspace he runs the checks of the folder in front of him, sees each result and opens the whole log, also of the ones the agents ran.

## Shape

This reuses `TaskChecksService` with its model, its limits, its isolation and its file, the settings components, the window of a source text and the right panel; it writes one table with the runs and one component that shows checks in two places. The rules that change an outcome run in `src/backend/core/task/checks`, tested on the RAM adapter in `tests/integration/core/task`.

1. a person opens the page or the panel -> `WorkspaceChecksController` (exists) - reads the checks and the last run of each
2. the person changes, accepts a suggestion or writes the file -> `TaskChecksService` (exists) - checks the limits and stores
3. the person runs them -> `TaskChecksService` (exists) - runs in the folder of the workspace, isolated, one after the other, and keeps one row for each (door 1)
4. a task runs its checks -> `TaskChecksService` (exists) - keeps the same rows, with the task
5. out: `WorkspaceChecksSource` (new) tells who looks that something changed, and the page reads again

```mermaid
flowchart LR
    P((person)) -- 1, 2, 3 --> C[WorkspaceChecksController]
    C -- 2, 3 --> S[TaskChecksService exists]
    F[TaskFlowService exists] -- 4 --> S
    S -- 5 --> U[WorkspaceChecksSource new]
    U -- 5 --> P
```

### Who owns each decision

| Decision | Owner | What the others do |
| --- | --- | --- |
| which checks a folder has, and whether they may run | `TaskChecksService` | the flow of the tasks, the page and the panel ask it |
| the run, its log, how many are kept | `TaskChecksService` | nobody writes a row of a run |
| what happens to a task after its checks | `TaskFlowService` | unchanged |
| the screen | the workspaces plugin | the board shows the log of a task by the same route |

The screen belongs to the workspaces plugin: the checks are of a workspace, their address is `/workspaces/:id/checks`, and that plugin is always on. It takes no new link to another plugin.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing: a check, its result and its approval mean what they mean in the teams spec |
| stored data | a new table; what ran before it has no row, and the thread of its task keeps the 20 lines |
| readers | the card of a task opens the whole log; a new item of updates, `WorkspaceChecks` |
| readers | the page of the projects may ask the last results of a workspace (spec `projects-page`) |

```mermaid
erDiagram
    WorkspaceChecks ||--o{ WorkspaceCheckRun : "ran as"
    Task ||--o{ WorkspaceCheckRun : "asked for"
```

New: `WorkspaceCheckRun`. One-way constraints: its id is made once, when the run starts (door 1).

```mermaid
stateDiagram-v2
    [*] --> running : started
    running --> pass : ended with code 0
    running --> fail : ended with another code, or could not start
    running --> timeout : passed its minutes
    running --> stopped : stopped by the person, or the server stopped
```

## Surface

`GET` and `PUT /workspaces/:id/checks` and `POST .../approve-file` exist since slice 9 of the teams spec. `GET` answers two fields more, `ownerWorkspaceId` and `running`, and a limited device may read it; `PUT` takes `updatedAt` and answers `409` when the checks changed since; the last one does not change.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:id/checks/suggest` | - | `setup?`, `setupMinutes`, `checks` | `200`, `401`, `403`, `404` | person; `403` to a limited device |
| `POST /workspaces/:id/checks/file` | - | the checks | `201`, `401`, `403`, `404`, `409` when the file exists or there is nothing to write | person, with the check of a widening |
| `POST /workspaces/:id/checks/run` | `names?` | `names`: the checks that will run | `201`, `400`, `401`, `403`, `404`, `409` when they run already, wait for an approval, or there are none | person, with the check of a widening |
| `POST /workspaces/:id/checks/stop` | - | `stopped`: how many | `201`, `401`, `403`, `404` | person |
| `GET /workspaces/:id/checks/last` | - | the last run of each check in the folder of the workspace, without the log | `200`, `401`, `404` | person; a limited device reads |
| `GET /workspaces/:id/checks/runs` | `page?`, `limit?`, `taskId?` | `rows` without the log, `total` | `200`, `400`, `401`, `404` | person; a limited device reads |
| `GET /workspaces/:id/checks/runs/:runId/log` | - | `log`, `cut` | `200`, `401`, `404` | person; a limited device reads |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the runs | table `harness_workspace_check_runs`: `id`, `workspaceId`, `place: "workspace" \| "task"`, `taskId?`, `name`, `command`, `result: "running" \| "pass" \| "fail" \| "timeout" \| "stopped"`, `startedAt`, `seconds?`, `log?` (the last 65,536 characters, without secrets), `cut?`; 20 rows are kept for each name in each workspace and place | log files in the folder of the project - they enter the changes of the person, and a folder that is closed takes them away |
| 2. the item of updates | source `WorkspaceChecks`, item the id of the workspace, with no piece | the item `Board` - a page of settings would read again at each change of any task |
| 3. the address of the screen | section `checks` of the settings, `/settings/checks`, group of the agents; panel `workspaces.checks` in `sidebar.right.pane.tab` | a page of its own - the plan of the product puts checks in the inspector |

- Nothing else in this change is hard to reverse

## Criteria

### S1: every run is kept, and a person can run them (P1)

**Acceptance Criteria**

1. WHEN a check runs, for a person or for a task, THEN the system SHALL keep one row from its start to its end, with command, result, seconds and log
   - it prints 200,000 characters → the last 65,536 are kept and the answer says that it was cut; a line with a known secret → the secret is not there
2. WHEN a person runs the checks of a workspace THEN the system SHALL run the ones that hold for its folder, all or the ones named, one after the other, isolated as a command of a new conversation, and never its setup
3. IF they already run for that workspace THEN the system SHALL refuse a second run with `409`; two requests at once start one
4. IF the file of the repository is not approved, or is wrong, or there is no check THEN the system SHALL run nothing and answer `409` with the reason
   - the file changed after it was approved → the same, until it is approved again
5. WHEN a person stops them THEN the system SHALL stop the one that runs, start no other, and keep `stopped`
6. WHEN the server starts THEN each row still `running` SHALL become `stopped`, and nothing SHALL run by itself
7. The system SHALL keep the last 20 runs of each name in each workspace, the ones of a person apart from the ones of tasks, and delete the older ones when a new one ends
8. WHEN a workspace leaves the list THEN the system SHALL stop what runs there and delete its runs and its checks; the thread of a task SHALL stay
9. WHEN the folder is another copy of the same repository and has no checks of its own THEN the system SHALL use the ones of the main copy, with its approval
   - the git plugin is off → only its own; the file of the copy is approved with another content → only for the copy, and the main one stays approved
10. The history SHALL be given by page, the newest first, 10 when no size is asked and 600 at most, never with the log
    - a page after the last one → no rows and the right total

### S2: the program suggests and writes the file (P1)

**Acceptance Criteria**

11. WHEN a suggestion is asked THEN the system SHALL answer the setup of the lock file and a check for each script it knows, store nothing and run nothing
    - `package.json` with `typecheck`, `lint`, `test`, `build` and the lock file of pnpm → `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build`, with the setup `pnpm install --frozen-lockfile`
    - a `Makefile` with `test` and `lint` → `make test`, `make lint`, named `make-test` and `make-lint` when the name is taken; `pytest` in `pyproject.toml` → `pytest`; nothing known → an empty list
    - an invalid `package.json`, a link or a file above 1 MiB → that file gives nothing
12. WHEN a person writes the file THEN the system SHALL create `.harness/checks.json` with what is stored and approve it for that workspace; IF it exists, or its folder is a link, THEN the system SHALL refuse and change nothing

### S3: the page of settings (P1)

**Acceptance Criteria**

13. WHEN a person opens Settings, Checks THEN the system SHALL show the checks of the workspace chosen, the last one used first, and where they come from: stored here, the file of the repository, or none
14. WHEN a person adds or changes a check in the window and saves THEN the system SHALL store it; a wrong name, command or time SHALL be said beside its field and store nothing
15. WHEN a person removes a check and confirms THEN the system SHALL store the list without it
16. WHEN there is no check and the person uses "Suggest" THEN the system SHALL show what would be stored and store it only when confirmed; with checks there it SHALL say that they are replaced
17. WHILE the file of the repository rules the page SHALL show its checks to read only, and say that they are changed in the file
18. WHERE the file waits for an approval the page SHALL show its commands and "Approve"; IF the file changed meanwhile THEN it SHALL show the new ones and approve nothing
19. WHEN a person uses "Run" of a row or "Run all" THEN the page SHALL show the check running and its result with no action of the person; "Stop" SHALL be there while one runs
20. WHEN a person opens the log of a run THEN the system SHALL show it whole, as it was kept, in a window
21. WHEN the checks change from another page THEN the page SHALL show it; a window that is open SHALL keep what was typed

27. IF the checks were changed in another place since they were read THEN the system SHALL refuse the saving with `409`, show the present ones and keep what was typed

### S4: the panel, and the log in the card (P1)

**Acceptance Criteria**

22. WHEN a person opens the tab "Checks" of the right panel THEN the system SHALL show the checks of the folder of that conversation with their last result, "Run all", "Run" of each and the log
23. The tab SHALL list the runs of that workspace, 10 first, then "Show more", with the title of the task when it was one
24. WHEN there is no check THEN the tab SHALL lead to Settings, Checks, with that workspace chosen
25. WHEN a person opens a check in the evidence of a card THEN the system SHALL show its whole log; a run no longer kept SHALL show the last lines of the thread
26. WHILE a limited device looks the system SHALL give it the results and the log and refuse every order with `403`

## Out of scope

| Excluded | Why |
| --- | --- |
| output while the command runs | the log comes when each check ends; a terminal shows a command live. For good, told to the owner |
| running the setup in the folder of the person | it may change what he installed; the teams spec refuses it too |
| taking back an approval by a button | changing the file already takes it back: the approval is of its exact content |
| "failing checks" in the cards of the projects | spec `projects-page`, which asks `TaskChecksService.last` |
| checks that run on the site of the repository | spec `pull-request-follow` |
| an overview page of a workspace | the application has no such page: the Workspace is its conversation, and the tab of this spec is where the plan puts the checks beside it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| who owns the screen | the workspaces plugin | the checks are of a workspace, and the plugin is always on | n |
| one component for the page and for the panel | an input says the place | the owner wants ready pieces, and both show the same rows | n |
| the runs that are kept | 20 for each name, 65,536 characters each | a failure is read soon, and the store does not grow without end | n |
| the group in the menu of the settings | with the agents | the checks exist for the work of the agents | n |
| another copy of the repository, in a folder the program did not make | uses the checks of the main copy too | it is the same project; its own ones win when it has them | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no source binds; the base of the screen is in `SCREENS.md` of the teams spec.

## Screens

The rule is `workdocs/ai/specs/features/teams/SCREENS.md`; it holds here whole. The page is a settings page, by `workdocs/ai/reports/settings-standard/MOULD.md` whole; that file is not versioned, so its parts are written in the map of `IMPLEMENTER-PROMPT-3.md`. The base of the tab is the inspector of the images `workspace-light` and `workspace-dark`, whose fourth tab is "Checks" with cards one under the other: heading and number at the top of the card, rows under it. The map is in `IMPLEMENTER-PROMPT-4.md`.

### New components

| Name | What it draws | Looked at | Why none serves |
| --- | --- | --- | --- |
| `DcfHarnessWorkspacesChecksComponent`, `ngx-decaf-harness-workspaces-checks` | the content of the section and of the tab: it only joins the settings card, rows, menu, window and log window of the kit | `plugins/workspaces/src/ui/components/projects/projects.component.html:1`, `plugins/commands/src/ui/components/list/list.component.html:136`, `plugins/git/src/ui/components/worktrees/worktrees.component.html:12` | each is the content of its own section, with its own data; a settings page of the mould has one content component, and the core form (`ngx-decaf-harness-settings-group`) draws the fields of one row, not a list with actions |

## What this spec takes from the teams spec

Slice 1 starts when slices 20 of the teams spec and 1 of `pull-request-follow` are approved and in your base (`src/backend/core/task/delivery.ts` carries the pull-request methods); each later slice starts when its own start condition holds in its base. They use, of teams, `TaskDelivery` (8), `TaskChecksService` with its model, routes and window of approval (9), the drawer and its evidence (11), and `ownsData` (13).

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | every run is kept, and a person can run them | teams 20, `pull-request-follow` 1 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | the suggestion and the file | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | the page of settings | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the tab, and the log in the card | 3 | - | `IMPLEMENTER-PROMPT-4.md` |

Each slice starts when its own start condition holds in its base, and otherwise in the order of this table: up to three may run at the same time when none needs another. Each one leaves the product working: after 1 and 2 the routes are there and nothing changes on the screen; 3 and 4 show them.

## Skills

Of the repository: `harness-plugin` with `decorators.md`, `persistence.md` and `updates.md` (every slice: a table, an item of updates, a panel); `harness-settings` (3: a section of the settings); `harness-ui-components`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (3, 4: a component). Global: `typescript` (1, 2), `security-check` (1, 2: commands of a repository), `accessibility-audit` (3, 4), `spec-lean`, `references/build.md`.

## Sources

- the order of the owner of 2026-12-29: "start writing the specs; let us close all the specs so that the team mode comes out complete" - it settles that this is written now
- `workdocs/ai/specs/features/teams/plan.md`, out of scope, "the checks with a screen to edit them in the page" - what this spec is
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.1 and 5.2, and the images of `SCREENS.md` - what the checks show and where
- the orchestration of the fork, read only - the behaviour of the editor, the suggestion and the writing of the file
