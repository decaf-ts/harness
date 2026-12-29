# Workflow triggers checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/studio-workflows/src plugins/webhook/src plugins/core/src --no-error-on-unmatched-pattern`
Run truth: `npx vitest run tests/integration/core/workflow/workflow-truth.test.ts --reporter=verbose`
Run owner: `npx vitest run tests/integration/core/workflow/workflow-triggers.test.ts --reporter=verbose`
Run web: `npx vitest run tests/integration/server/workflow-triggers.test.ts --reporter=verbose`
Run time: `npx vitest run tests/integration/core/workflow/workflow-schedule.test.ts --reporter=verbose`
Run card: `npx vitest run tests/integration/core/workflow/workflow-card.test.ts --reporter=verbose`
Run ticket: `npx vitest run tests/integration/core/workflow/workflow-ticket.test.ts --reporter=verbose`
Run github: `npx vitest run tests/integration/plugins/webhook/workflow-github.test.ts --reporter=verbose`
Run command: `npx vitest run tests/integration/core/workflow/workflow-command.test.ts --reporter=verbose`
Run limits: `npx vitest run tests/integration/core/workflow/workflow-limits.test.ts --reporter=verbose`
Run pause: `npx vitest run tests/integration/core/workflow/workflow-pause.test.ts --reporter=verbose`
Run parallel: `npx vitest run tests/integration/core/workflow/workflow-parallel.test.ts --reporter=verbose`
Run answer: `npx vitest run tests/integration/core/workflow/workflow-answer.test.ts --reporter=verbose`
Run gate: `npx vitest run tests/integration/core/workflow/workflow-gate.test.ts --reporter=verbose`
Run average: `npx vitest run tests/integration/core/workflow/workflow-averages.test.ts --reporter=verbose`
Run cards: `npx vitest run tests/integration/core/workflow/workflow-cards.test.ts --reporter=verbose`
Run valid: `npx vitest run tests/unit/core/workflow/validation.test.ts --reporter=verbose`
Run uiflows: `npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/workflow-triggers/plan.md`

The number of a check is the number of its criterion. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests named in a prompt hold too. The runs that boot the server read the builds on disk: build first each plugin the slice changed. One test run of this repository at a time. No check opens a browser: the owner looks after the last slice.

69 checks in 16 slices · 8 one-way doors · 0 open, of which 0 block

## Checks

### S1 - a run that is true

**C1** - With draft `B` over published `A`: `revision: "published"` runs `A` with `draft` absent; with no revision `B` runs with `draft: true` (AC 1)
Proof: run truth | ✓ workflow-truth.test.ts a run says and runs the version it names

**C2** - A run left `running` by a dead owner ends `failed` with 1 run-end; one with an owner alive, and one with none, stay (AC 2)
Proof: run truth | ✓ workflow-truth.test.ts a run cut by a stop ends once, and only its own

**C3** - With 60 runs, page 2 of 25 has 25 and total 60; page 4 has 0; without `page` the answer is the list of before (AC 3)
Proof: run web | ✓ workflow-triggers.test.ts the runs are answered by page

**C4** - Restoring version 1 puts its document in the draft; `publishedRevision` is equal (AC 4)
Proof: run truth | ✓ workflow-truth.test.ts a version comes back as the draft

**C5** - `cause.kind` is `person` by the route and `task` by a card (AC 5)
Proof: run truth | ✓ workflow-truth.test.ts a run says what started it

### S2 - one owner of the triggers

**C6** - With no published version, and with one by hand, `set({ on: true })` gives `409` and stores no row `on` (AC 6)
Proof: run owner | ✓ workflow-triggers.test.ts cannot be on without a published trigger

**C7** - With a wide agent, and with a command, no credential gives `401` and the trigger is off; with it, on (AC 7)
Proof: run owner | ✓ workflow-triggers.test.ts asks the person for a wide agent or a command

**C8** - The same event 10 times in `Promise.all`, and once more in a new service over the same files: 1 run (AC 8)
Proof: run owner | ✓ workflow-triggers.test.ts one event starts one run

