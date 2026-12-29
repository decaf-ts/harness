# Board columns and sources checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/board/src plugins/board-jira/src plugins/board-github/src plugins/board-gitlab/src plugins/board-linear/src plugins/board-zendesk/src plugins/slack/src harness-plugin-sdk/src plugins/core/src --no-error-on-unmatched-pattern`
Run place: `npx vitest run tests/unit/core/board/columns.test.ts --reporter=verbose`
Run columns: `npx vitest run tests/integration/core/board/board-columns.test.ts --reporter=verbose`
Run http: `npx vitest run tests/integration/server/board-columns.test.ts --reporter=verbose`
Run sync: `npx vitest run tests/integration/core/board/board-sync.test.ts --reporter=verbose`
Run syncweb: `npx vitest run tests/integration/server/board-sources.test.ts --reporter=verbose`
Run back: `npx vitest run tests/integration/core/board/board-write-back.test.ts --reporter=verbose`
Run address: `npx vitest run tests/unit/harness-plugin-sdk/source.test.ts --reporter=verbose`
Run zendesk: `npx vitest run plugins/board-zendesk/tests/unit/provider.test.ts --reporter=verbose`
Run slack: `npx vitest run plugins/slack/tests/unit/slack-notices.test.ts --reporter=verbose`
Run slackweb: `npx vitest run tests/integration/server/slack.test.ts --reporter=verbose`
Run uiboard: `npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`
Run uiapp: `npm run test:frontend -- 'src/app/pages/settings/plugin-settings.registry.spec.ts'`
Plan: `workdocs/ai/specs/features/board-columns/plan.md`

The number of a check is the number of its criterion. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests named in a prompt hold too. The runs that boot the server read the builds on disk: build first each plugin the slice changed. One test run of this repository at a time. No check opens a browser: the owner looks after the last slice.

63 checks in 14 slices · 9 one-way doors · 0 open, of which 0 block

## Checks

### S1 - one owner of the columns

**C1** - With a plugin column `accepts: "blocked"` and order 45, `GET /board` answers seven columns, it between Review and Blocked, and the ids of all cards are all different (AC 1)
Proof: run columns | ✓ board-columns.test.ts a column of a plugin is among the base ones and each card is in one

**C2** - A drop in a column holding `blocked` stores `status: blocked`, `waiting.who: person` and the column; a start refused with `409` stores no column (AC 2)
Proof: run columns | ✓ board-columns.test.ts a drop does the move of the status and keeps the column

**C3** - A drop between two columns holding `in_progress`: 0 calls to `runs.start`, `runs.continueRun` and `runs.cancel`, the holder is equal (AC 3)
Proof: run columns | ✓ board-columns.test.ts another column of the same status changes the place only

**C4** - After `transition` and after `settle` with another status, `columnId` is absent; with the same status it stays (AC 4)
Proof: run columns | ✓ board-columns.test.ts a new status forgets the column

**C5** - The table of `placeOf`: chosen, chosen hidden, chosen gone, chosen of another status, by source, none (6 rows); and with the base "To Do" hidden and the plugin of the other column of `todo` turned off, the base one is answered with `forced`, and not when the plugin is on again (`board-columns.test.ts`, slice 3) (AC 5)
Proof: run place | ✓ columns.test.ts places a card by the table

**C6** - A card of `jira` with no chosen column is in the column with `sourceId: jira`; one of `local` is not (AC 6)
Proof: run place | ✓ columns.test.ts a column of a source receives only its cards

**C7** - `accepts` absent, a list, or `later` leaves the column out with 1 warning, and six columns are answered (AC 7)
Proof: run columns | ✓ board-columns.test.ts a column with no valid status is left out with one warning

**C8** - `POST /tasks/:id/column` answers 201, 400, 401, 403, 404 and 409, and after each refusal the stored row is byte-equal (AC 8)
Proof: run http | ✓ board-columns.test.ts the route of a drop answers each status and a refusal changes nothing

**C9** - 20 pairs of `move` with two columns in `Promise.all`: the stored column holds the stored status each time (AC 9)
Proof: run columns | ✓ board-columns.test.ts two moves at once never leave a column of another status

### S2 - the board draws the columns it receives

