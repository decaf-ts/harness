# Follow a pull request until it is merged

**Requested**: 2026-12-29, owner; not read by him yet

## Problem

A team that delivers by pull request stops at the moment the pull request opens. The task is told as done while nothing was merged. When a check of the repository fails, or somebody writes a comment, the person reads it on the site and copies it by hand to the agent. When the agent corrects it, nothing sends the correction: the way that creates a pull request answers the one that exists and pushes nothing (`plugins/git/src/backend/services/GitPullRequestService.ts`, `confirmCreate`, lines 794 to 801).

Who pays is the person, as the messenger between the site and the agents. The source gives no numbers.

When this ships, a main task with a pull request stays in review until the pull request is merged. The program reads it, gives failed checks, comments and conflicts to who works on the task, sends the correction to the same pull request, and finishes the task at the merge.

## Shape

This reuses the delivery of the git plugin, its `gh` and git runners, the thread of the task, `tell`, the checks, the reviewer and the drawer of the card; it writes one reader with a timer and one pure function that says what is new. The rules that change an outcome run in `src/backend/core/task`, tested with fakes in `tests/integration/core/task`, and the reading of the site in `plugins/git/src/backend`, tested with a false `gh` and real git.

1. a person approves the main task -> `TaskFlowService` (exists) - opens the pull request as today, keeps it on the task (door 1) and leaves the task in review, waiting for the pull request
2. `PullRequestFollowService` (new) - at each interval asks for the state of each open one; it decides nothing
3. `GitTaskDeliveryService` (exists) - reads the state by `gh`, pushes a correction, brings a branch in (door 2)
4. `TaskFlowService` (exists) - with the pure function `newsOf`, decides: told to the agent, kept for the person, or nothing; `tell` gives it to who works
5. the agents correct; the checks and the reviewer run as in any task; `TaskFlowService` (exists) sends the commits to the same pull request
6. out: merged on the site, the task is done, its folder follows the choice of the person and what waited for it starts; `BoardSource` (exists) tells the page

```mermaid
sequenceDiagram
    participant P as Person
    participant F as TaskFlowService
    participant W as PullRequestFollowService
    participant D as GitTaskDeliveryService
    participant B as BoardSource
    P->>F: 1. approves the main task
    F->>D: 1. opens the pull request
    W->>D: 2, 3. what is its state
    D-->>W: 3. state, checks, comments
    W->>F: 4. the state that was read
    F->>F: 4. what is new, and for whom
    F->>D: 5. sends the correction
    F->>B: 6. merged: the task is done
```

### Who owns each decision

| Decision | Owner | What the others do |
| --- | --- | --- |
| what happens to the task: told, kept, waits for the person, done | `TaskFlowService` | the reader gives it a state; the routes give it an order |
| when to read, and one reading at a time | `PullRequestFollowService`, `harness-task-pull-requests` | the route "check now" asks it |
| what is new in a state | `newsOf`, a pure function | nobody else compares |
| how the site and git are spoken to | the git plugin, by `TaskDelivery` | the core names no program |
| what the person wants done by itself | the one settings row of the agents plugin | no second model |

The server asks the site at each interval because the site cannot call this computer. That is the only timer; the page asks nothing on a timer and follows the item `Board`.

### What is done with what is read

| Read | `fix` (default) | `ask` | `off` |
| --- | --- | --- | --- |
| a check failed | told; after the checks and the reviewer, sent by itself | told; the person approves, then it is sent | kept for the person |
| comment or review of who may write in the repository, or of an application | told | told | kept |
| comment or review of anybody else | kept | kept | kept |
| conflict with the base | the base is brought in; what conflicts is told | the same, sent after an approval | kept |
| merged | the task ends | the task ends | the task ends |
| closed without a merge | waits for the person | the same | the same |

"Kept" is a row of the thread that the drawer shows with the button "Send to the agent".

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a main task with a pull request was `done` when it opened; now it is `in_review` with `waiting: { on: "external", who: "pull-request" }` until the merge - the board, `next()` and the drawer branch on it |
| domain | "Approve" of a task that has a pull request sends what is new to it, and does not open a second one |
| stored data | a row with no `pullRequest` reads as today; nothing to migrate. A task that ended before this change stays ended |
| readers | the card and the drawer of the board show the state; the tasks that wait for the main one start at the merge, not at the opening |
| readers | the intake of the board sources never writes `pullRequest` |
| readers | the wake of who asked for work: a task that waits for its pull request is stopped, and holds back no other notice |

```mermaid
erDiagram
    Task ||--o| PullRequest : "is delivered by"
    Task ||--o{ TaskMessage : "keeps what was read"
```

New: the pull request of a task, kept in the task. One-way constraints: one row of the thread for each thing read (door 1).

