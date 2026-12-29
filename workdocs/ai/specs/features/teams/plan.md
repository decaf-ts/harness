# Teams, tasks, board and workflows

**Approved**: 2026-12-28 - user: "Pronto, disparam aí um Opus para escrever a especificação [...] Qualquer coisa tu já vai lançando"

**Amended**: 2026-12-29 - the owner ordered the points marked with the criteria 109 to 198 to enter (177 to 198 after an independent audit of the same day), code to be taken where it can be, the progress notes and their checks, and the screens of the product plan as the base (`SCREENS.md`). He has not read this text.

What the first line is: on 2026-12-28 the owner closed the decisions of `COVERAGE.md` one by one and ordered the spec to be written and its slices launched. He has not read this plan.

## Problem

A person who wants several agents to work on one request has to do the coordination by hand. A task given to an agent starts one run and nothing follows it: when the run ends, nobody checks, reviews, merges or starts the task that was waiting. A team run calls one child at a time, inside one process, and a restart loses it. The board, the task graph and the workflow editor are drawn and no address opens them. The caps of the budget show a state and stop nothing.

Who pays is the person: time spent as the messenger between agents, and tokens spent when an agent asks for the state in a loop. Evidence: in a real run of the orchestration the owner already had, the lead asked for the state 37 times or more in about 12 minutes and then stopped two workers that were working; four reviews ran over an empty change. In our code two requests at once start two runs of one task (`workdocs/ai/artifacts/BUG-26-12-2026-12-two-requests-at-once-start-two-runs-of-o.md`).

When this ships, a person talks to a lead agent. The lead divides the work among the agents under it and rests. The program, not a model, starts each task, runs the checks, asks for the review, merges and starts the next one. Everything shows on a board, on a page of its own.

## Shape

This reuses the board, the task store, the agent runs, the agent profiles, the teams, the git worktrees, the chat, the cost rows and the undrawn screens the repository has; it writes one new service, which decides what happens after a run ends. Where ready code of the owner serves, it is taken and improved: each prompt names the section of the map that lists it. The rules that change an outcome run in `src/backend/core/task`, tested with the real services on the RAM adapter (`tests/integration/core/task/support.ts`).

1. a person writes to the lead -> `SessionsApiService` (exists) - an ordinary message in an ordinary session, whose agent is the root of a team
2. `AgentLoopService` (exists) - runs the turn of the lead; the lead calls the tool `task_plan`
3. `TaskService` (exists) - stores the main task and its subtasks (door 1); the board shows them at once
4. `TaskFlowService` (door 2) - takes each task whose needs are done, by one conditional write, and asks for a run
5. `AgenticRunService` (exists, door 3) - runs the agent in a conversation of its own, and later continues the same conversation
6. `TaskFlowService` (door 2) - reads the status line at the end of the report: done goes on, blocked or question stops
7. `GitTaskDelivery` (door 4) and `TaskChecksService` (door 5) - folder and branch, checks, change to review, merge into the task above
8. `TaskFlowService` (door 2) - when every awaited task ended, wakes the lead once with one line for each; meanwhile the notes of the agents (door 12) and its own check of the running tasks, both read with no model, keep the cards true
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
| the defaults of every team, the instructions of each position and the two times of the checks | the one settings row of the agents plugin (`AgentsSettings`) | new fields, never a second model |
| which phases an agent hears | one table, `TEAM_ROLE_PHASES`, in the shared part of the plugin SDK | `rulesOf` answers them by position; the form shows who hears each |
| which skills a conversation may load | `AgentProfileService.skillsForSession` (exists) | the skills of the phases enter there, by a source the flow gives; the catalogue, the tool and `/name` go on asking it |
| whether something queued may start an agent | `TaskFlowService.tellNow`, the one way to speak to who works on a task | the stop of a person is one field it reads; findings, checks, answers, messages and wakes pass by it |
| whether a task works, runs a command or is silent | `TaskFlowService`, from memory | the card and the drawer show it; the stop at the longer time reads the same memory |
| folder, branch, change, merge | the git plugin, by the seam `TaskDelivery` | the worktree of an ordinary conversation is unchanged |
| what a branch really holds, its summary and whether it moved | the git plugin, by the same seam | the flow asks; it never runs git |
| which task is above another | `TaskFlowService.moveUnder`, by the rules of `moveTask.ts` | the graph asks; a plan and a proposal go on by `applyPlan` |
| about how much is left to spend | `projectCost`, one pure function beside the other sums of the cost | the graph shows it; the spec `usage-budgets` calls it |
| what is left of a folder after a merge | the flow, by the choice of the task, of the main task, or of the setting | the git plugin only does it, and refuses to lose anything |
| what an agent reads as its instructions | `AgentProfileService` (exists) | the files of the folder enter there, and nobody else reads them |
| the money | `BudgetService` (exists) | answers the same routes; a new gate asks it before each call |
| what is live on the page | `UpdateSourceService` (exists), item `Board` | no connection of its own, no reading on a timer |

`SubagentService` cannot be the run owner: `start` refuses an agent called from a conversation that has an agent, and the lead has one (`src/backend/core/subagent/SubagentService.ts`, `start`). Two services call an agent today and both stay until slices 18 and 18B make the calls that wait rest: nothing is switched off before that.

### The page

A new page, `/orchestration/:workspaceId`, with its own page model and its own item in the side menu. It is not the Workspace. It belongs to the **board plugin**: its capability is work given to agents and seen moving, and it already owns the board and its drawer. The agents plugin owns who the agents are, and its settings; the projects plugin owns the graph; the workspaces plugin owns the chat of a workspace. No plugin may take a new link to another (`tests/unit/structure/plugin-links.test.ts`), so the page model of `src/frontend`, which may import every plugin, puts the parts together, and the other plugins give their views through a slot of the board plugin, `orchestration.view`.

Its base is `workspace-dark` with `chat-decisions` for the frame (the conversation, and at its right a side with tabs) and `board` for the view Board. `SCREENS.md` is the rule of every screen here.

| Region | What it has | Component that fills it | Made by |
| --- | --- | --- | --- |
| `top`, first line | title; "Open in the Workspace"; "New orchestration" | `ngx-decaf-card-title`, `ngx-decaf-button`, declared in a layout model, as the title line of a settings page | S6 |
| `top`, second line | team; model in use; how many wait for the person | `ngx-decaf-select`, `ngx-decaf-card-description`, `ngx-decaf-button`, declared in the same model, as the filter line of a settings page | S6, S13B, S12 |
| body, left | the conversation with the lead, with its composer and worktree box | `ngx-decaf-harness-workspaces-panes` (exists), which draws `ngx-decaf-harness-workspaces-chat` in its pane | S6 |
| body, right | the tabs of the views | `DcfHarnessBoardViewsComponent` (exists since S1): `ngx-decaf-tab` and the entries of the slot | S1, S15 |
| view Board | bar, columns, cards, drawer | `ngx-decaf-harness-board-page` (exists) | S1, S4C, S11 |
| view Graph | the subtasks and their needs | `ngx-decaf-harness-graph-canvas` (exists, projects plugin), with new inputs | S15 |
| view Team | the tree, with who is at work on each place | `ngx-decaf-harness-agents-team-graph` (exists, agents plugin), with new inputs | S16 |
| view Usage | cost by task, agent and model | `ngx-decaf-harness-usage-screens` (exists, usage plugin), with a new input | S16 |
| view History | past orchestrations | `ngx-decaf-harness-settings-card`, `-rows` and `-item` (exist, core), drawn by the views component | S16 |

