# Follow a pull request: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend plugins/git/src plugins/agents/src plugins/board/src --no-error-on-unmatched-pattern`
Run state: `npx vitest run tests/unit/plugins/git/pull-request-state.test.ts --reporter=verbose`
Run git: `npx vitest run tests/unit/plugins/git/pull-request-follow.test.ts --reporter=verbose`
Run create: `npx vitest run tests/unit/plugins/git/pull-request.test.ts --reporter=verbose`
Run task: `npx vitest run tests/integration/core/task/task-pull-request.test.ts --reporter=verbose`
Run follow: `npx vitest run tests/integration/core/task/pull-request-follow-service.test.ts --reporter=verbose`
Run news: `npx vitest run tests/unit/core/task/pull-request-news.test.ts --reporter=verbose`
Run back: `npx vitest run tests/integration/core/task/task-pull-request-news.test.ts --reporter=verbose`
Run routes: `npx vitest run tests/integration/server/orchestration-pull-request.test.ts --reporter=verbose`
Run lead: `npx vitest run tests/integration/server/orchestration-lead.test.ts --reporter=verbose`
Run whole: `npx vitest run tests/integration/server/orchestration-worktrees.test.ts --reporter=verbose`
Run settings: `npx vitest run tests/integration/server/agents-plugin.test.ts --reporter=verbose`
Run marks: `npx vitest run tests/unit/plugins/git/task-worktree-mark.test.ts --reporter=verbose`
Run uigit: `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`
Run uiboard: `npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/pull-request-follow/plan.md`

The number of a check is the number of its criterion in the plan. A test that does not exist yet is written by its slice, in the file and with the title given here; the other tests of a slice are named in its prompt and hold too. The runs that boot the server read the builds on disk: build first what the slice changed. One test run of this repository at a time. No check opens a browser: the look is the one round of the owner.

43 checks in 4 slices · 4 one-way doors · 0 open, of which 0 block

## Checks

### S1 - the git plugin reads and updates

**C1** - A merged, a closed and an open answer give `merged`, `closed`, `open` with head and base (AC 1)
Proof: run state | ✓ pull-request-state.test.ts reads a merged, a closed and an open one
Proof: run git | ✓ pull-request-follow.test.ts asks by number, with host and repository, and never by the folder

**C2** - `test` failed and passed later gives 1 check, `pass` (AC 2)
Proof: run state | ✓ pull-request-state.test.ts one result for each name of each workflow, the last that started

**C3** - Each word of the table gives its result, and an unknown one gives `pending` (AC 3)
Proof: run state | ✓ pull-request-state.test.ts the table of the results

**C4** - The log is 20 lines at most, and 2 asks for one job make 1 call (AC 4)
Proof: run git | ✓ pull-request-follow.test.ts the log is the last 20 lines, asked once for each job
Proof: run back | ✓ task-pull-request-news.test.ts a secret of a log is not in the message nor in the thread

**C5** - Each of the 4 problems gives its code, and the answer has no text of the program (AC 5)
Proof: run git | ✓ pull-request-follow.test.ts each problem has its code and no text of the program

**C6** - A new commit reaches the branch of the remote; the same head makes 0 pushes; a commit of another person gives `behind` and stays there (AC 6)
Proof: run git | ✓ pull-request-follow.test.ts sends the head and says that it pushed
Proof: run git | ✓ pull-request-follow.test.ts commits of somebody else give behind, and the site keeps them

**C7** - A conflict leaves the head and `git status` equal to before, and with `leaveConflict` the marks stay (AC 7)
Proof: run git | ✓ pull-request-follow.test.ts a conflict leaves the folder as it was, and with leaveConflict the marks stay

**C8** - A base in a repository with no remote gives `no-remote` and 0 fetches (AC 8)
Proof: run git | ✓ pull-request-follow.test.ts the base of a fork with no remote gives no-remote and fetches nothing

**C9** - The tests of the creation pass unchanged (AC 9)
Proof: run create | ✓ PR4 missing, signed out and silent gh