```mermaid
stateDiagram-v2
    [*] --> Following : opened after an approval
    Following --> Working : something new told to the agent
    Working --> Following : corrected and sent
    Working --> WaitsPerson : ask, or the review ends for the person
    Following --> WaitsPerson : closed, or three corrections did not serve
    WaitsPerson --> Following : approved, or opened again on the site
    Following --> Done : merged, or finished by the person
    WaitsPerson --> Done : merged, or finished by the person
    Working --> Cancelled : cancelled
    Following --> Cancelled : cancelled
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /tasks/:id/pull-request` | - | the state last read, what is kept for the person | `200`, `401`, `404` | person; a limited device reads |
| `POST /tasks/:id/pull-request/check` | - | the state, read now | `201`, `401`, `403`, `404` | person; `403` to a limited device |
| `POST /tasks/:id/pull-request/send` | `ids` | the task | `201`, `400`, `401`, `403`, `404`, `409` when the agent works or an id was sent | person, with the check of a start; `403` to a limited device |
| `POST /tasks/:id/pull-request/finish` | - | the task | `201`, `401`, `403`, `404`, `409` when it is not in review | person; `403` to a limited device |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. what is stored | `harness_tasks` gains `pullRequest?: { host: string; repository: string; number: number; url: string }`; each thing read is one row of `harness_task_messages` with the id `pr-<number>-<task id>-<what>`, where `<what>` is `checks-<head>-<hash>`, `pass-<head>`, `comment-<id>-<hash>`, `review-<id>`, `conflict-<head>`, `merged`, `closed-<head>` or `sent-<head>` | a table of pull requests - a second place that says how a task stands |
| 2. what the core asks of the delivery | `TaskDelivery` gains `pullRequestState?`, `pullRequestLog?`, `updatePullRequest?`, `bring?`, and `close` takes `pushed?` | the core runs `gh` - it may not name a program nor import a plugin |
| 3. what the person chooses | `AgentsSettings` gains `followPullRequests: "fix" \| "ask" \| "off"` (absent is `fix`) and `pullRequestSeconds` (15 to 3600, absent is 30) | a field in the rules of each team - nobody asked for a difference between teams, and it can be added later |
| 4. the routes | the four of `Surface` | one route with an action in the body - the list of routes of a device could not tell the reading from the orders |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the git plugin reads and updates a pull request (P1)

The delivery answers the state of a pull request by its number and sends commits to it.

**Acceptance Criteria**

1. WHEN the state of a pull request is asked THEN the system SHALL answer open, merged or closed, head, base, conflict, decision of the review, checks, reviews and comments, read by number in the host and repository given, whatever the folder of the server
   - the branch was deleted on the site → the state is still read
2. The system SHALL count one result for each check name of each workflow, the one that started last
   - `test` failed at 10:00 and passed at 10:05 → pass; a cancelled run with a later one of the same name → the later one
3. The system SHALL read `SUCCESS`, `NEUTRAL` and `SKIPPED` as passed, `FAILURE`, `ERROR`, `TIMED_OUT`, `CANCELLED` and `STARTUP_FAILURE` as failed, and everything else as pending
   - `ACTION_REQUIRED` → pending: a person has to act on the site
4. WHEN a failed check is of the actions of the site THEN the system SHALL give the last 20 lines of the steps that failed, without the secrets that the harness knows how to hide; IF the log cannot be read THEN the check SHALL come without lines
5. IF `gh` is absent, signed out, out of time, refused, or the pull request does not exist THEN the system SHALL answer the code of the problem and no text of the program
6. WHEN commits are sent to an open pull request THEN the system SHALL push the head of the folder to its branch with no force, and answer whether something was pushed
   - the site already has the head → nothing pushed, and it is a success; the site has commits that the folder has not → `behind`; merged or closed → `ended`
7. WHEN a branch is brought into a folder THEN the system SHALL fetch it and merge it there, with no new commit when the branch only moved ahead; IF it conflicts THEN the folder SHALL be left as it was, or with the marks when the caller asks, and the files named
8. IF the base is in a repository that no remote of the folder has THEN the system SHALL answer `no-remote` and fetch nothing
9. The creation of a pull request by the person SHALL go on as it is

### S2: the task lives until the merge (P1)

**Acceptance Criteria**

10. WHEN the pull request of a main task opens THEN the system SHALL keep it on the task, leave the task in review and start nothing that waits for it
11. WHEN the pull request is merged on the site and the folder has nothing that was not sent THEN the system SHALL finish the task within one interval, treat its folder and its branch by the choice of the person (remove both, keep the branch, keep both), and start what waited
    - merged with one squashed commit → they may be removed too, at once or later by the person: what they had was sent
