# Teams, tasks, board and workflows

**Approved**: 2026-12-28 - user: "Pronto, disparam aí um Opus para escrever a especificação [...] Qualquer coisa tu já vai lançando"

What that line is: on 2026-12-28 the owner closed the decisions of `COVERAGE.md` one by one and ordered the spec to be written and its slices launched. He has not read this plan.

## Problem

A person who wants several agents to work on one request has to do the coordination by hand. A task given to an agent starts one run and nothing follows it: when the run ends, nobody checks, reviews, merges or starts the task that was waiting. A team run calls one child at a time, inside one process, and a restart loses it. The board, the task graph and the workflow editor are drawn and no address opens them. The caps of the budget show a state and stop nothing.

Who pays is the person: time spent as the messenger between agents, and tokens spent when an agent asks for the state in a loop. Evidence: in a real run of the orchestration of the fork the lead asked for the state 37 times or more in about 12 minutes and then stopped two workers that were working; four reviews ran over an empty change. In our code two requests at once start two runs of one task (`workdocs/ai/artifacts/BUG-26-12-2026-12-two-requests-at-once-start-two-runs-of-o.md`).

When this ships, a person talks to a lead agent. The lead divides the work among the agents under it and rests. The program, not a model, starts each task, runs the checks, asks for the review, merges and starts the next one. Everything shows on a board, on a page of its own.

## Shape

This reuses the board, the task store, the agent runs, the agent profiles, the teams, the git worktrees, the chat, the cost rows and the undrawn screens the repository has; it writes one new service, which decides what happens after a run ends. The rules that change an outcome run in `src/backend/core/task`, tested with the real services on the RAM adapter (`tests/integration/core/task/support.ts`).

1. a person writes to the lead -> `SessionsApiService` (exists) - an ordinary message in an ordinary session, whose agent is the root of a team
2. `AgentLoopService` (exists) - runs the turn of the lead; the lead calls the tool `task_plan`
3. `TaskService` (exists) - stores the main task and its subtasks (door 1); the board shows them at once
4. `TaskFlowService` (door 2) - takes each task whose needs are done, by one conditional write, and asks for a run
5. `AgenticRunService` (exists, door 3) - runs the agent in a conversation of its own, and later continues the same conversation
6. `TaskFlowService` (door 2) - reads the status line at the end of the report: done goes on, blocked or question stops
7. `GitTaskDelivery` (door 4) and `TaskChecksService` (door 5) - folder and branch, checks, change to review, merge into the task above
8. `TaskFlowService` (door 2) - when every awaited task ended, wakes the lead once with one line for each
9. out: `UpdateSourceService` (exists) tells the page that the board changed; a person approves the main task

```mermaid
sequenceDiagram
    participant P as Person
    participant S as SessionsApiService
    participant L as AgentLoopService
    participant T as TaskService
    participant F as TaskFlowService
    participant R as AgenticRunService
    participant D as GitTaskDelivery and TaskChecksService
    participant U as UpdateSourceService
    P->>S: 1. message to the lead
    S->>L: 2. turn of the lead
    L->>T: 3. task_plan: main task and subtasks
    T->>F: 4. a task whose needs are done
    F->>R: 5. run, or continue, the agent
    R-->>F: 6. report with its status line
    F->>D: 7. checks, change, review, merge
    F->>L: 8. one wake, one line for each task
    T->>U: 9. the board changed
    P->>F: 9. approves the main task
```

### Who owns each decision

| Decision | Owner after this | What the present callers do |
| --- | --- | --- |
| what a task is, its status, its needs, who holds it | `TaskService` (`src/backend/core/task/TaskService.ts`) | the board, the routes, the intake of Jira and GitHub and the graph go on calling it; `team_task_*` go through it from slice 20 |
| what happens next to a task | `TaskFlowService`, new, `src/backend/core/task/TaskFlowService.ts` | nobody decides it today |
| to whom a task goes: agent, workflow or conversation | `TaskRoutingService` (exists) | its agent target asks `TaskFlowService.start`; workflow and conversation stay as they are |
| the run of an agent and its conversation | `AgenticRunService` (exists) | the team-run page and `POST /agents/runs` keep it; task runs use it with `taskId` |
| what an agent is when it runs | `AgentProfileService.runtimeOf` (exists, door 3 of the agents plan) | unchanged |
| who is under whom, who reviews, who approves | `AgentHierarchyService` (exists), with the new fields of door 6 | the settings of the teams write them |
| the defaults of every team | the one settings row of the agents plugin (`AgentsSettings`) | new fields, never a second model |
| folder, branch, change, merge | the git plugin, by the seam `TaskDelivery` | the worktree of an ordinary conversation is unchanged |
| the money | `BudgetService` (exists) | answers the same routes; a new gate asks it before each call |
| what is live on the page | `UpdateSourceService` (exists), item `Board` | no connection of its own, no reading on a timer |

`SubagentService` cannot be the run owner: `start` refuses an agent called from a conversation that has an agent, and the lead has one (`src/backend/core/subagent/SubagentService.ts`, `start`). Two services call an agent today and both stay until slice 18 makes the calls that wait rest: nothing is switched off before that.