The conversation of the lead is one ordinary session with two doors: the list of the Workspace and this page. There is one conversation object in the browser: the pane service of the workspaces plugin goes on owning it, and learns that its address may start with `/orchestration`.

The Workspace changes only in its side menu: a section "Orchestrations", between the pinned and the ordinary conversations, and the button that the list already has. The conversations of the other agents have a delegated origin, so that list never shows them; they open from the card of their task.

**The base and the kit.** The screens of the product plan are the base: they bind **what each screen has and where**. The kit binds **the look**: colour, font, size, radius, shadow, spacing and components. `SCREENS.md` has the whole rule, and each prompt that draws something has the map of its screen, part by part, with the component, its props, its text and a delivered example. A part that is not in a map is not drawn. What this spec adds to a base enters a named place of it: the state, the reason and the last note on the card; Stop, the notes, the summary and the evidence in the drawer. Action buttons are at the right, the main one last. The owner sees everything in his browser after the last slice, and there is one round of correction.

**New components.** The owner expects the ready ones to cover almost everything.

| Component | What it draws | Ready ones looked at | Why none serves, even with one more input |
| --- | --- | --- | --- |
| `DcfHarnessBoardViewsComponent` (`plugins/board/src/ui/components/orchestration`, delivered in S1) | the tabs of the slot `orchestration.view`, and the chosen one | `plugins/providers/src/ui/components/tabs/tabs.component.html:6`, the same thing for another slot, inside another plugin; `ngx-decaf-harness-settings-tabs`, which takes layouts and no entries of a slot | a plugin takes no component of another one; it only joins `ngx-decaf-tab` with the entries, and draws nothing of its own |
| `DcfHarnessBoardNewTaskComponent` (`plugins/board/src/ui/components/new-task`, delivered in S1) | the window of a new task | `ngx-decaf-harness-modal`, which is its frame | the frame has no fields; it joins kit fields in the kit window |
| `DcfHarnessProjectsReplanComponent` (S15) | the window "Plan again": the list of tasks to change, and the difference | `ngx-decaf-harness-modal`, its frame; `new-task.component.html:1`, one task and of another plugin; `ngx-decaf-harness-graph-canvas`, which draws and does not edit | a list of rows with fields and a second page exist nowhere; every field, button and list in it is of the kit |

The bar of the page, the drawer, the window that reads a conversation, the empty state with no team, the section of the side menu, the graph, team, usage and history views, which had components of their own in the first text, are now ready ones with one more input.

### States of a task

```mermaid
stateDiagram-v2
    [*] --> todo : created
    todo --> in_progress : needs done and taken by one run
    in_progress --> in_review : report done, or question asked
    in_review --> in_progress : answer, changes asked, checks failed
    in_progress --> blocked : another task, something outside, permission, cap, or stopped
    blocked --> in_progress : unblocked by who it names
    in_review --> done : approved and merged
    todo --> cancelled : cancelled
    in_progress --> cancelled : cancelled
    in_review --> cancelled : cancelled
    done --> [*]
    cancelled --> [*]
```

`backlog` stays parked work, moved to `todo` by a person.

### Three ways to end a turn, and what each one leaves

| | A person stops the agent | The lead stops the agent (`task_stop`) | Cancel |
| --- | --- | --- | --- |
| the run | ends | ends | ends |
| the task | `blocked`, waits for the person | `blocked`, waits for the lead | `cancelled`, for good |
| what was queued for it | waits, and so does all that arrives, until the person writes | goes on: with something waiting the agent reads it at once | is delivered to nobody |
| who starts it again | the person, by a message, "Ask for changes" or Try again; his text is read first, the rest after it in the order it was said | the lead, by its next message; the person too | nobody |
| the tasks below it | go on; their end waits for it | the same | are cancelled |
| its folder | stays | stays | is removed when nothing is lost |
| the lead | is not woken; sees it in `task_list`, in the answer `held`, and in its next wake | did it | one notice |
| failures | none is counted | none is counted | - |

The Stop of the conversation of the lead stops the turn of the lead only, as before.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `in_review` meant "a person looks"; now it also means "waits for an answer", and the card says for whom - the board and `BOARD_COLUMNS` branch on it |
| domain | `blocked` could be set with no reason; now it always names who unblocks |
| domain | an orchestration is a session with the field `orchestration`; nothing else marks it |
| stored data | rows of `harness_tasks` without the new fields are read with defaults and written whole at the next change; nothing to migrate |
| stored data | rows of teams and of the agents settings without the new fields are read with the defaults |
| domain | "failed three times" and "stopped by a person" are both `blocked`: the field `stoppedBy` tells them apart - the wake, `tellNow`, `recover` and the card branch on it |
| domain | a task may be `in_progress` with no activity and be well: a command runs, or the agent rests while others work - the card says which |
| readers | the rule that archives old conversations leaves alone the ones with open tasks |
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

New: `TaskMessage`, `WorkspaceChecks`, and the fields of doors 1, 6 and 7. One-way constraints: one holder for each task (door 1); one thread row for each stored message id (door 1). The notes are rows of the thread, never files.

## Surface

