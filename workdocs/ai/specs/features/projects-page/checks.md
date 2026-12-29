# Projects page checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/projects/src plugins/workspaces/src plugins/core/src plugins/audit/src --no-error-on-unmatched-pattern`
Run folders: `npx vitest run tests/integration/core/scoping/project-folders.test.ts --reporter=verbose`
Run cost: `npx vitest run tests/integration/core/cost/cost-project.test.ts --reporter=verbose`
Run pause: `npx vitest run tests/integration/core/project/project-pause.test.ts --reporter=verbose`
Run actions: `npx vitest run tests/integration/server/project-actions.test.ts --reporter=verbose`
Run overview: `npx vitest run tests/integration/server/projects-overview.test.ts --reporter=verbose`
Run http: `npx vitest run tests/integration/server/projects-http.test.ts --reporter=verbose`
Run keys: `npx vitest run tests/integration/server/project-credentials.test.ts --reporter=verbose`
Run ui: `npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts'`
Run spaces: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run app: `npm run test:frontend -- 'src/app/guards/projects.guard.spec.ts'`
Plan: `workdocs/ai/specs/features/projects-page/plan.md`

Checks 1 to 46 have the number of their criterion; 47 to 49 prove the statuses of the routes, and 50 the question before a resume. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests named in a prompt hold too. The runs that boot the server read the builds on disk: build first what the slice changed. One test run of this repository at a time. No check opens a browser: the look is the one round of the owner after the last slice.

50 checks in 7 slices · 5 one-way doors · 0 open, of which 0 block

## Checks

### S1 - folders and calls

**C1** - `POST /projects/:id/workspaces` answers `201` and `workspaceIds` with 2 ids, the main one first (AC 1)
Proof: run folders | ✓ project-folders.test.ts a second folder is kept and the main one comes first

**C2** - The folder of another project gives `409` with its name and 0 rows changed; with `move` the other project has it no more (AC 2)
Proof: run folders | ✓ project-folders.test.ts a folder of another project is refused with 409 and nothing changes
Proof: run folders | ✓ project-folders.test.ts with move it leaves the other project

**C3** - Two additions in `Promise.all` leave 2 folders (AC 3)
Proof: run folders | ✓ project-folders.test.ts two folders at the same time are both kept

**C4** - Without the main folder, `workspaceId` is the next one (AC 4)
Proof: run folders | ✓ project-folders.test.ts the next folder takes the place of the main one

**C5** - A row with only `workspaceId` answers `workspaceIds` of length 1, and the stored row is byte-equal after (AC 5)
Proof: run folders | ✓ project-folders.test.ts an older row reads its one folder and is not written

**C6** - A task with the second folder is stored; with a folder of another project it is `422` (AC 6)
Proof: run folders | ✓ project-folders.test.ts a task takes any folder of its project and refuses one of another with 422

**C7** - The stored call has the `projectId` of its folder; a linked worktree has the one of its main checkout; a folder of 2 projects has none (AC 7)
Proof: run cost | ✓ cost-project.test.ts a call of a conversation has the project of its folder

**C8** - A failure of the projects stores the call with no `projectId`, and the turn ends as completed (AC 8)
Proof: run cost | ✓ cost-project.test.ts a failure of the projects keeps the call with no project

### S2 - pause, archive, who did it

**C9** - The message is refused with `409`, the model is called 0 times and 0 events are stored (AC 9)
Proof: run pause | ✓ project-pause.test.ts a person's message in a paused project is refused and no model is called

**C10** - The turn of a schedule calls the model 0 times and its message is in the log once (AC 10)
Proof: run pause | ✓ project-pause.test.ts a schedule keeps its message and calls no model
Proof: run pause | ✓ project-pause.test.ts a turn of a goal calls no model and what was written stays

**C11** - A `todo` task stays `todo`, a start by a person is `409`, a task at work reaches `in_review` (AC 11)
Proof: run pause | ✓ project-pause.test.ts a task in todo does not start and a person is told why
Proof: run pause | ✓ project-pause.test.ts a task at work goes on to its review

