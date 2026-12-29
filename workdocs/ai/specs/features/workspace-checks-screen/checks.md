# The checks of a workspace: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/workspaces/src plugins/git/src plugins/board/src plugins/core/src --no-error-on-unmatched-pattern`
Run runs: `npx vitest run tests/integration/core/task/task-checks-runs.test.ts --reporter=verbose`
Run main: `npx vitest run tests/unit/plugins/git/task-main-folder.test.ts --reporter=verbose`
Run routes: `npx vitest run tests/integration/server/workspace-checks.test.ts --reporter=verbose`
Run suggest: `npx vitest run tests/unit/core/task/suggest-checks.test.ts --reporter=verbose`
Run file: `npx vitest run tests/integration/core/task/task-checks-file.test.ts --reporter=verbose`
Run uispaces: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`
Run uiboard: `npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/workspace-checks-screen/plan.md`

The number of a check is the number of its criterion in the plan. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests of a slice are named in its prompt and hold too. The runs that boot the server read the builds on disk: build first what the slice changed. One test run of this repository at a time. No check opens a browser: the look is the one round of the owner.

27 checks in 4 slices · 3 one-way doors · 0 open, of which 0 block

## Checks

### S1 - every run is kept

**C1** - The row is `running` while the command runs and has result, seconds and log after; 200,000 characters keep 65,536 with `cut: true`; the known secret is not there (AC 1)
Proof: run runs | ✓ task-checks-runs.test.ts a run is there while it runs, and has its result after
Proof: run runs | ✓ task-checks-runs.test.ts keeps the last 65,536 characters and says that it was cut
Proof: run runs | ✓ task-checks-runs.test.ts a secret is not in the log, also at the cut

**C2** - Two names of three give 2 rows, the second started after the first ended, and 0 rows of the setup (AC 2)
Proof: run runs | ✓ task-checks-runs.test.ts runs only the names given, one after the other, never the setup

**C3** - Two asks in `Promise.all` give 1 start and 1 refusal with `409` (AC 3)
Proof: run runs | ✓ task-checks-runs.test.ts two asks at once start one

**C4** - A file not approved, changed after it, wrong, or no check gives `409` and 0 processes (AC 4)
Proof: run runs | ✓ task-checks-runs.test.ts a file changed after its approval runs nothing

**C5** - Stop gives `stopped` for the present one and 0 more starts (AC 5)
Proof: run runs | ✓ task-checks-runs.test.ts stop ends the present one and starts no other

**C6** - A service made again gives `stopped` for what was `running`, and 0 processes (AC 6)
Proof: run runs | ✓ task-checks-runs.test.ts a service made again leaves what ran as stopped and runs nothing

**C7** - 21 runs of one name in one place leave 20, and the oldest is gone; 25 runs of tasks leave the last one of the person (AC 7)
Proof: run runs | ✓ task-checks-runs.test.ts keeps 20 of each name in each place, and the runs of tasks never take away the last one of the person

**C8** - After the workspace leaves there are 0 rows of it, and the thread of its task has the same rows (AC 8)
Proof: run runs | ✓ task-checks-runs.test.ts a workspace that leaves takes its runs, and the thread of a task stays

**C9** - A linked copy with no checks answers those of the main one; with its own, its own; a main copy has no other; an approval in the copy leaves the hash of the main one equal (AC 9)
Proof: run runs | ✓ task-checks-runs.test.ts approving the file of a copy leaves the one of the main copy approved
Proof: run runs | ✓ task-checks-runs.test.ts a copy of the repository uses the checks of the main one, and its own when it has them
Proof: run main | ✓ task-main-folder.test.ts the main copy of a linked one, and nothing for the main one, a folder inside it and no repository

**C10** - 25 runs in pages of 10 give 10, 10, 5 and 0, with total 25, the newest first and no log (AC 10)
Proof: run runs | ✓ task-checks-runs.test.ts the pages: newest first, the total, a page after the last one

### S2 - the suggestion and the file

**C11** - Each example of the criterion gives its list, and the folder is byte-equal after it (AC 11)
Proof: run suggest | ✓ suggest-checks.test.ts it changes no file
Proof: run suggest | ✓ suggest-checks.test.ts a link, a file above 1 MiB and an invalid package.json give nothing

**C12** - The file has what is stored and runs at once; an existing one keeps its bytes and gives `409` (AC 12)
Proof: run file | ✓ task-checks-file.test.ts writes what is stored, and it may run at once
Proof: run file | ✓ task-checks-file.test.ts an existing file is not touched, a link neither

### S3 - the page of settings

**C13** - The page draws the parts of the map in its order, with the workspace of the address, else the active one (AC 13)
Proof: run uispaces | ✓ checks.component.spec.ts the parts are in the order of the map
Proof: run uispaces | ✓ checks.component.spec.ts opens the workspace of the address

**C14** - A right check makes 1 save with the whole list; each wrong one 0, with its message beside the field (AC 14)
Proof: run uispaces | ✓ checks.component.spec.ts saves a new check, and says what is wrong beside its field and saves nothing

**C15** - Remove makes 0 saves until the question is confirmed, and then 1 without it (AC 15)
Proof: run uispaces | ✓ checks.component.spec.ts removes only after the question

**C16** - Suggest makes 0 saves until "Use them", and says that it replaces when there are checks (AC 16)
Proof: run uispaces | ✓ checks.component.spec.ts a suggestion is stored only when it is confirmed, and says that it replaces

**C17** - With the file approved there is no Edit, Remove, Add nor Suggest in use (AC 17)
Proof: run uispaces | ✓ checks.component.spec.ts with the file, the checks are only read

**C18** - Approve sends the hash that is shown; a `409` shows the new commands and approves nothing (AC 18)
Proof: run uispaces | ✓ checks.component.spec.ts a file that waits shows its commands and is approved with its hash
Proof: run uispaces | ✓ checks.component.spec.ts a file that changed is shown again and not approved

**C19** - Run and Run all make 1 request each; a `changed` of the item draws the result with no click (AC 19)
Proof: run uispaces | ✓ checks.component.spec.ts runs one, runs all, and shows Stop while they run
Proof: run uispaces | ✓ checks.component.spec.ts a check that ends is shown with no action of the person

**C20** - The window has the whole text of the answer, and the line that says that it was cut (AC 20)
Proof: run uispaces | ✓ checks.component.spec.ts the log is whole, says that it was cut, and says when it is empty

**C21** - A `changed` with a window open draws the new list and leaves the text of the field equal (AC 21)
Proof: run uispaces | ✓ checks.component.spec.ts a window keeps what was typed when the checks change

**C27** - Two savings from one reading keep the first; the second gets `409`, and the field keeps its text (AC 27)
Proof: run runs | ✓ task-checks-runs.test.ts two savings of what was read once keep the first and refuse the second
Proof: run uispaces | ✓ checks.component.spec.ts a saving over a list that changed is refused, and saved again over the new one

### S4 - the panel and the card

**C22** - In the panel there are the results, Run all and the history, and none of the cards of the page (AC 22)
Proof: run uispaces | ✓ checks.component.spec.ts in the panel it draws the results and the runs, and nothing of the page

**C23** - 25 runs draw 10, and "Show more" asks the next page; a run of a task has its title (AC 23)
Proof: run uispaces | ✓ checks.component.spec.ts 10 runs first, then Show more, then the next pages, and a page that fails keeps the rows
Proof: run uispaces | ✓ checks.component.spec.ts a run of a task has its title, and one of the person says so

**C24** - With no check the link leads to `/settings/checks` with that workspace (AC 24)
Proof: run uispaces | ✓ checks.component.spec.ts with no check it leads to the page with the workspace chosen

**C25** - The button of a check opens the whole log; a `404` shows the last lines of the thread (AC 25)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts opens the whole log of a check
Proof: run uiboard | ✓ harness-board-page.component.spec.ts a log no longer kept shows its last lines

**C26** - A limited device gets `200` in the four readings and `403` in each order, and 1 notice of the item when a run ends (AC 26)
Proof: run routes | ✓ workspace-checks.test.ts a limited device reads and orders nothing

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| result of a run (5 members) | running C1 · pass C1 · fail C1 · timeout C1 · stopped C5 | - |
| why nothing runs (5 members) | at work C3 · not approved C4 · changed C4 · wrong C4 · none C4 | - |
| who asks for a run (2 members) | person C2 · task C8 | - |
| source of the checks (4 members) | stored C13 · file C17 · main copy C9 · none C16 | - |
| state of the file (4 members) | absent C12 · approved C17 · waiting C18 · wrong C4 | - |
| files of a suggestion (4 members) | lock file C11 · `package.json` C11 · `Makefile` C11 · `pyproject.toml` C11 | - |
| what ends a run (4 members) | its end C1 · person C5 · stop of the server C6 · workspace that leaves C8 | - |
| places of the screen (3 members) | page C13 · panel C22 · card C25 | - |
| door 1, the runs (3 members) | row C1 · kept C7 · older deleted C7 | - |
| door 2, the item (2 members) | told C19 · refused C26 | - |
| door 3, the addresses (2 members) | section C13 · panel C22 | - |
| `GET /workspaces/:id/checks/suggest` statuses (4 members) | 200 C11 · 401 C26 · 403 C26 · 404 C26 | - |
| `POST /workspaces/:id/checks/file` statuses (5 members) | 201 C12 · 401 C26 · 403 C26 · 404 C26 · 409 C12 | - |
| `POST /workspaces/:id/checks/run` statuses (6 members) | 201 C2 · 400 C2 · 401 C26 · 403 C26 · 404 C26 · 409 C3 | - |
| `POST /workspaces/:id/checks/stop` statuses (4 members) | 201 C5 · 401 C26 · 403 C26 · 404 C26 | - |
| `GET /workspaces/:id/checks/last` statuses (3 members) | 200 C19 · 401 C26 · 404 C26 | - |
| `GET /workspaces/:id/checks/runs` statuses (4 members) | 200 C10 · 400 C10 · 401 C26 · 404 C26 | - |
| `GET /workspaces/:id/checks/runs/:runId/log` statuses (3 members) | 200 C20 · 401 C26 · 404 C25 | - |

The statuses of every route are one table-driven test in `tests/integration/server/workspace-checks.test.ts`, which slice 9 of the teams spec begins and slices 1 and 2 make longer.

## Swept

- validation: C4, C10, C14
- failure modes: C1, C5, C25
- idempotency: C3, C12
- authorization: C18, C26
- concurrency: C2, C3, C21, C27
- data lifecycle: C7, C8
- dependency failure: C9, C11
- state transitions: C1, C5, C6
- observability: C1, C19, C20

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: one round of his after the last slice
