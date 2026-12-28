# Teams checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/board/src plugins/agents/src plugins/projects/src plugins/git/src plugins/workspaces/src --no-error-on-unmatched-pattern`
Run spike: `cat workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt`
Run service: `npx vitest run tests/integration/core/task/task-service.test.ts --reporter=verbose`
Run board: `npx vitest run tests/integration/server/orchestration-board.test.ts --reporter=verbose`
Run store: `npx vitest run tests/integration/core/task/task-store.test.ts --reporter=verbose`
Run routing: `npx vitest run tests/unit/core/task/task-routing-service.test.ts --reporter=verbose`
Run flow: `npx vitest run tests/integration/core/task/task-flow.test.ts --reporter=verbose`
Run run: `npx vitest run tests/integration/core/studio/task-run.test.ts --reporter=verbose`
Run teams: `npx vitest run tests/integration/core/studio/hierarchy.test.ts --reporter=verbose`
Run settings: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose`
Run plan: `npx vitest run tests/integration/core/task/task-plan.test.ts --reporter=verbose`
Run wake: `npx vitest run tests/integration/core/task/task-wake.test.ts --reporter=verbose`
Run lead: `npx vitest run tests/integration/server/orchestration-lead.test.ts --reporter=verbose`
Run delivery: `npx vitest run tests/integration/plugins/git/task-delivery.test.ts --reporter=verbose`
Run deliveryflow: `npx vitest run tests/integration/core/task/task-delivery-flow.test.ts --reporter=verbose`
Run worktrees: `npx vitest run tests/integration/server/orchestration-worktrees.test.ts --reporter=verbose`
Run registry: `npx vitest run tests/unit/core/workspace --reporter=verbose`
Run checks: `npx vitest run tests/integration/core/task/task-checks.test.ts --reporter=verbose`
Run checksflow: `npx vitest run tests/integration/core/task/task-checks-flow.test.ts --reporter=verbose`
Run review: `npx vitest run tests/integration/core/task/task-review.test.ts --reporter=verbose`
Run prompt: `npx vitest run tests/unit/core/task/review-prompt.test.ts --reporter=verbose`
Run decision: `npx vitest run tests/integration/core/task/task-decision.test.ts --reporter=verbose`
Run question: `npx vitest run tests/integration/core/task/task-question.test.ts --reporter=verbose`
Run recover: `npx vitest run tests/integration/core/task/task-recover.test.ts --reporter=verbose`
Run stall: `npx vitest run tests/integration/core/task/task-stall.test.ts --reporter=verbose`
Run resume: `npx vitest run plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts --reporter=verbose`
Run budget: `npx vitest run tests/integration/server/orchestration-budget.test.ts --reporter=verbose`
Run graph: `npx vitest run tests/unit/core/task/graph.test.ts --reporter=verbose`
Run replan: `npx vitest run tests/unit/core/task/replan.test.ts --reporter=verbose`
Run usage: `npx vitest run tests/unit/core/task/usage.test.ts --reporter=verbose`
Run workflow: `npx vitest run tests/integration/core/task/task-workflow.test.ts --reporter=verbose`
Run consult: `npx vitest run tests/integration/core/task/task-consult.test.ts --reporter=verbose`
Run agentic: `npx vitest run tests/integration/core/studio/agentic-run.test.ts --reporter=verbose`
Run engine: `npx vitest run tests/integration/core/workflow --reporter=verbose`
Run cli: `npx vitest run tests/integration/server/cli-team-tools.test.ts --reporter=verbose`
Run list: `npx vitest run tests/integration/core/team --reporter=verbose`
Run uiboard: `npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`
Run uiagents: `npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'`
Run uispaces: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run uichat: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`
Run uiprojects: `npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts'`
Run uiflows: `npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'`
Run uiapp: `npm run test:frontend -- 'src/app/**/*.spec.ts'`
Run suite: `npm run test:unit && npm run test:integration && npm run test:frontend`
Plan: `workdocs/ai/specs/features/teams/plan.md`