### S2 - the task lives until the merge

**C10** - After the approval the task is `in_review` with its `pullRequest`, and a task that needs it has 0 starts (AC 10)
Proof: run task | ✓ task-pull-request.test.ts a pull request that opens leaves the task in review, and what waits for it does not start

**C11** - `merged` gives `done`, and the waiting task starts; remove gives 1 `close` with the commit that was sent, keep-branch 1 with `keepBranch`, keep 0, with `folderKept` stored (AC 11)
Proof: run task | ✓ task-pull-request.test.ts the folder and the branch follow the choice after a merge on the site
Proof: run task | ✓ task-pull-request.test.ts merged with everything sent ends the task, closes the folder and starts what waited
Proof: run git | ✓ pull-request-follow.test.ts closes a folder whose commits were sent, after one squashed merge and the branch deleted

**C12** - `merged` with another head in the folder waits for `person`, and the approval calls `pullRequest` 1 time more (AC 12)
Proof: run task | ✓ task-pull-request.test.ts merged with work not sent waits for the person, and the approval opens another

**C13** - `closed` waits for `person`; `open` after it waits for `pull-request` (AC 13)
Proof: run task | ✓ task-pull-request.test.ts closed waits for the person, and opened again it is followed again

**C14** - An approval with an open one gives 1 `updatePullRequest` and 0 `pullRequest` (AC 14)
Proof: run task | ✓ task-pull-request.test.ts an approval with an open one sends and does not open another

**C15** - A service made again over the same rows reads each task that did not end; a sending that was cut is checked and sent; checks that were cut give 0 sendings before they pass (AC 15)
Proof: run follow | ✓ pull-request-follow-service.test.ts a stop in the middle of the checks of a correction runs them again and sends nothing before
Proof: run follow | ✓ pull-request-follow-service.test.ts a service made again follows what did not end
Proof: run follow | ✓ pull-request-follow-service.test.ts a sending cut by a stop is sent again

**C16** - With 30 seconds, 5 failures wait 60, 120, 240, 480 and 600 seconds, with 0 writes of the task; with 0 tasks 0 timers (AC 16)
Proof: run follow | ✓ pull-request-follow-service.test.ts a failure waits twice as long, up to 10 minutes, and changes no task
Proof: run follow | ✓ pull-request-follow-service.test.ts none to follow arms no timer

**C17** - Cancel gives 0 more readings and 1 row that says that it stays open (AC 17)
Proof: run task | ✓ task-pull-request.test.ts cancel leaves it open on the site and says so

**C18** - Finish gives `done` and 0 more readings; with work not sent, 0 `close` and a warning (AC 18)
Proof: run task | ✓ task-pull-request.test.ts finished by the person ends it, and work not sent keeps the folder

**C19** - With no delivery the problem is `git-off` with 0 readings; with it back, 1 reading (AC 19)
Proof: run follow | ✓ pull-request-follow-service.test.ts git off reads nothing and says so; on again, it goes on

**C42** - A folder with an open task is in 0 lists of the unused ones and its menu has no Remove; after the task ended it is as any other (AC 42)
Proof: run uigit | ✓ worktrees.component.spec.ts the folder of an open task is never unused and has no Remove
Proof: run marks | ✓ task-worktree-mark.test.ts a folder of a task has the id of its task, and the others none

### S3 - what the site says goes back

**C20** - One failure read 3 times gives 1 `tell`, with name, address and last lines; with a check pending, 0 until 10 minutes (AC 20)
Proof: run back | ✓ task-pull-request-news.test.ts a failed check is told once, with its last lines, and the task goes to work
Proof: run back | ✓ task-pull-request-news.test.ts a service made again does not tell it twice
Proof: run news | ✓ pull-request-news.test.ts a failure waits for the checks that still run, at most 10 minutes

