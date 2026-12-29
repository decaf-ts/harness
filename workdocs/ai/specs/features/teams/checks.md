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
Run text: `npx vitest run tests/unit/core/task/team-text.test.ts --reporter=verbose`
Run stop: `npx vitest run tests/integration/core/task/task-stop.test.ts --reporter=verbose`
Run notes: `npx vitest run tests/integration/core/task/task-notes.test.ts --reporter=verbose`
Run leadcheck: `npx vitest run tests/integration/core/task/task-lead-check.test.ts --reporter=verbose`
Run uidecisions: `npm run test:frontend -- '../../../plugins/core/src/ui/components/decisions/*.spec.ts'`
Run uiusage: `npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts'`
Run folder: `npx vitest run tests/unit/core/studio/instructions-folder.test.ts tests/integration/core/studio/agent-instructions-folder.test.ts --reporter=verbose`
Run move: `npx vitest run tests/unit/core/task/move-task.test.ts tests/integration/core/task/task-move.test.ts --reporter=verbose`
Run device: `npx vitest run tests/integration/server/remote-device-routes.test.ts --reporter=verbose`
Run suite: `npm run test:unit && npm run test:integration && npm run test:frontend`
Plan: `workdocs/ai/specs/features/teams/plan.md`

The number of a check is the number of its criterion in the plan. Each is grouped by the slice that builds its proof, so 7, 16 and 89 are in the slice where they are proved. The numbers from 109 on came on 2026-12-29 and stand at the end of their slices; none that was proven changed its number. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests of a slice are named in its prompt and hold too.
The runs that boot the server read the builds on disk: build first each plugin the slice changed (`npm --prefix plugins/<folder> run build`), and `npm run build` when `lib` is older than `src/backend`. One test run of this repository at a time.
No check opens a browser: by the owner's decision of 2026-12-28 the look is his one round after slice 20. The arrangement does not wait for it: each screen has a check that its parts are there, in the order of the map of its prompt, each inside the component named there (C114, C115, C117, C130, C136, C148, C150, C161, C162, C163, C166, C167, C176).

198 checks in 29 slices · 12 one-way doors · 0 open, of which 0 block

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

### S4B - phases, criteria, times

**C109** - Seven phases come back equal; a table of four wrong ones gives `400` with the field and the row stays (AC 109)
Proof: run teams | ✓ hierarchy.test.ts keeps the phases of a team, and refuses a wrong one by its name

**C110** - `rulesOf(...).reviewRounds` is 2 with nothing, 0 with 0 and `Infinity` with `unlimitedReview`; the criteria come back equal (AC 110)
Proof: run teams | ✓ hierarchy.test.ts no limit of rounds is a choice, and absent is the default

**C111** - `GET` answers the three defaults with nothing stored; the default saved stores an empty text; another text comes back equal (AC 111)
Proof: run settings | ✓ agents-plugin.test.ts the instructions answer their default, and restoring it stores nothing

**C112** - `checkMinutes` 5 and `stallMinutes` 20 with nothing stored; 0 and 61 give `400`; `rulesOf(...).leadCheckMinutes` is absent, and 4 gives `400` (AC 112)
Proof: run settings | ✓ agents-plugin.test.ts the two times are two settings

**C113** - `remove` of a reviewer outside the tree gives `409` with the name of the team (AC 113)
Proof: run teams | ✓ hierarchy.test.ts an agent that reviews a team is not deleted

**C114** - The test ids of the two maps are in the order of the maps, each inside the component named there (AC 114)
Proof: run uiagents | ✓ pane.component.spec.ts draws the parts of its map in order

### S4C - the board by its base

**C115** - The test ids `board-title`, `board-scope`, `board-agent-filter`, `board-source-filter`, `board-cost-today`, `board-intake-*`, `board-new-task` are in this order (AC 115)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the bar has the parts of its map in order

**C116** - Two filters leave 1 of 4 cards with 0 more requests; no card draws `board-no-result` with its button, which brings the 4 back (AC 116)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the filters narrow the cards and can be cleared

**C117** - The slots of a card with every fact are in the order of the map (AC 117)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts a card has the parts of its map in order

**C118** - Loading, empty, failure with Retry are the components of the map; the two templates have 0 `[unstyled]` in the bar, the cards and the window (AC 118)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts loading, empty and failure are of the kit

**C183** - It follows `Board` and receives 1 notice for one change (AC 183)
Proof: run device | ✓ remote-device-routes.test.ts a limited device follows the board and receives one notice