**C10** - A drag and Space, arrow, Enter each send one `POST /tasks/:id/column` with the id of the column; a `409` leaves the card and shows its text (AC 10)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts sends the column by drag and by keyboard and shows a refusal

**C11** - A drop in a column holding `cancelled` calls the question first; No sends 0 requests (AC 11)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts asks before a column that cancels

**C12** - With two columns holding `todo`, each card is drawn in the one of the answer (AC 12)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts draws each card in the column the server gave

### S3 - the columns of a person

**C13** - A column with `projectId: A` is in the board of A and not of B; one with none is in both (AC 13)
Proof: run columns | ✓ board-columns.test.ts a column belongs to one project or to all

**C14** - Rename, hide, order and source over a base, a plugin and an own column are answered; `DELETE` on the base one answers `reset: true` and the first title (AC 14)
Proof: run columns | ✓ board-columns.test.ts changes over any column hold for its scope and can be undone

**C15** - Hiding or deleting the only visible column of each of the six statuses gives `409` with its name; of `cancelled` it is accepted (AC 15)
Proof: run columns | ✓ board-columns.test.ts the last visible column of a status stays

**C16** - After `DELETE` of an own column with 3 cards, the 3 are in the first column of their status (AC 16)
Proof: run columns | ✓ board-columns.test.ts deleting a column keeps its cards

**C17** - Titles of 0 and 61 characters and the status `later` give `400`; the 25th column and an old `expectedRevision` give `409` (AC 17)
Proof: run http | ✓ board-columns.test.ts the routes of the columns answer each status

**C18** - A page that follows `Board` is told when a column is created, and when a plugin with a column is turned off (AC 18)
Proof: run http | ✓ board-columns.test.ts open boards are told when the columns change

### S4 - the page of the columns

**C19** - The rows have title, status, source and origin; add, change, hide, order and delete each send their one request (AC 19)
Proof: run uiboard | ✓ columns.component.spec.ts lists the columns and does each action

**C20** - The menu of a column has the five rows in order, and Hide sends the project of the board (AC 20)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the menu of a column changes it for the project of the board

**C21** - With the plugin off, `/settings/board` draws the switch and sends 0 requests (AC 21)
Proof: run uiapp | ✓ plugin-settings.registry.spec.ts the board sections show only the switch while the plugin is off

### S5 - bar, card and long columns

**C22** - `agentId`, `source`, `label` and `text` each cut the answer in the server; the address has the four and Clear takes them away (AC 22)
Proof: run http | ✓ board-columns.test.ts the filters are applied in the server

**C23** - With 120 cards done: `total` 120, 50 cards, the newest first; page 3 has 20, page 4 has 0 (AC 23)
Proof: run http | ✓ board-columns.test.ts a long column is answered by page

**C24** - `costToday` sums only the rows of today of the cards of the scope, one of a lead with only its `sessionId` included; two currencies are two amounts; a row with no price gives `priceKnown: false` (AC 24)
Proof: run columns | ✓ board-columns.test.ts the cost of today is of the scope

**C25** - `subtasks` is `{ done: 2, total: 5 }` with the subtasks out of the page; `startedAt` is set when the card enters In progress (AC 25)
Proof: run columns | ✓ board-columns.test.ts the card has its subtasks and its start

**C26** - `?task=<id>` of a card that is not on the page reads `GET /tasks/:id` and opens the drawer (AC 26)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts opens the drawer of a card that is not on screen

**C47** - "Put away" on a column with 3 finished and 1 with an open subtask takes 3 out of `GET /board`, answers them with `archived=true`, and brings one back; an open card gives 0 (AC 47)
Proof: run columns | ✓ board-columns.test.ts finished cards are put away with what is below them, and come back

### S6 - the settings and the providers of the sources

**C27** - The text of the key is in no answer, no row of the store, no log and no error, searched in the whole folder of the data (AC 27)
Proof: run syncweb | ✓ board-sources.test.ts the key is saved in the vault and answered nowhere

**C28** - The test of a source answers `ok: true`, and `ok: false` with the reason; the number of cards is equal before and after (AC 28)
Proof: run sync | ✓ board-sync.test.ts the test of a source creates nothing