**C21** - An edited text is new, a solved or hidden one is not; the fourth of one conversation is kept (AC 21)
Proof: run news | ✓ pull-request-news.test.ts an edited comment is new
Proof: run state | ✓ pull-request-state.test.ts solved and hidden comments are left out
Proof: run back | ✓ task-pull-request-news.test.ts the fourth comment of a conversation is kept

**C22** - The first comment of the author gives 1 news; his answer and his general one give 0 (AC 22)
Proof: run news | ✓ pull-request-news.test.ts the author: his first comment counts, his answers and his general ones do not

**C23** - A comment with no right to write gives 0 `tell` and 1 row with `told: false` (AC 23)
Proof: run back | ✓ task-pull-request-news.test.ts a comment of somebody that may not write is kept and the agent is not called

**C24** - A failure, a review and two comments in one reading give 1 `tell` (AC 24)
Proof: run back | ✓ task-pull-request-news.test.ts several things make one message

**C25** - With the task `in_progress` 0 `tell`; at rest again, 1 with what is still true (AC 25)
Proof: run back | ✓ task-pull-request-news.test.ts while somebody works nothing is told, and what is still true is told after

**C26** - A base that merges gives 0 model calls and the checks run; one that conflicts is told with its files (AC 26)
Proof: run back | ✓ task-pull-request-news.test.ts a base with no conflict is brought in with no model called
Proof: run back | ✓ task-pull-request-news.test.ts a conflict of a lead becomes the bring-in of the next subtask, and one of an agent leaves the marks in its folder

**C27** - `fix` sends after the reviewer with 0 approvals; `ask` sends only after 1 (AC 27)
Proof: run back | ✓ task-pull-request-news.test.ts fix sends after the checks and the reviewer
Proof: run back | ✓ task-pull-request-news.test.ts ask waits for the approval, which sends
Proof: run whole | ✓ orchestration-worktrees.test.ts a pull request with a failed check is corrected by the team, the commit reaches the remote, and the merge ends the task

**C28** - The fourth failure in a row gives 0 `tell` and waits for `person`; a pass between them gives 1 (AC 28)
Proof: run back | ✓ task-pull-request-news.test.ts the fourth failure in a row waits for the person, and a pass starts the count again

**C29** - With another head on the site `bring` comes before `tell` and before `updatePullRequest` (AC 29)
Proof: run back | ✓ task-pull-request-news.test.ts commits of somebody else come in before anything is told
Proof: run task | ✓ task-pull-request.test.ts commits of somebody else are brought in and the checks run again

**C30** - `off` gives 0 `tell`, and `merged` gives `done`; the failure is in 0 later messages, also after a restart (AC 30)
Proof: run back | ✓ task-pull-request-news.test.ts with off, a kept failure is not in the next message to the agent, nor in the one after a restart
Proof: run back | ✓ task-pull-request-news.test.ts off keeps everything and still ends at the merge

**C31** - One send gives 1 `tell`; the same id again gives `409` and 0 more (AC 31)
Proof: run back | ✓ task-pull-request-news.test.ts what was kept is sent once, and again gives 409

**C32** - In the whole flow the false program receives readings and the creation, and no other writing (AC 32)
Proof: run whole | ✓ orchestration-worktrees.test.ts a pull request with a failed check is corrected by the team, the commit reaches the remote, and the merge ends the task

**C33** - The message begins with the literal sentence; 5,000 characters become 4,000 with the address, and twelve such texts 20,000; a fence inside stays inside (AC 33)
Proof: run news | ✓ pull-request-news.test.ts a text of 5,000 characters and twelve of them are cut, with the address
Proof: run news | ✓ pull-request-news.test.ts a text with a fence does not close its own

### S4 - the board

**C34** - Each of the 8 states of the table gives its colour and text on the card; no pull request, nothing (AC 34)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts the card shows how its pull request stands, and nothing without one

**C35** - The drawer has the parts of the map, in its order, and the reason of a problem (AC 35)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows the state, the failed checks with their address, and when it was read
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows why it cannot be read