### S5 - the lead

**C32** - `POST /orchestrations` gives a session with no origin, the agent of the root and `orchestration.teamId` (AC 32)
Proof: run lead | ✓ orchestration-lead.test.ts the route makes an ordinary conversation whose agent is the root

**C33** - A plan with a missing need stores 0 tasks; the right plan stores the main task, its two subtasks and the dependency; a wrong agent is refused and names the agents under the caller (AC 33)
Proof: run plan | ✓ task-plan.test.ts stores the main task and its subtasks, or nothing; refuses an agent that is not under the caller and names who is

**C34** - The request to the model of the lead has `task_plan` and no name that starts with `subagent_` or `team_`; an ordinary one has no `task_` (AC 34)
Proof: run lead | ✓ orchestration-lead.test.ts the lead gets the task tools, and no subagent or team tool

**C38** - `task_plan` for the caller itself or an agent above the caller is refused with "It waits for you: the result returns by itself" and stores 0 tasks (AC 38)
Proof: run plan | ✓ task-plan.test.ts refuses to give work to who waits for it; refuses to give work to an agent above the caller and stores nothing

**C119** - With the three instructions replaced by one word, the text has the edited word before `## Fixed rules of the program` and `- You coordinate.` after it, and the default lead text is gone (AC 119)
Proof: run lead | ✓ orchestration-lead.test.ts an edited text keeps the fixed rules after it

**C120** - Table of four positions: the headings in the text are exactly the ones of the table (AC 120)
Proof: run text | ✓ team-text.test.ts each position hears its own phases

**C121** - The phase skill's line is in the team text, the `skill` tool is offered, `skillsForSession` adds the phase skill in the team conversation and not in another conversation of the agent, and `flow.skillsOf` lists it only there (AC 121)
Proof: run lead | ✓ orchestration-lead.test.ts a skill of a phase is loaded in the conversation of the team, and only there

**C122** - Three requests give `409` with the title; with the row taken out by hand, `next` blocks the task with "The team of this task was deleted" (AC 122)
Proof: run plan | ✓ task-plan.test.ts a team at work is not deleted, and a lost one is said

**C124** - Two requests at once: 1 session, two equal answers; the third, with another team, `409` (AC 124)
Proof: run lead | ✓ orchestration-lead.test.ts the same request twice makes one orchestration

**C185** - With 3 orchestrations open, 1 card of a person whose need ended starts (AC 185)
Proof: run plan | ✓ task-plan.test.ts three open orchestrations do not hold the cards of a person

**C186** - A task with 20,000 characters of description starts; `POST /agents/runs` with 20,001 is refused (AC 186)
Proof: run lead | ✓ orchestration-lead.test.ts a task with a description of 20,000 characters starts, and a run with no task keeps its limit


### S5W - the lead rests and is woken once

**C35** - Three ends at three times: 1 turn of the requester, whose message has 3 lines and no text of a report (AC 35)
Proof: run wake | ✓ task-wake.test.ts three tasks that end one after the other make one wake with three lines

**C36** - One blocked with two at work: 1 turn at once, with `2 task(s) still work.` (AC 36)
Proof: run wake | ✓ task-wake.test.ts a blocked one wakes at once and says how many still work

**C37** - A service made again over the same rows delivers 0 more turns for a stored message id (AC 37)
Proof: run wake | ✓ task-wake.test.ts the same wake is delivered once, also when the service starts again

**C39** - After the last wake with nothing open the main task waits on `person`; the lead made 3 model calls in the whole flow (AC 39)
Proof: run lead | ✓ orchestration-lead.test.ts a full turn: plan, two agents work, one wake, and the main task waits for the person

**C40** - `source.kind` `task` gives the title key `message.trigger.task`, with text in both languages (AC 40)
Proof: run uichat | ✓ turn-trigger.controller.spec.ts names the report of the team

**C123** - A lead with no event for 40 days and an open task is not archived; with the task done it is (AC 123)
Proof: run lead | ✓ orchestration-lead.test.ts an old conversation with open tasks is not archived by itself

**C184** - After a turn that failed and one message with no `source`: `in_progress`, then `in_review`; 0 more turns (AC 184)
Proof: run wake | ✓ task-wake.test.ts the person writes to a lead that failed, and the main task ends

**C187** - After a message: 1 `continueRun` that asks the line; after a finding, a failure gives 1 more try (AC 187)
Proof: run wake | ✓ task-wake.test.ts an agent that went on after a message and forgets its status line is asked for it


### S5B - a person stops an agent