### S6B - the sources read by themselves

**C29** - A mapped status enters its column; one that is not mapped makes 0 cards and 1 row `skipped` with the name (AC 29)
Proof: run sync | ✓ board-sync.test.ts a new ticket enters by the mapping, else it is left out with the reason

**C30** - With a fake clock and 5 minutes: 2 readings in 10 minutes with one owner of the data folder; 0 after the binding, or the board plugin, is off (AC 30)
Proof: run sync | ✓ board-sync.test.ts reads at its interval, by one server, and stops when it is off

**C31** - Two `sync` in `Promise.all` make 1 card; `a/x#7` and `a/y#7` make 2; an old card `7` with the address of `a/x` is taken over (AC 31)
Proof: run sync | ✓ board-sync.test.ts two readings at once make one card and two repositories two

**C32** - A new status stores `externalStatus` and leaves `status`; `run` calls `flow.start` 1 time, `stop` calls `flow.move` to `blocked` 1 time; `archive` puts a finished card away; with no agent 1 row `skipped`; a start that is refused 1 row `failed` with its reason (AC 32)
Proof: run sync | ✓ board-sync.test.ts a ticket that changed does only what was mapped

**C33** - Labels `qa`, `ui` and the sprint `Sprint 24` give `qa`, `ui`, `sprint: Sprint 24` (AC 33)
Proof: run sync | ✓ board-sync.test.ts labels and sprint enter in the card

**C34** - Of four addresses, two make cards, one is of no source and one was not found, each with its reason (AC 34)
Proof: run sync | ✓ board-sync.test.ts addresses bring their tickets or the reason

**C35** - A source that throws leaves the cards byte-equal and 1 row `failed` with no key; the next interval calls it again (AC 35)
Proof: run sync | ✓ board-sync.test.ts a source that fails changes nothing and is tried again

**C36** - Five readings with one ticket left out store 1 row; page 2 of 30 rows has 5 with limit 25; a row of 31 days is gone after a reading (AC 36)
Proof: run sync | ✓ board-sync.test.ts the log says each thing once, by page, for 30 days

### S7 - the sources on the screen

**C37** - The page has the parts of its map, in order, for Jira and for GitHub (AC 37)
Proof: run uiboard | ✓ sources.component.spec.ts draws the parts of the map for each source

**C38** - With a key saved the field is not drawn with a value, and Replace shows an empty one (AC 38)
Proof: run uiboard | ✓ sources.component.spec.ts never shows the key

**C39** - With Jira connected the bar has `Sync Jira`; with none, a button that leads to `/settings/board-sources` (AC 39)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the bar offers the connected sources

**C40** - The window sends the addresses once, closes when all entered, and lists what was refused (AC 40)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts brings tickets by address

**C41** - With the plugin off the line says Off, and the switch calls the route that turns it on (AC 41)
Proof: run uiboard | ✓ sources.component.spec.ts a source whose plugin is off can be turned on

### S8 - writing back

**C42** - A move to a mapped column calls the step of Jira 1 time; no such step gives 1 row `failed` and the card stays; a drop in a column of a person, with its second write held, sends the name of that column (AC 42)
Proof: run back | ✓ board-write-back.test.ts a move is written to the ticket

**C43** - A card that waits for its checks, its reviewer and then the person writes 0, 0 and 1 comment, and done writes 1, with checks, files and cost, and a key in the report is masked (AC 43)
Proof: run back | ✓ board-write-back.test.ts the result is one comment, masked

**C44** - A reading after the writing makes 0 rows and 0 actions (AC 44)
Proof: run back | ✓ board-write-back.test.ts what was written is not a change

**C45** - A pending row at start is finished once; a second start calls the source 0 times (AC 45)
Proof: run back | ✓ board-write-back.test.ts a writing cut by a stop is finished once

**C46** - With `direction: pull`, 5 moves call the source 0 times (AC 46)
Proof: run back | ✓ board-write-back.test.ts only read writes nothing

### S9 - the card complete

**C48** - `costEstimate` is equal to `left` of `projectCost`: 3 finished tasks of the agent of 1, 2 and 3 give 2; no finished one, or two currencies, give none; a card with a cost has none (AC 48)
Proof: run columns | ✓ board-columns.test.ts a card that waits has the estimate of the graph, and one with a cost has none