### The page

A new page, `/orchestration/:workspaceId`, with its own page model and its own item in the side menu. It is not the Workspace. It belongs to the **board plugin**: its capability is work given to agents and seen moving, and it already owns the board and its drawer. The agents plugin owns who the agents are, and its settings; the projects plugin owns the graph; the workspaces plugin owns the chat of a workspace. No plugin may take a new link to another (`tests/unit/structure/plugin-links.test.ts`), so the page model of `src/frontend`, which may import every plugin, puts the parts together, and the other plugins give their views through a slot of the board plugin, `orchestration.view`.

| Region | What it has | Component that fills it | Shared by |
| --- | --- | --- | --- |
| `top` | team, new orchestration, what waits for the person, link to the Workspace | `DcfHarnessBoardTopbarComponent` (new; made of `ngx-decaf-select`, `ngx-decaf-label`, `ngx-decaf-button`, `ngx-decaf-badge`) | - |
| body, left | the conversation with the lead, with its composer and worktree box | `ngx-decaf-harness-workspaces-panes` (exists), which draws `ngx-decaf-harness-workspaces-chat` in its pane | import from `@decaf-ts/harness-workspaces/ui` in the page model |
| body, right | the views: Board, then Graph, Team, Usage and History as their slices bring them | `DcfHarnessBoardViewsComponent` (new; made of `ngx-decaf-tab` and `ngx-decaf-harness-slot-outlet`) | slot `orchestration.view` |
| view Board | columns, cards, drawer | `ngx-decaf-harness-board-page` (exists) | same plugin |
| view Graph | the subtasks and their needs | `ngx-decaf-harness-graph-canvas` (exists, projects plugin) | slot |
| view Team | the tree, with who is at work | `ngx-decaf-harness-agents-team-graph` (exists, agents plugin) | slot |
| view Usage, view History | cost by task and agent; past runs | library table, in the board plugin | - |

The conversation of the lead is one ordinary session with two doors: the list of the Workspace and this page. There is one conversation object in the browser: the pane service of the workspaces plugin goes on owning it, and learns that its address may start with `/orchestration`.

The Workspace changes only in its side menu: a section "Orchestrations", between the pinned and the ordinary conversations, and the button that the list already has. The conversations of the other agents have a delegated origin, so that list never shows them; they open from the card of their task.

**Kit only.** Every screen uses the components of the kit (the library, the core plugin, the ready components of the plugins) and its style system: class maps in `theme.ts`, tokens, Tailwind utilities. No invented component, class vocabulary, colour, size or native control. A new component exists only when a prompt names it and says of which kit pieces it is made. Action buttons (footers of panels, windows, forms, drawers and menus) are aligned to the right, never to the left, with the main action last. Ready code of other places is read to learn the behaviour, never copied. Look is not specified: the owner sees everything in his browser after the last slice, and there is one round of correction.

### States of a task

```mermaid
stateDiagram-v2
    [*] --> todo : created
    todo --> in_progress : needs done and taken by one run
    in_progress --> in_review : report done, or question asked
    in_review --> in_progress : answer, changes asked, checks failed
    in_progress --> blocked : another task, something outside, permission or cap
    blocked --> in_progress : unblocked by who it names
    in_review --> done : approved and merged
    todo --> cancelled : cancelled
    in_progress --> cancelled : cancelled
    in_review --> cancelled : cancelled
    done --> [*]
    cancelled --> [*]
```

`backlog` stays parked work, moved to `todo` by a person.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `in_review` meant "a person looks"; now it also means "waits for an answer", and the card says for whom - the board and `BOARD_COLUMNS` branch on it |
| domain | `blocked` could be set with no reason; now it always names who unblocks |
| domain | an orchestration is a session with the field `orchestration`; nothing else marks it |
| stored data | rows of `harness_tasks` without the new fields are read with defaults and written whole at the next change; nothing to migrate |
| stored data | rows of teams and of the agents settings without the new fields are read with the defaults |
| readers | the board and its drawer show the new facts; `GET /tasks`, `GET /board` and `GET /graph` answer them; the intake of Jira and GitHub never writes them |
| readers | `session-auto-resume` stops continuing the conversations of teams, which the flow continues |
| readers | the list of workspaces leaves out the folders of tasks |

```mermaid
erDiagram
    Project ||--o{ Task : "owns"
    Task ||--o{ Task : "divides into"
    Task ||--o{ TaskDependency : "waits for"
    Task ||--o{ TaskMessage : "has the thread"
    Session ||--o{ Task : "asked for"
    AgentHierarchy ||--o{ AgentHierarchyNode : "has places"
    AgentHierarchy ||--o{ Session : "leads"
    WorkspaceChecks ||--o{ Task : "checks"
    CostRow }o--|| Task : "is spent on"
```

New: `TaskMessage`, `WorkspaceChecks`, and the fields of doors 1, 6 and 7. One-way constraints: one holder for each task (door 1); one thread row for each stored message id (door 1).

## Surface

