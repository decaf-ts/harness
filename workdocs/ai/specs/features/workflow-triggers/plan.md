# Workflows that start by themselves, and do what they say

**Requested**: 2026-12-29, owner; not read by him yet

What that line is: the owner ordered the specs left for later by the team mode to be written, with no gap, to be delivered one after the other. Every screen here follows `workdocs/ai/specs/features/teams/SCREENS.md`.

## Problem

A workflow starts only when a person presses Run or gives it a card. Its first block is called "Trigger" and triggers nothing: it copies its settings to variables (`src/backend/core/workflow/executor.ts`, kind `trigger`). A schedule cannot start one either: it only writes a message in a conversation (`src/backend/core/schedule/types.ts`, `ScheduleTarget`). So the product plan's own example, "Jira ticket moved to In progress", cannot be made.

What starts would not be safe or true. A run uses the draft that is being edited and stores the number of the published one (`WorkflowService.run`). A run cut by a stop of the server says "running" for ever. The block "Command" runs no command: it answers its own text (`executor.ts`, kind `command`). The inspector saves a cost cap, an exit condition, a limit of output, tools and a runner that nothing reads. The paths of a block "Parallel" run one after the other, and the block after a branch receives the text "true" (`executor.ts`, the loop over `validation.order` and `lastOutput`).

Who pays is the person: he is the clock and the messenger between the board, Jira, GitHub and the workflows, and trusts limits that do not exist. The source gives no measured number.

When this ships, a published workflow starts by a time, a card, a ticket or an event of GitHub, once for each event, with a limit; the person turns it on and off, sees what started each run and what waits for him; every setting of a block does what it says, parallel paths run together, and the canvas is the one of the product plan.

## Shape

This reuses the engine of the workflows, the schedules, the changes of cards and tickets that `board-columns` announces, the signed entry of GitHub, the check of a wide agent, the runner of commands of the checks and the canvas; it writes one service, the only one that decides that an event starts a run. The rules that change an outcome run in `src/backend/core/workflow`, tested with the real services on the RAM adapter.

1. a time, a card, a ticket or a delivery -> `ScheduleService` (exists), `TaskService` (exists), `BoardSyncService` (exists after `board-columns`) or the webhook plugin - says what happened, with an id
2. `WorkflowTriggerService` (door 1) - finds the workflows that wait for it, stores the event once (door 3), and starts the run when there is room
3. `WorkflowService` (exists) - runs the published version (door 4), with what happened as data
4. `WorkflowService` (exists) - each block obeys its limits, and a command runs isolated (door 5)
5. `WorkflowTriggerService` (door 1) - at the end of a run takes the next event that waits
6. out: `UpdateSourceService` (exists) tells the page; the person answers a gate

```mermaid
sequenceDiagram
    participant S as ScheduleService
    participant T as TaskService
    participant Y as BoardSyncService
    participant G as WorkflowTriggerService
    participant W as WorkflowService
    participant U as UpdateSourceService
    S->>G: 1. it is time
    T->>G: 1. a card was created or moved
    Y->>G: 1. a ticket is new or moved
    G->>G: 2. once for each event, with room
    G->>W: 3. run the published version
    W->>W: 4. blocks with their limits
    W-->>G: 5. the run ended
    G->>U: 6. the page is told
```

### Who owns each decision

| Decision | Owner after this | What the present callers do |
| --- | --- | --- |
| whether an event starts a workflow, and when | `WorkflowTriggerService` (`src/backend/core/workflow/WorkflowTriggerService.ts`), new | nobody decides it today |
| what a run is, its blocks, its end | `WorkflowService` (exists) | the page, the routes and the cards of Teams go on calling it |
| at what time something is due | `ScheduleService` (exists), with a target more | the schedules of conversations are unchanged |
| what happens next to a card | `TaskFlowService` (Teams) | unchanged: a trigger never takes, holds or moves a card |
| who stores a card | `TaskService` (exists) | a block of a workflow makes cards by it |
| whether the project of a workflow works now | `ProjectService.stopped` (`projects-page` 2) | the triggers ask it and wait |
| when a ticket changed | `BoardSyncService` (`board-columns`) | unchanged |
| whether a delivery of GitHub is genuine | the webhook plugin | gains one rule, which hands the event over |