**C49** - `workedMs`, `standing` and `comments` are in the answer after the work, a new start clears `standing`, and 0 threads are read (AC 49)
Proof: run columns | ✓ board-columns.test.ts the card has its time, its checks, its reviews and the comments of its ticket

**C50** - A running card has 1 `board-card-running`, a card in review 0 (AC 50)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts only a running card has the mark of work

**C51** - A panel of the test in `board.toolbar` is in the bar with the three inputs; released, it is not; one that throws leaves the other buttons (AC 51)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts a plugin puts its button in the bar, and turned off it is gone

**C52** - `Ctrl` and down on a card sends 1 `POST /tasks/:id/column` with the next column, and the focus stays; with the focus in a field, 0 (AC 52)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts moves the card that has the focus with Cmd or Ctrl and the arrows

### S10 - GitHub follows

**C53** - A move to a column mapped to `closed` sends 1 `setState`; an issue already closed 0; a `403` gives 1 row `failed` and the card stays (AC 53)
Proof: run back | ✓ board-write-back.test.ts an issue of GitHub follows its card

**C54** - With `writeChange` off the comment has no patch; on, it has it masked, cut at 20,000 and with no `.env.local` (AC 54)
Proof: run back | ✓ board-write-back.test.ts the change goes in the comment only when it was asked, masked and cut

### S11 - GitLab and the list

**C55** - With a client of the test: `check`, 2 cards by the mapping, 1 row of each outcome, 1 `setState` and 1 comment (AC 55)
Proof: run sync | ✓ board-sync.test.ts GitLab is read and written as the others

**C56** - The list has its groups in order, a badge for each source, one with its plugin off too; the search leaves 1 (AC 56)
Proof: run uiboard | ✓ sources.component.spec.ts lists the sources by group, with the state of each, and finds one

**C57** - The table of addresses, with and without `network`: 169.254. and the names of metadata are refused in both (AC 57)
Proof: run address | ✓ source.test.ts refuses the inside of the network without the word of the person, and metadata always

**C63** - `labels: ["qa", "ui"]` arrives in the request of GitHub and of GitLab as `qa,ui`, and with none there is no parameter (AC 63)
Proof: run sync | ✓ board-sync.test.ts only the issues with the labels of the person are read

### S12 - Linear and Zendesk

**C58** - With a client of the test: `check`, cards by the mapping, 1 `issueUpdate` and 1 `commentCreate` (AC 58)
Proof: run sync | ✓ board-sync.test.ts Linear is read and written as the others

**C59** - The body of each comment has `public: false`; `Zendesk is read and written as the others` in `board-sync.test.ts` proves the rest as C58 (AC 59)
Proof: run zendesk | ✓ provider.test.ts a comment is never public

### S13 - Slack tells

**C60** - The table of states and switches: 1 message for each chosen, also for a card that began to wait for the person in the same status, 0 for the others, 1 for the same state twice in 60 seconds (AC 60)
Proof: run slack | ✓ slack-notices.test.ts tells only what was chosen

**C61** - A client that throws: the write of the card ends before the first try, 4 calls in all, and `state` has the reason (AC 61)
Proof: run slack | ✓ slack-notices.test.ts a failure is tried again and never holds the card