The number of a check is the number of its criterion in the plan. Each is grouped by the slice that builds its proof, so 7, 16 and 89 are in the slice where they are proved. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests of a slice are named in its prompt and hold too.
The runs that boot the server read the builds on disk: build first each plugin the slice changed (`npm --prefix plugins/<folder> run build`), and `npm run build` when `lib` is older than `src/backend`. One test run of this repository at a time.
No check opens a browser: by the owner's decision of 2026-12-28 the look is his one round after slice 20.

108 checks in 21 slices · 11 one-way doors · 0 open, of which 0 block

## Checks

### S0 - spike

**C1** - The file of the answers has the lines A to D and PROGRAM, each with yes, no or NOT RUN and what was printed (AC 1)
Proof: run spike | A:

### S1 - the board on its page

**C2** - With the plugin on: the active workspace, else the first of the list, else `/home`; the result is `/orchestration/<id>` (AC 2)
Proof: run uiapp | ✓ orchestration.guard.spec.ts opens the last workspace, else the first, else Home

**C3** - `GET /board?workspaceId=` answers six columns with only the tasks of that workspace, and the card has the number of needs not done (AC 3)
Proof: run board | ✓ orchestration-board.test.ts `GET /board?workspaceId=` answers only its tasks

**C4** - The scope is drawn with a known project and absent without one; a change of it asks the server with only `projectId` (AC 4)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts offers the scope only with a project

**C5** - A task created by the route reaches a page that follows `Board` with item `all`, one notice for one tick (AC 5)
Proof: run board | ✓ orchestration-board.test.ts a page that follows Board is told when a task is created by the route

**C6** - An empty title sends 0 requests and shows `harness.board.form.titleRequired`; with title and agent one `POST /tasks` has both and the workspace (AC 6)
Proof: run uiboard | ✓ new-task.component.spec.ts refuses an empty title beside the field

**C8** - With the plugin off the guard answers the address `/home` (AC 8)
Proof: run uiapp | ✓ orchestration.guard.spec.ts leads to Home while the plugin is off

**C16** - A task with a project and a workspace of another one gives `422` and stores 0 rows (AC 16)
Proof: run service | ✓ task-service.test.ts a workspace of another project is refused with 422

### S2 - one owner of the task

**C9** - Two `route` in `Promise.all`: `start` called 1 time, answers `routed` and `linked` (AC 9)
Proof: run routing | ✓ task-routing-service.test.ts two routes at once start one run and the second is linked

**C10** - `expectedRevision` one below the present gives `409`, and the stored row is equal to the one before (AC 10)
Proof: run store | ✓ task-store.test.ts a change with an old revision is refused with 409 and changes nothing

**C11** - 20 pairs of changes of two fields in `Promise.all`: both values are there each time (AC 11)
Proof: run store | ✓ task-store.test.ts two changes of different fields at once are both kept

**C12** - `blocked` with no `waiting.who` gives `400`; by the route it stores `who: person` (AC 12)
Proof: run store | ✓ task-store.test.ts blocked with nobody to unblock is refused with 400

**C13** - A row with none of the new fields reads `work`, 0 and `[]`; the stored row is byte-equal after the reading (AC 13)
Proof: run store | ✓ task-store.test.ts an older row reads as work, revision 0, and is not written by the reading

**C14** - Two `say` with one id store 1 row; three rows come back in the order they were said (AC 14)
Proof: run store | ✓ task-store.test.ts the thread keeps the order and one row for an id

**C15** - An import over a running task leaves `kind`, `holder`, `waiting`, `status` and the thread as they were (AC 15)
Proof: run store | ✓ task-store.test.ts an import never changes kind, holder, status or waiting

### S3 - a task runs and reports

