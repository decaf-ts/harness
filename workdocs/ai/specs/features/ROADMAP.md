# Roadmap of the team mode

One slice is delivered, reviewed and merged before its dependents start. Up to three slices may run at the same time when none needs another; a slice starts only when its own start condition holds in its base, and otherwise the order of this table holds.

- **Before number 6**: `refactoring` is merged into the branch `teams` at its tip, by the orchestrator, with the list "Preconditions and what else is moving" of `workdocs/ai/specs/features/teams/plan.md`.
- A slice starts only when its start condition holds; the prompt repeats it, and an implementer that finds it false changes nothing.
- The state changes here when the reviewer approved the slice and it is merged: `to do`, `at work`, `done`.
- Every screen follows `workdocs/ai/specs/features/teams/SCREENS.md`.

| Spec | Slices | Why in this place |
| --- | --- | --- |
| `teams` | 29 | the engine, the board and the page that every other one uses |
| `pull-request-follow` | 4 | it changes when a main task ends, and every later spec reads that |
| `workspace-checks-screen` | 4 | it gives the last result of the checks, which the projects count; it changes the drawer too, so never together with the one before |
| `projects-page` | 7 | the project of a call and its billing code are used by the budgets |
| `usage-budgets` | 8 | a talk between agents ends with the reason of a limit |
| `agents-talk` | 12 | it adds a kind of task that every list leaves out, and the columns change those lists |
| `board-columns` | 14 | the largest change of the board, over its final lists |
| `workflow-triggers` | 16 | its triggers use the events of the board and of its sources |