**C62** - A save that Slack refuses gives `400` and the stored row is byte-equal; the key is in no answer, log or file of the data (AC 62)
Proof: run slackweb | ✓ slack.test.ts a save that Slack refuses stores nothing

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1, ids of a column (3 members) | base C1 · plugin C1 · person C13 | - |
| door 2, fields of a card (8 members) | workedMs C49 · standing C49 · comments C49 · columnId C2 · labels C33 · externalStatus C32 · startedAt C25 · archivedAt C47 | - |
| door 3, `BoardColumnRow` (3 members) | one project C13 · all C13 · over a base one C14 | - |
| door 4, `BoardSyncRow` and its outcomes (4 members) | created C29 · skipped C29 · failed C35 · pending and written C45 | - |
| door 5, id of a ticket (3 members) | jira C31 · github C31 · old number C31 | - |
| door 6, settings of a source (10 members) | labels C63 · writeChange C54 · network C57 · everyMinutes C30 · direction C46 · createTasks C29 · statusMap C29 · fieldMap C33 · writeStatus and statusBack C42 · writeEvidence C43 | - |
| door 7, `TaskService.onTask` (3 members) | created C44 · moved C42 · changed C44 | - |
| door 8, slot `board.toolbar` (1 members) | a panel C51 | - |
| door 9, what Slack is told (4 members) | waits C60 · done C60 · failed C60 · notify C60 | - |
| sources (5 members) | jira C29 · github C31 · gitlab C55 · linear C58 · zendesk C59 | - |
| statuses a column may hold (7 members) | backlog C15 · todo C15 · in_progress C15 · in_review C15 · blocked C15 · done C15 · cancelled C15 | - |
| actions of the mapping (4 members) | none C32 · run C32 · stop C32 · archive C32 | - |
| `GET /board` statuses (3 members) | 200 C1 · 400 C22 · 401 C8 | - |
| `GET /board/columns/:columnId/tasks` statuses (4 members) | 200 C23 · 400 C23 · 401 C8 · 404 C23 | - |
| `POST /board/archive` statuses (4 members) | 201 C47 · 400 C17 · 401 C17 · 403 C17 | - |
| `POST /tasks/:id/column` statuses (6 members) | 201 C8 · 400 C8 · 401 C8 · 403 C8 · 404 C8 · 409 C8 | - |
| `GET /board/columns` statuses (2 members) | 200 C17 · 401 C17 | - |
| `POST /board/columns` statuses (5 members) | 201 C17 · 400 C17 · 401 C17 · 403 C17 · 409 C17 | - |
| `PATCH /board/columns/:columnId` statuses (6 members) | 200 C17 · 400 C17 · 401 C17 · 403 C17 · 404 C17 · 409 C17 | - |
| `PUT /board/columns/order` statuses (4 members) | 200 C17 · 400 C17 · 401 C17 · 403 C17 | - |
| `DELETE /board/columns/:columnId` statuses (5 members) | 200 C17 · 401 C17 · 403 C17 · 404 C17 · 409 C17 | - |
| `GET /board/sources/settings` statuses (2 members) | 200 C27 · 401 C27 | - |
| `PUT /board/sources/:sourceId/settings` statuses (5 members) | 200 C27 · 400 C27 · 401 C27 · 403 C27 · 404 C27 | - |
| `DELETE /board/sources/:sourceId/settings` statuses (4 members) | 200 C27 · 401 C27 · 403 C27 · 404 C27 | - |
| `POST /board/sources/:sourceId/test` statuses (4 members) | 201 C28 · 401 C27 · 403 C27 · 404 C27 | - |
| `POST /board/intake/:sourceId` statuses (4 members) | 201 C29 · 401 C27 · 404 C27 · 502 C27 | - |
| `POST /board/intake/links` statuses (4 members) | 201 C34 · 400 C27 · 401 C27 · 403 C27 | - |
| `GET /board/sources/:sourceId/log` statuses (4 members) | 200 C36 · 400 C27 · 401 C27 · 404 C27 | - |
| `GET /slack/settings` statuses (2 members) | 200 C62 · 401 C62 | - |
| `PUT /slack/settings` statuses (4 members) | 200 C62 · 400 C62 · 401 C62 · 403 C62 | - |

The refusals `400`, `401`, `403` and `404` are one table-driven test over the routes in each server file: "the routes of the columns answer each status" and "the routes of the sources answer each status" (the second is in the file of C27 and written by slices 6 and 6B). The ones of Slack are "the routes of Slack answer each status", in the file of C62.

## Swept

- validation: C7, C8, C17, C34, C57
- failure modes: C2, C35, C42, C45, C53, C61
- idempotency: C31, C36, C43, C45, C60
- authorization: C8, C17, C27, C62
- concurrency: C9, C17, C30, C31
- data lifecycle: C5, C16, C31, C36
- dependency failure: C5, C28, C35, C41, C51, C61
- state transitions: C2, C3, C4, C15
- observability: C18, C29, C36, C49, C56

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: he looks after the last slice