**C7** - A move to In progress by the board, drag or keyboard, sends one `POST /tasks/:id/start`; a `409` leaves the card in its column and shows the reason (AC 7)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts dragging to In progress asks to start and shows the refusal

**C17** - No agent and open needs give `409` with their text, and `runs.start` has 0 calls (AC 17)
Proof: run flow | ✓ task-flow.test.ts no agent and open needs are refused with their reason

**C18** - `STATUS: DONE` gives `in_review`, waiting on `person`, and 1 `report` row with the whole text (AC 18)
Proof: run flow | ✓ task-flow.test.ts done goes to review with the report in the thread

**C19** - `STATUS: BLOCKED - x` gives `blocked` with `why` equal to `x` and a `who` (AC 19)
Proof: run flow | ✓ task-flow.test.ts blocked keeps the reason and who

**C20** - No status line: 1 `continueRun` asks for it; the second time `attempts` is 1 (AC 20)
Proof: run flow | ✓ task-flow.test.ts asks once for the status line, then counts a failure

**C21** - With five tasks whose needs end, 3 start, critical before low and the older first; a cancelled need blocks and is named (AC 21)
Proof: run flow | ✓ task-flow.test.ts starts what waited when the last need is done, by priority and age, three at a time

**C22** - Two failures give two `continueRun`; the third gives `blocked` waiting on `person` (AC 22)
Proof: run flow | ✓ task-flow.test.ts tries again twice and stops at the third failure

**C23** - An agent that calls a tool 9 times ends its task, with `maxSteps` 4 in the settings of the team run (AC 23)
Proof: run run | ✓ task-run.test.ts a run of a task takes no limit of steps

**C24** - The conversation has origin `agentic`, `taskId`, its parent, and the preset is never above the one of the parent (AC 24)
Proof: run run | ✓ task-run.test.ts its conversation has origin agentic, its task and its parent, and is not wider than it

**C25** - A task whose conversation has an answerable approval draws `harness.board.waiting.approval` on its card (AC 25)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows for whom a card waits

**C26** - Cancel gives 1 `runs.cancel` for each run below, and 0 starts after it, also when a need ends (AC 26)
Proof: run flow | ✓ task-flow.test.ts cancel stops the run and the open tasks below, and they never start again

**C89** - Each cost row of a run of a task has its `taskId`, `agentId`, `runId` and `projectId` (AC 89)
Proof: run run | ✓ task-run.test.ts a cost row has the task

### S4 - the rules of a team

**C27** - The seven fields of a team and the two of a place come back equal in the next `GET`, with the same places (AC 27)
Proof: run teams | ✓ hierarchy.test.ts keeps the rules of a team and of a place

**C28** - `reviewerOf` and `onFailureOf` answer the value of the place when both have one (AC 28)
Proof: run teams | ✓ hierarchy.test.ts the rules of a place win over the ones of the team

**C29** - Both give `400` and the row stays as before (AC 29)
Proof: run teams | ✓ hierarchy.test.ts refuses a reviewer that does not exist and one that reviews itself

**C30** - `GET /agents/settings` with nothing stored answers true, `under`, 3, 2, 20 and `main, master` (AC 30)
Proof: run settings | ✓ agents-plugin.test.ts the settings answer the new fields with their defaults

**C31** - `rulesOf` of a row with no new field answers reviewer, person, merge, 2 and 3 (AC 31)
Proof: run teams | ✓ hierarchy.test.ts a team of before reads with the defaults

### S5 - the lead

**C32** - `POST /orchestrations` gives a session with no origin, the agent of the root and `orchestration.teamId` (AC 32)
Proof: run lead | ✓ orchestration-lead.test.ts the route makes an ordinary conversation whose agent is the root

**C33** - A plan of three with one wrong agent stores 0 tasks and names the agents under the caller; the right one stores 4 rows (AC 33)
Proof: run plan | ✓ task-plan.test.ts stores the main task and its subtasks, or nothing