**C12** - `POST /agents/runs` and the run of a workflow give `409` and store 0 rows (AC 12)
Proof: run pause | ✓ project-pause.test.ts a team run and a workflow are refused with 409
Proof: run pause | ✓ project-pause.test.ts a workflow at work goes on to its end after the pause

**C13** - With `stop`, 2 tasks at work are `todo`, 1 running conversation is stopped, and 2 runs of workflows, one of a card and one started by hand, are `cancelled` (AC 13)
Proof: run actions | ✓ project-actions.test.ts pause and stop puts the tasks back and resume starts them in the same conversation
Proof: run actions | ✓ project-actions.test.ts stop ends the workflow of a card and one started by hand, and resume starts the card again

**C14** - After resume the 2 tasks are `in_progress` with the same `sessionId`; one cancelled meanwhile stays cancelled (AC 14)
Proof: run actions | ✓ project-actions.test.ts pause and stop puts the tasks back and resume starts them in the same conversation
Proof: run actions | ✓ project-actions.test.ts a task cancelled meanwhile is left

**C15** - The second pause with `stop` stops what was left; a resume cut by a restart ends with `stoppedTaskIds` empty (AC 15)
Proof: run actions | ✓ project-actions.test.ts a resume cut by a restart is finished at the start
Proof: run actions | ✓ project-actions.test.ts a pause asked twice stops the rest

**C16** - An archived project starts 0 tasks and 0 turns; restored, the task whose need ended meanwhile is `in_progress` with 0 orders of a person (AC 16)
Proof: run pause | ✓ project-pause.test.ts archived starts nothing
Proof: run actions | ✓ project-actions.test.ts a task whose need ended while the project was archived starts at the restore, with no order of a person

**C17** - After a restart `GET /changes?subject=project` answers `by`, `at`, `action`, `before` and `after`, 10 for a page (AC 17)
Proof: run actions | ✓ project-actions.test.ts who, when and what is kept after a restart, by page

**C18** - A page that follows `Project` with item `all` gets one notice for one tick with a change (AC 18)
Proof: run actions | ✓ project-actions.test.ts a page that follows Project is told

### S3 - the numbers

**C19** - The line of a project has the 9 numbers of the rows written by the test (AC 19)
Proof: run overview | ✓ projects-overview.test.ts adds up tasks, folders, agents, calls and budget of each project

**C20** - USD and EUR are 2 amounts, a call of last month is not counted, `priceUnknown` is `true` with one such call (AC 20)
Proof: run overview | ✓ projects-overview.test.ts two currencies stay apart and an unknown price is said

**C21** - Each of the 5 reasons gives `attention`; paused and archived win over them (AC 21)
Proof: run overview | ✓ projects-overview.test.ts says paused, archived and each reason of attention
Proof: run overview | ✓ projects-overview.test.ts the failing checks are the last runs of the folders, each folder read once

**C22** - Page 2 of 50 of 250 has 50 rows, total 250, and the 5 pages have 250 different ids (AC 22)
Proof: run overview | ✓ projects-overview.test.ts 250 open tasks come by page, none repeated

**C23** - `GET /projects/:id/overview` has at most 8 tasks and 8 conversations; an unknown id is `404` (AC 23)
Proof: run overview | ✓ projects-overview.test.ts an unknown project is 404 and an unknown view 400

**C24** - A folder that is not registered is `missing: true` and `folders` does not count it (AC 24)
Proof: run overview | ✓ projects-overview.test.ts one project answers its folders, tasks and conversations, and says which folder is gone

**C25** - A limited device gets `200` for the 3 readings and `403` for 6 changes (AC 25)
Proof: run overview | ✓ projects-overview.test.ts a limited device reads the three and changes nothing

### S4 - the page

**C26** - With the plugin off the guard answers `/home` (AC 26)
Proof: run app | ✓ projects.guard.spec.ts leads to Home while the plugin is off
Proof: run ui | ✓ harness-projects-page.component.spec.ts draws the regions of the base in order