**C125** - Three messages queued, one stop, then a message of the lead and a wake: 0 more `continueRun` (AC 125)
Proof: run stop | ✓ task-stop.test.ts a person stops an agent and nothing queued starts it

**C126** - One `continueRun`, whose text has the person first and then the two in order (AC 126)
Proof: run stop | ✓ task-stop.test.ts the person writes and is read first, the rest in order

**C127** - `{ delivered: "held" }`; `stoppedBy: "person"`, `held: 1`; 0 turns of the lead by the stop; the line `STOPPED BY THE PERSON` in the next wake (AC 127)
Proof: run stop | ✓ task-stop.test.ts what the lead sees of a stop of the person

**C128** - With one waiting: 1 `continueRun`; with none: 0, and the next `task_message` answers `now`; `attempts` stays 0 (AC 128)
Proof: run stop | ✓ task-stop.test.ts a stop of the lead holds nothing

**C129** - After the stop the task is blocked and not cancelled and its child stays; a task below ends and its notice stays `due`; a stop with no run gives `409` (AC 129)
Proof: run stop | ✓ task-stop.test.ts a stop is not a cancel; an agent that divided its work and was stopped hears its wake after the person writes; a stop that arrives with the end of the run leaves the end

**C188** - A finding told: at the end of that turn 0 more `continueRun`, and the status line is read (AC 188)
Proof: run stop | ✓ task-stop.test.ts a finding that was told is not told again at the end of the turn


### S6 - the conversation on the page

**C41** - The first message calls `createOrchestration` 1 time with the team, and `createSession` 0 times (AC 41)
Proof: run uiboard | ✓ orchestration.service.spec.ts creates with the team and the box on

**C42** - The address with `sessionId` gives that conversation in the pane, with no rest (AC 42)
Proof: run uispaces | ✓ workspace.service.spec.ts reads the conversation of an orchestration address and does not rest

**C43** - Both addresses read the same session id by the same service; `/workspace` writes the address it wrote before (AC 43)
Proof: run uispaces | ✓ panes.service.spec.ts on the Workspace page nothing changed

**C44** - Box off sends `worktrees: false`; the workspace of the conversation is equal before and after (AC 44)
Proof: run uispaces | ✓ conversation.service.spec.ts a provider that answers the same workspace moves nothing and sends once

**C45** - The page draws the chat component of the Workspace, which follows its session, in one body with the views (AC 45)
Proof: run uiapp | ✓ OrchestrationPage.spec.ts draws the chat and the views in one body

**C46** - With 0 teams the empty state leads to `/settings/agents` (AC 46)
Proof: run uiboard | ✓ views.component.spec.ts leads to the settings when there is no team

**C130** - The page model rendered: heading, team line, chat and views in this order, each with its component (AC 130)
Proof: run uiapp | ✓ OrchestrationPage.spec.ts draws the parts of its map in order

### S7 - the section in the Workspace

**C47** - The section is between the pinned and the ordinary rows; with 0 rows no heading is drawn (AC 47)
Proof: run uispaces | ✓ list.component.spec.ts the section is between the pinned and the ordinary ones

**C48** - A pinned orchestration is in `pinnedRows` and in no other list (AC 48)
Proof: run uispaces | ✓ harness-session-list.model.spec.ts a pinned one is only in the pinned list

**C49** - The link navigates to `/orchestration/<workspace>?sessionId=<id>` and the row click handler has 0 calls (AC 49)
Proof: run uispaces | ✓ row.component.spec.ts marks an orchestration, and its link opens the page without opening the conversation

**C50** - The button navigates to `/orchestration/<workspace>`; with the plugin off it is not in the page (AC 50)
Proof: run uispaces | ✓ sidebar.component.spec.ts the button opens the page of the workspace, and is absent while the plugin is off

**C189** - With 1 orchestration older than 30 conversations: it is in the section, and `total` is 30 (AC 189)
Proof: run uispaces | ✓ session-pages.spec.ts the total and Show more do not count an orchestration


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

**C131** - A branch made and left checked out, and one made and left behind: the commits are on the branch of the task; with a diverged one the message has both names (AC 131)
Proof: run delivery | ✓ task-delivery.test.ts work committed on another branch reaches the branch of the task

**C132** - `finished` is stored before `merge` is called, and is there after `close`; with a `summary` that throws the task is `done` and has a `warning` (AC 132)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts what changed is stored before the merge

**C133** - An ignored file named is there; a tracked one, a link and one named `../x` are not (AC 133)
Proof: run delivery | ✓ task-delivery.test.ts copies the ignored files the repository names, and no other