**C34** - The request to the model of the lead has `task_plan` and no name that starts with `subagent_` or `team_`; an ordinary one has no `task_` (AC 34)
Proof: run lead | ✓ orchestration-lead.test.ts the lead gets the task tools, and no subagent or team tool

**C35** - Three ends at three times: 1 turn of the requester, whose message has 3 lines and no text of a report (AC 35)
Proof: run wake | ✓ task-wake.test.ts three tasks that end one after the other make one wake with three lines

**C36** - One blocked with two at work: 1 turn at once, with `2 task(s) still work.` (AC 36)
Proof: run wake | ✓ task-wake.test.ts a blocked one wakes at once and says how many still work

**C37** - A service made again over the same rows delivers 0 more turns for a stored message id (AC 37)
Proof: run wake | ✓ task-wake.test.ts the same wake is delivered once, also when the service starts again

**C38** - `task_plan` for an agent above the caller is refused and stores 0 tasks (AC 38)
Proof: run plan | ✓ task-plan.test.ts refuses to give work to who waits for it

**C39** - After the last wake with nothing open the main task waits on `person`; the lead made 3 model calls in the whole flow (AC 39)
Proof: run lead | ✓ orchestration-lead.test.ts a full turn: plan, two agents work, one wake, and the main task waits for the person

**C40** - `source.kind` `task` gives the title key `message.trigger.task`, with text in both languages (AC 40)
Proof: run uichat | ✓ turn-trigger.controller.spec.ts names the report of the team

### S6 - the conversation on the page

**C41** - The first message calls `createOrchestration` 1 time with the team, and `createSession` 0 times (AC 41)
Proof: run uiboard | ✓ topbar.component.spec.ts creates with the team and the box on

**C42** - The address with `sessionId` gives that conversation in the pane, with no rest (AC 42)
Proof: run uispaces | ✓ workspace.service.spec.ts reads the conversation of an orchestration address and does not rest

**C43** - Both addresses read the same session id by the same service; `/workspace` writes the address it wrote before (AC 43)
Proof: run uispaces | ✓ panes.service.spec.ts on the Workspace page nothing changed

**C44** - Box off sends `worktrees: false`; the workspace of the conversation is equal before and after (AC 44)
Proof: run uispaces | ✓ conversation.service.spec.ts a provider that answers the same workspace moves nothing and sends once

**C45** - The page draws the chat component of the Workspace, which follows its session, in one body with the views (AC 45)
Proof: run uiapp | ✓ OrchestrationPage.spec.ts draws the chat and the views in one body

**C46** - With 0 teams the empty state leads to `/settings/agents` (AC 46)
Proof: run uiboard | ✓ lead.component.spec.ts leads to the settings when there is no team

### S7 - the section in the Workspace

**C47** - The section is between the pinned and the ordinary rows; with 0 rows no heading is drawn (AC 47)
Proof: run uispaces | ✓ list.component.spec.ts the section is between the pinned and the ordinary ones

**C48** - A pinned orchestration is in `pinnedRows` and in no other list (AC 48)
Proof: run uispaces | ✓ harness-session-list.model.spec.ts a pinned one is only in the pinned list

**C49** - The link navigates to `/orchestration/<workspace>?sessionId=<id>` and the row click handler has 0 calls (AC 49)
Proof: run uispaces | ✓ row.component.spec.ts marks an orchestration, and its link opens the page without opening the conversation

**C50** - The button navigates to `/orchestration/<workspace>`; with the plugin off it is not in the page (AC 50)
Proof: run uispaces | ✓ sidebar.component.spec.ts the button opens the page of the workspace, and is absent while the plugin is off

### S8 - folder and merge

**C51** - The folder of the task above is opened first, and `open` of the subtask has its branch in `from` (AC 51)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts a subtask starts from the branch of the task above, whose folder is made first

**C52** - A record with `taskId` is in 0 lists and `requireRoot` gives its path (AC 52)
Proof: run registry | ✓ workspace registry the folder of a task is in no list and is found by its id