**One engine.** A trigger starts a workflow and nothing else. The next step of a task has one owner, `TaskFlowService`; a workflow that must give work to agents makes cards by a tool of its agent block (S8B), stored by `TaskService`, and a person decides when each one starts.

### States of a trigger

```mermaid
stateDiagram-v2
    [*] --> off : the workflow has a trigger
    off --> on : a person turns it on, with a published version
    on --> off : a person turns it off
    on --> paused : limit of the hour, a version or an agent that needs his word, a column that is gone
    paused --> on : a person turns it on again
    paused --> off : a person turns it off
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "a run of a workflow" ran the draft; now a run says whether it was the draft (a test) or a published version - the page and the card of Teams read it |
| domain | the block `command` answered a text; now it runs - the executor and its tests branch on it. A block with a message and no command goes on answering the message |
| stored data | workflows with no `trigger` in the first block read as "by hand"; nothing to migrate. `config` of that block goes on being variables |
| stored data | runs of before have no `cause` and no `owner`: they read as started by a person, and one that says "running" is left as it is |
| domain | "last" was the output of the block that ended last; now it is what the blocks connected to it passed, and a branch and a gate pass what entered them - each block after a branch, a gate or a fan-out reads another text |
| domain | one gate waited at a time; now several may, also while the run goes on - `pendingNodeId` stays, the first of `pendingNodeIds` |
| readers | the tools of schedules (`schedule_list`, `schedule_view`, `schedule_edit`) do not see the ones of a workflow |
| readers | the inbox plugin receives the end of each run, as today |

```mermaid
erDiagram
    Workflow ||--o| WorkflowTriggerRow : "starts by"
    WorkflowTriggerRow ||--o{ WorkflowTriggerEvent : "received"
    WorkflowTriggerEvent ||--o| WorkflowRun : "started"
    WorkflowTriggerRow ||--o| Schedule : "is due by"
    Workflow ||--o{ WorkflowVersion : "publishes"
    WorkflowRun }o--o| WorkflowVersion : "ran"
```

New: `WorkflowTriggerRow`, `WorkflowTriggerEvent`, and the fields of doors 2, 4 and 5. One-way constraints: one row for each event of a workflow (door 3); the run of an event has the id of its row.

## Surface

Every route keeps the guards of its controller.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workflows/:id/trigger` | - | the trigger with its state, next time and why it stopped | `200`, `401`, `404` | person |
| `PUT /workflows/:id/trigger` | `on`, `atOnce?`, `perHour?` | the same | `200`, `400`, `401`, `403` limited device, `404`, `409` with no published version | person; wide agents ask the credential or PIN |
| `GET /workflows/:id/trigger/events` | `page`, `limit?` | events, total | `200`, `400`, `401`, `404` | person |
| `GET /workflows/triggers` | - | one line for each workflow with a trigger, and the number of runs that wait for the person | `200`, `401` | person |
| `GET /workflows/:id/runs` | `page?`, `limit?` | with `page`: runs and total; without it, as today | `200`, `400`, `401`, `404` | person |
| `POST /workflows/:id/run` | as today, `revision?` | the run | `201`, `400`, `401`, `403` limited device, with a command block, `404` | person |
| `POST /workflows/:id/versions/:revision/restore` | - | the workflow, with that version as its draft | `201`, `401`, `403`, `404` | person |
| `POST /workflows/runs/:runId/pause` | - | the run | `201`, `401`, `404`, `409` when it does not run | person |
| `GET /workflows/:id/averages` | - | cost, tokens and price of each block, of the last runs | `200`, `401`, `404` | person |
| `POST /workflows/runs/:runId/resume` | as today, `nodeId?`; nothing for a paused run | the run | `201`, `401`, `404`, `409` | person |

## Landing

Each slice that makes a door true writes it in `workdocs/ai/specs/STATE.md` with the next free number.

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. who starts a workflow by an event | service `harness-workflow-triggers`: `view`, `set`, `events`, `overview`, `fire(event)`, `published`, `removed`, `start`, `useSurface` | each source starts the run - nobody would hold the limit, nor the "once" |
| 2. what is said in the first block | `WorkflowBlock.trigger?: { kind: "manual" } \| { kind: "schedule"; timing } \| { kind: "task"; event: "created" \| "moved" \| "approved"; columnId?; source?; label? } \| { kind: "ticket"; source; event: "new" \| "moved"; status? } \| { kind: "github"; event; action?; repository?; branch? }`; it is versioned with the document; absent is `manual` | inside `config` - its entries become variables of the run |
| 3. what is stored of an event | table `harness_workflow_trigger_events`, id `trg-<first 32 hex of sha256("<workflowId>:<event id>")>`, with `workflowId`, `kind`, `text`, `data`, `outcome: "waiting" \| "started" \| "skipped" \| "failed"`, `why?`, `runId?`, `createdAt`; table `harness_workflow_triggers`, id the workflow, with `on`, `onAt?`, `paused?`, `accepted?`, `atOnce`, `perHour`, `revision` | an id made at the start - the same event twice, or a stop in the middle, would start two runs |
| 4. what a run says of itself | `WorkflowRun.cause?: { kind: "person" \| "task" \| "schedule" \| "ticket" \| "github"; eventId?; text? }`, `draft?: boolean`, `owner?: LockOwner`; `RunWorkflowRequest.revision?: number \| "published"`; status `paused` | a second table of runs |
| 5. the limits of a block | in `config`: `timeoutMinutes`, `retries`, `retrySeconds`, `maxOutputTokens`, `cap`, `exit`; `WorkflowDocument.capUsd?`; an edge with `branch: "failed"`; later `schema`, `models`, `onCap`, `atOnce` of a Parallel, and `deadlineHours`, `onDeadline`, `approvals` of a gate | a block of its own for each - the canvas would triple |
| 6. a schedule that starts a workflow | `ScheduleTarget` gains `{ kind: "workflow"; workflowId }`; the id of the row is `workflow-<workflowId>`; and `{ kind: "gate"; runId; nodeId }`, id `gate-<runId>-<8 hex>` | a second clock - two owners of what is due, of what was missed, and of the one server that delivers |
| 7. what enters a block, and what runs together | what enters is what the blocks connected to it passed, several joined by name; two blocks run together only in different paths of one `parallel`; `WorkflowRunState.gates` and `pendingNodeIds` | every fan-out at the same time - a document of today would change its order and its cost |
| 8. the cards of a workflow | `config.makesCards` of a block `agent`; tool `board_task_create`; `Task.madeBy?: { workflowId, runId, blockId }`; id `made-<32 hex of sha256("<run>:<block>:<title>")>`; status `backlog` | the tools of a team in a block - they need a lead, a requester and a wake that a workflow does not have |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a run that is true (P1)

**Acceptance Criteria**

1. WHEN a run names a published version THEN the system SHALL run the document of that version, whatever the draft is; a run of the draft SHALL say so
2. WHEN the server starts THEN a run that the stopped server left "running" SHALL end as failed, "The server stopped while it ran", and its end SHALL be told once; one of another server that is alive SHALL be left
3. WHEN the runs of a workflow are asked by page THEN the system SHALL answer that page and the whole number, newest first
4. WHEN a person restores a version THEN the draft SHALL be that document, and the published one SHALL not change
5. The run SHALL say what started it

### S2: one owner of the triggers (P1)

**Acceptance Criteria**

6. IF the workflow has no published version, or its published one is by hand THEN turning it on SHALL be refused with `409`, saying which
7. WHERE the workflow has an agent with a wider mode, or a command, turning it on SHALL ask the credential or PIN as a start by a person does; without it `401` and nothing is on
8. WHEN one event arrives twice, also at the same time or after a restart THEN the system SHALL start one run
9. WHILE there are as many runs of the trigger as `atOnce` THEN the next events SHALL wait, and start in order as runs end; a run that waits for the person SHALL not count
10. IF more than `perHour` events come in one hour THEN the system SHALL pause the trigger, say why, and start nothing more until a person turns it on; the count begins again then
11. WHEN a new version is published THEN the trigger SHALL use it; IF that version has a wider agent or a command, or a limited device published it THEN the trigger SHALL pause until a person turns it on; the same WHEN an agent of it became wider since
12. IF the event is of a card given to this same workflow THEN the system SHALL not start it
13. IF the server stops between the event and its run THEN the next start SHALL make that run once
14. WHEN a workflow is deleted THEN its trigger, its schedule and the events that wait SHALL go, and no run of it SHALL start
15. WHILE a trigger is off or paused THEN the system SHALL store no event
16. The events SHALL be answered by page and kept 30 days
17. The text and the data of an event SHALL enter the run as data of `event`, marked as not being an instruction
67. WHILE the project of a workflow is paused or archived THEN its events SHALL wait and the trigger SHALL say so; WHEN the project is resumed THEN they SHALL start in order, and of a time only the last
51. WHILE the plugin of the workflows is off THEN no trigger SHALL start anything; turned on again, they go on as they were

### S3: by time (P1)

**Acceptance Criteria**

18. WHEN the time of a schedule comes THEN the system SHALL start the workflow once, by one server of the data folder
19. WHEN times were missed while the server was off THEN the system SHALL start it once, for the last one
20. WHEN the trigger is turned off, paused, changed or deleted THEN its schedule SHALL follow in the same call
21. IF the time is not valid THEN saving the workflow SHALL say so as a problem of the block, and publishing SHALL be refused
22. The tools of schedules SHALL not list, show, change or delete it

### S4: by a card (P1)

**Acceptance Criteria**

23. WHEN a card is created, moved to the column named, or approved THEN the workflows of its project that wait for it SHALL start, with the card in `event.card`
    - a column named and another one entered → nothing; a source or a label named and not in the card → nothing; a workflow with no project → cards of every project
24. IF the column named does not exist any more THEN the trigger SHALL pause and name it
25. The tasks that are on no board (kinds `consult` and `list`) SHALL start nothing

### S5: by a ticket (P1)

**Acceptance Criteria**

26. WHEN a source tells a new ticket, or one that moved to the status named THEN the workflows that wait for it SHALL start, with the ticket in `event.ticket`; the first reading of a source SHALL start nothing
27. IF the source is not connected, is off, or is read only by hand THEN the trigger SHALL say so and stay on

### S6: by GitHub (P2)

**Acceptance Criteria**

28. WHEN a signed delivery with the event, action, repository and branch named arrives THEN the workflow SHALL start once for each delivery, with its facts in `event.github`
29. WHILE the webhook plugin or its entry is off THEN the trigger SHALL say so and stay on

### S7: the page (P1)

**Acceptance Criteria**

30. WHEN a person opens the page THEN the system SHALL show the workflows and the runs at the left, the canvas in the middle and the block at the right, as the base has them
33. The list of runs SHALL say what started each one and bring more with "Show more"
34. WHEN a run waits for the person THEN the bar SHALL say how many, also of runs nobody started by hand, and lead to it
35. WHEN a person opens the versions THEN the system SHALL let him restore one, asking first when the draft has changes that are not saved

### S7B: how it starts, on the page (P1)

**Acceptance Criteria**

31. WHEN a person chooses the first block THEN the inspector SHALL offer the five ways to start and the fields of the chosen one, and say in words when it starts
32. WHEN a person turns the trigger on THEN the page SHALL show its state and next time; IF there are changes not published THEN it SHALL say that the published version is the one that starts

### S8: the command runs (P1)

**Acceptance Criteria**

36. WHEN a run reaches a command THEN the system SHALL run it isolated, in the folder of the card that started it, or of the workspace of the project; its output SHALL be the output of the block
37. WHEN a command has a value of the run in it THEN the system SHALL give it as data, never as part of the command
38. IF the command ends with another code than 0 THEN the block SHALL fail with the code and the last 20 lines, masked
39. IF there is no folder THEN the block SHALL fail and say "Choose a project with a workspace"
40. WHEN the run is cancelled, or the time of the block ends THEN the command and what it started SHALL stop
41. IF a limited device asks to run or publish a workflow with a command THEN the system SHALL refuse it with `403`

### S8B: a workflow makes cards (P1)

**Acceptance Criteria**

68. WHERE a block of an agent may make cards, WHEN the agent writes them THEN the system SHALL store all or none, with their needs, criteria and agents, in the project of the workflow, waiting in the backlog, each once also after a new try
69. The system SHALL offer that tool to no other conversation, and a workflow SHALL not start by the cards it made

### S9: the limits hold (P2)

**Acceptance Criteria**

42. WHEN a block fails and has retries THEN the system SHALL try again after its wait, up to its number, and show each try
43. IF a block passes its time THEN it SHALL fail as "took more than <n> minutes"
44. The limit of output of a block SHALL reach the model
45. WHEN a block, or the run, reached its cap THEN the system SHALL make no further call for it and fail it naming the cap; IF a price is not known THEN the run SHALL say that the cap could not be held
46. WHEN a block fails and has a route "failed" THEN the run SHALL go on by it, with the reason in `{{last}}`; without one it ends failed
47. IF the exit condition of a block is false THEN the block SHALL count as failed

### S10: pause, and what deserves a warning (P2)

**Acceptance Criteria**

48. WHEN a person pauses a run THEN the system SHALL finish the block at work and stop before the next; "Go on" SHALL continue from there, also after a restart
49. WHEN a command has no human gate before it THEN the validation SHALL warn and not refuse
50. The inspector SHALL offer no field that nothing reads

### S11: parallel paths run together (P1)

**Acceptance Criteria**

52. WHEN a run reaches a Parallel THEN its paths SHALL run at the same time, up to its number of blocks; outside a Parallel the order SHALL be the one of today
53. The system SHALL give each block what the blocks connected to it passed; WHEN a Merge has several paths THEN it SHALL wait for all that were taken and receive all of them
54. WHILE a path waits for the person THEN the other paths SHALL go on, and his answer SHALL be taken while they work; several gates SHALL each have their answer
55. IF a block of a path fails with no route, or its gate is refused THEN the system SHALL stop the other paths and end the run naming the block

### S12: the form of an answer, and the models of a block (P1)

**Acceptance Criteria**

56. WHERE a block has a form for its answer, an answer without it SHALL count as failed, with the reason, and never enter the next block
57. The fields of an answer with a form SHALL be read by a text, a branch and an exit condition, so that a low confidence takes its own route
58. WHEN a try of a model block was refused THEN the next one SHALL use the cheap model of the block; WHEN a provider fails THEN the fallbacks of the block SHALL answer, in order
59. WHEN a block reaches its cap THEN the system SHALL stop, or try once with the main model, as the person chose

### S13: a gate with a time and approvals (P2)

**Acceptance Criteria**

60. WHEN the time of a gate passes THEN the system SHALL remind once and go on waiting, or refuse, as the block says, also after a restart
61. WHERE a gate needs more than one approval, it SHALL open with that number, each from another device, and one refusal SHALL be enough to close it
62. WHEN a gate is answered, or its run ends THEN its time SHALL be taken away

### S14: the canvas (P1)

**Acceptance Criteria**

63. WHEN a person zooms or asks to fit THEN the canvas SHALL scale and keep its place, by button and by keyboard
64. WHILE the workflow at 100% is larger than the canvas THEN a small map SHALL show the whole, the part that is seen and the chosen block, and lead to where it is pointed
65. WHERE a block ran three times or more, the canvas SHALL say what it usually costs and its tokens
66. The page SHALL list the agents, and the inspector SHALL show the facts of the agent of a block, only to read

## Out of scope

| Excluded | Why |
| --- | --- |
| "Open in prompt evaluation" | the page of the evaluations has no address in the application: it needs a spec of its own, `evals-page`, which does not exist; told to the owner |
| choosing the program that runs on each block | decided by the owner on 2026-12-28: it belongs to the agent, by its provider |
| switches of the tools in a block | the tools are of the agent, in its page (product plan 5.6.1); the inspector shows them |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| how many triggers a workflow has | one | the engine has exactly one first block; two causes are two workflows | n |
| runs at once and events in one hour | 3 and 20 | the same 3 of the teams; 20 stops a circle before it costs much; both can be changed by the person | n |
| an event while the trigger is off | not stored | turning it on would start old things | n |
| a circle through other cards, commits or tickets | stopped by the limit of the hour | what an agent caused cannot be told apart from what a person did, in GitHub or in Jira | n |
| missed times | one, the last | the schedules of today do it | n |
| a card given to a workflow, and the button Run | the card runs the published version when there is one; the button runs the draft, as a test | a card is real work; the image calls the button "Run test" | n |
| the values in a command | variables of the environment | the text of a ticket is of another person and would run as code | n |
| a run with a gate that nobody answers | waits with no limit, unless the block has a time | a question of the person has none either | n |
| what a gate does when its time passes | reminds; it may refuse; it never approves | a gate that opens with nobody is not a gate | n |
| events of a paused project | wait, and start at the resume | the ticket or the card is still there to be worked | n |
| who the approvers are | the devices of the person: this computer and each device of the remote control | the program has one person and no accounts | n |
| where the cards of a workflow wait | in the backlog, until a person moves them | a workflow that starts by itself must not start agents on the board with nobody asked | n |
| a low confidence | an exit condition that is false, by the route of a failure | one way out for "this answer does not serve", in place of two | n |
| what runs together | only the paths of a Parallel, 4 blocks at once | it is the block that asks for it; a fan-out of today keeps its order | n |

**Open questions:** none - all resolved or logged above.

## New components

None. The page is the canvas, the inspector and the palette that exist, with inputs added; the small map is the mini graph of the core (`ngx-decaf-harness-run-graph-mini`), which nobody draws today, with four inputs more; the schedule uses the cron builder of the library; menus, windows and rows are the ones of the core.

## Differences from the source

None of ours: what a part of the base does not have, and why, is a row of the map in the prompt of its slice.

## Preconditions and what else is moving

- Every slice starts after the last one of `board-columns` (13), the seventh of the order `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets`, `agents-talk`, `board-columns`, this one, and runs alone, one after the other. Slices 4 and 5 use `TaskService.onTask` (its slice 8), `BoardColumnService` (its slice 1) and `BoardSyncService.onTicket` (its slice 6B).
- Teams makes before: the page of the workflows, `onRunState` and the card that follows a run (17), the agent of a block with its tools (18B), the runner of long commands (9).
- Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams. A symbol wins over a line.
- No browser in these slices; the owner looks after the last one.

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | a run that is true | `board-columns` 13 | - | `IMPLEMENTER-PROMPT-1.md` |
| 2 | one owner of the triggers | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | by time | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | by a card | 3 | - | `IMPLEMENTER-PROMPT-4.md` |
| 5 | by a ticket | 4 | - | `IMPLEMENTER-PROMPT-5.md` |
| 6 | by GitHub | 5 | - | `IMPLEMENTER-PROMPT-6.md` |
| 7 | the page: list, runs, versions | 6 | - | `IMPLEMENTER-PROMPT-7.md` |
| 7B | how it starts, on the page | 7 | - | `IMPLEMENTER-PROMPT-7B.md` |
| 8 | the command runs | 7B | - | `IMPLEMENTER-PROMPT-8.md` |
| 8B | a workflow makes cards | 8 | - | `IMPLEMENTER-PROMPT-8B.md` |
| 9 | the limits hold | 8B | - | `IMPLEMENTER-PROMPT-9.md` |
| 10 | pause and warnings | 9 | - | `IMPLEMENTER-PROMPT-10.md` |
| 11 | parallel paths run together | 10 | - | `IMPLEMENTER-PROMPT-11.md` |
| 12 | the form of an answer, the models of a block | 11 | - | `IMPLEMENTER-PROMPT-12.md` |
| 13 | a gate with a time and approvals | 12 | - | `IMPLEMENTER-PROMPT-13.md` |
| 14 | the canvas | 13 | - | `IMPLEMENTER-PROMPT-14.md` |

After each slice the workflows work and the tests are green: until slice 7B a trigger is turned on by its route only.

## Skills

Of the repository, and mandatory: `harness-plugin` with `decorators.md`, `persistence.md`, `updates.md` (1 to 6: models, sources, live data); `harness-ui-components`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells` (7 to 14: every screen); `decaf-angular-pages` (7: the page). Global: `typescript` (server slices), `accessibility-audit` (7, 14), `spec-lean`, `references/build.md`.

## Sources

- `workdocs/ai/specs/features/workflow-triggers/COVERAGE.md` - it settles where each row of the product plan lands
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.6.2, 5.15, 7.1 - it settles what must not be lost
- `workdocs/ui-ux-proposal/images/workflow.png` and `studio.png`, with `workdocs/ui-ux-proposal/mockups/workflow.html` and `studio.html` - the base of the screens, by `workdocs/ai/specs/features/teams/SCREENS.md`
- `workdocs/ai/specs/features/teams/plan.md` and `workdocs/ai/specs/features/board-columns/plan.md` - their owners and doors hold here
