# Usage and budgets checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/usage/src plugins/workspaces/src plugins/board/src plugins/projects/src plugins/core/src --no-error-on-unmatched-pattern`
Run month: `npx vitest run tests/integration/core/cost/spend-month.test.ts --reporter=verbose`
Run unit: `npx vitest run tests/unit/server/budget-service.test.ts --reporter=verbose`
Run team: `npx vitest run tests/integration/server/orchestration-budget.test.ts --reporter=verbose`
Run limits: `npx vitest run tests/integration/server/budget-limits.test.ts --reporter=verbose`
Run watch: `npx vitest run tests/integration/server/budget-watch.test.ts --reporter=verbose`
Run reports: `npx vitest run tests/integration/server/cost-reports.test.ts --reporter=verbose`
Run flow: `npx vitest run tests/integration/core/task/task-flow.test.ts --reporter=verbose`
Run estimate: `npx vitest run tests/integration/server/cost-estimate.test.ts --reporter=verbose`
Run ui: `npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts'`
Run spaces: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run board: `npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/usage-budgets/plan.md`

Checks 1 to 34 have the number of their criterion; 35 to 37 prove the statuses of the routes. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests named in a prompt hold too. The runs that boot the server read the builds on disk: build first what the slice changed. One test run of this repository at a time. No check opens a browser: the look is the one round of the owner after the last slice.

37 checks in 8 slices · 4 one-way doors · 0 open, of which 0 block

## Checks

### S1 - the month, the day, the currency

**C1** - After a restart the state is the sum of the stored calls of the month: one at 23:59 of the last day before is out, one at 00:00 is in (AC 1)
Proof: run month | ✓ spend-month.test.ts the sum is of the present month after a restart
Proof: run month | ✓ spend-month.test.ts a call of the last day of the month before is out and one of the first minute is in

**C2** - With the limit reached last month, the call of this month is made: 1 more call of the model (AC 2)
Proof: run team | ✓ orchestration-budget.test.ts a limit reached last month lets the call of this month go on

**C3** - With `daily` 1 and 1 spent today the stop has `period: "day"` (AC 3)
Proof: run unit | ✓ budget-service.test.ts a daily limit stops and says today

**C4** - A limit in USD with 5 USD and 5 EUR spent answers 5, and `uncounted` has 5 EUR (AC 4)
Proof: run unit | ✓ budget-service.test.ts counts only the currency of the limit and names the others

**C5** - `limit: null` stores 0, the state is `unset`, and `check` answers nothing (AC 5)
Proof: run unit | ✓ budget-service.test.ts null takes the limit away and nothing is stopped

**C6** - 2 calls with no price give `callsWithoutPrice: 2` (AC 6)
Proof: run unit | ✓ budget-service.test.ts says how many calls have no known price

**C7** - 2 calls in `Promise.all` are both in the sum, and the same event twice is in once (AC 7)
Proof: run month | ✓ spend-month.test.ts two calls at the same time are both in, and a repeated event once

### S2 - agent, run, task, ask, cheaper

**C8** - The model is called 0 times for the agent at its limit in 2 projects, and 1 time for another (AC 8)
Proof: run limits | ✓ budget-limits.test.ts an agent at its limit makes no call in any project, and another goes on

**C9** - The run stops, and the next message makes 1 call (AC 9)
Proof: run limits | ✓ budget-limits.test.ts a run at its limit stops, and the next message goes on

**C10** - A task with no limit stops at `perTask` of its project, before the one of the installation (AC 10)
Proof: run limits | ✓ budget-limits.test.ts a task with no limit takes the one for each task
Proof: run unit | ✓ budget-service.test.ts the project comes before the installation for run, task, ask and cheaper

**C11** - The question is open; allowed, the turn goes on to its end and the next one asks again; denied, 0 calls (AC 11)
Proof: run limits | ✓ budget-limits.test.ts asks, and allowed goes on until the end of the turn
Proof: run limits | ✓ budget-limits.test.ts denied, it stops as a limit that stops
Proof: run limits | ✓ budget-limits.test.ts a stop of the person ends the question and the turn
Proof: run limits | ✓ budget-limits.test.ts a limited device cannot allow it