**C53** - `merge` of a subtask has `into` equal to the branch above; the one of the main task has the base (AC 53)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts merges into the task above, and only the main one into the base

**C54** - After a conflict both heads and `git status` are equal to before, and `files` has the names (AC 54)
Proof: run delivery | ✓ task-delivery.test.ts a conflict leaves both sides as they were and names the files

**C55** - A change of the person in a file of the merge gives `dirty` with it; one in another file merges (AC 55)
Proof: run delivery | ✓ task-delivery.test.ts refuses over changes of the person in the same files, and passes over others

**C56** - After the merge the folder and the branch are gone; with a file not committed both stay and a warning says so (AC 56)
Proof: run delivery | ✓ task-delivery.test.ts closes, and keeps a folder with something to lose

**C57** - A task `work` gives 0 calls of `open` and `merge` (AC 57)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts a task that is not code never asks for a folder

**C58** - With no git two code tasks have at most 1 run at a time (AC 58)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts with no git it runs in the folder of the workspace

### S9 - checks

**C59** - Two passing checks give 2 rows `pass` and the task goes on, with 0 model calls between (AC 59)
Proof: run checksflow | ✓ task-checks-flow.test.ts passes and goes on

**C60** - The message to the agent has the name and the last 20 lines; the third failure stops (AC 60)
Proof: run checksflow | ✓ task-checks-flow.test.ts a failed check goes back to the agent, three times at most

**C61** - A file with no approved hash starts 0 processes; an old hash gives `409` (AC 61)
Proof: run checks | ✓ task-checks.test.ts a file not approved runs nothing

**C62** - `runs.start` has 0 calls until the setup passed; a setup that fails leaves the task waiting on `folder` (AC 62)
Proof: run checksflow | ✓ task-checks-flow.test.ts the agent starts only after the setup

**C63** - Two failing checks give 2 rows with name, result, seconds and 20 lines (AC 63)
Proof: run checks | ✓ task-checks.test.ts every check runs, also after a failure, and the tail has the last 20 lines

### S10 - reviewer

**C64** - 65,536 bytes go whole; 65,537 go as the list of files with the command (AC 64)
Proof: run prompt | ✓ review-prompt.test.ts one byte more than 64 KiB goes as a list

**C65** - An empty change gives 0 review runs, `rounds` 0 and the text "No change was made" (AC 65)
Proof: run review | ✓ task-review.test.ts no change starts no reviewer and counts nothing

**C66** - With 2 rounds the third request for changes waits on `person` (AC 66)
Proof: run review | ✓ task-review.test.ts after the last round it waits for the person

**C67** - The main task waits on `person` with an approval of the reviewer; the subtask is `done` (AC 67)
Proof: run review | ✓ task-review.test.ts the main task waits for the person also when the reviewer approved

**C68** - A review that calls the writing tool gets the refusal, and the file does not exist after it (AC 68)
Proof: run lead | ✓ orchestration-lead.test.ts a reviewer that tries to write is denied and the file does not exist

### S11 - the person decides

**C69** - Table-driven over the states: the actions drawn are exactly the ones of the table (AC 69)
Proof: run uiboard | ✓ drawer.component.spec.ts shows each action only when it applies

**C70** - A main task with an open subtask gives `409` with its title and 0 merges (AC 70)
Proof: run decision | ✓ task-decision.test.ts a main task with an open subtask is not approved, and names it

**C71** - The text reaches `continueRun` of the same run, and `rounds` is 0 again (AC 71)
Proof: run decision | ✓ task-decision.test.ts changes asked reach the agent in the same conversation and start the rounds again

**C72** - Delivery `pull-request`: 1 call of `pullRequest`, 0 of `merge`, and the address is in the thread (AC 72)
Proof: run decision | ✓ task-decision.test.ts a pull request keeps the branch and stores its address