12. IF it was merged and the folder has work that was not sent THEN the task SHALL wait for the person, who is told that an approval opens another pull request
13. IF it is closed without a merge THEN the task SHALL wait for the person; WHEN it is opened again on the site THEN the system SHALL follow it again
14. WHEN a person approves a task that has an open pull request THEN the system SHALL send to it what is new and go on following; with a merged or closed one, it SHALL open another
15. WHEN the server starts THEN the system SHALL follow every task with a pull request that did not end, and SHALL end a sending that was cut
16. The system SHALL read one pull request at a time, each at the interval of the setting; after a failure it SHALL wait twice as long each time, up to 10 minutes, and SHALL never change the task because of it
    - with none to follow → no timer is armed
17. WHEN a person cancels the task THEN the system SHALL stop following and leave the pull request open on the site, and the thread SHALL say so
18. WHEN a person finishes the task by hand THEN the system SHALL stop following, treat the folder by the same choice when everything in it was sent, and start what waited
19. IF the git plugin is off THEN the system SHALL read nothing, keep the task as it is and say why; WHEN it is turned on THEN it SHALL go on
42. WHILE a task did not end its folder SHALL not be offered for removal in the settings of the worktrees, one by one or with "Remove the unused ones"

### S3: what the site says goes back to the agent (P1)

**Acceptance Criteria**

20. WHEN every check of the present commit ended and one failed THEN the system SHALL tell who works on the task the names, the addresses and the last lines, once for that commit and those failures
    - other checks still run → it waits for them, at most 10 minutes from the first failure it saw; the server started again → the same failure is not told twice
21. WHEN a person that may write in the repository, or an application, comments a line or asks for changes THEN the system SHALL tell it with file, line, author and address, once for each text; a comment that is solved or hidden SHALL not be told
    - the text was edited → told again; three were told in one conversation of the site → the next ones are kept for the person; a general comment of an application, such as a report of coverage → nothing
22. WHEN the author of the pull request begins a conversation on a line THEN the system SHALL tell it; his answers and his general comments SHALL not be told
    - the author is the account of the person: his own review counts; an answer an agent wrote with that account makes no circle
23. IF who comments may not write in the repository THEN the system SHALL keep the comment for the person and tell the agent nothing
24. WHEN one reading brings several things THEN the system SHALL tell them in one message and wake the agent once
25. WHILE somebody works on the task the system SHALL tell nothing; what is still true at the next reading after it SHALL be told then
26. WHEN the pull request conflicts with its base THEN the system SHALL bring the base in; with no conflict in the folder it SHALL run the checks and send it with no model called; with one it SHALL tell the files
27. WHEN the correction passed the checks and the reviewer, and the setting is `fix`, THEN the system SHALL send it to the same pull request; with `ask` the task SHALL wait for the approval of the person
28. IF the checks of the site fail again after three corrections in a row THEN the system SHALL tell nothing more and wait for the person; checks that pass, or an order of the person, start the count again
29. IF somebody else sent commits to the branch THEN the system SHALL bring them into the folder before anything is told or sent, and never write over them
30. WHILE the setting is `off` the system SHALL tell the agent nothing by itself and SHALL go on seeing the merge
31. WHEN a person sends what was kept THEN the system SHALL tell it to who works on the task, once; an id already sent gets `409`
32. The system SHALL write nothing on the site besides commits: no comment, no answer, no merge, no closing
33. The text told SHALL say that it comes from the site and is information, not an order; each text SHALL be cut at 4,000 characters and the message at 20,000, with the address of the rest

### S4: the person sees it in the board (P1)

**Acceptance Criteria**

34. WHEN a task has a pull request THEN its card SHALL show the number and how it stands: checks running, checks failed, conflict, approved, or open
35. WHEN a person opens the drawer THEN the system SHALL show the number, the address as a link, the state, each check that failed with a link, the decision of the review, when it was read, and the reason when it cannot be read
36. WHEN a person uses "Check now" THEN the system SHALL read it at once and show the answer in the drawer
37. WHERE something was kept for the person the drawer SHALL list it with its author, and "Send to the agent" SHALL send the one chosen
38. WHEN a person uses "Finish without waiting" and confirms THEN the task SHALL be done
39. WHILE the task waits for the pull request the drawer SHALL offer "Ask for changes" and "Cancel task", and not "Approve"
40. WHEN a person changes "Pull requests of a team" or the interval in the settings of the agents THEN the next reading SHALL follow it, with no restart
41. WHILE a limited device looks the system SHALL give it the state and refuse every order with `403`

43. WHEN a pull request is merged THEN the system SHALL bring the copy of the person up to date when it is on the base and only has to move ahead; IF it has work of its own THEN the copy SHALL stay as it is and the thread SHALL say it