**C9** - With `atOnce: 1` and 3 events: 1 run, then the second and the third in order; a run `awaiting_human` frees the place (AC 9)
Proof: run owner | ✓ workflow-triggers.test.ts waits for room and keeps the order

**C10** - With `perHour: 2`, the third event in one hour pauses with its reason and starts nothing; nor does the fourth; turned on again, the next one starts (AC 10)
Proof: run owner | ✓ workflow-triggers.test.ts the limit of the hour pauses it, and turned on again the next event starts

**C11** - A new version is the one that runs; with a command, or published by a limited device, the trigger is paused; so it is when an agent became wider (AC 11)
Proof: run owner | ✓ workflow-triggers.test.ts a new version is used or waits for the person

**C12** - A card with `workflowId` of this workflow starts 0 runs of it and 1 of another (AC 12)
Proof: run owner | ✓ workflow-triggers.test.ts a card of the workflow does not start it

**C13** - Stopped after the event is stored and after the run is stored: in both cases 1 run after the start (AC 13)
Proof: run owner | ✓ workflow-triggers.test.ts a stop in the middle still makes one run

**C14** - After `DELETE /workflows/:id`: 0 rows of trigger, events waiting and schedule, and 0 runs by a later event (AC 14)
Proof: run owner | ✓ workflow-triggers.test.ts a deleted workflow leaves nothing behind

**C15** - Off and paused: 5 events store 0 rows (AC 15)
Proof: run owner | ✓ workflow-triggers.test.ts stores nothing while it is off

**C16** - 30 events by pages of 25 have 25 and 5; a row of 31 days is gone at the next event (AC 16)
Proof: run web | ✓ workflow-triggers.test.ts the events are answered by page and end

**C17** - The input of the run begins with the sentence that it is data; `{{event.text}}` has the text, and `__proto__` in the data is not there (AC 17)
Proof: run owner | ✓ workflow-triggers.test.ts what came from outside enters as data

**C51** - With `studio.workflows` off: 5 events and one time due make 0 rows and 0 runs, and `note` says it; on again, the next one starts (AC 51)
Proof: run owner | ✓ workflow-triggers.test.ts with the plugin of the workflows off nothing starts

**C67** - With the project paused, 3 events for a workflow by card and 3 for one by time leave 4 `waiting`, 2 `skipped` and 0 runs, and `note` says it; after the resume, 4 runs (AC 67)
Proof: run owner | ✓ workflow-triggers.test.ts events of a paused project wait and start at the resume, one for a time

### S3 - by time

**C18** - With a fake clock and two services over one folder, one time gives 1 run (AC 18)
Proof: run time | ✓ workflow-schedule.test.ts starts once at its time

**C19** - Three times missed give 1 run, of the last (AC 19)
Proof: run time | ✓ workflow-schedule.test.ts starts once for what was missed

**C20** - Off, paused, changed and deleted: the row of the schedule is `paused`, `paused`, with the new time, and gone (AC 20)
Proof: run time | ✓ workflow-schedule.test.ts the schedule follows the trigger

**C21** - Cron `99 * * * *` gives the problem `trigger.timing`; publishing gives `400` (AC 21)
Proof: run time | ✓ workflow-schedule.test.ts a time that is not valid is a problem of the block

**C22** - The four tools answer as if it did not exist (AC 22)
Proof: run time | ✓ workflow-schedule.test.ts the tools of schedules do not reach it

### S4 - by a card

**C23** - A table of 9 rows: created, moved to the column, to another, approved, source, label, other project, no project, two at once (AC 23)
Proof: run card | ✓ workflow-card.test.ts starts by the table

**C24** - After the column is deleted, the next move pauses the trigger with its name (AC 24)
Proof: run card | ✓ workflow-card.test.ts a column that is gone pauses it

**C25** - A task of kind `consult` and one of kind `list` start 0 runs (AC 25)
Proof: run card | ✓ workflow-card.test.ts what is on no board starts nothing

### S5 - by a ticket

**C26** - The first reading with 5 tickets starts 0; a new one and one that moved start 1 each (AC 26)
Proof: run ticket | ✓ workflow-ticket.test.ts a new ticket and a moved one start it, the first reading does not