**C73** - Base `main` with approval by the reviewer: 0 merges until `by` is `person` (AC 73)
Proof: run decision | ✓ task-decision.test.ts a protected branch waits for the person also when the reviewer approved and the team lets it

**C74** - Without folders: 0 merges on approval, and the second code task starts only after it (AC 74)
Proof: run decision | ✓ task-decision.test.ts with no folder, approving merges nothing, and the next code task waits until then

**C75** - The conversation of a task draws its stored events and one that arrives after (AC 75)
Proof: run uiagents | ✓ task-conversation.component.spec.ts draws the events of the session and follows it

### S12 - questions

**C76** - `task_ask` gives 1 row `question`, `in_review`, the same agent, and the number of tasks does not change (AC 76)
Proof: run question | ✓ task-question.test.ts a question keeps the agent, goes to review and makes no card

**C77** - One answer gives 1 `continueRun`; the second gives `409` and 0 more (AC 77)
Proof: run question | ✓ task-question.test.ts the answer wakes the same conversation once, and a second answer gets 409

**C78** - An agent that is not the one named is refused; with `under` a question to a sibling is refused, with `team` it passes (AC 78)
Proof: run question | ✓ task-question.test.ts the setting refuses an agent that is not under it, and lets who gave the work

**C79** - After `followAt`, also with the service made again later, the answer is the recommendation, by `program` (AC 79)
Proof: run question | ✓ task-question.test.ts after its time the recommendation is followed, also when the server was off at that time

**C80** - With a question open, a sibling with no need of it starts and ends (AC 80)
Proof: run question | ✓ task-question.test.ts other tasks go on

**C81** - Two questions show 2, and two clicks give two different `task` in the address (AC 81)
Proof: run uiboard | ✓ topbar.component.spec.ts counts what waits and goes from one to the next

### S13 - restart and stall

**C82** - A server closed with an agent at work and opened again: 1 run, 1 continue, 1 wake, the task ends (AC 82)
Proof: run worktrees | ✓ orchestration-worktrees.test.ts the server is closed while an agent works and opened again: the task ends, with one run and one wake

**C83** - A second `recover` gives 0 calls of `continueRun` and `runTurn` (AC 83)
Proof: run recover | ✓ task-recover.test.ts a second recover does nothing

**C84** - Sessions with `orchestration` or `taskId` have 0 resumes; an ordinary one has 1 (AC 84)
Proof: run resume | ✓ session-auto-resume.service.test.ts leaves the conversations of a team alone and continues the others

**C85** - At 20 minutes with no event 1 cancel and 1 continue; an event at 19 arms it again (AC 85)
Proof: run stall | ✓ task-stall.test.ts stops a run with no activity and tries again

**C86** - The card that runs has the relative time and, with a reserve, its model (AC 86)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows the last activity and the reserve model

### S14 - budget

**C87** - With the cap reached the mock has 0 more calls and the task waits on `budget` (AC 87)
Proof: run budget | ✓ orchestration-budget.test.ts at the cap no other model call is made

**C88** - With the cap raised, Retry continues the same session id (AC 88)
Proof: run budget | ✓ orchestration-budget.test.ts raised and tried again, it goes on in the same conversation

**C90** - A row with `priceKnown: false` draws "Price not known"; the cap in tokens stops, table-driven in the unit test of the service (AC 90)
Proof: run uiboard | ✓ drawer.component.spec.ts says that the price is not known

### S15 - graph

**C91** - The critical path of a chain, a diamond and two equal paths is the expected list of ids; the filter leaves only its nodes (AC 91)
Proof: run graph | ✓ graph.test.ts the critical path

**C92** - The action is enabled on a ready node and emits its id 1 time; on another it is disabled and names the needs (AC 92)
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts run now only on a ready node, else it says what it waits for

**C93** - The cost of a node with two below it is the sum of the three (AC 93)
Proof: run plan | ✓ task-plan.test.ts the cost of a branch is the sum below