**C12** - At the alert the answer has the model of the first reserve that costs less, and the log one `ai/routing-fallback` with reason `budget` for the turn (AC 12)
Proof: run limits | ✓ budget-limits.test.ts from the alert on, the first reserve answers and the conversation says it
Proof: run limits | ✓ budget-limits.test.ts an agent with no reserve goes on with its model
Proof: run limits | ✓ budget-limits.test.ts a reserve at the limit of its provider is not used
Proof: run limits | ✓ budget-limits.test.ts a dearer reserve is not used

**C13** - With 2 conversations at the same time, what passes the limit is at most 2 calls, and the third is not made; a model block of a workflow at the limit makes 0 calls and fails with the text (AC 13)
Proof: run limits | ✓ budget-limits.test.ts at most the calls under way pass the limit
Proof: run limits | ✓ budget-limits.test.ts a model block of a workflow makes no call at the limit

### S3 - tell and remember

**C14** - 10 calls over the alert give 1 notice; a restart gives 0; another month gives 1 (AC 14)
Proof: run watch | ✓ budget-watch.test.ts tells once at the alert and once at the limit
Proof: run watch | ✓ budget-watch.test.ts a restart does not tell again
Proof: run watch | ✓ budget-watch.test.ts a new month and a changed limit tell again

**C15** - `GET /changes?subject=budget` answers `by`, `before` and `after` with only the fields that changed (AC 15)
Proof: run watch | ✓ budget-watch.test.ts who, before and after are kept

**C16** - A raised limit, and midnight, start the task that waited in `todo` (AC 16)
Proof: run watch | ✓ budget-watch.test.ts a raised limit starts the tasks that waited in todo
Proof: run watch | ✓ budget-watch.test.ts midnight starts the tasks that waited

**C17** - `GET /ai/budgets` has the installation, 2 projects, and the alerts with `hard-stop` first (AC 17)
Proof: run watch | ✓ budget-watch.test.ts all limits are read, the ones at alert first

### S4 - the page and the limits

**C18** - The tabs are in the order of the plan and the address has `view=<tab>`; in the settings the address does not change (AC 18)
Proof: run ui | ✓ screens.component.spec.ts the tabs are in order and the address keeps the open one
Proof: run ui | ✓ screens.component.spec.ts in the settings the address is not touched

**C19** - The 4 parts that had no data draw the numbers of the answer, and a project shows its name (AC 19)
Proof: run ui | ✓ screens.component.spec.ts the budget, its line, its rules and the limits of the providers have real numbers
Proof: run ui | ✓ screens.component.spec.ts projects, tasks and agents have their names, and one that is gone its id

**C20** - A period of 7 days reads again with `from` 6 days before, and the tile of the month does not change (AC 20)
Proof: run ui | ✓ screens.component.spec.ts the period and the provider read again, and month and day stay

**C21** - One `PUT /ai/budget` with the scope of the project and only the fields that changed, `null` for one that was emptied; refused, the fields keep their text (AC 21)
Proof: run ui | ✓ screens.component.spec.ts changes the limits of a project and sends null for an empty field
Proof: run ui | ✓ screens.component.spec.ts sends only the fields that changed
Proof: run ui | ✓ screens.component.spec.ts a refusal keeps what was typed

**C22** - One alert over the tabs, whose button opens Budgets (AC 22)
Proof: run ui | ✓ screens.component.spec.ts the worst alert is over the tabs and leads to the budgets

**C23** - With 0 calls Budgets has "Change" and it saves (AC 23)
Proof: run ui | ✓ screens.component.spec.ts with no call the budgets still work

### S5 - conversations and agents

**C24** - Of 300 conversations 3 pages of 100 have 300 different ids, in the order of the cost; a deleted one has `deleted: true` (AC 24)
Proof: run reports | ✓ cost-reports.test.ts 300 conversations come by page, the most expensive first, none repeated
Proof: run reports | ✓ cost-reports.test.ts a deleted conversation keeps its line

**C25** - An agent with 2 tasks, 1 finished, 6 USD spent and 2 of them in a second try: cost of each 6, tries again 1, their cost 2 (AC 25)
Proof: run reports | ✓ cost-reports.test.ts an agent has finished tasks, the cost of each and what trying again cost

**C26** - The calls of the second try have `attempt: 2`, the ones of the first have none (AC 26)
Proof: run flow | ✓ task-flow.test.ts a try after a failure stores its calls with the number of the try

**C27** - The tile has the amount of `cacheSaved` (AC 27)
Proof: run ui | ✓ screens.component.spec.ts the cache tile says money

### S6 - the statement