**C27** - A text that matches 1 of 3 leaves 1 card, 1 row of the list and 1 of the table; none shows the text of no result (AC 27)
Proof: run ui | ✓ harness-projects-page.component.spec.ts the search filters list, cards and table

**C28** - The address has `project=<id>` and the inspector its name (AC 28)
Proof: run ui | ✓ harness-projects-page.component.spec.ts choosing keeps the project in the address and fills the inspector

**C29** - One `POST /projects` with name, key and 2 folders; a `409` of the key shows beside it and the fields keep their text (AC 29)
Proof: run ui | ✓ harness-projects-page.component.spec.ts a key in use shows beside the field and keeps what was typed

**C30** - The switch opens the window with the count; each button sends `stop` false or true, once (AC 30)
Proof: run ui | ✓ harness-projects-page.component.spec.ts the switch asks, and pauses with or without stopping

**C31** - A change of the period and of the agent sends `days=7` and `agentId`; the card and the inspector keep the spend of the month (AC 31)
Proof: run ui | ✓ harness-projects-page.component.spec.ts the period and the agent read the table again
Proof: run ui | ✓ harness-projects-page.component.spec.ts the card and the inspector keep the spend of the month while the table is filtered

**C32** - Each of the 4 states draws its component of the kit; Retry reads again once (AC 32)
Proof: run ui | ✓ harness-projects-page.component.spec.ts loading, failure with Retry, no project and no result

### S5 - the views and one project

**C33** - 50 rows, then 100, no id twice; a failed page keeps the 50 and says why (AC 33)
Proof: run ui | ✓ harness-projects-page.component.spec.ts lists 50, then 50 more, none repeated, and keeps the rows when the next page fails
Proof: run overview | ✓ projects-overview.test.ts a task in review by the program or by a reviewer is not in attention, and the number is the total of the list

**C34** - The address is `/orchestration/<folder>?task=<id>`; with no folder there is no button and the text says why (AC 34)
Proof: run ui | ✓ harness-projects-page.component.spec.ts a task opens its card in the page of orchestration, and one with no folder says why not

**C35** - With the usage plugin off the row is absent; on, it leads to `/usage` (AC 35)
Proof: run ui | ✓ harness-projects-page.component.spec.ts without the usage plugin its row is not there

**C36** - `/projects/<id>` draws tiles, folders, tasks, conversations and integrations in this order (AC 36)
Proof: run ui | ✓ harness-projects-page.component.spec.ts one project shows tiles, folders, tasks and conversations in order

**C37** - From `/projects/a?view=tasks` the field leads to `/projects/b?view=tasks` (AC 37)
Proof: run ui | ✓ harness-projects-page.component.spec.ts changing the project keeps the view

**C38** - A `404` draws the text and one button to `/projects` (AC 38)
Proof: run ui | ✓ harness-projects-page.component.spec.ts an unknown project says so and leads back

### S6 - the settings

**C39** - One `PATCH` with only the changed fields; refused, the fields keep their text (AC 39)
Proof: run ui | ✓ harness-project-settings.component.spec.ts saves only what changed and keeps what was typed when refused

**C40** - A move sends `move: true` only after the question (AC 40)
Proof: run ui | ✓ harness-project-settings.component.spec.ts adds, takes out and moves a folder, asking before a move

**C41** - A new conversation has the model and the mode of the project; one with a message keeps its own (AC 41)
Proof: run spaces | ✓ conversation.service.spec.ts a new conversation starts with the model and mode of the project, and one with a message keeps its own
Proof: run spaces | ✓ model-choice.spec.ts a model of the project that is not offered gives the one of the folder

**C42** - The provider receives the key of the project, then of the folder, then the general one (AC 42)
Proof: run keys | ✓ project-credentials.test.ts a conversation of a folder uses the key of its project, else of its folder, else the general one

**C43** - The 8 cards are in order, and the budget button leads to `/usage?view=budgets&project=<id>` (AC 43)
Proof: run ui | ✓ harness-project-settings.component.spec.ts leads to the budget, and says why not while the usage plugin is off
Proof: run ui | ✓ harness-project-settings.component.spec.ts the changes come by page