**C94** - The preview stores 0 changes; an old token gives `409`; a task that ran is in `keep` (AC 94)
Proof: run replan | ✓ replan.test.ts never touches one that ran

**C95** - A title with quotes and brackets gives Mermaid with them escaped (AC 95)
Proof: run uiprojects | ✓ orchestration-graph.component.spec.ts exports a title with quotes

### S16 - team, usage, history

**C96** - An agent goes from Resting to Working when its task has a holder, with the title of the task (AC 96)
Proof: run uiagents | ✓ team-at-work.component.spec.ts shows who works and on what, and follows a change

**C97** - The sum by task is equal to the sum by agent and to the total; each row is counted once (AC 97)
Proof: run usage | ✓ usage.test.ts each row once, by task and by agent

**C98** - An archived orchestration is in the list and its row navigates to its address (AC 98)
Proof: run uiboard | ✓ history.component.spec.ts lists the archived ones and opens one

### S17 - workflows page

**C99** - The canvas draws 9 kinds of block, and a new `workflowId` in the address loads that one (AC 99)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts a new address loads its workflow

**C100** - `done` gives `in_review` with the output in the thread; `error` gives `blocked` with the reason (AC 100)
Proof: run workflow | ✓ task-workflow.test.ts done goes to review with its output

### S18 - the calls that wait

**C101** - The tool answers before the agent ends, and two calls give 1 wake with 2 answers (AC 101)
Proof: run consult | ✓ task-consult.test.ts two calls make one wake with both answers

**C102** - The second child starts before the first ends, and the parent has 1 model call after both (AC 102)
Proof: run agentic | ✓ agentic-run.test.ts two children work at the same time

**C103** - The run of a block calls a tool of its agent, and the output of the block is its answer (AC 103)
Proof: run engine | ✓ workflow agent block the agent of a block uses its tools and the block has its answer

### S19 - Claude Code in a team

**C104** - In both modes the fake program lists the `task_` tools, and the requests to the person are 0 (AC 104)
Proof: run cli | ✓ cli-team-tools.test.ts the program sees the task tools in both modes

**C105** - A conversation with no team gives the program 0 of them; a kept process uses the ones of the present turn (AC 105)
Proof: run cli | ✓ cli-team-tools.test.ts an ordinary conversation has none

**C106** - After a review on this provider the folder is byte-equal (AC 106)
Proof: run cli | ✓ cli-team-tools.test.ts a reviewer on this provider changes no file

### S20 - one list and the end

**C107** - A list of a conversation gives 0 cards and 0 nodes; the tests of the list that exist pass unchanged (AC 107)
Proof: run list | ✓ team-tasks-as-tasks.test.ts a list of a conversation is on no board and in no graph