Every route below keeps the guards of its controller: a server on this computer with no credential answers as today; with one configured and none sent, `401`. A limited remote device reaches only the routes added to `src/shared/remote/device-routes.ts`: the readings, and the answer to a question; the others give it `403`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /board` | `projectId?`, `workspaceId?`, `sessionId?` | columns with their tasks, sources | `200`, `401` | person |
| `GET /graph` | `projectId?`, `workspaceId?`, `sessionId?`, `rootId?` | nodes with agent and cost, edges, critical path | `200`, `401` | person |
| `GET /tasks/:id/thread` | - | the thread, oldest first | `200`, `401`, `404` | person |
| `GET /tasks/:id/evidence` | - | checks, verdicts and the change | `200`, `401`, `404` | person |
| `GET /board/usage` | `sessionId` | tokens, calls and cost by task and by agent | `200`, `400`, `401` | person |
| `POST /tasks/:id/start` | `force?` | the task | `201`, `401`, `404`, `409` when it is held, has open needs or no agent | person; wide agents ask the credential or PIN |
| `POST /tasks/:id/approve` | `note?` | the task | `201`, `401`, `404`, `409` when it is not in review | person |
| `POST /tasks/:id/request-changes` | `text` | the task | `201`, `400`, `401`, `404`, `409` | person |
| `POST /tasks/:id/cancel` | `reason?` | the task | `201`, `401`, `404`, `409` when it already ended | person |
| `POST /tasks/:id/retry` | - | the task | `201`, `401`, `404`, `409` when it runs | person |
| `POST /tasks/:id/message` | `text` | the row of the thread | `201`, `400`, `401`, `404` | person |
| `POST /tasks/:id/questions/:messageId/answer` | `option?`, `text?` | the row of the thread | `201`, `400`, `401`, `404`, `409` when it was answered | person |
| `POST /tasks/:id/plan/preview` and `POST /tasks/:id/plan/apply` | a proposed list of subtasks; `apply` takes the token of the preview | the difference; the tasks | `201`, `400`, `401`, `404`, `409` when the graph changed since the preview, `422` for a circle | person |
| `POST /orchestrations` | `sessionId?`, `workspaceId`, `teamId`, `worktrees?`, `title?` | the session | `201`, `400`, `401`, `404` unknown team or workspace | person |
| `GET /workspaces/:id/checks` and `PUT /workspaces/:id/checks` | setup and checks | what runs, and from where | `200`, `400`, `401`, `404` | person |
| `POST /workspaces/:id/checks/approve-file` | `hash` | what runs | `201`, `401`, `404`, `409` when the file changed | person |
| `GET /tasks/:id/checks` and `POST /tasks/:id/checks/approve` | the second takes `hash` | what runs in the folder of the task; the task | `200` or `201`, `401`, `404`, `409` when the file changed | person |

## Landing

Each slice that makes a door true writes it in `workdocs/ai/specs/STATE.md` with the next free number.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. what is stored of a task | `harness_tasks` gains `workspaceId?`, `kind?: "work" \| "code" \| "consult" \| "list"` (absent is `work`), `revision?` (absent is 0), `acceptance?`, `writeScopes?`, `waiting?: { on, who?, why, messageId? }`, `holder?`, `requesterSessionId?`, `teamId?`, `notice?: "due" \| "sent"`, `worktrees?`, `worktree?`, `attempts?`, `rounds?`, `budgetUsd?`, `budgetTokens?`, `estimateMinutes?`, `list?: { id, needs }` (only of the kind `list`); new table `harness_task_messages`, one row for each report, question, answer, verdict, check, merge and message, with an id that is never stored twice | a second record for each hand-off - two owners of "what does this agent do next" |
| 2. who decides the next step | service `harness-task-flow`, `TaskFlowService`: `start`, `move`, `approve`, `requestChanges`, `cancel`, `retry`, `message`, `answer`, `plan`, `recover`, `useDelivery` | each caller chains the steps - it is how nothing follows a run today |
| 3. a run that belongs to a task | `AgenticRunRequest.taskId`, `parentSessionId`, `placeInstructions`; `AgenticRunService.continueRun(runId, input)`; durable event `agentic/run-continue`; the conversation has origin `agentic` and `Session.taskId` | a second starter of agents - the parts of `start` would be written twice |
| 4. the folder of a task | interface `TaskDelivery` in the core, given by the git plugin with `useDelivery`; branch `wt/task-<8 characters of the id>`, or the whole id when that name is taken; the folder belongs to a task only by its `WorkspaceRecord` with the whole `taskId`, left out of every list | the core calls git - it may not import a plugin, and there would be two owners of worktrees |
| 5. the checks | table `harness_workspace_checks`, one row for each workspace: `setup?`, `checks: { name, run, minutes }[]`, `approvedFileHash?`; or the file `.harness/checks.json` of the repository, used only while its SHA-256 is the approved one | run what the repository says with no approval - a pulled change would run commands nobody saw |
| 6. the rules of a team | `AgentHierarchy` gains `reviewerAgentId?`, `approveSubtasks?: "reviewer" \| "person"` (absent `reviewer`), `approveMain?: "person" \| "reviewer"` (absent `person`), `reviewRounds?`, `tasksAtOnce?`, `delivery?: "merge" \| "pull-request"` (absent `merge`), `rules?`; `AgentHierarchyNode` gains `reviewerAgentId?`, `onFailure?: "requester" \| "person"` (absent `requester`) | fields on the agent - one agent may be in several teams, under different ones (OD-1 of the agents plan) |
| 7. the mark of an orchestration | `Session.orchestration?: { teamId: string; worktrees: boolean }` and `Session.taskId?: string`; a fork copies neither | a new `origin` - several rules read "no origin" as "a conversation of the person", which it is |
| 8. how an agent ends its work | the last line that is not empty: `STATUS: DONE`, `STATUS: BLOCKED - <reason>` or `STATUS: QUESTION - <reason>`; of a reviewer, `VERDICT: APPROVE` or `VERDICT: CHANGES - <reason>` | a tool call - a program of this computer may not have the tool, and the program would have to open the report |
| 9. the tools of a team | `task_plan`, `task_list`, `task_read`, `task_message`, `task_cancel`, `task_ask`, `task_answer`, offered only in a conversation of a team | the `team_*` names - they are a private list of one conversation today and have other shapes |
| 10. addresses | `/orchestration/:workspaceId?sessionId=&task=&view=`, `/orchestration`, `/studio/workflows`, `/studio/workflows/:workflowId`; slot `orchestration.view`; update item `Board`, id `all` | a panel of the Workspace - refused by the owner on 2026-12-28 |
| 11. on by default | `@decaf-ts/harness-board`, `@decaf-ts/harness-projects` and `@decaf-ts/harness-studio-workflows` in `DEFAULT_ENABLED_PLUGINS`, none in `LOCKED_PLUGINS` | leave them off - the page would exist only for who edits an environment variable |

- Nothing else in this change is hard to reverse

## Criteria

### S0: how a program of this computer gets the team tools (P1, spike)

One answer in writing: does the installed program call a tool of the harness.

**Acceptance Criteria**

1. WHEN the spike ends THEN its report SHALL say, for the isolated mode and for the other mode, whether the program listed and called the tool, and with which literal name

### S1: the board on its own page (P1)

The person opens Orchestration in the side menu and sees the real tasks.

**Acceptance Criteria**

2. WHEN a person uses "Orchestration" in the side menu THEN the system SHALL show the page of the last workspace opened, or of the first one, at `/orchestration/<id>`; with no workspace it leads to Home
3. WHEN the page opens THEN the system SHALL show the six columns with the tasks of that workspace, and each card its identifier, priority, source, title, agent, progress of subtasks, cost, state and number of open needs
4. WHEN a person changes the scope to "Whole project" THEN the system SHALL show every task of the project of the workspace; "This workspace" goes back
   - a workspace with no project → the scope is not offered
5. WHEN a task changes, from any page, tool or import THEN an open board SHALL show it with no action of the person and no reading on a timer
6. WHEN a person uses "New task", writes a title, a description, criteria and an agent, and confirms THEN the system SHALL create the task in the workspace and its project; an empty title is refused beside the field and nothing is created
7. WHEN a person moves the focused card with the keyboard (Space picks it, the arrows move it, Enter drops it, Space again or Escape gives up) THEN the system SHALL do what the same drag does; a refused move says why in the alert of the board
8. WHILE the board plugin is off THEN the page SHALL lead to Home and the item of the menu SHALL not be there

### S2: one owner of the task (P1)

**Acceptance Criteria**

9. WHEN two requests give one task to one agent at the same time THEN the system SHALL start one run, and answer `linked` to the other
10. IF a change names a revision that is not the present one THEN the system SHALL refuse it with `409` and change nothing
11. WHEN two changes of different fields arrive together THEN the system SHALL keep both
12. IF a task moves to `blocked` with no `waiting.who` THEN the system SHALL refuse it with `400`; a move by a person names the person
13. WHEN a row stored before this change is read THEN the system SHALL answer kind `work`, revision 0 and empty lists, and not rewrite it
14. WHEN anything is said about a task THEN the system SHALL keep it in its thread, in order, once for each id
15. The Jira and GitHub intake SHALL never change the kind, the holder, the waiting, the thread or the status of a task that exists
16. IF the workspace of a task belongs to another project than the task THEN the system SHALL refuse it with `422`

### S3: a task runs, reports and goes on (P1)

**Acceptance Criteria**

17. WHEN a person drags a card with an agent to "In progress", or uses Start THEN the system SHALL start its agent in a conversation of its own and show the card as running
   - no agent → refused, "Choose an agent first"; open needs → refused, naming them
18. WHEN the run ends with `STATUS: DONE` THEN the system SHALL keep the report in the thread and move the task to `in_review`, waiting for the person
19. WHEN the run ends with `STATUS: BLOCKED - <reason>` THEN the task SHALL go to `blocked` with the reason and who unblocks it
20. IF the last line has no status THEN the system SHALL ask for it once, in the same conversation; IF it is missing again THEN the run SHALL count as failed
21. WHEN the last need of a task is done THEN the system SHALL start that task with no model called to decide it, by priority and then by age, up to the number of tasks at once
   - a cancelled need → the task does not start, and it names the cancelled one
22. IF a run fails THEN the system SHALL try again in the same conversation, up to 3 failures in a row, and then tell who asked for it, or the person when the place of the agent says so
23. The run of a task SHALL have no limit of steps and of tokens of the team run settings; its limits are the caps of the task and the time without activity
24. The conversation of a task SHALL not be in the list of the Workspace and SHALL never have a wider mode than the conversation that asked
25. WHEN a tool of a task waits for an approval THEN the card SHALL say that it waits for the person
26. WHEN a person cancels a task THEN the system SHALL stop its run and its open subtasks, and no message waiting for them SHALL start them again

### S4: the rules of a team (P1)

**Acceptance Criteria**

27. WHEN a person saves a team with a reviewer, who approves subtasks and the main task, review rounds, tasks at once, delivery and rules THEN the system SHALL answer them back in the next reading and keep every place of the tree
28. WHEN a person saves the place of an agent with its own reviewer and what happens on failure THEN the system SHALL use them before the ones of the team
29. IF a reviewer does not exist, or is the agent it would review THEN the system SHALL refuse the save with `400`
30. WHEN a person opens the settings of the agents THEN the system SHALL offer: worktree for each task (on), who an agent may talk to (those under it), tasks at once (3), review rounds (2), minutes without activity (20) and protected branches (`main, master`)
31. The teams and the settings row stored before this change SHALL behave with those defaults

### S5: the lead divides the work and rests (P1)

**Acceptance Criteria**

32. WHEN `POST /orchestrations` names a team and a workspace THEN the system SHALL create one ordinary session whose agent is the root of the team, marked as an orchestration
33. WHEN the lead calls `task_plan` with a main task and subtasks THEN the system SHALL store all of them or none, with their needs, criteria and agents, and the board SHALL show them before the turn ends
   - an agent that is not under the caller → refused, naming those who are; a circle of needs → refused; the same title still open → the existing one is answered and nothing is created
34. The tools `task_*` SHALL be offered only in a conversation of a team, and `subagent_*` and `team_*` SHALL not be offered there
35. WHEN every subtask a conversation waits for ended THEN the system SHALL wake it once, with one line for each task and the way to its report, and never the report itself
   - one that was already told as blocked, failed or asking, and one behind it, do not hold the wake of the others
36. WHEN a subtask is blocked, failed or asks THEN the system SHALL wake who asked for it at once
37. WHILE the requester has a turn running THEN the wake SHALL wait for it to end; a wake SHALL be stored before the turn and never be delivered twice, also after a restart
38. IF an agent asks to give work to one above it that waits for it THEN the system SHALL refuse it
39. WHEN the turn after the last wake ends with no open subtask THEN the main task SHALL go on to its checks or to the person
40. The conversation SHALL show a wake as a notice, not as a message of the person

### S6: the conversation with the lead on the page (P1)

**Acceptance Criteria**

41. WHEN a person chooses a team, writes and sends THEN the system SHALL create the orchestration and answer in the same page, with the address `/orchestration/<workspace>?sessionId=<id>`
42. WHEN a person opens an orchestration by its address, or reloads it THEN the system SHALL show its conversation beside its board, filtered by it
43. WHEN the same conversation is opened in the Workspace THEN the system SHALL show the same messages, with nothing copied
44. The box of the worktree SHALL start with the value of the settings, hold for that request only, and never move the conversation of the lead to another folder
45. WHEN the server wakes the lead while the page is open THEN the page SHALL show the new turn with no action of the person
46. WHILE there is no team THEN the page SHALL say so and lead to Settings, Agents, Teams

### S7: the section in the Workspace (P1)

**Acceptance Criteria**

47. WHEN a workspace has orchestrations THEN its side menu SHALL list them in a section "Orchestrations", between the pinned and the ordinary ones, that folds; with none, the section SHALL not be there
48. The side menu SHALL show a pinned orchestration only in the pinned section
49. WHEN a person clicks the row THEN the system SHALL open the conversation in the Workspace; WHEN the person uses its link THEN the system SHALL open the orchestration page of that conversation
50. WHEN a person uses the button "Orchestration" of the list THEN the system SHALL open the page of that workspace; WHILE the board plugin is off the button and the links SHALL not be there

### S8: a folder for each task, and the merge (P1)

**Acceptance Criteria**

51. WHEN a `code` task starts with worktrees on THEN the system SHALL give it a folder and a branch from the branch of the task above it, or from the branch of the workspace for a main task, and run the agent there
52. The folders of tasks SHALL not be in the list of workspaces of any screen
53. WHEN a subtask is approved THEN the system SHALL merge it into the branch of the task above it; only the main task goes to the base branch
54. IF the merge has a conflict THEN the system SHALL leave both sides as they were and give the files back to the agent of the task
55. IF the checkout of the base branch is on another branch, or has changes in the files of the merge THEN the system SHALL refuse the merge, name the files, and keep the task in review
56. WHEN a task is merged THEN the system SHALL remove its folder and branch; a folder with something to lose stays, with a warning in the thread
57. The task that is not code SHALL have no folder, checks nor merge
58. IF git is off, or the folder is not a repository THEN a code task SHALL run in the folder of the workspace, one at a time

### S9: the checks (P1)

**Acceptance Criteria**

59. WHEN a code task says it is done THEN the system SHALL run the checks of its workspace in its folder, isolated as a command of that conversation, with no model called
60. IF a check fails or passes its time THEN the system SHALL send its name and the last 20 lines to the agent, in the same conversation
61. IF the repository has `.harness/checks.json` and its content was not approved THEN the system SHALL run nothing of it and wait for the person, who sees what would run
62. WHEN a folder is made THEN the system SHALL run its setup before the agent starts: the one stored, else the install of the lock file; a setup that fails keeps the agent from starting and offers Retry
63. The result of each check SHALL be evidence in the thread: name, result, time and last lines

### S10: the reviewer (P1)

**Acceptance Criteria**

64. WHEN the checks pass and the agent has a reviewer THEN the system SHALL ask it in a conversation that only reads, with the criteria, the report and the change
   - a change of up to 64 KiB goes whole; a larger one goes as the list of files with the commands to read it
65. IF there is no change THEN the system SHALL start no reviewer, count no round, and leave the task waiting with "No change was made"
66. WHEN the verdict asks for changes THEN the system SHALL give the findings to the agent and count a round; after the last round the task SHALL wait for the person
67. WHEN the reviewer approves a subtask and the team lets it THEN the system SHALL approve it; the main task SHALL wait for the person unless the team says otherwise
68. The reviewer SHALL not be able to write, run a command that is not in its list, or give work

### S11: the person decides (P1)

**Acceptance Criteria**

69. WHEN a person opens a card THEN the system SHALL show description, criteria, agent, subtasks, thread, evidence, budget, needs and what it waits for, with Approve, Ask for changes, Retry, Cancel and Open conversation when each applies
70. WHEN a person approves a task in review, by the button or by dragging it to "Done" THEN the system SHALL merge it and finish it; a main task with an open subtask SHALL be refused, naming it
71. WHEN a person asks for changes THEN the text SHALL reach the agent in the same conversation
72. WHERE the team delivers by pull request, WHEN the main task is approved THEN the system SHALL open one with the git plugin and keep its address in the thread, and not merge
73. IF the base branch is a protected one THEN only a person SHALL approve the main task, whatever the team says
74. WHILE the request has no worktrees THEN code tasks SHALL run one at a time in the folder of the conversation, the change SHALL be the one made since the task began, and approving SHALL merge nothing
75. WHEN a person opens the conversation of a card THEN the system SHALL show it to read, in the page

### S12: a question belongs to the task (P1)

**Acceptance Criteria**

76. WHEN an agent asks with `task_ask` THEN the system SHALL keep the question in the thread with its options and recommendation, keep the agent, move the task to `in_review`, and mark on the card for whom it waits; no card is created
77. WHEN the question is answered THEN the system SHALL wake that agent with the answer, once; a second answer gets `409`
78. IF the question names an agent THEN only that agent or the person SHALL answer it, and an agent that the setting does not allow SHALL be refused
79. WHERE a question may follow its recommendation after some minutes, WHEN that time passes with no answer THEN the system SHALL answer with it and say so in the thread
80. WHILE a question waits THEN other tasks that do not need it SHALL go on
81. The page SHALL show how many questions wait for the person, and lead to each

### S13: after a restart, and when nothing moves (P1)

**Acceptance Criteria**

82. WHEN the server starts THEN the flow SHALL continue once each task that was cut, and tell the agent that it was cut; a second cut SHALL leave it failed, with the reason
83. WHEN the server starts THEN a wake that was due and not delivered SHALL be delivered, and one already in the log SHALL not be repeated
84. The plugin `session-auto-resume` SHALL not continue a conversation of a team, and SHALL go on continuing the others
85. IF a run has no activity for the minutes of the setting THEN the system SHALL stop it and try again; activity is any event of its conversation, never an answer to the lead
86. WHILE a task runs THEN the card SHALL say when its last activity was, and that it changed to a reserve model when it did

### S14: the budget stops a run (P1)

**Acceptance Criteria**

87. WHEN the project, the provider, the company or the task reached its cap THEN the system SHALL make no further model call for it, keep what was done, and block the task naming the cap and the person
    - the cap of a task counts the tasks below it, and stops them too; a stop by a cap wakes nobody, for only the person raises it
88. WHEN the person raises the cap and uses Retry THEN the task SHALL go on in the same conversation
89. The system SHALL store each call of a task as a cost row with its task, project, agent and run
90. IF a model has no known price THEN the drawer SHALL say "price not known", and the cap in tokens of the task SHALL hold

### S15: the graph (P1)

**Acceptance Criteria**

91. WHEN a person opens the view Graph THEN the system SHALL show the tasks of the orchestration with needs, state, priority, agent and cost, the critical path, and filters for blocked, ready and done
92. WHEN a person uses "Run now" on a ready node THEN the system SHALL start it; on one with open needs the action SHALL be off and name them
93. WHEN a node is chosen THEN the system SHALL show the cost of its whole subtree and its estimate when it has one
94. WHEN a person asks to plan again THEN the system SHALL show what is added, changed and cancelled before anything is stored, and apply it only when confirmed; a task that ran is never removed
95. WHEN a person exports the graph THEN the system SHALL give Mermaid or JSON

### S16: team, usage and history (P2)

**Acceptance Criteria**

96. WHEN a person opens the view Team THEN the system SHALL show the tree with, for each agent, whether it works, waits or rests, and on what
97. WHEN a person opens the view Usage THEN the system SHALL show tokens, cost, tries and cost for each finished task, by task and by agent
98. WHEN a person opens the view History THEN the system SHALL list the orchestrations of the workspace, archived ones too, and open the one chosen

### S17: the workflows page (P2)

**Acceptance Criteria**

99. WHEN a person opens `/studio/workflows` from the side menu THEN the system SHALL show the canvas with its nine kinds of block, validation, versions and runs, and `/studio/workflows/<id>` SHALL open that one
100. WHEN a person gives a card to a workflow THEN the run SHALL show in the drawer, and its end SHALL move the task: done goes to review, failed to blocked

### S18: the calls that wait, rest (P2)

**Acceptance Criteria**

101. WHEN an agent is called in an ordinary conversation THEN the tool SHALL answer at once that it was asked, and the answer SHALL wake the conversation once
102. WHEN an agent of a team run asks several children in one turn THEN they SHALL work at the same time, and the parent SHALL make one model call after all of them ended
103. WHEN a workflow reaches an `agent` block THEN the agent SHALL run with its tools and the block SHALL end with its answer; the run makes no model call while it waits

### S19: Claude Code in a team (P1)

**Acceptance Criteria**

104. WHEN an agent on the provider `claude-cli` runs in a conversation of a team THEN it SHALL have the `task_*` tools, in both modes of its settings, with no question to the person
105. The tools SHALL be only the ones the harness offers in that turn, and a conversation outside a team SHALL have none
106. IF such an agent is a reviewer THEN it SHALL run in the mode that only reads

### S20: one list of tasks, and the end (P2)

**Acceptance Criteria**

107. WHEN a model uses `team_task_create`, `team_task_update`, `team_task_list`, `team_task_get` or `team_run` THEN the rows SHALL be tasks of `TaskService`, with the same answers as today and never on the board
108. The documentation, `PARITY.md` and the skills SHALL describe what exists, and the whole suite SHALL pass

## Out of scope

| Excluded | Why |
| --- | --- |
| Codex and opencode as providers | the owner: "trabalho para outro dia"; the catalogue of runners stays as it is |
| columns made by plugins, beyond the six | later spec `board-columns`: a new column needs a rule of which status it holds; the contributions stay registered |
| the projects page: portfolio, members, pausing a project | later spec `projects-page`; the page and its components stay as they are |
| the editor of caps of project and company, alerts, export | later spec `usage-budgets`: `PUT /ai/budget` sets them today; the cap of a task is here |
| triggers of a workflow by an event of a task or of Jira | later spec `workflow-triggers`; a person, a card and a schedule start it today |
| failed checks and comments of an open pull request sent back to the agent | later spec `pull-request-follow`; this spec opens the pull request |
| the checks with a screen to edit them in the page | later round of UI: the routes and the file are here |
| rooms with several agents and the person, a main conversation for each agent | the owner's analysis puts them last; nothing here prevents them |
| look, spacing, size, resizing of the two parts | the owner's round of correction after the last slice |
| evaluations, providers, extensions, creator | other phases of the product plan, not of this capability |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| who owns the page | the board plugin | its capability fits and the page model joins the parts with no new link between plugins | n |
| three plugins on by default | on, and can be turned off | the page needs them; locking one needs the owner's word | n |
| the approval of a card of the lead | the lead never writes code in the folder of the person; a request with one small change becomes one subtask | one path for all the work; the lead stays cheap | n |
| a card started by a person with no lead | the agent runs in a conversation of the task; nobody is woken, and it waits for the person | the drag is an order to that agent only | n |
| an agent answers up | a question or a report to who gave the work is always allowed; the setting is about starting a talk with others | without it a worker could not ask its lead | n |
| what a person approves without worktrees | the changes stay in the folder, not committed | "the person approves the changes in place" | y |
| work left without a commit | the program commits what is left in the folder of the task before it looks at the change | a report "done" with nothing committed was a fault of a real run | n |
| caps and ordinary conversations | the caps of company, provider and project stop them too, once somebody sets one; none is set by default | a cap that only stops teams is not a cap | n |
| the Stop button in the conversation of the lead | stops the lead only; a task stops by Cancel, on its card | the tasks are orders already given, and the lead is at rest most of the time | n |
| failures in a row | 3 | the same number the review failures had in the orchestration of the fork | n |
| a card with no project | belongs to its workspace; the scope "Whole project" is not offered | a project is optional today | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no source binds: the images say what a screen has, not how it looks.

## Preconditions and what else is moving

- **The slices run in the worktree `.claude/worktrees/teams`, branch `teams`, made from `refactoring` at `46b5dc2af` and already built**, one after the other. Two at the same time ("may run with") need a second worktree cut from the tip of `teams`, and the orchestrator merges it back. `refactoring` already has the folder field and the general-settings step in the core plugin, the page models named `<Name>Page`, and no `src/ui/agent`, old shell, rewind question or panel of file settings. The undrawn pieces used here are still there: `run-graph-mini`, `harness-decisions`, `session-activities`, `graph-layout.ts` and `harness-workspace-session`.
- Lines cited in the prompts were read on 2026-12-28, between `1d72377fe` and `46b5dc2af`. A symbol wins over a line.
- **No browser in these slices**, by the owner's decision of 2026-12-28: screens are proven by component specs, types and structure tests. The visual walk is deferred to his one round after slice 20.

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 0 | spike: tools for the program of this computer | - | any | `IMPLEMENTER-PROMPT-0.md` |
| 1 | the board on its page | - | 0, 4 | `IMPLEMENTER-PROMPT-1.md` |
| 2 | one owner of the task | 1 | 0, 4 | `IMPLEMENTER-PROMPT-2.md` |
| 3 | a task runs and reports | 2 | 0, 4 | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the rules of a team | - | 0, 1, 2, 3 | `IMPLEMENTER-PROMPT-4.md` |
| 5 | the lead, its tools and the wake | 3, 4 | 0 | `IMPLEMENTER-PROMPT-5.md` |
| 6 | the conversation on the page | 5 | 8 | `IMPLEMENTER-PROMPT-6.md` |
| 7 | the section in the Workspace | 6 | 8, 9, 10 | `IMPLEMENTER-PROMPT-7.md` |
| 8 | folder and merge | 5 | 6, 7 | `IMPLEMENTER-PROMPT-8.md` |
| 9 | checks | 6, 8 | 7 | `IMPLEMENTER-PROMPT-9.md` |
| 10 | reviewer | 9 | 7 | `IMPLEMENTER-PROMPT-10.md` |
| 11 | the person decides | 10 | 7, 19 | `IMPLEMENTER-PROMPT-11.md` |
| 12 | questions | 11 | 19 | `IMPLEMENTER-PROMPT-12.md` |
| 13 | restart and stall | 12 | 19 | `IMPLEMENTER-PROMPT-13.md` |
| 14 | budget | 13 | 19 | `IMPLEMENTER-PROMPT-14.md` |
| 15 | graph | 14 | 19 | `IMPLEMENTER-PROMPT-15.md` |
| 16 | team, usage, history | 15 | 17, 19 | `IMPLEMENTER-PROMPT-16.md` |
| 17 | workflows page | 15 | 16, 19 | `IMPLEMENTER-PROMPT-17.md` |
| 18 | the calls that wait | 16, 17, 19 | - | `IMPLEMENTER-PROMPT-18.md` |
| 19 | Claude Code in a team | 0, 10 | 11 to 17 | `IMPLEMENTER-PROMPT-19.md` |
| 20 | one list, documentation, whole suite | all | - | `IMPLEMENTER-PROMPT-20.md` |

"May run with" means that no file is common, apart from the lists that every slice appends to (`PARITY.md`, `workdocs/ai/specs/STATE.md`, `src/frontend/src/assets/i18n`, `plugins/board/src/ui/i18n`, `src/shared/remote/device-routes.ts`, and the two files `types.ts` and `harness-api.service.ts` of `plugins/core/src/ui/api`): there each slice only adds lines, and the orchestrator joins them. The implementer is `claudep`; the reviewer is Codex, model `gpt-6.1-terra`, with `REVIEWER-PROMPT.md`.

## Skills

Of the repository, and mandatory: `harness-plugin` with `decorators.md`, `persistence.md`, `updates.md` and `feature-end-to-end.md` (every slice with a plugin or a model); `harness-ui-components` with its references (every screen); `harness-settings` (slice 4); `decaf-angular`, `decaf-angular-pages` (1, 6, 17), `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing` (every screen); `decaf-code-smells` (the review of every screen). Global: `typescript` (server slices), `accessibility-audit` (1, 6, 11, 12), `spec-lean`, `references/build.md`.

## Sources

- `workdocs/ai/specs/features/teams/COVERAGE.md`, the decisions of the owner of 2026-12-28 - it settles the behaviour
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, the product plan - it settles what must not be lost
- `workdocs/ui-ux-proposal/images`: board, studio, studio-agents, workflow, chat-decisions, usage-cost - non-binding - user: "Caso a gente precise de algum ajuste visual, a gente faz CSS por cima posteriori" - what each screen has
- the orchestration of the fork, read only - non-binding - user: "Só não copiar o código, entender o comportamento e fazer o seu próprio" - the rules of the hand-off and the faults to avoid
- the reference for task questions, read only - non-binding - what a question of an agent on a task is
- `workdocs/ai/specs/features/agents-plugin/plan.md` - its decisions OD-1 to OD-6 and door 3 hold here