**C36** - "Check now" makes 1 request, and its answer is drawn (AC 36)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts check now draws the answer
Proof: run routes | ✓ orchestration-pull-request.test.ts a check now reads the site and answers its state

**C37** - Two kept texts draw 2 rows with their author; the button of the second sends only its id (AC 37)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts lists what was kept and sends the one chosen, once

**C38** - "Finish without waiting" sends 0 requests until the question is confirmed, and then 1 (AC 38)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts finishes only after the question

**C39** - While it waits for the pull request the actions are "Open conversation", and in the menu "Ask for changes", "Review again" and "Cancel task" (AC 39)
Proof: run uiboard | ✓ harness-board-page.component.spec.ts shows each action only when it applies

**C40** - The two fields come back equal in the next `GET`, and the interval holds at the next reading of the same service (AC 40)
Proof: run settings | ✓ agents-plugin.test.ts the settings answer the new fields with their defaults
Proof: run follow | ✓ pull-request-follow-service.test.ts a change of the interval holds at the next reading

**C41** - A limited device gets `200` in the reading and `403` in the three orders (AC 41)
Proof: run lead | ✓ orchestration-lead.test.ts every route of the orchestration asks who calls

**C43** - After the merge a copy on the base with nothing of its own has the merged commit; one with a commit of its own keeps its head, and the thread says it (AC 43)
Proof: run task | ✓ task-pull-request.test.ts the copy of the person moves ahead after the merge, and one with work of its own is left and told
Proof: run git | ✓ pull-request-follow.test.ts only ahead changes nothing in a copy with commits or changes of its own

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| state of the pull request (3 members) | open C10 · merged C11 · closed C13 | - |
| news (4 members) | checks C20 · comment C21 · review C24 · conflict C26 | - |
| choice of the person (3 members) | fix C27 · ask C27 · off C30 | - |
| who speaks (4 members) | may write C21 · application C21 · author C22 · anybody else C23 | - |
| problem of a reading (5 members) | no program C5 · signed out C5 · unreachable C5 · not found C5 · git off C19 | - |
| result of a sending (4 members) | pushed C6 · behind C29 · ended C12 · refused C14 | - |
| result of a bring (4 members) | brought C26 · conflict C7 · no remote C8 · failed C26 | - |
| who ends the task (4 members) | merge C11 · person C18 · cancel C17 · another one opened C12 | - |
| door 1, what is stored (3 members) | on the task C10 · one row for each thing C20 · sent by the person C31 | - |
| door 2, the delivery (5 members) | state C1 · log C4 · update C6 · bring C7 · close C11 | - |
| door 3, the settings (2 members) | choice C27 · interval C40 | - |
| door 4, the routes (4 members) | read C35 · check C36 · send C37 · finish C38 | - |
| `GET /tasks/:id/pull-request` statuses (3 members) | 200 C36 · 401 C41 · 404 C41 | - |
| `POST /tasks/:id/pull-request/check` statuses (4 members) | 201 C36 · 401 C41 · 403 C41 · 404 C41 | - |
| `POST /tasks/:id/pull-request/send` statuses (6 members) | 201 C31 · 400 C31 · 401 C41 · 403 C41 · 404 C41 · 409 C31 | - |
| `POST /tasks/:id/pull-request/finish` statuses (5 members) | 201 C18 · 401 C41 · 403 C41 · 404 C41 · 409 C18 | - |

The statuses of the four routes are one table-driven test in `tests/integration/server/orchestration-pull-request.test.ts`, and `401`, `403` and `404` are rows of the table "every route of the orchestration asks who calls" in `tests/integration/server/orchestration-lead.test.ts`.

## Swept

- validation: C3, C31, C33, C40
- failure modes: C5, C12, C16, C28
- idempotency: C15, C20, C31
- authorization: C23, C41
- concurrency: C16, C25, C29
- data lifecycle: C11, C15, C17, C42
- dependency failure: C5, C8, C19
- state transitions: C10, C11, C13, C18
- observability: C34, C35

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none, by the owner's decision: one round of his after the last slice