**C108** - The whole suite has no failure that the base of slice 1 does not have, and no line of the documentation says that the screens have no route (AC 108)
Proof: run suite | 0 failed

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| statuses of a task (6 members) | todo C17 · in_progress C7 · in_review C18 · blocked C19 · done C70 · cancelled C26 | - |
| status line (4 members) | done C18 · blocked C19 · question C76 · missing C20 | - |
| verdict (3 members) | approve C67 · changes C66 · missing C66 | - |
| for whom a card waits (8 members) | person C18 · agent C78 · reviewer C64 · task C21 · checks C59 · folder C62 · budget C87 · external C19 | - |
| kinds of task on the board (4 members) | work C57 · code C51 · consult C101 · list C107 | - |
| who wakes or continues an agent (6 members) | end of the work under it C35 · trouble under it C36 · changes C71 · answer C77 · restart C82 · checks that fail C60 | - |
| doors of start (4 members) | person C7 · lead C33 · a need that ends C21 · restart C82 | - |
| door 1, what is stored of a task (3 members) | older row C13 · one holder C9 · one row for an id C14 | - |
| door 2, `TaskFlowService` (4 members) | start C17 · cancel C26 · approve C70 · answer C77 | - |
| door 3, a run of a task (3 members) | limits C23 · conversation C24 · continue C82 | - |
| door 4, `TaskDelivery` (5 members) | open C51 · merge C53 · conflict C54 · dirty C55 · close C56 | - |
| door 5, checks (3 members) | file C61 · setup C62 · evidence C63 | - |
| door 6, rules of a team (3 members) | team C27 · place C28 · older row C31 | - |
| door 7, the mark (2 members) | lead C32 · task C24 | - |
| door 8, last line (2 members) | agent C20 · reviewer C66 | - |
| door 9, tools (3 members) | offered C34 · plan C33 · ask C76 | - |
| door 10, addresses (4 members) | page C42 · entry C2 · workflows C99 · slot C91 | - |
| door 11, on by default (3 members) | board C8 · projects C91 · workflows C99 | - |
| `GET /board` statuses (2 members) | 200 C3 · 401 C32 | - |
| `GET /graph` statuses (2 members) | 200 C93 · 401 C32 | - |
| `GET /tasks/:id/thread` statuses (3 members) | 200 C14 · 401 C32 · 404 C32 | - |
| `GET /tasks/:id/evidence` statuses (3 members) | 200 C69 · 401 C32 · 404 C32 | - |
| `GET /board/usage` statuses (3 members) | 200 C97 · 400 C32 · 401 C32 | - |
| `POST /tasks/:id/start` statuses (4 members) | 201 C17 · 401 C32 · 404 C32 · 409 C17 | - |
| `POST /tasks/:id/approve` statuses (4 members) | 201 C70 · 401 C32 · 404 C32 · 409 C70 | - |
| `POST /tasks/:id/request-changes` statuses (5 members) | 201 C71 · 400 C71 · 401 C32 · 404 C32 · 409 C71 | - |
| `POST /tasks/:id/cancel` statuses (4 members) | 201 C26 · 401 C32 · 404 C32 · 409 C26 | - |
| `POST /tasks/:id/retry` statuses (4 members) | 201 C88 · 401 C32 · 404 C32 · 409 C88 | - |
| `POST /tasks/:id/message` statuses (4 members) | 201 C71 · 400 C71 · 401 C32 · 404 C32 | - |
| `POST /tasks/:id/questions/:messageId/answer` statuses (5 members) | 201 C77 · 400 C77 · 401 C32 · 404 C32 · 409 C77 | - |
| `POST /tasks/:id/plan/preview` and `POST /tasks/:id/plan/apply` statuses (6 members) | 201 C94 · 400 C94 · 401 C32 · 404 C32 · 409 C94 · 422 C94 | - |
| `POST /orchestrations` statuses (4 members) | 201 C32 · 400 C32 · 401 C32 · 404 C32 | - |
| `GET /workspaces/:id/checks` and `PUT /workspaces/:id/checks` statuses (4 members) | 200 C61 · 400 C61 · 401 C61 · 404 C61 | - |
| `POST /workspaces/:id/checks/approve-file` statuses (4 members) | 201 C61 · 401 C61 · 404 C61 · 409 C61 | - |

The statuses `401`, `403` for a limited device, `400` and `404` of every route of tasks and of `POST /orchestrations` are one table-driven test over the routes, "every route of the orchestration asks who calls", in `tests/integration/server/orchestration-lead.test.ts`: slice 5 writes it, and each later slice adds the rows of its routes. The ones of the checks are in `tests/integration/server/workspace-checks.test.ts`.

## Swept

- validation: C6, C12, C16, C29, C33
- failure modes: C22, C54, C60, C66
- idempotency: C9, C14, C37, C77, C83
- authorization: C24, C32, C61, C68, C73
- concurrency: C9, C10, C11, C21, C102
- data lifecycle: C13, C31, C56, C107
- dependency failure: C58, C61, C72, C104
- state transitions: C12, C18, C26, C70
- observability: C5, C63, C86, C89

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: one round of his after slice 20