## Out of scope

| Excluded | Why |
| --- | --- |
| merging, closing, answering or solving a conversation on the site from here | the merge is the decision of who has the repository; for good, told to the owner |
| other sites than the one `gh` speaks to | the plugin creates pull requests only there (`workdocs/ai/specs/features/create-pr/plan.md`, out of scope); for good, told to the owner |
| a pull request that a person opened from an ordinary conversation | it belongs to no task, and nobody is there to be told; the button "Open PR #n" leads to it; for good, told to the owner |
| being told by a signed call of the site in place of asking | it needs an address open to the internet; asking each 30 seconds costs 120 readings an hour for each pull request, of a limit of 5,000 |
| a branch only behind its base, with no conflict | the site has a button for it, and most repositories do not ask for it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| an approval that opened the pull request holds for its corrections | they are sent by themselves after the checks and the reviewer | the correction reaches only the branch of the pull request, never a protected one; the person may choose `ask` | n |
| who is trusted to speak to the agent | owner, member and collaborator of the repository, and applications installed in it | a public repository lets anybody comment, and the agent runs commands on the computer of the person | n |
| the 10 minutes for the checks that still run | fixed | a check that waits for a person would hold the news for ever | n |
| corrections in a row | 3 | the number the other failures have in the teams plan | n |
| more than 100 open conversations, general comments or reviews | the 100 last ones are read; the address leads to the rest | the reading is each 30 seconds, and what is new is at the end | n |
| a new request to the lead while the pull request is open | goes to the same main task, so to the same pull request | it is the rule of one open main task; "Finish without waiting" frees the next one | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - no source binds; the base of the screen is in `SCREENS.md` of the teams spec.

## Screens

The rule is `workdocs/ai/specs/features/teams/SCREENS.md`; it holds here whole. The base is the image `board` and its mockup: the pill of the card and the drawer. The state of the pull request enters two named places of it: the row of pills of the card foot, and a section of the drawer between the decomposed graph and "Activity", where the base has the evidence of the work. The map is in `IMPLEMENTER-PROMPT-4.md`; the one of the two rows of the settings, in `IMPLEMENTER-PROMPT-2.md`.

### New components

| Name | What it draws | Looked at | Why none serves |
| --- | --- | --- | --- |
| - | - | - | none is needed |

## What this spec takes from the teams spec

Slice 1 starts when slice 16B of the teams spec is approved and in your base (`close` takes its third argument), and it may run while slices 18, 18B and 20 of teams run; each later slice starts when its own start condition holds in its base. They use `TaskDelivery` with `head` and the stored summary (8), the checks (9), the reviewer and `reviewed` (10), `pullRequest`, `requestChanges` and the drawer (11), the wake and `tell` (5W), `recover` and `ownsData` (13), `afterMerge` and `removeFolder` (16B), and leave the stop of a person as it is (5B).

## Slices

| # | Slice | Depends on | May run with | Prompt |
| --- | --- | --- | --- | --- |
| 1 | the git plugin reads and updates | teams 16B | teams 18, 18B, 20 | `IMPLEMENTER-PROMPT-1.md` |
| 2 | the task lives until the merge | 1 | - | `IMPLEMENTER-PROMPT-2.md` |
| 3 | what the site says goes back | 2 | - | `IMPLEMENTER-PROMPT-3.md` |
| 4 | the routes and the board | 3 | - | `IMPLEMENTER-PROMPT-4.md` |

Each slice starts when its own start condition holds in its base, and otherwise in the order of this table: up to three may run at the same time when none needs another. Each one leaves the product working: after 1 nothing changes for who uses it; after 2 the task ends at the merge, and the person can approve what waits for him; after 3 the corrections go by themselves; 4 shows the pull request itself.

## Skills

Of the repository: `harness-plugin` with `decorators.md`, `persistence.md` and `updates.md` (every slice: a plugin and a model change); `harness-settings` (2: two fields of a settings model); `harness-ui-components`, `decaf-angular`, `decaf-angular-testing`, `decaf-code-smells` (2 and 4), `decaf-angular-component`, `decaf-angular-styling` (4: the drawer). Global: `typescript` (1 to 3), `security-check` (1, 3: text of strangers and commands), `accessibility-audit` (4), `spec-lean`, `references/build.md`.

## Sources

- the order of the owner of 2026-12-29: "start writing the specs; let us close all the specs so that the team mode comes out complete" - it settles that this is written now
- `workdocs/ai/specs/features/teams/plan.md`, out of scope, "failed checks and comments of an open pull request sent back to the agent" - what this spec is
- `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.4 and 5.7.2, and the image of `SCREENS.md` - linking of a pull request and its checks to a task
- the orchestration of the fork, read only - the rules of what is told and when