**C134** - A folder removed by hand: `blocked` with the path; `retry` gives another folder and another session id (AC 134)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts a folder that is gone is said, and tried again in another

**C190** - 0 `continueRun` while the other has the folder, 1 when it ends (AC 190)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts a wake and a finding wait for the folder that another task uses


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

**C135** - The first request has the name and the command of the two checks, and nothing with none (AC 135)
Proof: run checksflow | ✓ task-checks-flow.test.ts the request names the checks

**C136** - About, setup, one block for each check, Cancel, Approve and run, in this order; with a wrong file, its error and Cancel (AC 136)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the window of the checks has the parts of its map in order

**C191** - 0 `continueRun` during the checks, and 1 after them, with the message (AC 191)
Proof: run checksflow | ✓ task-checks-flow.test.ts a message during the checks waits for their end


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

**C137** - Both blocks in this order; with none of the team there is no heading for them (AC 137)
Proof: run prompt | ✓ review-prompt.test.ts the criteria of the team come after the ones of the task

**C138** - Seven requests for changes give seven `continueRun` and none waits for the person (AC 138)
Proof: run review | ✓ task-review.test.ts with no limit it goes on after the fifth round

**C139** - A `done` with the same content gives 0 more reviews and `rounds` as before (AC 139)
Proof: run review | ✓ task-review.test.ts the same change is not reviewed twice

**C140** - A commit between the verdict and the merge: 0 merges, 1 more review; a second one: 0 more, and it waits for the person; with no worktrees: 1 review and `done` (AC 140)
Proof: run review | ✓ task-review.test.ts a branch that moved after the approval is reviewed again

**C141** - `runs.start` that throws three times: `blocked` or waiting for the person with the reason, 0 merges (AC 141)
Proof: run review | ✓ task-review.test.ts a reviewer that cannot start is a failed review

**C197** - With 60 KiB of change and 100,000 characters of report: 1 call of the model, with the whole change and the end of the report (AC 197)
Proof: run lead | ✓ orchestration-lead.test.ts a change of 60 KiB and a report of 100,000 characters reach the reviewer


### S11 - the person decides

**C69** - Table-driven over the states: the actions drawn are exactly the ones of the table (AC 69)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows each action only when it applies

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
Proof: run uiagents | ✓ conversation.component.spec.ts draws the events of the session and follows it

**C142** - The five parts with the branch gone; an old row draws `board-summary-none` (AC 142)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts a finished task shows what changed

**C143** - `rounds` 0 and 1 review; with no change `409` and the row equal to before (AC 143)
Proof: run decision | ✓ task-decision.test.ts review again starts the rounds again, and refuses with nothing to review

**C144** - Stop sends one `POST /tasks/:id/stop`; `board-card-reason` and the drawer have the number and the text (AC 144)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts stops an agent and says what waits

**C145** - Table: `main` is itself only; `release/*` takes `release/1.0` and not `release`; an empty list protects none (AC 145)
Proof: run decision | ✓ task-decision.test.ts a protected branch may be a pattern

**C146** - 120 rows: 50, 100, 120, each once and in order; `limit` 0 gives `400` (AC 146)
Proof: run decision | ✓ task-decision.test.ts the thread is read by page

**C147** - The button of the second verdict opens the window with the session id of the second review (AC 147)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts opens the conversation of a review

**C148** - The test ids of the drawer are in the order of the map, for a task that runs, one in review and one done (AC 148)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the drawer has the parts of its map in order

**C192** - Three states, two ways: six `409`, 0 merges (AC 192)
Proof: run decision | ✓ task-decision.test.ts a card at its checks, at its review or with a question is not approved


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
Proof: run uiboard | ✓ views.component.spec.ts counts what waits and goes from one to the next

**C149** - Two questions, one approval and one blocked: 4, and four clicks give the four, questions first (AC 149)
Proof: run uiboard | ✓ views.component.spec.ts counts all that waits for the person, questions first

**C150** - A click on B sends 0 requests and the main action says B; it then sends B once (AC 150)
Proof: run uidecisions | ✓ harness-decisions.component.spec.ts choosing marks, and the main action answers

**C193** - The lead calls `task_plan` and is woken: `waiting.messageId` is the same (AC 193)
Proof: run question | ✓ task-question.test.ts a lead with an open question plans again, and the question is still counted


### S13 - restart and stall