| # | Spec | Slice | What it is | Prompt | Start condition | State |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `teams` | 0 | does the installed program call our tools (spike) | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-0.md` | None: start from the tip of the branch you were given. | done; its questions A and B have no answer: ask again after the owner signs in, before slice 13 |
| 2 | `teams` | 1 | the board on a page of its own, with the real tasks | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-1.md` | None: start from the tip of the branch you were given. | done |
| 3 | `teams` | 2 | one owner of the task: fields, one change at a time, the thread | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-2.md` | Slice 1 is approved and merged in your base. | done |
| 4 | `teams` | 3 | a task runs on its agent, reports and goes on | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-3.md` | Slice 2 is approved and merged in your base. | done |
| 5 | `teams` | 4 | the rules of a team, and the defaults | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-4.md` | None: start from the tip of the branch you were given. It may run while slices 1, 2 and 3 run. | done |
| 6 | `teams` | 4B | phases, criteria, instructions and times of a team | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-4B.md` | Slice 4 is merged in your base, and so is `refactoring`: `test -f tests/unit/structure/modal-footer.test.ts` succeeds. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. | done |
| 7 | `teams` | 4C | the board by its base | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-4C.md` | Slice 1 is merged in your base, and so is `refactoring`: `test -f tests/unit/structure/modal-footer.test.ts` succeeds. | done |
| 8 | `teams` | 5 | the lead divides the work | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-5.md` | Slices 3 and 4B are approved and merged in your base. | done |
| 9 | `teams` | 5W | the lead rests, and is woken once | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-5W.md` | Slice 5 is approved and merged in your base. | done |
| 10 | `teams` | 5B | a person stops an agent | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-5B.md` | Slice 5W is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. | done |
| 11 | `teams` | 6 | the conversation with the lead, on the page | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-6.md` | Slices 4C and 5W are approved and merged in your base. | done |
| 12 | `teams` | 7 | the section "Orchestrations" in the side menu of the Workspace | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-7.md` | Slice 6 is approved and merged in your base. | done |
| 13 | `teams` | 8 | a folder for each code task, and the merge up the tree | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-8.md` | Slice 5B is approved and merged in your base. | done |
| 14 | `teams` | 9 | the checks: setup before the work, verification after it | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-9.md` | Slices 6 and 8 are approved and merged in your base. | done |
| 15 | `teams` | 10 | the reviewer | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-10.md` | Slice 9 is approved and merged in your base. | done |
| 16 | `teams` | 11 | the person decides | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-11.md` | Slices 4C and 10 are approved and merged in your base. | done |
| 17 | `teams` | 12 | a question belongs to the task | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-12.md` | Slice 11 is approved and merged in your base. | done |
| 18 | `teams` | 13 | after a restart, and when nothing moves | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-13.md` | Slice 12 is approved and merged in your base. | done |
| 19 | `teams` | 13B | notes, checks of the program, and the model in use | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-13B.md` | Slice 13 is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. | done |
| 20 | `teams` | 14 | the budget that stops a run | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-14.md` | Slice 13B is approved and merged in your base. | done |
| 21 | `teams` | 15 | the graph of the work | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-15.md` | Slice 14 is approved and merged in your base. | done |
| 22 | `teams` | 15B | order by priority, what is left to spend, and another task above | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-15B.md` | Slice 15 is approved and merged in your base. | done |
| 23 | `teams` | 16 | team, usage and history on the page | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-16.md` | Slice 15B is approved and merged in your base. | done |
| 24 | `teams` | 16B | copy a team, keep a folder, instructions from a folder, and a notice outside the page | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-16B.md` | Slice 16 is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. | done |
| 25 | `teams` | 17 | the page of the workflows | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-17.md` | Slice 15 is approved and merged in your base. | done |
| 26 | `teams` | 19 | an agent on Claude Code has the tools of the team | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-19.md` | Slice 10 is approved and merged in your base, and `workdocs/ai/specs/features/teams/evidence/spike-cli-tools.txt` is in it. | done |
| 27 | `teams` | 18 | an agent called in a conversation rests | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-18.md` | Slices 16, 16B and 17 are approved and merged in your base, and slice 19 is too, or its report ends with `STATUS: BLOCKED` because the program of this computer does not call the tools. | done |
| 28 | `teams` | 18B | the children of a run at the same time, and the agent of a block | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-18B.md` | Slice 18 is approved and merged in your base. | done |
| 29 | `teams` | 20 | one list of tasks, documentation, the whole suite | `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-20.md` | Slices 0 to 18, with 4B, 4C, 5W, 5B, 13B, 15B, 16B and 18B, are approved and merged in your base, and slice 19 is too, or its report ends with `STATUS: BLOCKED` because the program of this computer does not call the tools (then the documentation of part 2 says that an agent on that program does not take part in a team). | done |
| 30 | `pull-request-follow` | 1 | the git plugin reads and updates a pull request | `workdocs/ai/specs/features/pull-request-follow/IMPLEMENTER-PROMPT-1.md` | Slice 16B of the teams spec is approved and in your base (`close` takes its third argument), and no slice of teams 18, 18B or 20 touches this change: it may run while they run. | done |
| 31 | `pull-request-follow` | 2 | the task lives until the merge | `workdocs/ai/specs/features/pull-request-follow/IMPLEMENTER-PROMPT-2.md` | Slice 1 of this spec and slice 20 of the teams spec are approved and in your base. | done |
| 32 | `pull-request-follow` | 3 | what the site says goes back to the agent | `workdocs/ai/specs/features/pull-request-follow/IMPLEMENTER-PROMPT-3.md` | Slice 2 of this spec is approved and in your base. | done |
| 33 | `pull-request-follow` | 4 | the pull request in the board | `workdocs/ai/specs/features/pull-request-follow/IMPLEMENTER-PROMPT-4.md` | Slice 3 of this spec is approved and in your base. | done |
| 34 | `workspace-checks-screen` | 1 | every run of a check is kept, and a person can run them | `workdocs/ai/specs/features/workspace-checks-screen/IMPLEMENTER-PROMPT-1.md` | Slices 20 of the teams spec and 1 of `pull-request-follow` are approved and in your base (`src/backend/core/task/delivery.ts` carries the pull-request methods). | done |
| 35 | `workspace-checks-screen` | 2 | the suggestion and the file | `workdocs/ai/specs/features/workspace-checks-screen/IMPLEMENTER-PROMPT-2.md` | Slice 1 of this spec is approved and in your base. | done |
| 36 | `workspace-checks-screen` | 3 | the page of settings | `workdocs/ai/specs/features/workspace-checks-screen/IMPLEMENTER-PROMPT-3.md` | Slice 2 of this spec is approved and in your base. | done |
| 37 | `workspace-checks-screen` | 4 | the tab of the right panel, and the log in the card | `workdocs/ai/specs/features/workspace-checks-screen/IMPLEMENTER-PROMPT-4.md` | Slice 3 of this spec is approved and in your base. | done |
| 38 | `projects-page` | 1 | a project has folders, and its conversations count | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-1.md` | Slice 20 of the teams spec is approved and in your base. | done |
| 39 | `projects-page` | 2 | pause, archive, pin, and who did it | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-2.md` | Slice 1 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-1.md`). | done |
| 40 | `projects-page` | 3 | the numbers of the projects | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-3.md` | Slice 2 of this spec and slice 1 of `workspace-checks-screen` are approved and in your base (`TaskChecksService.last` and `onChange` exist). | done |
| 41 | `projects-page` | 4 | the page Projects | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-4.md` | Slice 3 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-3.md`). | done |
| 42 | `projects-page` | 5 | the views and one project | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-5.md` | Slice 4 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-4.md`). | done |
| 43 | `projects-page` | 6 | the settings of a project | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-6.md` | Slice 5 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-5.md`). | done |
| 44 | `projects-page` | 7 | many at once, export, documentation and the whole suite | `workdocs/ai/specs/features/projects-page/IMPLEMENTER-PROMPT-7.md` | Slice 6 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-6.md`). | done |
| 45 | `usage-budgets` | 1 | a limit is of the month, of the day, and of its currency | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-1.md` | Slice 3 of `projects-page` is approved and in your base (`GET /projects/overview`, `tests/integration/server/projects-overview.test.ts`), and `TaskChecksService.last` (`workspace-checks-screen` 1) is there. | done |
| 46 | `usage-budgets` | 2 | limits of an agent, a run and a task, asking, and the cheaper model | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-2.md` | Slice 1 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-1.md`). | done |
| 47 | `usage-budgets` | 3 | tell once, remember, and go on | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-3.md` | Slice 2 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-2.md`). | done |
| 48 | `usage-budgets` | 4 | the page with its tabs, and the limits | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-4.md` | Slice 3 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-3.md`). | done |
| 49 | `usage-budgets` | 5 | conversations and agents | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-5.md` | Slice 4 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-4.md`). | done |
| 50 | `usage-budgets` | 6 | the statement of a month | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-6.md` | Slice 5 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-5.md`). | done |
| 51 | `usage-budgets` | 7 | what the next call may cost | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-7.md` | Slice 6 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-6.md`). | done |
| 52 | `usage-budgets` | 8 | documentation and the whole suite | `workdocs/ai/specs/features/usage-budgets/IMPLEMENTER-PROMPT-8.md` | Slice 7 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-7.md`). | done |
| 53 | `agents-talk` | 1 | the main conversation of an agent, in the server | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-1.md` | Slice 20 of the teams spec is approved and in your base: `Session.orchestration` and `Session.taskId` (`src/shared/session/models.ts`), `orchestrations` (`src/shared/session/page.ts`) and the `kinds` filter of `TaskService.list` are there. | done |
| 54 | `agents-talk` | 2 | the agents in the side menu | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-2.md` | Slice 1 of this spec is approved and merged in your base, and so is slice 7 of Teams (`plugins/workspaces/src/ui/components/pinned/pinned.component.ts` has the inputs `rows`, `titleKey`, `folded`, `testId` and `hideEmpty`, and `services/session-pages.ts` has the signal `orchestrations`). | done |
| 55 | `agents-talk` | 3 | an agent active or paused | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-3.md` | Slice 2 of this spec is approved and merged in your base, and so are slices 5W, 5B, 10, 13, 14, 18 and 18B of Teams (`src/backend/core/task/wake.ts`, `TaskFlowService.recover`, `stop` and `consult` exist). | done |
| 56 | `agents-talk` | 4 | one agent asks another: the engine | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-4.md` | Slice 3 of this spec is approved and merged in your base, and slices 5, 5W, 5B, 10, 13, 14 and 18 of Teams are in it (`MAX_TASK_PROMPT_CHARS` exists in `src/backend/core/agentic/AgenticRunService.ts`: a request of 20,000 characters and its frame pass). | done |
| 57 | `agents-talk` | 5 | the tool, and whom an agent may ask | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-5.md` | Slice 4 of this spec is approved and merged in your base, and slices 12 and 19 of Teams are in it (`src/backend/core/task/talk.ts` exists). | done |
| 58 | `agents-talk` | 5B | an agent asks for code | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-5B.md` | Slice 5 of this spec is approved and merged in your base, and so are slices 8 to 13 of Teams (`src/backend/core/task/delivery.ts` and `review.ts` exist). | done |
| 59 | `agents-talk` | 6 | a chain ends | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-6.md` | Slice 5B of this spec is approved and merged in your base, and slice 4B of Teams is in it (`checkMinutes` exists in `AGENTS_SETTINGS_LIMITS`). | done |
| 60 | `agents-talk` | 7 | what the person sees of a talk | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-7.md` | Slice 6 of this spec is approved and merged in your base. | done |
| 61 | `agents-talk` | 7B | opening the conversation between two agents | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-7B.md` | Slice 7 of this spec is approved and merged in your base, and so is slice 11 of Teams (`DcfHarnessAgentsRunConversationComponent` has the input `sessionId`, and `plugins/agents/src/ui/panels.ts` exists). |done |
| 62 | `agents-talk` | 8 | a room, in the server | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-8.md` | Slice 6 of this spec is approved and merged in your base (`chain.ts`, `TaskFlowService.chainOf` and `createTalk` exist). Slice 7B is not needed. | done |
| 63 | `agents-talk` | 9 | a room, on the screen | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-9.md` | Slices 7B and 8 of this spec are approved and merged in your base (`openTalk` and the room routes exist). | done |
| 64 | `agents-talk` | 10 | documentation and the whole suite | `workdocs/ai/specs/features/agents-talk/IMPLEMENTER-PROMPT-10.md` | Slices 1 to 9 of this spec, 5B and 7B included, are approved and merged in your base. | done |
| 65 | `board-columns` | 1 | one owner of the columns | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-1.md` | `ProjectService.projectOf` (`projects-page` 1) and the kind `talk` (`agents-talk` 4) are in your base; `stopped` is not needed by this slice. | done |
| 66 | `board-columns` | 2 | the board draws the columns it receives | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-2.md` | Slice 1 of this spec is approved and merged in your base. | done |
| 67 | `board-columns` | 3 | the columns of a person, in the server | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-3.md` | Slice 1 of this spec is approved and merged in your base (`BoardColumnService` and `columns.ts` exist). | done |
| 68 | `board-columns` | 4 | the page of the columns, and the menu of a column | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-4.md` | Slice 3 of this spec is approved and merged in your base, and `plugins/core/src/ui/components/settings/rows/rows.component.ts` has the inputs `total` and `moreError`. | done |
| 69 | `board-columns` | 5 | the whole bar, the card, and long columns by page | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-5.md` | Slice 4 of this spec is approved and merged in your base. | done |
| 70 | `board-columns` | 6 | the sources: settings, key and reading, in the server | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-6.md` | Slice 1 of this spec is approved and merged in your base (`BoardService.intake`, `BoardSourceRegistry` and the board routes exist). | done |
| 71 | `board-columns` | 6B | the sources: reading by itself, the mapping and the log | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-6B.md` | Slices 5 and 6 of this spec are approved and merged in your base (`BoardSyncService` and `TaskService.archive` exist); `src/backend/core/schedule/schedulerLease.ts` already takes the third argument `prefix` in the base. | done |
| 72 | `board-columns` | 7 | the sources on the screen | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-7.md` | Slice 6B of this spec is approved and merged in your base, `HarnessPlugin` (`plugins/core/src/ui/plugin/plugin.ts`) has the member `sections`, and the settings rows have the inputs `total` and `moreError`. | done |
| 73 | `board-columns` | 8 | writing back to the ticket | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-8.md` | Slice 7 of this spec is approved and merged in your base. | done |
| 74 | `board-columns` | 9 | the card says what it costs and what it needs, and a plugin puts a button on the board | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-9.md` | Slice 8 of this spec is approved and merged in your base. | done |
| 75 | `board-columns` | 10 | GitHub too follows the card, and the change goes in the comment when the person wants | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-10.md` | Slice 9 of this spec is approved and merged in your base. | done |
| 76 | `board-columns` | 11 | GitLab, and the list of integrations of the base | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-11.md` | Slice 10 of this spec is approved and merged in your base. || done |
| 77 | `board-columns` | 12 | Linear and Zendesk | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-12.md` | Slice 11 of this spec is approved and merged in your base. | done |
| 78 | `board-columns` | 13 | Slack tells when something needs you | `workdocs/ai/specs/features/board-columns/IMPLEMENTER-PROMPT-13.md` | Slice 12 of this spec is approved and merged in your base. | done |
| 79 | `workflow-triggers` | 1 | a run that is true | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-1.md` | Slice 17 of the teams spec is approved and in your base (`WorkflowService.onRunState`, `startWorkflowNow` and `routeToWorkflow` exist): it may run while teams 18, 18B and 20 run. | done |
| 80 | `workflow-triggers` | 2 | one owner of the triggers | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-2.md` | Slice 1 of this spec and slice 2 of `projects-page` are approved and merged in your base (`projects.stopped` and `projects.onChange` exist). | done |
| 81 | `workflow-triggers` | 3 | by time | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-3.md` | Slice 2 of this spec is approved and merged in your base. | done |
| 82 | `workflow-triggers` | 4 | by a card | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-4.md` | Slice 2 of this spec is approved and merged in your base (`WorkflowTriggerService.fire` and `useNote` exist), `BoardColumnService.find`, `onChange` and `columns.ts` `placeOf` (`board-columns` 1) and `TaskService.onTask` and `TaskFlowService.settled` (`board-columns` 8) are there. | done |
| 83 | `workflow-triggers` | 5 | by a ticket | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-5.md` | Slice 4 of this spec is approved and merged in your base, and `BoardSyncService` has `onTicket` and `settings` (`board-columns` 6 and 6B). | done |
| 84 | `workflow-triggers` | 6 | by GitHub | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-6.md` | Slice 2 of this spec is approved and merged in your base (`harness-workflow-triggers`, `fire` and `useNote` exist). | done |
| 85 | `workflow-triggers` | 7 | the page: list, runs and versions | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-7.md` | Slices 1 and 2 of this spec are approved and merged in your base (`workflowRunsPage`, `restoreWorkflowVersion` and the trigger overview exist). | done |
| 86 | `workflow-triggers` | 7B | how a workflow starts, on the page | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-7B.md` | Slice 7 of this spec, slice 4 of `board-columns` (`boardColumns`) and slice 7 of `board-columns` (`boardSourceSettings`) are approved and merged in your base. | done |
| 87 | `workflow-triggers` | 8 | the command runs | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-8.md` | Slice 7B of this spec is approved and merged in your base, and `TaskChecksService` has `useSubprocess` (Teams 9). | done |
| 88 | `workflow-triggers` | 8B | a workflow makes cards | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-8B.md` | Slices 4 and 8 of this spec are approved and merged in your base (`cardEvents.ts` and the `agent` block with `runAgent` exist). | done |
| 89 | `workflow-triggers` | 9 | the limits hold | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-9.md` | Slice 8B of this spec is approved and merged in your base, and the block `agent` runs by `runAgent` (Teams 18B). | done |
| 90 | `workflow-triggers` | 10 | pause, and what deserves a warning | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-10.md` | Slice 9 of this spec is approved and merged in your base. | done |
| 91 | `workflow-triggers` | 11 | parallel paths really run together | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-11.md` | Slice 10 of this spec is approved and merged in your base. | done |
| 92 | `workflow-triggers` | 12 | the form of an answer, and the models of a block | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-12.md` | Slice 11 of this spec is approved and merged in your base. | done |
| 93 | `workflow-triggers` | 13 | a gate with a time and more than one approval | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-13.md` | Slice 12 of this spec is approved and merged in your base. | done |
| 94 | `workflow-triggers` | 14 | the canvas: zoom, fit, small map, what a block costs, and the agents | `workdocs/ai/specs/features/workflow-triggers/IMPLEMENTER-PROMPT-14.md` | Slice 13 of this spec is approved and merged in your base. | done |

# Prompt Studio

> **Approved** by the owner on 2026-12-31. A prompt with no project chosen belongs to the project `default`, so spec 1 needs the branch `account-login`.

A prompt IDE with functional parity with Promptmetheus (`workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md`). **v1 is all seven specs together**; there is no earlier release. Order is the table order: one is reviewed and merged before those that depend on it start. None has checks yet.

| # | Spec | What it is | Needs | State |
| --- | --- | --- | --- | --- |
| 1 | `prompt-studio-foundation` | plugin, project, prompt, one completion end to end | `account-login` | approved |
| 2 | `prompt-studio-editor` | messages, blocks, variants, variables, preview | 1 | approved |
| 3 | `prompt-studio-datasets` | datasets and execute for all variants | 2 | approved |
| 4 | `prompt-studio-completions` | rating, highlight, search, archive, list modes, versions, traceability | 2, 3 | approved |
| 5 | `prompt-studio-evaluators` | every picker type (length, regex, boolean, text, number, JSON, format, LLM, time, external), schema and cost; closes BUG-01 and BUG-03 | 4 | approved |
| 6 | `prompt-studio-dashboard-export` | dashboard, export, import | 3, 4, 5 | approved |
| 7 | `prompt-studio-code-evaluator` | code evaluator and sandbox | 5 (and the import of 6) | approved |

## Parity map

Each item belongs to one spec. Paths are under `workdocs/ai/analisys/assets/promptmetheus/` (third party, not committed).

| Item | Spec |
| --- | --- |
| Plugin, page, menu entry, guard (`app`) | 1 |
| Project pick, empty state (`video/001`) | 1 |
| Side menu: prompts and datasets with counts, search (`archery/02`) | 1 |
| Prompt create, rename, duplicate, delete (`archery/16`) | 1 |
| Details tab: created on, totals, inference cost, notes (`archery/01`) | 1 |
| Model picker: providers, favorites, search, context size (`archery/05`, `docs/models-02`) | 1 |
| Price per 1M tokens in the model bar (`docs/models-01`) | 1 |
| Parameters: token limit, temperature, top P, penalties, seed, reasoning, web search, JSON mode, stop (`archery/06`-`11`, `docs/models-01`) | 1 |
| JSON mode notice (`video/038`) | 1 |
| Cost range per completion (`docs/models-03`) | 1 |
| Generate one completion, stored, live, cancel (`video/024`) | 1 |
| Completion metrics: time, tps, tokens, cost, params (`docs/completions-01`) | 1 |
| System and user messages, collapse, copy, token counts (`archery/25`) | 2 |
| Blocks: add, insert between, rename, mute, delete, reorder (`docs/prompts-01`, `home-02`) | 2 |
| Variants: add, rename, clear, duplicate, delete (`archery/34`) | 2 |
| Copy control of a block header (`docs/prompts-02`) | 2 |
| Versioning on save of an executed variant (`video/031`) | 2 |
| Save shortcuts (`archery/25`) | 2 |
| Prompt and project variables, Variables tab (`docs/variables-01`) | 2 |
| Variable highlight, autocomplete, popover edit (`archery/26`, `docs/variables-02`) | 2 |
| Project panel: name, variables (`archery/14`, `docs/projects-01`) | 2 |
| Tab counts (`docs/variables-01`) | 2 |
| Preview with hash and copy (`archery/32`, `docs/prompts-03`) | 2 |
| Datasets: items, versions, search, counts and token statistics (`archery/22`, `docs/datasets-01`) | 3 |
| Prefix, suffix, affixation templates, item preview (`archery/24`, `docs/datasets-02`) | 3 |
| Dataset "used in prompts" (`archery/42`) | 3 |
| Data blocks fed by a dataset (`archery/29`, `30`) | 3 |
| Dataset rename and delete | 3 |
| Dataset menu: collapse, expand, delete all items (`archery/44`) | 3 |
| Execute for all variants (`docs/prompts-02`, `video/040`) | 3 |
| Four-level rating (`docs/completions-02`) | 4 |
| Rating colours on variants (`docs/completions-03`) | 4 |
| Highlight completions of a variant (`video/037`) | 4 |
| Completion search and rating filter (`archery/36`, `37`) | 4 |
| Archive and restore (`video/044`) | 4 |
| Delete one and all completions (`archery/40`) | 4 |
| List modes and collapse (`archery/39`) | 4 |
| Text or Markdown format, JSON code block, copy (`archery/38`) | 4 |
| Fragments trail with popover (`docs/completions-04`) | 4 |
| Completion prompt dialog with fingerprint (`docs/completions-05`) | 4 |
| Variant version history (`archery/41`) | 4 |
| Evaluator list, on/off, max 6, versions, executed mark (`docs/evaluators-01`-`04`) | 5 |
| Text evaluator (`archery/12`) | 5 |
| Length evaluator (`docs/evaluators-02`) | 5 |
| Number evaluator (`docs/evaluators-04`) | 5 |
| Automatic run and result popover on completions (`video/066`) | 5 |
| Regex evaluator (`archery/21`) | 5 |
| Boolean evaluator (`archery/21`) | 5 |
| JSON evaluator (`archery/21`) | 5 |
| Format evaluator (`archery/21`) | 5 |
| LLM judge evaluator (`archery/21`) | 5 |
| Time evaluator (`archery/21`) | 5 |
| External evaluator (`archery/21`) | 5 |
| Schema evaluator (owner addition) | 5 |
| Cost evaluator (our addition) | 5 |
| Dashboard: by model and provider, daily tokens and spend, totals, latest (`docs/dashboard-01`, `video/067`) | 6 |
| Export prompt TXT, CSV, XLSX, JSON with variable display (`docs/prompts-04`) | 6 |
| Export completions CSV, XLSX, JSON with options, and one completion (`docs/completions-06`) | 6 |
| Project export and import (`video/001`, `archery/20`) | 6 |
| Import Forge Project (`archery/20`, needs a sample file) | 6 |
| Code evaluator and sandbox (owner addition) | 7 |

Not mapped, cut by the owner from the model picker: type column, price column, sort by price, release date, model info link (a shortcut to registration or info may come later). Not mapped, by owner decision (our plugin only selects a model): the custom model form with its request preview (`docs/models-06`), provider and custom model registration, API keys, LiteLLM proxy (providers plugin); organizations, members, shared workspaces and "Move project" (team). Not mapped, not shipped by the reference: Endpoints (deploy). Every evaluator type of the picker is mapped, those it marks "soon" included (AD-208).

## Component map

Each component is built by one spec; later specs use it. The bases are listed in each plan.

| Component | Class | Spec | Folder |
| --- | --- | --- | --- |
| Side menu: project, search, prompts, datasets | compose | 1 | `plugins/prompt-studio/src/ui/components/side-menu/` |
| Model picker (context size) | extend | 1 | `plugins/chat/src/ui/components/model-selector/` |
| Model bar: model, price, parameters | compose | 1 | `plugins/prompt-studio/src/ui/components/model-bar/` |
| Cost estimate breakdown | compose | 1 | `plugins/prompt-studio/src/ui/components/cost-estimate/` |
| Tabs | compose | 1 | `plugins/prompt-studio/src/ui/components/editor/` |
| Details tab | compose | 1 | `plugins/prompt-studio/src/ui/components/details/` |
| Completion card with metrics | new | 1 | `plugins/prompt-studio/src/ui/components/completion-card/` |
| Message section (System, User) with token count | new | 2 | `plugins/prompt-studio/src/ui/components/message/` |
| Prompt block (text or data) | new | 2 | `plugins/prompt-studio/src/ui/components/block/` |
| Block menu | compose | 2 | `plugins/prompt-studio/src/ui/components/block-menu/` |
| Variant bar (version, active, rating colours, add) | new | 2 | `plugins/prompt-studio/src/ui/components/variant-bar/` |
| Variable highlight with popover | extend | 2 | `plugins/core/src/ui/components/text-editor/` and `plugins/prompt-studio/src/ui/components/variable-popover/` |
| Variables, prompt and project | compose | 2 | `plugins/prompt-studio/src/ui/components/variables/` |
| Project settings | compose | 2 | `plugins/prompt-studio/src/ui/components/project-settings/` |
| Preview view | compose | 2 | `plugins/prompt-studio/src/ui/components/preview/` |
| Fingerprint line | compose | 2 | `plugins/prompt-studio/src/ui/components/fingerprint/` |
| Dataset: details, affix, items | compose | 3 | `plugins/prompt-studio/src/ui/components/dataset/` |
| Affix templates | compose | 3 | `plugins/prompt-studio/src/ui/components/affix-templates/` |
| Four-level rating | new | 4 | `plugins/prompt-studio/src/ui/components/rating/` |
| Fragments trail with popover | new | 4 | `plugins/prompt-studio/src/ui/components/fragments/` |
| Sent prompt dialog | compose | 4 | `plugins/prompt-studio/src/ui/components/prompt-dialog/` |
| Version history | compose | 4 | `plugins/prompt-studio/src/ui/components/version-history/` |
| Evaluator list | compose | 5 | `plugins/prompt-studio/src/ui/components/evaluator-list/` |
| Evaluator form | compose | 5 | `plugins/prompt-studio/src/ui/components/evaluator-form/` |
| Dashboard | compose | 6 | `plugins/prompt-studio/src/ui/components/dashboard/` |
| Export prompt | compose | 6 | `plugins/prompt-studio/src/ui/components/export-prompt/` |
| Export completions | compose | 6 | `plugins/prompt-studio/src/ui/components/export-completions/` |
| Custom model form with request preview | out | - | owned by `plugins/providers`; we only select a model |