### S7 - many at once, and the end

**C44** - Of 3 projects 1 fails: 2 are paused and the alert has the name of the third (AC 44)
Proof: run ui | ✓ harness-projects-page.component.spec.ts pauses the chosen ones and names the one that failed

**C45** - 2 currencies give 2 lines, and a name that begins with `=` has an apostrophe before it (AC 45)
Proof: run ui | ✓ export.spec.ts a name that begins with =, +, - or @ is not run

**C46** - Unit, integration and frontend suites end with exit code 0, and `PARITY.md` names the page (AC 46)
Proof: `npm run test:unit && npm run test:integration && npm run test:frontend && grep -q "projects/overview" PARITY.md`

**C47** - The two new routes of the folders answer 201, 200, 400, 401, 404 and 409 (AC 2)
Proof: run http | ✓ projects-http.test.ts the routes of the folders answer 201, 200, 400, 404, 409 and 401

**C48** - Pause, resume, archive, restore and changes answer 401 with no credential, 404 for an unknown project, 409 for a resume of an archived one and 400 for an unknown subject (AC 14)
Proof: run actions | ✓ project-actions.test.ts the routes of the actions and of the changes answer 200, 201, 400, 401, 404 and 409

**C49** - The three readings are 401 with a credential configured and none sent (AC 25)
Proof: run overview | ✓ projects-overview.test.ts with a credential configured and none sent the readings are 401

**C50** - A resume whose stored task has an agent with a wide mode answers 401 with no PIN: the project keeps `pausedAt` and 0 tasks start (AC 14)
Proof: run actions | ✓ project-actions.test.ts a resume with a wide agent and no PIN is 401 and leaves the project paused

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `POST /projects/:id/workspaces` statuses (5) | 201 C1 · 400 C47 · 401 C47 · 404 C47 · 409 C2 | - |
| `DELETE /projects/:id/workspaces/:workspaceId` statuses (3) | 200 C47 · 401 C47 · 404 C47 | - |
| `POST /projects/:id/pause` statuses (3) | 201 C13 · 401 C48 · 404 C48 | - |
| `POST /projects/:id/resume` statuses (4) | 201 C14 · 401 C50 · 404 C48 · 409 C48 | - |
| `POST /projects/:id/archive` statuses (3) | 201 C16 · 401 C48 · 404 C48 | - |
| `POST /projects/:id/restore` statuses (3) | 201 C16 · 401 C48 · 404 C48 | - |
| `GET /projects/overview` statuses (3) | 200 C19 · 400 C23 · 401 C49 | - |
| `GET /projects/tasks` statuses (3) | 200 C22 · 400 C23 · 401 C49 | - |
| `GET /projects/:id/overview` statuses (3) | 200 C24 · 401 C49 · 404 C23 | - |
| `GET /changes` statuses (3) | 200 C17 · 400 C48 · 401 C48 | - |
| who starts a turn or a run (7) | message of a person C9 · schedule C10 · goal C10 · task by the program C11 · task by a person C11 · team run C12 · workflow C12 | - |
| reasons of attention (5) | blocked C21 · waiting C21 · checks C21 · budget C21 · no-folder C21 | - |
| states of a project (3) | active C14 · paused C11 · archived C16 | - |
| folder of a call (4) | its project C7 · linked worktree C7 · two projects C7 · failure C8 | - |
| views (5) | portfolio C26 · tasks C33 · attention C33 · one project C36 · settings C43 | - |
| states of the page (6) | loading C32 · failure C32 · no project C32 · no result C32 · plugin off C26 · limited device C25 | - |
| one-way doors (5) | folders C5 · pause and defaults C13 · changes C17 · services C19 · addresses C37 | - |

## Swept

- validation: C2, C23, C29
- failure modes: C8, C15, C33, C39
- idempotency: C15, C30
- authorization: C25, C50
- concurrency: C3
- data lifecycle: C5, C16, C17
- dependency failure: C8, C24
- state transitions: C11, C14, C16
- observability: C17, C18

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