**C82** - A server closed with an agent at work and opened again: 1 run, 1 continue, 1 wake, the task ends (AC 82)
Proof: run worktrees | ✓ orchestration-worktrees.test.ts the server is closed while an agent works and opened again: the task ends, with one run and one wake

**C83** - A first `recover` continues 1 run and delivers 1 wake; a second one gives 0 calls of `continueRun` and `runTurn` (AC 83)
Proof: run recover | ✓ task-recover.test.ts a second recover does nothing

**C84** - Sessions with `orchestration` or `taskId` have 0 resumes; an ordinary one has 1 (AC 84)
Proof: run resume | ✓ session-auto-resume.service.test.ts leaves the conversations of a team alone and continues the others

**C85** - At 20 minutes with no event 1 cancel and 1 continue; an event at 19 arms it again (AC 85)
Proof: run stall | ✓ task-stall.test.ts stops a run with no activity and tries again

**C86** - The card that runs has the relative time and, with a reserve, its model (AC 86)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows the last activity and the reserve model

**C151** - After `recover`: 0 `continueRun`, `stoppedBy` and the rows as before; then the person writes and all is read in order (AC 151)
Proof: run recover | ✓ task-recover.test.ts a stopped task stays stopped

**C194** - 1 `continueRun` with the text, `rounds` 1, 0 more reviews (AC 194)
Proof: run recover | ✓ task-recover.test.ts a finding that was stored and not told reaches the agent, and its round counts once

**C195** - 60 minutes with one tool told open: 0 cancels, with 20 of the setting (AC 195)
Proof: run stall | ✓ task-stall.test.ts a run whose tools are told by its provider is not a stall

**C196** - 1 cancel and 1 text; the second time `blocked` with the minutes, and 0 more turns (AC 196)
Proof: run stall | ✓ task-stall.test.ts a lead with no activity goes on once, and then waits for the person


### S13B - notes, checks, model

**C152** - One row `note`; 0 `continueRun` and 0 turns of the lead; the second at 119 s answers `noted: false`, the one at 120 s is kept (AC 152)
Proof: run notes | ✓ task-notes.test.ts a note is kept and wakes nobody

**C153** - Two such lines before a tool keep the last one; a line of the report, with nothing but text after it, keeps none (AC 153)
Proof: run notes | ✓ task-notes.test.ts a line NOTE is a note where there is no tool

**C154** - The card has the text and the relative time; a new note reaches a page that follows `Board` with 0 calls of the mock (AC 154)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows the last note and its age

**C155** - 12 tasks at once, 3 checks: 0 readings of the store, 0 calls of a model, at most 1 notice of the board for each check; the interval changed from 5 to 1 fires at 1 (AC 155)
Proof: run notes | ✓ task-notes.test.ts a check of twelve tasks reads nothing from the store

**C156** - At 5 minutes `silent` and 0 cancels; with an open `tool/call` it is `tool`, with its name (AC 156)
Proof: run notes | ✓ task-notes.test.ts silent is said and stops nothing, a command is said as running

**C157** - A tool of 70 minutes with 20 of the setting: 0 cancels; one that never ends is stopped at 80 (AC 157)
Proof: run stall | ✓ task-stall.test.ts a long command is not a stall, and one that never ends is

**C158** - Off: 0 turns. On: 1 turn for two new notes of two tasks, 0 with none, 0 during its turn; after a restart the same notes are not told again (AC 158)
Proof: run leadcheck | ✓ task-lead-check.test.ts the lead is woken only by a new note

**C159** - After the last task ends: no timer left, 0 turns (AC 159)
Proof: run leadcheck | ✓ task-lead-check.test.ts ends with the last open task

**C160** - A reserve that took over: `runs` is the reserve and `agent` the one of the profile; read again from the log by a new service, with 1 query for each conversation and none after it (AC 160)
Proof: run notes | ✓ task-notes.test.ts the model in use is the one of the last request

**C161** - Order of the slots of the card and of the drawer, with the three (AC 161)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the note, the activity and the model are in their places

### S14 - budget

**C87** - With the cap reached the mock has 0 more calls and the task waits on `budget` (AC 87)
Proof: run budget | ✓ orchestration-budget.test.ts at the cap no other model call is made

**C88** - With the cap raised, Retry continues the same session id (AC 88)
Proof: run budget | ✓ orchestration-budget.test.ts raised and tried again, it goes on in the same conversation

**C90** - A row with `priceKnown: false` draws "Price not known"; the cap in tokens stops, table-driven in the unit test of the service (AC 90)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts says that the price is not known