**C27** - Not connected, off, and with 0 minutes: `note` has each reason and `on` is true (AC 27)
Proof: run ticket | ✓ workflow-ticket.test.ts says when the source cannot tell

### S6 - by GitHub

**C28** - A signed `pull_request` with action, repository and branch starts 1; the same delivery again 0; another branch 0 (AC 28)
Proof: run github | ✓ workflow-github.test.ts a delivery starts it once when it fits

**C29** - With the plugin off and with the entry off, `note` has each reason (AC 29)
Proof: run github | ✓ workflow-github.test.ts says when the entry is off

### S7 - the page

**C30** - The parts of the map are there, in order, at the left, the middle and the right (AC 30)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts draws the parts of the map in order

**C33** - Each run has the text of its cause; Show more asks page 2 (AC 33)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts the runs say what started them and come by page

**C34** - With 2 runs waiting, one of another workflow, the bar says 2 and opens the oldest (AC 34)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts leads to what waits for the person

**C35** - Restore with changes not saved asks first; No sends 0 requests (AC 35)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts restores a version, asking when something would be lost

### S7B - how it starts, on the page

**C31** - Each of the five ways shows its fields, and the sentence of each one is right (AC 31)
Proof: run uiflows | ✓ harness-block-inspector.component.spec.ts offers the five ways to start and says when

**C32** - The switch sends 1 `PUT`; with a draft that differs from the published one the notice is there; a `401` asks the credential (AC 32)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts turns the trigger on and says which version starts

### S8 - the command runs

**C36** - `printf ok` gives the output `ok`, in the folder of the card, else of the workspace of the project; a write outside it is refused (AC 36)
Proof: run command | ✓ workflow-command.test.ts runs isolated in the right folder

**C37** - A title `$(touch x); "` stays a text and `x` does not exist (AC 37)
Proof: run command | ✓ workflow-command.test.ts a value never becomes part of the command

**C38** - Exit 3 fails with `3` and the last 20 lines, and a key in them is masked (AC 38)
Proof: run command | ✓ workflow-command.test.ts a failure has its code and last lines

**C39** - With no project the block fails with the text and 0 commands run (AC 39)
Proof: run command | ✓ workflow-command.test.ts without a folder it says what is missing

**C40** - After a cancel, and after the time, the command and its child are gone (AC 40)
Proof: run command | ✓ workflow-command.test.ts a cancel or the time ends the command and what it started

**C41** - A limited device gets `403` on run and on publish; without a command it does not (AC 41)
Proof: run web | ✓ workflow-triggers.test.ts a limited device cannot run a command

### S8B - a workflow makes cards

**C68** - A call with 3 cards stores 3 in `backlog` with their needs, 0 runs start; one with a wrong item stores 0; the same call in a new try stores 0 more (AC 68)
Proof: run cards | ✓ workflow-cards.test.ts a block makes its cards, all or none

**C69** - The tool is in the request of a block with `makesCards` and in 0 others, and refused when called by its name; the workflow that made the card has 0 new runs, another that hears new cards 1 (AC 69)
Proof: run cards | ✓ workflow-cards.test.ts a workflow that hears new cards does not start itself, and another one does

### S9 - the limits hold

**C42** - Two failures and a success with `retries: 2`: 3 tries, 2 waits, the block succeeded (AC 42)
Proof: run limits | ✓ workflow-limits.test.ts tries again up to its number

**C43** - A model that does not answer fails after its minutes, with the text (AC 43)
Proof: run limits | ✓ workflow-limits.test.ts a block that takes too long fails

**C44** - `maxOutputTokens: 500` arrives in the request as `maxTokens: 500` (AC 44)
Proof: run limits | ✓ workflow-limits.test.ts the limit of output reaches the model

**C45** - A block over its cap makes 0 more calls; the cap of the run stops the next block; a price not known sets `capUnknown` (AC 45)
Proof: run limits | ✓ workflow-limits.test.ts a cap stops and names itself

**C46** - A failure goes by `failed` with its reason in `last`; without the route the run is `failed` (AC 46)
Proof: run limits | ✓ workflow-limits.test.ts a failure goes by its route

