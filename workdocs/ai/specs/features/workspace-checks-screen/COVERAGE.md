# The checks of a workspace: what must not be lost

- Date: 2026-12-29. Method: reading of the sources; nothing was run.
- `P` is the product plan, `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section; `F` is the orchestration of the fork, read only; `T` is `workdocs/ai/specs/features/teams`. `S` and a number is a slice of `plan.md`.

## 1. From the product plan and its images

| Item | Where | State today | Lands in |
| --- | --- | --- | --- |
| Inspector tab "Checks": tests and builds run, pass or fail, links to logs | P 4.2, 5.1; images `workspace-light`, `workspace-dark` | none | S4 |
| "Checks" among the tabs and the inspector of a workspace | P 5.2 | none | S4: one tab beside the conversation, since the Workspace is its conversation |
| Test and build matrix with logs, rerun and evidence links | P 5.2 | the thread keeps 20 lines (T 9) | S1 (rows and logs), S3 and S4 (run again, log), S4 (log from the card) |
| Checks in the overview of a workspace | P 5.2 | the application has no such page | not a page: the first card of the tab is that summary |
| Marks "unit 12/12", "e2e 3/3" under a change in the conversation | image `workspace-light` | none | the badge of each check, in the tab and in the card; the count of tests inside a command is not known by the program, and its log has it |
| Cards of the projects with "failing checks" | P 5.3 | none | spec `projects-page`; this gives `TaskChecksService.last` |
| Checks panel of phase 2, reuse of the terminal | P 10, phase 2 | none | S4; the log is text in a window, and the terminal stays for live commands |
| `/terminal` to "`/workspaces` checks" | P 13, A | the terminal is the bottom part of the Workspace | S4 for the checks; the terminal does not change |
| Checks of the site of the repository | P 5.7.2 | none | spec `pull-request-follow` |

## 2. From the orchestration of the fork

| Item | Where | Lands in |
| --- | --- | --- |
| Where the checks come from, said by a mark: file, settings, one old command, none | F checks editor | S3; the old command does not exist here |
| Setup command, and name, command and time of each check | F checks editor | S3 |
| Add and remove a check; read only with a file | F checks editor | S3 |
| A wrong file is said with its reason | F checks editor | S3 |
| Suggestion from the lock file, the scripts, the Makefile and the Python project | F service | S2 |
| Writing the file from what is stored, never over one that exists | F service | S2 |
| Approval of the exact content; an old one refused | F service | T 9; screen S3 |
| Rejecting a file | F service | it did nothing there; here not approving is enough |
| Approval of a file that a task changed | F service | T 9, in the card |
| The whole output of a check kept in a file of the project | F service | S1, in the store, so that the change of the person is not touched |
| Time and result of each check on the card | F board | T 11; its log S4 |
| Setup tried again | F board | T 9, "Try again" |

## 3. The use, step by step

| Step | What may go wrong | Answer |
| --- | --- | --- |
| opening the page | no workspace, or the reading fails | S3, "no check leads to the suggestion, and no workspace says so"; "a failure is said, and Retry reads again" |
| changing | two pages save at once | criterion 27 |
| changing | wrong values, more than 10 | criterion 14; S3, "ten checks turn Add off" |
| suggesting | files of anybody: a link, a huge or a broken one | criterion 11 |
| writing the file | it exists, or is a link | criterion 12 |
| approving | the file changed after it was shown, or after it was approved | criteria 18 and 4 |
| running | two at once | criterion 3 |
| running | an agent works in the same folder, with no folder of its own | both run, as a command that the person types in a terminal; it changes no task |
| running | it never ends | its minutes (T 9), and Stop: criterion 5 |
| running | the server stops | criterion 6; another server on the same data is not touched: S1, `recover` runs only where the one of the tasks runs |
| running | no isolation on the computer, or no `bash` | `fail` with the reason as its log: S1 |
| running | no model takes part | nothing to answer: no model is called in any step |
| reading | hundreds of runs | criteria 7, 10 and 23 |
| reading | the log is long, or has a secret | criterion 1 |
| the workspace | it leaves the list | criterion 8 |
| the workspace | a copy of the repository, git plugin off | criterion 9 |
| the conversation | archived or deleted | the runs are of the workspace and stay; the tab follows the conversation that comes on screen: S4 |
| the plugin | off | the workspaces plugin is locked (`src/backend/core/config.ts`, `LOCKED_PLUGINS`); with the board off there is no card |
| any | a limited device | criterion 26 |