**C162** - The test ids in order; the bar has the share of the cap, and is absent with no cap (AC 162)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the block of the cost has the parts of its map in order

**C89** - Each cost row of a run of a task has its `taskId`, `agentId`, `runId` and `projectId` (AC 89)
Proof: run run | ✓ task-run.test.ts a cost row has the task
Proof: run budget | ✓ orchestration-budget.test.ts a call of a continued run and one of a review have project, task, agent and run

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
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts exports a title with quotes

**C163** - The test ids in the order of the map, with and without a chosen node (AC 163)
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts the view has the parts of its map in order

### S15B - order, estimate and another task above

**C177** - Two layers with mixed priorities: the order inside each is by priority, the layers are the same (AC 177)
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts orders by priority

**C178** - The amounts equal the ones done by hand; with nothing to compare with, or two currencies, `known` is false (AC 178)
Proof: run prompt | ✓ cost.test.ts about what is left, from the finished tasks of the same agents

**C179** - `parentId` and the requester changed; the end of the task wakes the new one and not the old one (AC 179)
Proof: run move | ✓ task-move.test.ts a task that did not begin goes under another, and its result wakes that one

**C180** - Table of the ten refusals, each with its reason; one that begins between the reading and the write gets `409` (AC 180)
Proof: run move | ✓ move-task.test.ts each refusal has its reason

**C181** - One request by the drag and one by the keys; 0 by a click (AC 181)
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts the menu moves it with the keyboard

**C182** - The test ids in the order of the map, with and without a chosen node (AC 182)
Proof: run uiprojects | ✓ graph-canvas.component.spec.ts the new parts are in the places of the map


### S16 - team, usage, history

**C96** - An agent goes from Resting to Working when its task runs, with the title of the task (AC 96)
Proof: run uiagents | ✓ graph.component.spec.ts shows who works and on what, and follows a change

**C97** - The sum by task is equal to the sum by agent and to the total; each row is counted once (AC 97)
Proof: run usage | ✓ usage.test.ts each row once, by task and by agent

**C98** - An archived orchestration is in the list and its row navigates to its address (AC 98)
Proof: run uiboard | ✓ views.component.spec.ts lists the archived ones and opens one

**C164** - Two models: shares and cost for a million equal to the ones done by hand; a model with no price has no cost (AC 164)
Proof: run uiusage | ✓ attribution.spec.ts the share of the cache and the cost for a million of each model

**C165** - `GET /orchestrations` with 25 rows: pages of 10, 10 and 5, total 25, none twice; `limit` 0 gives `400` (AC 165)
Proof: run lead | ✓ orchestration-lead.test.ts the past orchestrations come by page

**C166** - The test ids of each view in the order of its map (AC 166)
Proof: run uiboard | ✓ views.component.spec.ts the history has the parts of its map in order

### S16B - copy, folder, instructions, notice

**C169** - The copy equals the first field by field, but for ids, name, revision and times; two copies have `(copy)` and `(copy 2)`; an unknown team `404`, and one with an agent that is gone `422` (AC 169)
Proof: run teams | ✓ hierarchy.test.ts a copy has every field and place, and the original does not change

**C170** - Table of the three choices in the three places: which of folder and branch is left (AC 170)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts the folder and the branch follow the choice of the task, then of the main task, then of the setting

**C171** - `DELETE /tasks/:id/folder` clears `folderKept`; with a file not committed `409`, and the folder is there (AC 171)
Proof: run deliveryflow | ✓ task-delivery-flow.test.ts a kept folder is removed when the person asks, and stays when it would lose something

**C172** - The system text of the first request has the three in order; the file changed is in the next turn; with none, the start is refused and the turn that goes on has the text of the form (AC 172)
Proof: run folder | ✓ agent-instructions-folder.test.ts a start with no file is refused, and a turn that goes on uses the text of the form

**C173** - Four ways out give no text; the `PATCH` of a limited device gives `403` (AC 173)
Proof: run folder | ✓ instructions-folder.test.ts never reads out of the folder

**C174** - One `Notification` for one new task; 0 with the page in front; 0 for what waited before; the click navigates to the card (AC 174)
Proof: run uiboard | ✓ waiting-notices.service.spec.ts tells once of a new task that waits, only with the page not in front

**C175** - Off, and on with no permission: 0 `observe` and 0 readings of the board (AC 175)
Proof: run uiboard | ✓ waiting-notices.service.spec.ts off, or with no permission, it reads and observes nothing

**C176** - The test ids of the drawer in the order of the map, with the choice and with a kept folder (AC 176)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the new parts are in the places of the map