**C47** - `exit: last == "ok"` with the output `no` fails the block (AC 47)
Proof: run limits | ✓ workflow-limits.test.ts an exit condition that is false is a failure

### S10 - pause and warnings

**C48** - Paused in block 1: block 2 has 0 starts; after a new service and Go on it runs once, block 1 does not repeat (AC 48)
Proof: run pause | ✓ workflow-pause.test.ts stops before the next block and goes on

**C49** - A command with no gate before it gives 1 warning and `valid: true`; with a gate, 0 (AC 49)
Proof: run valid | ✓ validation.test.ts warns of a command with no gate before it

**C50** - The inspector has no field for tools, runner and persona (AC 50)
Proof: run uiflows | ✓ harness-block-inspector.component.spec.ts offers only fields that are read

### S11 - parallel paths run together

**C52** - With 2 paths under a Parallel, both blocks started before any ended; with `atOnce: 1`, the second after the first; with no Parallel, the order of the document (AC 52)
Proof: run parallel | ✓ workflow-parallel.test.ts the paths of a parallel run together

**C53** - After a branch the next block receives the text that entered the branch and not `true`; a Merge of 2 paths starts 1 time, after both, with both texts (AC 53)
Proof: run parallel | ✓ workflow-parallel.test.ts each block receives what is connected to it, and a merge waits for all

**C54** - With a gate in path A and a model at work in path B: status `running`, 1 id in `pendingNodeIds`; the answer starts the next block of A before B ends (AC 54)
Proof: run parallel | ✓ workflow-parallel.test.ts a gate in one path does not stop the others, and is answered while they work

**C55** - A failure in A aborts the signal of B, B ends with `Stopped: "A" failed`, and the error of the run is the one of A (AC 55)
Proof: run parallel | ✓ workflow-parallel.test.ts a failure in one path stops the others and says which

### S12 - the form of an answer

**C56** - An answer without `size` fails with `size` in its reason, the second try has that reason, and the next block has 0 starts before a right one (AC 56)
Proof: run answer | ✓ workflow-answer.test.ts an answer with another form is refused and tried again with its reason

**C57** - `last.confidence >= 0.8` with 0.6 goes by `failed`, with 0.9 goes on; `{{last.type}}` is the value in the next text, also after a gate (AC 57)
Proof: run answer | ✓ workflow-answer.test.ts the fields are read by the next block, a branch and the exit

**C58** - First try the model of the block, second the cheap one; a provider that throws gives the first fallback in the same try (AC 58)
Proof: run answer | ✓ workflow-answer.test.ts the models of the block are used: first, new tries, a provider that fails

**C59** - At the cap: `stop` makes 0 calls more, `main` 1 call, with the main model (AC 59)
Proof: run answer | ✓ workflow-answer.test.ts at the cap it stops, or tries once with the main model

### S13 - a gate with a time

**C60** - After 4 hours of a fake clock: 1 event `workflow/gate-late` and still waiting; with `reject` the run is `blocked`; with a new service in the middle the same, once (AC 60)
Proof: run gate | ✓ workflow-gate.test.ts a late gate reminds once and goes on waiting

**C61** - With `approvals: 2`: the computer twice gives 1 and `409`, a device gives 2 and the gate opens; two at once count 2; one refusal ends it (AC 61)
Proof: run gate | ✓ workflow-gate.test.ts it opens with the number of approvals, each from another place

**C62** - After an answer, a cancel and the deletion of the workflow there are 0 rows of schedule with the id of the run (AC 62)
Proof: run gate | ✓ workflow-gate.test.ts an answered or cancelled gate leaves no schedule

### S14 - the canvas

**C63** - `+`, `-`, `0` and the four buttons change `zoom` by the table, and the point in the middle stays (AC 63)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts zooms in steps, by button and keyboard, and fits

**C64** - The map has one shape for each block, a frame and the chosen block marked; a click scrolls the box there; a workflow that fits at 100% has no map, and a larger one has it at any zoom (AC 64)
Proof: run uiflows | ✓ harness-workflow-canvas.component.spec.ts the small map shows the place and leads to another