**C28** - 2 projects, one with 2 currencies, give 3 lines and 2 totals (AC 28)
Proof: run reports | ✓ cost-reports.test.ts the statement has one line for each project and currency, and its total is the sum of the calls

**C29** - The total of each currency is the sum of the rows the test wrote (AC 29)
Proof: run reports | ✓ cost-reports.test.ts the statement has one line for each project and currency, and its total is the sum of the calls

**C30** - The 16 first columns of the CSV are the ones of today; `=1` in a name has an apostrophe before it (AC 30)
Proof: run ui | ✓ export.spec.ts the new columns are the last ones
Proof: run ui | ✓ export.spec.ts the statement as a file, with no cell that runs

### S7 - what the next call may cost

**C31** - The line has the amount after the end of a turn, is read again when the model changes, and is absent when not known (AC 31)
Proof: run spaces | ✓ chat.component.spec.ts says about how much the next message costs, reads again when a turn ends or the model changes, and says nothing when it is not known

**C32** - 2 open tasks with no call, of an agent whose finished ones cost 1 and 3, give 4, the same as the graph; with none finished it is not known (AC 32)
Proof: run estimate | ✓ cost-estimate.test.ts what is left comes from finished tasks of the same agents
Proof: run estimate | ✓ cost-estimate.test.ts the card and the graph say the same number
Proof: run board | ✓ harness-board-page.component.spec.ts says what is left, or that it is not known

**C33** - An estimate of 2 with `askAbove` 1 asks; denied, 0 calls (AC 33)
Proof: run limits | ✓ budget-limits.test.ts asks above the amount, and denied makes no call

### S8 - the end

**C34** - Unit, integration and frontend suites end with exit code 0, and `PARITY.md` names the route of the budgets (AC 34)
Proof: `npm run test:unit && npm run test:integration && npm run test:frontend && grep -q "ai/budgets" PARITY.md`

**C35** - `PUT /ai/budget` and `GET /ai/budgets` answer 200, 400, 401 and 403 (AC 15)
Proof: run watch | ✓ budget-watch.test.ts the routes of the budgets answer 200, 400, 401 and 403

**C36** - Names, conversations, agents and statement answer 200, 400 and 401 (AC 25)
Proof: run reports | ✓ cost-reports.test.ts names, conversations, agents and statement answer 200, 400 and 401

**C37** - The estimate answers 200, 400, 401 and 404 (AC 31)
Proof: run estimate | ✓ cost-estimate.test.ts an unknown task is 404, neither or both scopes 400, and no credential 401

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `PUT /ai/budget` statuses (4) | 200 C35 · 400 C35 · 401 C35 · 403 C35 | - |
| `GET /ai/budgets` statuses (2) | 200 C17 · 401 C35 | - |
| `GET /ai/cost/names` statuses (3) | 200 C36 · 400 C36 · 401 C36 | - |
| `GET /ai/cost/sessions` statuses (3) | 200 C24 · 400 C36 · 401 C36 | - |
| `GET /ai/cost/agents` statuses (3) | 200 C25 · 400 C36 · 401 C36 | - |
| `GET /ai/cost/statement` statuses (3) | 200 C28 · 400 C36 · 401 C36 | - |
| `GET /ai/cost/estimate` statuses (4) | 200 C32 · 400 C37 · 401 C37 · 404 C37 | - |
| limits (7) | installation C1 · project C4 · provider C14 · agent C8 · run C9 · task C10 · day C3 | - |
| who calls a model at a limit (4) | conversation C8 · task C10 · agent run C9 · model block of a workflow C13 | - |
| what happens at a limit (4) | stops C13 · asks and is allowed C11 · asks and is denied C11 · cheaper before it C12 | - |
| when it is told (4) | alert C14 · limit C14 · restart C14 · another month C14 | - |
| calls that a sum meets (5) | last month C1 · another currency C4 · no price C6 · repeated C7 · at the same time C7 | - |
| tabs (5) | overview C19 · conversations C24 · agents C25 · budgets C21 · statement C28 | - |
| one-way doors (4) | limits C5 · try of a call C26 · services and notice C14 · addresses C18 | - |

## Swept

- validation: C5, C21, C35
- failure modes: C1, C14, C21
- idempotency: C7, C14
- authorization: C11, C35
- concurrency: C7, C13
- data lifecycle: C1, C2, C24
- dependency failure: C19, C31
- state transitions: C2, C12, C16
- observability: C14, C15

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