### S17 - workflows page

**C99** - The canvas draws 9 kinds of block, and a new `workflowId` in the address loads that one (AC 99)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts a new address loads its workflow

**C100** - `done` gives `in_review` with the output in the thread; `error` gives `blocked` with the reason (AC 100)
Proof: run workflow | ✓ task-workflow.test.ts done goes to review with its output

**C167** - The regions in this order, each with its component, at the wide size and at 390 px (AC 167)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts the page has the regions of its map in order

### S18 - the calls that wait

**C101** - The tool answers before the agent ends, and two calls give 1 wake with 2 answers (AC 101)
Proof: run consult | ✓ task-consult.test.ts two calls make one wake with both answers

### S18B - the children at the same time, and the agent of a block

**C102** - The second child starts before the first ends, and the parent has 1 model call after both (AC 102)
Proof: run agentic | ✓ agentic-run.test.ts two children work at the same time

**C103** - The run of a block calls a tool of its agent, and the output of the block is its answer (AC 103)
Proof: run engine | ✓ workflow agent block the agent of a block uses its tools and the block has its answer

**C198** - An input of 50,000 characters is whole in the request (AC 198)
Proof: run engine | ✓ workflow-agent-block.test.ts a block with an input of 50,000 characters runs


### S19 - Claude Code in a team

**C104** - In both modes the fake program lists the `task_` tools, and the requests to the person are 0 (AC 104)
Proof: run cli | ✓ cli-team-tools.test.ts the program sees the task tools in both modes

**C105** - A conversation with no team gives the program 0 of them; a kept process uses the ones of the present turn (AC 105)
Proof: run cli | ✓ cli-team-tools.test.ts an ordinary conversation has none

**C106** - In a review on this provider `Write` and `touch` have `ran: false`, `git diff HEAD` has `ran: true`, and nobody was asked (AC 106)
Proof: run cli | ✓ cli-team-tools.test.ts a reviewer on this provider changes no file

**C168** - `mcp__harness_team__skill` is listed with a phase that names one, and is not without it nor in an ordinary conversation (AC 168)
Proof: run cli | ✓ cli-team-tools.test.ts the skills of a phase reach the program

### S20 - one list and the end

**C107** - A list of a conversation gives 0 cards and 0 nodes; the tests of the list that exist pass unchanged (AC 107)
Proof: run list | ✓ team-tasks-as-tasks.test.ts a list of a conversation is on no board and in no graph