**C65** - 3 runs give the average; 2 runs, an unknown price and two currencies give no cost; `GET /workflows/:id/averages` answers it (AC 65)
Proof: run average | ✓ workflow-averages.test.ts the average of a block needs three runs and known prices

**C66** - The list has the agents and leads to their page; the inspector of an agent block has its model, limit, mode and tools and 0 fields to write them (AC 66)
Proof: run uiflows | ✓ harness-block-inspector.component.spec.ts shows the facts of the agent, only to read

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1, the service (8 members) | view and set C6 · events C16 · overview C34 · fire C8 · published C11 · removed C14 · start C13 · useSurface C51 | - |
| door 2, ways to start (5 members) | manual C6 · schedule C18 · task C23 · ticket C26 · github C28 | - |
| door 3, outcomes of an event (4 members) | waiting C9 · started C8 · skipped C10 · failed C13 | - |
| door 4, what a run says (5 members) | cause C5 · draft C1 · owner C2 · revision C1 · paused C48 | - |
| door 5, limits of a block (14 members) | schema C56 · models C58 · onCap C59 · atOnce C52 · deadlineHours C60 · onDeadline C60 · approvals C61 · timeoutMinutes C43 · retries and retrySeconds C42 · maxOutputTokens C44 · cap C45 · exit C47 · capUsd C45 · failed C46 | - |
| door 6, targets of a schedule (2 members) | workflow C18 · gate C60 | - |
| door 8, the cards of a workflow (3 members) | made C68 · made once C68 · made by itself C69 | - |
| door 7, what enters a block (3 members) | one C53 · several C53 · of a branch or a gate C53 | - |
| states of a trigger (5 members) | off to on C7 · on to off C20 · on to paused C10 · paused to on C10 · paused to off C20 | - |
| reasons of a pause (3 members) | limit of the hour C10 · a version C11 · a column C24 | - |
| `GET /workflows/:id/trigger` statuses (3 members) | 200 C6 · 401 C16 · 404 C16 | - |
| `PUT /workflows/:id/trigger` statuses (6 members) | 200 C7 · 400 C16 · 401 C7 · 403 C16 · 404 C16 · 409 C6 | - |
| `GET /workflows/:id/trigger/events` statuses (4 members) | 200 C16 · 400 C16 · 401 C16 · 404 C16 | - |
| `GET /workflows/triggers` statuses (2 members) | 200 C16 · 401 C16 | - |
| `GET /workflows/:id/runs` statuses (4 members) | 200 C3 · 400 C3 · 401 C16 · 404 C3 | - |
| `POST /workflows/:id/run` statuses (5 members) | 201 C1 · 400 C16 · 401 C16 · 403 C41 · 404 C16 | - |
| `POST /workflows/:id/versions/:revision/restore` statuses (4 members) | 201 C4 · 401 C16 · 403 C16 · 404 C16 | - |
| `GET /workflows/:id/averages` statuses (3 members) | 200 C65 · 401 C16 · 404 C16 | - |
| `POST /workflows/runs/:runId/pause` statuses (4 members) | 201 C48 · 401 C48 · 404 C48 · 409 C48 | - |
| `POST /workflows/runs/:runId/resume` statuses (4 members) | 201 C48 · 401 C48 · 404 C48 · 409 C48 | - |

The refusals `400`, `401`, `403` and `404` are one table-driven test, "the routes of the workflows answer each status", in `tests/integration/server/workflow-triggers.test.ts`: slice 1 writes it with its routes, and slices 2, 10 and 14 add theirs.

## Swept

- validation: C6, C17, C21, C37, C56
- failure modes: C2, C13, C38, C43, C46, C55, C58
- idempotency: C2, C8, C13, C28, C68
- authorization: C7, C11, C22, C41, C61, C69
- concurrency: C8, C9, C18, C52, C54, C61
- data lifecycle: C4, C14, C15, C16, C62
- dependency failure: C24, C27, C29, C39, C51, C67
- state transitions: C6, C10, C20, C48, C60
- observability: C5, C16, C33, C34, C65

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: he looks after the last slice