Every route below keeps the guards of its controller: a server on this computer with no credential answers as today; with one configured and none sent, `401`. A limited remote device reaches only the routes added to `src/shared/remote/device-routes.ts`: the readings, and the answer to a question; the others give it `403`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /board` | `projectId?`, `workspaceId?`, `sessionId?` | columns with their tasks, sources | `200`, `401` | person |
| `GET /graph` | `projectId?`, `workspaceId?`, `sessionId?`, `rootId?` | nodes with agent and cost, edges, critical path | `200`, `401` | person |
| `GET /tasks/:id/thread` | `before?`, `limit?` (50; 1 to 200) | one page of the thread, oldest first, and `more` | `200`, `400`, `401`, `404` | person |
| `GET /tasks/:id/evidence` | - | checks, verdicts and the change | `200`, `401`, `404` | person |
| `GET /board/usage` | `sessionId` | the calls added up by task, agent and model, and the facts of each task | `200`, `400`, `401` | person |
| `POST /tasks/:id/start` | `force?` | the task | `201`, `401`, `404`, `409` when it is held, has open needs or no agent | person; wide agents ask the credential or PIN |
| `POST /tasks/:id/approve` | `note?` | the task | `201`, `401`, `404`, `409` when it is not in review | person |
| `POST /tasks/:id/request-changes` | `text` | the task | `201`, `400`, `401`, `404`, `409` | person |
| `POST /tasks/:id/cancel` | `reason?` | the task | `201`, `401`, `404`, `409` when it already ended | person |
| `POST /tasks/:id/retry` | - | the task | `201`, `401`, `404`, `409` when it runs | person |
| `POST /tasks/:id/stop` | - | the task | `201`, `401`, `404`, `409` when nothing of it runs | person |
| `DELETE /tasks/:id/folder` | - | the task | `200`, `401`, `404`, `409` when there is no kept folder, or it would lose something | person |
| `POST /hierarchies/:id/copy` | - | the new team | `201`, `401`, `404`, `422` | person |
| `GET /tasks/:id/parents` | - | the tasks that may be above it | `200`, `401`, `404` | person |
| `POST /tasks/:id/parent` | `parentId` (or null), `revision` | the task | `201`, `400`, `401`, `404`, `409` with the reason | person |
| `POST /tasks/:id/review` | - | the task | `201`, `401`, `404`, `409` with no reviewer, no change, or when it is not in review | person |
| `POST /tasks/:id/message` | `text` | the row of the thread | `201`, `400`, `401`, `404` | person |
| `POST /tasks/:id/questions/:messageId/answer` | `option?`, `text?` | the row of the thread | `201`, `400`, `401`, `404`, `409` when it was answered | person |
| `POST /tasks/:id/plan/preview` and `POST /tasks/:id/plan/apply` | a proposed list of subtasks; `apply` takes the token of the preview | the difference; the tasks | `201`, `400`, `401`, `404`, `409` when the graph changed since the preview, `422` for a circle | person |
| `POST /orchestrations` | `sessionId?`, `workspaceId`, `teamId`, `worktrees?`, `title?` | the session; the same one for the same request again | `201`, `400`, `401`, `404` unknown team or workspace, `409` when the session is of another team | person |
| `GET /orchestrations` | `workspaceId`, `page?`, `limit?` (10; 1 to 100) | `{ rows, total }`, the newest first, archived ones too | `200`, `400`, `401` | person |
| `GET /workspaces/:id/checks` and `PUT /workspaces/:id/checks` | setup and checks | what runs, and from where | `200`, `400`, `401`, `404` | person |
| `POST /workspaces/:id/checks/approve-file` | `hash` | what runs | `201`, `401`, `404`, `409` when the file changed | person |
| `GET /tasks/:id/checks` and `POST /tasks/:id/checks/approve` | the second takes `hash` | what runs in the folder of the task; the task | `200` or `201`, `401`, `404`, `409` when the file changed | person |

## Landing

Each slice that makes a door true writes it in `workdocs/ai/specs/STATE.md` with the next free number.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. what is stored of a task | `harness_tasks` gains `workspaceId?`, `kind?: "work" \| "code" \| "consult" \| "list"` (absent is `work`), `revision?` (absent is 0), `acceptance?`, `writeScopes?`, `waiting?: { on, who?, why, messageId? }`, `holder?`, `requesterSessionId?`, `teamId?`, `notice?: "due" \| "sent"`, `worktrees?`, `worktree?`, `attempts?`, `rounds?`, `budgetUsd?`, `budgetTokens?`, `estimateMinutes?`, `stoppedBy?: "person" \| "agent"`, `finished?: TaskFinished`, `notesToldAt?`, `afterMerge?`, `folderKept?`, `list?: { id, needs }` (only of the kind `list`); new table `harness_task_messages`, one row for each report, question, answer, verdict, check, merge, message and note, with an id that is never stored twice | a second record for each hand-off - two owners of "what does this agent do next" |
| 2. who decides the next step | service `harness-task-flow`, `TaskFlowService`: `start`, `move`, `approve`, `requestChanges`, `cancel`, `retry`, `message`, `answer`, `plan`, `recover`, `useDelivery`, `stop`, `review`, `note`, `modelOf` | each caller chains the steps - it is how nothing follows a run today |
| 3. a run that belongs to a task | `AgenticRunRequest.taskId`, `parentSessionId`, `placeInstructions`; `AgenticRunService.continueRun(runId, input)`; durable event `agentic/run-continue`; the conversation has origin `agentic` and `Session.taskId` | a second starter of agents - the parts of `start` would be written twice |
| 4. the folder of a task | interface `TaskDelivery` in the core, given by the git plugin with `useDelivery`; branch `wt/task-<8 characters of the id>`, or the whole id when that name is taken; the folder belongs to a task only by its `WorkspaceRecord` with the whole `taskId`, left out of every list; `summary`, `head` and `present` say what a branch and a folder hold | the core calls git - it may not import a plugin, and there would be two owners of worktrees |
| 5. the checks | table `harness_workspace_checks`, one row for each workspace: `setup?`, `checks: { name, run, minutes }[]`, `approvedFileHash?`; or the file `.harness/checks.json` of the repository, used only while its SHA-256 is the approved one | run what the repository says with no approval - a pulled change would run commands nobody saw |
| 6. the rules of a team | `AgentHierarchy` gains `reviewerAgentId?`, `approveSubtasks?: "reviewer" \| "person"` (absent `reviewer`), `approveMain?: "person" \| "reviewer"` (absent `person`), `reviewRounds?`, `tasksAtOnce?`, `delivery?: "merge" \| "pull-request"` (absent `merge`), `rules?`, `reviewCriteria?`, `unlimitedReview?: boolean` (it wins over `reviewRounds`), `phases?: { [name in "interview" \| "plan" \| "research" \| "execute" \| "verify" \| "repair" \| "review"]?: { instructions?: string; skills?: string[] } }`, `leadCheckMinutes?` (absent is off); `AgentHierarchyNode` gains `reviewerAgentId?`, `onFailure?: "requester" \| "person"` (absent `requester`) | fields on the agent - one agent may be in several teams, under different ones (OD-1 of the agents plan) |
| 7. the mark of an orchestration | `Session.orchestration?: { teamId: string; worktrees: boolean }` and `Session.taskId?: string`; a fork copies neither | a new `origin` - several rules read "no origin" as "a conversation of the person", which it is |
| 8. how an agent ends its work | the last line that is not empty: `STATUS: DONE`, `STATUS: BLOCKED - <reason>` or `STATUS: QUESTION - <reason>`; of a reviewer, `VERDICT: APPROVE` or `VERDICT: CHANGES - <reason>` | a tool call - a program of this computer may not have the tool, and the program would have to open the report |
| 9. the tools of a team | `task_plan`, `task_list`, `task_read`, `task_message`, `task_stop`, `task_cancel`, `task_ask`, `task_answer`, `task_note`, offered only in a conversation of a team | the `team_*` names - they are a private list of one conversation today and have other shapes |
| 10. addresses | `/orchestration/:workspaceId?sessionId=&task=&view=`, `/orchestration`, `/studio/workflows`, `/studio/workflows/:workflowId`; slot `orchestration.view`; update item `Board`, id `all` | a panel of the Workspace - refused by the owner on 2026-12-28 |
| 11. on by default | `@decaf-ts/harness-board`, `@decaf-ts/harness-projects` and `@decaf-ts/harness-studio-workflows` in `DEFAULT_ENABLED_PLUGINS`, none in `LOCKED_PLUGINS` | leave them off - the page would exist only for who edits an environment variable |

| 12. how an agent leaves a note | the tool `task_note` with `did`, `next?`, `changed?`; where the program of the agent has not the tool, a line `NOTE: <text>` in a message of it; stored as a row of kind `note` | a file in the folder of the task - it would enter the change, be lost with the folder, and need a reader of the disk |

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
8. WHILE the board plugin is off THEN the page SHALL lead to Home and the item of the menu SHALL not be there
16. IF the workspace of a task belongs to another project than the task THEN the system SHALL refuse it with `422`

### S2: one owner of the task (P1)

**Acceptance Criteria**

9. WHEN two requests give one task to one agent at the same time THEN the system SHALL start one run, and answer `linked` to the other
10. IF a change names a revision that is not the present one THEN the system SHALL refuse it with `409` and change nothing
11. WHEN two changes of different fields arrive together THEN the system SHALL keep both
12. IF a task moves to `blocked` with no `waiting.who` THEN the system SHALL refuse it with `400`; a move by a person names the person
13. WHEN a row stored before this change is read THEN the system SHALL answer kind `work`, revision 0 and empty lists, and not rewrite it
14. WHEN anything is said about a task THEN the system SHALL keep it in its thread, in order, once for each id
15. The Jira and GitHub intake SHALL never change the kind, the holder, the waiting, the thread or the status of a task that exists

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
7. WHEN a person moves the focused card with the keyboard (Space picks it, the arrows move it, Enter drops it, Space again or Escape gives up) THEN the system SHALL do what the same drag does; a refused move says why in the alert of the board

### S4: the rules of a team (P1)

**Acceptance Criteria**

27. WHEN a person saves a team with a reviewer, who approves subtasks and the main task, review rounds, tasks at once, delivery and rules THEN the system SHALL answer them back in the next reading and keep every place of the tree
28. WHEN a person saves the place of an agent with its own reviewer and what happens on failure THEN the system SHALL use them before the ones of the team
29. IF a reviewer does not exist, or is the agent it would review THEN the system SHALL refuse the save with `400`
30. WHEN a person opens the settings of the agents THEN the system SHALL offer: worktree for each task (on), who an agent may talk to (those under it), tasks at once (3), review rounds (2), minutes without activity (20) and protected branches (`main, master`)
31. The teams and the settings row stored before this change SHALL behave with those defaults

### S4B: the phases, the criteria and the times of a team (P1)

**Acceptance Criteria**

109. WHEN a person saves the phases of a team (interview, plan, research, execute, verify, repair, review), each with instructions and skills, THEN the next reading SHALL answer them; an emptied phase goes away
     - an unknown phase, a skill that is no kebab-case name, more than 20 skills or a text above 20,000 characters → `400` with the name of the field
110. WHEN a person saves the review criteria of a team, and that its review has no limit of rounds, THEN the system SHALL keep both; no choice SHALL be the default of the settings, and a number from 0 to 5 SHALL mean what it means today
111. The settings SHALL have the instructions of the lead, of who works and of the reviewer, each with a default; WHEN a person restores the default, or saves a text equal to it, THEN the system SHALL store none, and the present default holds
112. The settings SHALL have the minutes between two checks of the running tasks (5; from 1 to 60), apart from the minutes without activity that stop a task (20); a team SHALL have the minutes between two checks of its lead (from 5 to 240), and none by default
113. IF an agent is the reviewer of a team, or of a place, THEN the system SHALL refuse to delete it with `409`, naming the team
114. The form of a team and the tab of the instructions SHALL draw the parts of their maps, in their order

### S4C: the board by its base (P1)

**Acceptance Criteria**

115. The bar of the board SHALL have, in this order: title, scope, agents, sources; and at the right the cost of today, Sync for each source, and New task as the main action
116. WHEN a person chooses an agent or a source in the bar THEN the system SHALL show only its cards, with no request to the server; WHEN none is left THEN it SHALL say so and offer to clear the filters
117. The card SHALL show, in this order: identifier, priority, source and state; title; time; progress of the subtasks; agent, open needs and cost
118. The buttons, badges, loading, empty and failure of the board and of the window of a new task SHALL be the ones of the kit, with no class string of their own
183. A limited device that reads the board SHALL be told when it changed

### S5: the lead divides the work and rests (P1)

**Acceptance Criteria**

32. WHEN `POST /orchestrations` names a team and a workspace THEN the system SHALL create one ordinary session whose agent is the root of the team, marked as an orchestration
33. WHEN the lead calls `task_plan` with a main task and subtasks THEN the system SHALL store all of them or none, with their needs, criteria and agents, and the board SHALL show them before the turn ends
   - an agent that is not under the caller → refused, naming those who are; a circle of needs → refused; the same title still open → the existing one is answered and nothing is created
34. The tools `task_*` SHALL be offered only in a conversation of a team, and `subagent_*` and `team_*` SHALL not be offered there
38. IF an agent asks to give work to one above it that waits for it THEN the system SHALL refuse it
119. The text of an agent of a team SHALL be, in this order: the instructions of the settings, the phases of its position, the text of its place, the rules of the team, and the fixed rules of the program; an edited text SHALL never take out a fixed rule
120. The phases an agent hears SHALL follow its position: the lead interview, plan and research; an agent on a task execute, verify and repair; one on a task and over others also plan and research; a reviewer review
121. WHEN a phase names a skill THEN the agents that hear the phase SHALL be able to load it in that conversation, also when their own list has not it; no other conversation of the agent SHALL
122. WHILE a team has an open main task the system SHALL refuse, with `409` and its title, to delete the team, to change its main agent, or to remove a place whose agent has an open task; IF the team is gone all the same THEN its open tasks SHALL wait for the person and say it
124. WHEN `POST /orchestrations` arrives again for the same session and team THEN the system SHALL answer the same session; for another team it SHALL answer `409`
185. The main tasks of the leads and the tasks at rest SHALL not count in how many run at once
186. The run of a task SHALL take a request of up to 400,000 characters; every other run SHALL keep its limit of 20,000

### S5W: the lead rests and is woken once (P1)

**Acceptance Criteria**

35. WHEN every subtask a conversation waits for ended THEN the system SHALL wake it once, with one line for each task and the way to its report, and never the report itself
   - one that was already told as blocked, failed or asking, and one behind it, do not hold the wake of the others
36. WHEN a subtask is blocked, failed or asks THEN the system SHALL wake who asked for it at once
37. WHILE the requester has a turn running THEN the wake SHALL wait for it to end; a wake SHALL be stored before the turn and never be delivered twice, also after a restart
39. WHEN the turn after the last wake ends with no open subtask THEN the main task SHALL go on to its checks or to the person
40. The conversation SHALL show a wake as a notice, not as a message of the person
123. The rule that archives old conversations SHALL leave alone a conversation with an open main task
184. WHEN the person writes to a lead whose main task stopped waiting for him THEN that task SHALL go on, and SHALL end as any other when the lead does
187. WHEN an agent goes on after a message or a finding THEN its end SHALL be handled as the first one: a missing status line is asked once, and a failure is tried again

### S5B: a person stops an agent (P1)

**Acceptance Criteria**

125. WHEN a person stops the agent of a task THEN its run SHALL end, the task SHALL wait for the person, and nothing queued for it, before or after, SHALL start a turn: a message, a finding, a failed check, a wake
126. WHEN the person writes to that agent THEN it SHALL read in one turn the text of the person first, and then what waited, in the order it was said
127. WHILE an agent is stopped by a person, `task_message` SHALL answer `held`, `task_list` SHALL say who stopped it and how many messages wait, and the stop SHALL wake nobody; the next wake of the lead SHALL have its line
128. WHEN the lead stops an agent under it with `task_stop` THEN what was queued SHALL go on: with a message waiting the agent reads it at once, else it rests until the next one; the stop SHALL count no failure
129. The stop SHALL never be a cancel: the task, its folder, its thread and the tasks below it go on, and the end of those below waits with the rest; a stop of a task with nothing running SHALL be refused with `409`
188. WHEN a text was told to an agent THEN the system SHALL never tell it again, whatever its kind; what was held SHALL be told once

### S6: the conversation with the lead on the page (P1)

**Acceptance Criteria**

41. WHEN a person chooses a team, writes and sends THEN the system SHALL create the orchestration and answer in the same page, with the address `/orchestration/<workspace>?sessionId=<id>`
42. WHEN a person opens an orchestration by its address, or reloads it THEN the system SHALL show its conversation beside its board, filtered by it
43. WHEN the same conversation is opened in the Workspace THEN the system SHALL show the same messages, with nothing copied
44. The box of the worktree SHALL start with the value of the settings, hold for that request only, and never move the conversation of the lead to another folder
45. WHEN the server wakes the lead while the page is open THEN the page SHALL show the new turn with no action of the person
46. WHILE there is no team THEN the page SHALL say so and lead to Settings, Agents, Teams
130. The page SHALL draw the parts of its map, in their order: the title line, the line of the team, the conversation at the left and the views at the right

### S7: the section in the Workspace (P1)

**Acceptance Criteria**

47. WHEN a workspace has orchestrations THEN its side menu SHALL list them in a section "Orchestrations", between the pinned and the ordinary ones, that folds; with none, the section SHALL not be there
48. The side menu SHALL show a pinned orchestration only in the pinned section
49. WHEN a person clicks the row THEN the system SHALL open the conversation in the Workspace; WHEN the person uses its link THEN the system SHALL open the orchestration page of that conversation
50. WHEN a person uses the button "Orchestration" of the list THEN the system SHALL open the page of that workspace; WHILE the board plugin is off the button and the links SHALL not be there
189. The section SHALL have every orchestration of the workspace that is not archived, also one older than the first page of the list; the total and "Show more" of the ordinary ones SHALL not count them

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
131. IF an agent committed on a branch of its own THEN the program SHALL bring the commits to the branch of the task when they come after it, and else give the task back saying the two branches; a task SHALL never end as "nothing changed" with work on another branch
132. WHEN a code task is merged or delivered THEN the system SHALL have stored before it what changed: base, commits, up to 100 files with lines added and removed, checks, rounds, verdict and report; IF it cannot be made THEN the merge SHALL stand and the thread SHALL say it
133. WHEN the folder of a task is made and the repository has `.worktreeinclude` THEN the system SHALL copy the files it names that git ignores, and no other, never through a link or out of the folder
134. IF the folder of a task is not there any more THEN the task SHALL wait for the person and say the path; Try again SHALL make another, in a new conversation
190. WHERE there is no folder for each task, a finding, a message or a wake SHALL wait for the folder that another task uses

### S9: the checks (P1)

**Acceptance Criteria**

59. WHEN a code task says it is done THEN the system SHALL run the checks of its workspace in its folder, isolated as a command of that conversation, with no model called
60. IF a check fails or passes its time THEN the system SHALL send its name and the last 20 lines to the agent, in the same conversation
61. IF the repository has `.harness/checks.json` and its content was not approved THEN the system SHALL run nothing of it and wait for the person, who sees what would run
62. WHEN a folder is made THEN the system SHALL run its setup before the agent starts: the one stored, else the install of the lock file; a setup that fails keeps the agent from starting and offers Retry
63. The result of each check SHALL be evidence in the thread: name, result, time and last lines
135. The request of a code task SHALL name the checks that the program will run after it
136. The window that approves the checks SHALL draw the parts of its map, in their order
191. WHILE the program checks or a reviewer reads the folder of a task, a message to its agent SHALL wait for the end

### S10: the reviewer (P1)

**Acceptance Criteria**

64. WHEN the checks pass and the agent has a reviewer THEN the system SHALL ask it in a conversation that only reads, with the criteria, the report and the change
   - a change of up to 64 KiB goes whole; a larger one goes as the list of files with the commands to read it
65. IF there is no change THEN the system SHALL start no reviewer, count no round, and leave the task waiting with "No change was made"
66. WHEN the verdict asks for changes THEN the system SHALL give the findings to the agent and count a round; after the last round the task SHALL wait for the person
67. WHEN the reviewer approves a subtask and the team lets it THEN the system SHALL approve it; the main task SHALL wait for the person unless the team says otherwise
68. The reviewer SHALL not be able to write, run a command that is not in its list, or give work
137. WHERE the team has review criteria, the request of the reviewer SHALL have them after the ones of the task
138. WHERE the review has no limit of rounds, the findings SHALL go back to the agent each time, until the approval, a cap, a stop or a cancel
139. IF the change of a code task is the one already reviewed THEN the system SHALL not ask the review again, and the task SHALL wait for the person with "Nothing changed since the last review"
140. IF the branch of a task with a folder of its own moved after its review began THEN the program SHALL not merge it, and SHALL run the checks and the review again, once; a second time it SHALL wait for the person
141. IF the reviewer cannot start THEN it SHALL count as a failed review; the third in a row SHALL wait for the person
197. The change of a task, up to 64 KiB, with a long report SHALL reach the reviewer in one request

### S11: the person decides (P1)

**Acceptance Criteria**

69. WHEN a person opens a card THEN the system SHALL show description, criteria, agent, subtasks, thread, evidence, budget, needs and what it waits for, with Approve, Ask for changes, Retry, Cancel and Open conversation when each applies
70. WHEN a person approves a task in review, by the button or by dragging it to "Done" THEN the system SHALL merge it and finish it; a main task with an open subtask SHALL be refused, naming it
71. WHEN a person asks for changes THEN the text SHALL reach the agent in the same conversation
72. WHERE the team delivers by pull request, WHEN the main task is approved THEN the system SHALL open one with the git plugin and keep its address in the thread, and not merge
73. IF the base branch is a protected one THEN only a person SHALL approve the main task, whatever the team says
74. WHILE the request has no worktrees THEN code tasks SHALL run one at a time in the folder of the conversation, the change SHALL be the one made since the task began, and approving SHALL merge nothing
75. WHEN a person opens the conversation of a card THEN the system SHALL show it to read, in the page
142. WHEN a person opens a finished code task THEN the drawer SHALL show what was stored: report, files with their lines, commits, checks and the round of the approval, also with the branch gone; a task finished before this change SHALL say that there is no summary
143. WHEN a person uses "Review again" on a code task in review THEN the system SHALL start the rounds again and review the present change; with no reviewer, or no change, it SHALL refuse with `409` and change nothing
144. WHILE an agent works the drawer SHALL offer Stop; WHILE it is stopped by the person the card and the drawer SHALL say how many messages wait and that writing to the agent releases them
145. The list of protected branches SHALL take a name with `*`, which stands for any text
146. The thread of a task SHALL be read by page, the newest 50 first, with "Show earlier"
147. WHEN a person opens a verdict THEN the system SHALL show the conversation of that review, to read
148. The drawer SHALL draw the parts of its map, in their order
192. IF a task is at its checks, at its review or has an open question THEN the system SHALL refuse the approval of a person with `409`, by the button and by dragging

### S12: a question belongs to the task (P1)

**Acceptance Criteria**

76. WHEN an agent asks with `task_ask` THEN the system SHALL keep the question in the thread with its options and recommendation, keep the agent, move the task to `in_review`, and mark on the card for whom it waits; no card is created
77. WHEN the question is answered THEN the system SHALL wake that agent with the answer, once; a second answer gets `409`
78. IF the question names an agent THEN only that agent or the person SHALL answer it, and an agent that the setting does not allow SHALL be refused
79. WHERE a question may follow its recommendation after some minutes, WHEN that time passes with no answer THEN the system SHALL answer with it and say so in the thread
80. WHILE a question waits THEN other tasks that do not need it SHALL go on
81. The page SHALL show how many questions wait for the person, and lead to each
149. The number in the line of the team SHALL count every card that waits for the person, the questions first, and lead to each
150. The question SHALL be drawn as a card with its options, consequence and estimate, the recommendation, Discuss and one main action that approves the chosen option; choosing alone SHALL send nothing
193. WHILE a question is open only its answer, a stop or a cancel SHALL take its mark from the task

### S13: after a restart, and when nothing moves (P1)

**Acceptance Criteria**

82. WHEN the server starts THEN the flow SHALL continue once each task that was cut, and tell the agent that it was cut; a second cut SHALL leave it failed, with the reason
83. WHEN the server starts THEN a wake that was due and not delivered SHALL be delivered, and one already in the log SHALL not be repeated
84. The plugin `session-auto-resume` SHALL not continue a conversation of a team, and SHALL go on continuing the others
85. IF a run has no activity for the minutes of the setting THEN the system SHALL stop it and try again; activity is any event of its conversation, never an answer to the lead
86. WHILE a task runs THEN the card SHALL say when its last activity was, and that it changed to a reserve model when it did
151. WHEN the server starts THEN a task stopped by a person SHALL stay stopped, with what waited for it
194. WHEN the server stopped after a verdict was stored and before it was told THEN the finding SHALL reach the agent once and its round SHALL count once
195. WHERE the program of an agent runs its own tools, what it does SHALL count as activity, and its running command as a running tool
196. IF a turn of the lead has no activity for the minutes of the setting THEN the system SHALL stop it and make it go on once; a second time in a row the main task SHALL wait for the person

### S13B: notes, checks and the model in use (P1)

**Acceptance Criteria**

152. WHEN an agent on a task leaves a note with `task_note` (what it did, what comes next, whether it changed its way) THEN the system SHALL keep it in the thread, end no turn and wake nobody; a note of more than 500 characters, or less than 2 minutes after the last one, SHALL not be kept, and the answer says why
153. WHERE the program of an agent has not that tool, a line that begins with `NOTE:` in its messages SHALL be the note, by the same rules
154. The card and the drawer SHALL show the last note and its age, with no model called
155. The program SHALL check every running task at each interval of the setting, reading only what it has in memory; a new interval SHALL hold with no restart
156. IF a task had no activity since the time of one check THEN the card SHALL say for how many minutes, and nothing SHALL stop; WHILE a tool of it runs the card SHALL say which and for how long, and never that it is silent
157. The minutes that stop a task SHALL not count while a tool of it runs, for three more periods at most
158. WHERE the team checks its lead, at each interval with a new note the system SHALL wake the lead once, with one line for each task and only the new ones; with none, or WHILE it has a turn running, it SHALL not; two notices never go in two turns at once
159. The check of the lead SHALL end when no task of it is open, and never SHALL call a model to know that
160. The card, the conversation of a task and the line of the team SHALL show the model that really runs, also after a restart; WHEN it is not the one of the agent THEN they SHALL say which one is
161. The note, the activity and the model SHALL stand in the places of the maps of the card and of the drawer

### S14: the budget stops a run (P1)

**Acceptance Criteria**

87. WHEN the project, the provider, the company or the task reached its cap THEN the system SHALL make no further model call for it, keep what was done, and block the task naming the cap and the person
    - the cap of a task counts the tasks below it, and stops them too; a stop by a cap wakes nobody, for only the person raises it
88. WHEN the person raises the cap and uses Retry THEN the task SHALL go on in the same conversation
89. The system SHALL store each call of a task as a cost row with its task, project, agent and run
90. IF a model has no known price THEN the drawer SHALL say "price not known", and the cap in tokens of the task SHALL hold
162. The block of the cost SHALL draw the parts of its map, in their order: tokens, cost, cap, bar of what was spent, the two limits and Save

### S15: the graph (P1)

**Acceptance Criteria**

91. WHEN a person opens the view Graph THEN the system SHALL show the tasks of the orchestration with needs, state, priority, agent and cost, the critical path, and filters for blocked, ready and done
92. WHEN a person uses "Run now" on a ready node THEN the system SHALL start it; on one with open needs the action SHALL be off and name them
93. WHEN a node is chosen THEN the system SHALL show the cost of its whole subtree and its estimate when it has one
94. WHEN a person asks to plan again THEN the system SHALL show what is added, changed and cancelled before anything is stored, and apply it only when confirmed; a task that ran is never removed
95. WHEN a person exports the graph THEN the system SHALL give Mermaid or JSON
163. The view Graph SHALL draw the parts of its map, in their order: filters and actions, legend and zoom, canvas, and the chosen node at the right

### S15B: order, estimate and another task above (P2)

**Acceptance Criteria**

177. WHEN a person orders the graph by priority THEN the nodes of each layer SHALL stand from critical to low, and no node SHALL change its layer
178. The graph and each branch SHALL say about how much they cost in the end, from what the finished tasks of the same agents cost and what was already spent, marked as an estimate, or that it is not known; there SHALL be one calculation
179. WHEN a person moves a task that did not begin under another one THEN the system SHALL move it with all below it, and its result SHALL go to the task above it now
180. IF a task or one below it began, or the new place makes a circle, or its agent does not work under the one there THEN the system SHALL refuse with `409` and the reason, and change nothing
181. The graph SHALL let a person move a task by dragging it, and also by a menu with the keyboard; a click SHALL still only choose it
182. The order, the estimate and the action SHALL stand in the places of the map

### S16: team, usage and history (P2)

**Acceptance Criteria**

96. WHEN a person opens the view Team THEN the system SHALL show the tree with, for each agent, whether it works, waits or rests, and on what
97. WHEN a person opens the view Usage THEN the system SHALL show tokens, cost, tries and cost for each finished task, by task and by agent
98. WHEN a person opens the view History THEN the system SHALL list the orchestrations of the workspace, archived ones too, and open the one chosen
164. The view Usage SHALL show also each model, with its share of tokens read from the cache and its cost for a million tokens
165. The past orchestrations SHALL be read by page from the server, the newest first
166. The views Team, Usage and History SHALL draw the parts of their maps, in their order

### S16B: what the owner already had: copy, folder, instructions, notice (P1)

**Acceptance Criteria**

169. WHEN a person copies a team THEN the system SHALL create another with every rule, phase, place and limit of the first, the same agents and a name that no team has; the first SHALL not change
170. WHEN a task is merged THEN its folder and its branch SHALL follow the choice of the task, else of the main task, else of the setting: remove both (default), keep the branch, or keep both; a folder with something to lose SHALL stay in every case
171. WHEN a person asks to remove a kept folder THEN the system SHALL remove it with its branch, and SHALL refuse with `409` and the reason when something would be lost
172. WHERE an agent has an instructions folder, the system SHALL read `SOUL.md` and its file at each turn, before and after the text of the form, up to 50,000 characters; IF none can be read THEN a new run SHALL be refused with the reason, and one that goes on SHALL use the text of the form
173. The system SHALL never read a file out of that folder, by its name or by a link, nor in a place that is forbidden for a workspace; a limited device SHALL not set the folder
174. WHERE the person turned the notices on and the browser allowed them, WHEN a task begins to wait for the person and the page is not in front THEN the system SHALL show one notice of the system with its title and the kind of wait, and a click SHALL open its card
175. The notices SHALL be off by default, and WHILE they are off or not allowed the system SHALL keep no connection and read nothing for them; only turning them on SHALL ask for the permission
176. The copy, the folder and the choices SHALL stand in the places of the map

### S17: the workflows page (P2)

**Acceptance Criteria**

99. WHEN a person opens `/studio/workflows` from the side menu THEN the system SHALL show the canvas with its nine kinds of block, validation, versions and runs, and `/studio/workflows/<id>` SHALL open that one
100. WHEN a person gives a card to a workflow THEN the run SHALL show in the drawer, and its end SHALL move the task: done goes to review, failed to blocked
167. The page of the workflows SHALL have the list and the runs at the left, the canvas in the middle and the chosen block at the right

### S18: the calls that wait, rest (P2)

**Acceptance Criteria**

101. WHEN an agent is called in an ordinary conversation THEN the tool SHALL answer at once that it was asked, and the answer SHALL wake the conversation once

### S18B: the children at the same time, and the agent of a block (P2)

**Acceptance Criteria**

102. WHEN an agent of a team run asks several children in one turn THEN they SHALL work at the same time, and the parent SHALL make one model call after all of them ended
103. WHEN a workflow reaches an `agent` block THEN the agent SHALL run with its tools and the block SHALL end with its answer; the run makes no model call while it waits
198. The agent of a block SHALL take the whole output of the block before it, up to 400,000 characters

### S19: Claude Code in a team (P1)

**Acceptance Criteria**

104. WHEN an agent on the provider `claude-cli` runs in a conversation of a team THEN it SHALL have the `task_*` tools, in both modes of its settings, with no question to the person
105. The tools SHALL be only the ones the harness offers in that turn, and a conversation outside a team SHALL have none
106. IF such an agent is a reviewer THEN it SHALL run in the mode that only reads
168. WHERE a phase of the team names skills, an agent on `claude-cli` SHALL have the tool that loads them in that conversation, and in no other

### S20: one list of tasks, and the end (P2)

**Acceptance Criteria**

107. WHEN a model uses `team_task_create`, `team_task_update`, `team_task_list`, `team_task_get` or `team_run` THEN the rows SHALL be tasks of `TaskService`, with the same answers as today and never on the board
108. The documentation, `PARITY.md` and the skills SHALL describe what exists, and the whole suite SHALL pass

## Out of scope

| Excluded | Why |
| --- | --- |
| Codex and opencode as providers | the owner: "trabalho para outro dia"; the catalogue of runners stays as it is |
| columns made by plugins beyond the six, and putting finished cards away | spec `board-columns` (`specs/features/board-columns`) |
| the projects page: portfolio, members, pausing a project | spec `projects-page` (`specs/features/projects-page`) |
| the editor of caps of project and company, alerts, export | spec `usage-budgets` (`specs/features/usage-budgets`); the cap of a task is here |
| triggers of a workflow by an event of a task or of Jira | spec `workflow-triggers` (`specs/features/workflow-triggers`) |
| following an open pull request: failed checks, comments, conflicts, its merge, and then taking away the folder and the branch; bringing the base up to date from the remote | spec `pull-request-follow` (`specs/features/pull-request-follow`); this spec opens the pull request |
| a screen to edit the checks, to suggest them and to write their file | spec `workspace-checks-screen` (`specs/features/workspace-checks-screen`); the routes and the file are here |
| a main conversation for each agent, talk between agents, limits of the chain, rooms | spec `agents-talk` (`specs/features/agents-talk`) |
| resizing the two parts of the page | the owner's round of correction after the last slice |
| refusing, inside git, a push or a commit of a shell on a protected branch | an agent works on the branch of its task and the program merges; hooks would change the git of the person |
| reading the answers aloud | the voice has its plugin |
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
| failures in a row | 3 | the same number for the runs, the checks and the reviews | n |
| an agent both under one and over others | it hears the phases of who works, and also plan and research | it divides and it also does; interview is of who talks to the person | n |
| where the instructions of lead, worker and reviewer are | in the settings, for all teams; what changes by team is in its rules, phases and criteria | one text to correct, and not one for each team | n |
| no limit of review rounds | a field of its own, and not an empty number | an empty number already means the default, and `null` already clears a field | n |
| with 2 rounds | the third request for changes waits for the person | it is what the slices already coded and the text approved say | n |
| what a person wrote and what waited | one turn, his text first | a turn for each would cost a reading of the conversation each | n |
| the stop of a person and the lead | the lead is not woken for it | the person is there and decides; the lead reads it when it wakes for something else | n |
| how a note is written | a tool, called together with the next action, and a line `NOTE:` where there is no tool | the tool is seen at once and costs no more call of the model when it goes with another; the line works in any program | n |
| the stop after 20 minutes while a command runs | does not count, for three more periods | a build writes no event; a tool that never ends must still be found | n |
| about how much is left to spend | the mean of what the finished tasks of the same agent cost in 30 days, less what was spent | it uses only what is recorded; always said as an estimate | n |
| moving a task under another | only one that did not begin, with all below it | its folder, branch and conversation come from the task above | n |
| the notice outside the page | the one of the browser, off, for all tasks that wait | nothing in the application shows one today; one switch, and no list of agents to silence | n |
| the instructions folder of an agent | read at each turn; a published version keeps the path, not the content | a file is changed to be used; the version is of the form | n |
| image `board`: five columns | six: "Blocked" too | a card that waits for something outside has to be seen | n |
| image `board`: a chip of the sprint | not drawn | the tasks have no sprint | n |
| image `board`: the drawer over the whole height of the window | inside the view Board, at the right of the columns | the page has the conversation too | n |
| images `studio` and `workflow`: agents and workflows as two tabs of one page | the workflows have their page, and the agents stay in the settings | the agents were moved there by the plan of their plugin | n |
| image `workflow`: chips of the program in the inspector | not drawn | the program is of the agent, by its provider (`COVERAGE.md`, 4.6) | n |
| image `usage-cost`: caps edited at the right | not drawn here | spec `usage-budgets` | n |
| the check of the lead | off, and chosen by team | each one that finds a note costs a turn of the lead | y |
| time between two checks | 5 minutes, a setting | the owner, 2026-12-29 | y |
| the model that runs | read from the last request of the conversation, never stored in the task | a write for each change would move the revision that the wake looks at | n |
| a team that changes while it works | the new rules hold from the next step; the agent keeps the version its conversation began with | every step reads the rules again | n |
| a card with no project | belongs to its workspace; the scope "Whole project" is not offered | a project is optional today | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None is settled. The images bind the arrangement and the kit binds the look (`SCREENS.md`); where this spec proposes another arrangement, the line is in "Assumptions", begins with the name of the image, and waits for the word of the owner.

## Preconditions and what else is moving

- **The slices run in the worktree `.claude/worktrees/teams`, branch `teams`, made from `refactoring` at `46b5dc2af`**, one after the other. Two at the same time ("may run with") need a second worktree cut from the tip of `teams`, and the orchestrator merges it back. `refactoring` already has the folder field and the general-settings step in the core plugin, the page models named `<Name>Page`, and no `src/ui/agent`, old shell, rewind question or panel of file settings. The undrawn pieces used here are still there: `run-graph-mini`, `harness-decisions`, `session-activities`, `graph-layout.ts` and `harness-workspace-session`.
- **Before slice 4B, `refactoring` is merged into `teams`** by the orchestrator (it was 131 commits ahead on 2026-12-29, and the trial merge had no conflict of text). What a clean merge does not show, to look at first:
  1. `tests/unit/structure/modal-footer.test.ts` refuses a class on `dcfModalFooter`: `plugins/board/src/ui/components/new-task/new-task.component.html`, line 68, has one. Slice 4C takes it out; until then that test is the one known failure.
  2. The layouts of the settings lost `body: "blank"`: `AgentsLimitsModel.ts` changed on both sides. Keep the three cards of `teams` and the decorator of `refactoring`.
  3. `SessionAutoArchiveService` archives old conversations by itself: criterion 123.
  4. `CostService.saved` takes the session as its third argument, and `groups` and `page` exist: slices 14 and 16 use them.
  5. `WorkspaceService` gives computed signals in place of getters, and `DcfHarnessPanesService` can open a split by itself: the specs of the panes run after the merge.
  6. `HarnessPlugin` has `settingsGroup`, and the plugins order themselves by group: the board plugin has no settings, nothing to add.
  7. The side menu reads the conversations by page (`0426e63c1`): `WorkspaceService.sessions()` has only the ones that were read, and the filter of the archived ones left. Slice 7 is written over it.
  8. Then: `npm run build:plugins`, the two type checks, `npx vitest run tests/unit/structure tests/integration/core/task tests/integration/core/studio tests/integration/server/orchestration-board.test.ts tests/integration/server/agents-plugin.test.ts`, and the specs of `plugins/board` and `plugins/agents`.
- The files of `workdocs/ai/reports` are not versioned: the orchestrator puts `TEAMS-CODE-MAP.md` and `settings-standard/MOULD.md` in the worktree before each slice.
- Lines cited in the prompts were read on 2026-12-28, between `1d72377fe` and `46b5dc2af`. A symbol wins over a line.
- **No browser in these slices**, by the owner's decision of 2026-12-28: screens are proven by component specs, types and structure tests. The visual walk is deferred to his one round after slice 20.

## Slices

One slice is delivered, reviewed and merged, and then the next one starts, in the order of this table. Each one leaves the product working and its own tests green: what a slice makes is used in it, or by a later one that its prompt names.

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 0 | spike: tools for the program of this computer | - | done, but its questions A and B have no answer yet | `IMPLEMENTER-PROMPT-0.md` |
| 1 | the board on its page | - | done | `IMPLEMENTER-PROMPT-1.md` |
| 2 | one owner of the task | 1 | done | `IMPLEMENTER-PROMPT-2.md` |
| 3 | a task runs and reports | 2 | done | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the rules of a team | - | done | `IMPLEMENTER-PROMPT-4.md` |
| 4B | phases, criteria, instructions, times | 4, and the merge of `refactoring` | 4C | `IMPLEMENTER-PROMPT-4B.md` |
| 4C | the board by its base | 1, and the merge of `refactoring` | 4B, 5 | `IMPLEMENTER-PROMPT-4C.md` |
| 5 | the lead and its tools | 3, 4B | 4C | `IMPLEMENTER-PROMPT-5.md` |
| 5W | the wake: the lead rests and is woken once | 5 | 4C | `IMPLEMENTER-PROMPT-5W.md` |
| 5B | a person stops an agent | 5W | 6 | `IMPLEMENTER-PROMPT-5B.md` |
| 6 | the conversation on the page | 4C, 5W | 5B, 8 | `IMPLEMENTER-PROMPT-6.md` |
| 7 | the section in the Workspace | 6 | 8, 9, 10 | `IMPLEMENTER-PROMPT-7.md` |
| 8 | folder, merge and summary | 5B | 6, 7 | `IMPLEMENTER-PROMPT-8.md` |
| 9 | checks | 6, 8 | 7 | `IMPLEMENTER-PROMPT-9.md` |
| 10 | reviewer | 9 | 7 | `IMPLEMENTER-PROMPT-10.md` |
| 11 | the person decides | 10 | 7 | `IMPLEMENTER-PROMPT-11.md` |
| 12 | questions | 11 | - | `IMPLEMENTER-PROMPT-12.md` |
| 13 | restart and stall | 12 | - | `IMPLEMENTER-PROMPT-13.md` |
| 13B | notes, checks of the program, model in use | 13 | - | `IMPLEMENTER-PROMPT-13B.md` |
| 14 | budget | 13B | 19 | `IMPLEMENTER-PROMPT-14.md` |
| 15 | graph | 14 | 19 | `IMPLEMENTER-PROMPT-15.md` |
| 15B | graph: order, estimate, another task above | 15 | 19 | `IMPLEMENTER-PROMPT-15B.md` |
| 16 | team, usage, history | 15B | 17, 19 | `IMPLEMENTER-PROMPT-16.md` |
| 16B | copy a team, keep a folder, instructions from a folder, notice | 11, 16 | 19 | `IMPLEMENTER-PROMPT-16B.md` |
| 17 | workflows page | 15 | 16, 19 | `IMPLEMENTER-PROMPT-17.md` |
| 19 | Claude Code in a team | 0, 10, 13 | 14 to 17 | `IMPLEMENTER-PROMPT-19.md` |
| 18 | an agent called in a conversation rests | 16B, 17, 19 | - | `IMPLEMENTER-PROMPT-18.md` |
| 18B | the children at the same time, and the agent of a block | 18 | - | `IMPLEMENTER-PROMPT-18B.md` |
| 20 | one list, documentation, whole suite | all | - | `IMPLEMENTER-PROMPT-20.md` |

"May run with" means that no file is common, apart from the lists that every slice appends to (`PARITY.md`, `workdocs/ai/specs/STATE.md`, `src/frontend/src/assets/i18n`, `plugins/board/src/ui/i18n`, `src/shared/remote/device-routes.ts`, and the two files `types.ts` and `harness-api.service.ts` of `plugins/core/src/ui/api`): there each slice only adds lines, and the orchestrator joins them. The implementer is `claudep`; the reviewer is Codex, model `gpt-6.1-terra`, with `REVIEWER-PROMPT.md`.

## Skills

Of the repository, and mandatory: `harness-plugin` with `decorators.md`, `persistence.md`, `updates.md` and `feature-end-to-end.md` (every slice with a plugin or a model); `harness-ui-components` with its references (every screen); `harness-settings` (slices 4 and 4B); `decaf-angular`, `decaf-angular-pages` (1, 6, 16, 17), `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing` (every screen); `decaf-code-smells` (the review of every screen). Global: `typescript` (server slices), `accessibility-audit` (1, 4C, 6, 11, 12, 17), `spec-lean`, `references/build.md`.

## Sources

- `workdocs/ai/specs/features/teams/COVERAGE.md`, the decisions of the owner of 2026-12-28 - it settles the behaviour
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, the product plan - it settles what must not be lost
- `workdocs/ui-ux-proposal/images`: board, studio, studio-agents, workflow, chat-decisions, usage, usage-cost, projects, workspace-dark - binding for the arrangement, as `SCREENS.md` says - user: "cor, fonte, tamanho e componentes, pô. Evitar escrever componentes novos." - what each screen has and where
- the owner's own orchestration, read only - binding for the behaviour that the criteria name - user: "Onde der para pegar código, pega código, né, velho? No máximo melhora." - it replaces the order of 2026-12-28 not to copy; the map of what is taken is in an unversioned file, named by the prompts
- the reference for task questions, read only - non-binding - what a question of an agent on a task is
- `workdocs/ai/specs/features/agents-plugin/plan.md` - its decisions OD-1 to OD-6 and door 3 hold here