**C108** - The whole suite has no failure that the base of slice 1 does not have, and no line of the documentation says that the screens have no route (AC 108)
Proof: run suite | no failed file that is in the list of part 3 of prompt 20

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| statuses of a task (6 members) | todo C17 · in_progress C7 · in_review C18 · blocked C19 · done C70 · cancelled C26 | - |
| status line (4 members) | done C18 · blocked C19 · question C76 · missing C20 | - |
| verdict (3 members) | approve C67 · changes C66 · missing C66 | - |
| for whom a card waits (8 members) | person C18 · agent C78 · reviewer C64 · task C21 · checks C59 · folder C62 · budget C87 · external C19 | - |
| who stopped an agent (3 members) | person C125 · lead C128 · nobody C22 | - |
| what waits for a stopped agent (6 members) | message of the lead C125 · finding C125 · failed check C125 · wake C125 · answer C126 · message of the person C126 | - |
| state of a task that runs (3 members) | active C86 · tool C156 · silent C156 | - |
| phases of a team (7 members) | interview C120 · plan C120 · research C120 · execute C120 · verify C120 · repair C120 · review C120 | - |
| positions of an agent (4 members) | lead C120 · middle C120 · worker C120 · reviewer C120 | - |
| review rounds (4 members) | default C110 · none C110 · a number C66 · no limit C138 | - |
| places of a note (3 members) | tool C152 · line C153 · check of the lead C158 | - |
| screens with a map (10 members) | team form C114 · board bar C115 · card C117 · page C130 · checks window C136 · drawer C148 · question C150 · graph C163 · views C166 · workflows C167 | - |
| kinds of task on the board (4 members) | work C57 · code C51 · consult C101 · list C107 | - |
| who wakes or continues an agent (8 members) | end of the work under it C35 · its check, with a new note C158 · the person after a stop C126 · trouble under it C36 · changes C71 · answer C77 · restart C82 · checks that fail C60 | - |
| doors of start (4 members) | person C7 · lead C33 · a need that ends C21 · restart C82 | - |
| door 1, what is stored of a task (3 members) | older row C13 · one holder C9 · one row for an id C14 | - |
| door 2, `TaskFlowService` (8 members) | stop C125 · review C143 · note C152 · modelOf C160 · start C17 · cancel C26 · approve C70 · answer C77 | - |
| door 3, a run of a task (3 members) | limits C23 · conversation C24 · continue C82 | - |
| door 4, `TaskDelivery` (8 members) | summary C132 · head C140 · present C134 · open C51 · merge C53 · conflict C54 · dirty C55 · close C56 | - |
| door 5, checks (3 members) | file C61 · setup C62 · evidence C63 | - |
| door 6, rules of a team (6 members) | phases C109 · criteria and no limit C110 · check of the lead C112 · team C27 · place C28 · older row C31 | - |
| door 7, the mark (2 members) | lead C32 · task C24 | - |
| door 8, last line (2 members) | agent C20 · reviewer C66 | - |
| door 9, tools (5 members) | stop C128 · note C152 · offered C34 · plan C33 · ask C76 | - |
| door 10, addresses (4 members) | page C42 · entry C2 · workflows C99 · slot C91 | - |
| door 12, a note (2 members) | tool C152 · line C153 | - |
| door 11, on by default (3 members) | board C8 · projects C91 · workflows C99 | - |
| `GET /board` statuses (2 members) | 200 C3 · 401 C32 | - |
| `GET /graph` statuses (2 members) | 200 C93 · 401 C32 | - |
| `GET /tasks/:id/thread` statuses (4 members) | 200 C146 · 400 C146 · 401 C32 · 404 C32 | - |
| `POST /tasks/:id/stop` statuses (4 members) | 201 C125 · 401 C32 · 404 C32 · 409 C129 | - |
| `POST /tasks/:id/review` statuses (4 members) | 201 C143 · 401 C32 · 404 C32 · 409 C143 | - |
| `GET /tasks/:id/checks` and `POST /tasks/:id/checks/approve` statuses (5 members) | 200 C61 · 201 C61 · 401 C61 · 404 C61 · 409 C61 | - |
| `DELETE /tasks/:id/folder` statuses (4 members) | 200 C171 · 401 C32 · 404 C32 · 409 C171 | - |
| `POST /hierarchies/:id/copy` statuses (4 members) | 201 C169 · 401 C32 · 404 C169 · 422 C169 | - |
| `GET /tasks/:id/parents` statuses (3 members) | 200 C181 · 401 C32 · 404 C32 | - |
| `POST /tasks/:id/parent` statuses (5 members) | 201 C179 · 400 C32 · 401 C32 · 404 C32 · 409 C180 | - |
| holders of a task that hold a message (3 members) | setup C191 · checks C191 · review C191 | - |
| after a merge (3 members) | remove C170 · keep the branch C170 · keep both C170 | - |
| `GET /orchestrations` statuses (3 members) | 200 C165 · 400 C165 · 401 C32 | - |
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
| `POST /orchestrations` statuses (5 members) | 201 C32 · 400 C32 · 401 C32 · 404 C32 · 409 C124 | - |
| `GET /workspaces/:id/checks` and `PUT /workspaces/:id/checks` statuses (4 members) | 200 C61 · 400 C61 · 401 C61 · 404 C61 | - |
| `POST /workspaces/:id/checks/approve-file` statuses (4 members) | 201 C61 · 401 C61 · 404 C61 · 409 C61 | - |

The statuses `401`, `403` for a limited device, `400` and `404` of every route of tasks and of `POST /orchestrations` are one table-driven test over the routes, "every route of the orchestration asks who calls", in `tests/integration/server/orchestration-lead.test.ts`: slice 5 writes it, and each later slice adds the rows of its routes. The ones of the checks are in `tests/integration/server/workspace-checks.test.ts`.

## Swept

- validation: C109, C112, C6, C12, C16, C29, C33
- failure modes: C131, C134, C141, C22, C54, C60, C66
- idempotency: C124, C158, C9, C14, C37, C77, C83
- authorization: C173, C175, C113, C121, C122, C24, C32, C61, C68, C73
- concurrency: C125, C140, C9, C10, C11, C21, C102
- data lifecycle: C123, C132, C146, C165, C13, C31, C56, C107
- dependency failure: C122, C134, C58, C61, C72, C104
- state transitions: C125, C128, C129, C151, C12, C18, C26, C70
- observability: C154, C156, C160, C5, C63, C86, C89

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: one round of his after slice 20
