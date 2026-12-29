# Board columns and sources: what must not be lost

- Date: 2026-12-29
- `S` and a number is a slice of `plan.md` here (S6 is 6 and 6B); `Teams` and a number, a slice of `workdocs/ai/specs/features/teams/plan.md`; a name in code style, another spec that exists.
- Source: `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section, and its images `board` and `integrations`.

## 1. Board (5.4)

| Item | State in the code | Lands in |
| --- | --- | --- |
| project in the bar | scope of the board | Teams 1, 4C |
| sprint | none; a task has no sprint | S5 and S6: the label `sprint: <name>`, and the filter by label |
| filter by agent, by source | Teams 4C, over the cards on screen | Teams 4C; in the server, S5 |
| filter by text | none | S5 |
| cost today | Teams 4C, summed by the page | Teams 4C; by the server, S5 |
| Sync | a button for each source, `BoardService.intake` | S6, S7 |
| New task | window of Teams 1 | Teams 1; the subtask, S5 |
| columns Intake, Planned, In progress, Review, Done | six, with Blocked; names in the catalogue | Teams 1; S1, S2 |
| configurable via settings | none | S3, S4 |
| source columns added by plugins | announced, read by nobody | S1 (`accepts`, `sourceId`) |
| `...` of a column | none | S4 |
| number of a column | cards on screen | S5 (`total`) |
| card: id, priority, source, title, agent, progress, cost, state, blockers | drawn | Teams 1 and 3; progress counted by the server, S5 |
| card: elapsed | none | S5 (`startedAt`); last activity, Teams 13 |
| card: labels, "imported 8m ago" | none | S5, S6 |
| card: Decompose, Plan | the lead divides (Teams 5), plan again (Teams 15) | Teams 5, 15; by hand on the card, S5 "Divide" |
| card: money estimate, "est $2.10" | the estimate of Teams 15 is in minutes | S9, by `projectCost` of Teams 15B |
| card: comments, reviewers and what they left open, result of the checks ("a11y 98"), time it took | none on the card; checks and reviews in the drawer, Teams 11 | S9 |
| drawer | - | Teams 11, 12, 14 |
| move by drag and by keyboard | the library has both | Teams 1, 3; S2. The keys of the library (Space, arrows, Enter), as Teams 1 decided; `Cmd` or `Ctrl` with up and down, S9 |
| finished cards put away | Teams leaves it to this spec | S5 |
| paste ticket URLs | none | S6, S7 |
| GitHub issue import | by a route, 100 of one repository | S6 |
| empty, loading, error with retry | drawn | Teams 1; no result of a filter, S5 |
| offline (local persistence) | the store is local; with the server away the page keeps what is on screen | nothing to do: `load` keeps `view` |
| permission-denied for non-members | one person, no accounts | no state to draw; the refusal to a limited device is shown with its reason, S2, S4, S7 |
| running card animates softly, still with reduced motion | badge and text, no movement | S9 |

## 2. Projects and extension points

| Item | Where | Lands in |
| --- | --- | --- |
| board columns scoped to a project | 5.3.1 | S3 |
| `boardColumn { id, title, order, accepts }` | 7.1 | S1; `accepts` is one status |
| `boardSource { id, title, sync, mapping }` | 7.1 | exists (`BoardSourceRegistry`); mapping S6 |
| a plugin adds "Blocked on design" without touching the page | 8.3 | S1, S2 |
| model of a task: column, estimate, actual cost | 8.3 | status and `columnId`, S1; cost rows, Teams 14 |
| `toolbarAction` on the board | 7.1 | S9, as the slot `board.toolbar` |

## 3. Integrations (5.7.2, image `integrations`)

| Item | Lands in |
| --- | --- |
| address, account, key masked and in the vault, Replace | S6, S7 |
| test connection, state, last sync | S6, S7 |
| scope user or project | S6, S7: all projects, or one |
| project keys, JQL | S6, S7 |
| direction two-way, pull, push | S6 reads, S8 writes |
| create a task of each new issue | S6 |
| write status back | S8, Jira; S10, GitHub |
| push evidence as a comment, "Diff + logs + cost summary" | S8: checks, files, cost and the start of the report; S10: the change and the logs, by a switch of the person |
| status mapping with action | S6, S7: none, run, stop, archive. Pause is stop |
| unmapped statuses left out and in the log | S6 |
| field mapping | S6, S7: title, description, priority, labels, sprint; the id is not a choice |
| recent sync with reasons | S6, S7 |
| GitHub: issue or pull request, label filters, linked pull request, checks | labels on the card S6; filter by labels S11; only issues are cards; the pull request of a card and its checks, `pull-request-follow` |
| GitLab | S11 |
| Linear, Zendesk | S12 |
| Slack | S13, a plugin of its own |
| list at the left with groups and search | S7 with tabs, S11 as the base |
| webhooks | the entry of GitHub exists in the settings of Git; `workflow-triggers` 6 uses it |

## 4. Faults found on the way

| Fault | Proof | Lands in |
| --- | --- | --- |
| two issues with one number in two repositories are one card | `plugins/board-github/src/provider.ts`, `intake` gives only the number; `BoardService.intake` compares source and that | S6 |
| two readings at once make two cards of one ticket | `BoardService.intake` reads the list, then creates with a random id | S6 |
| tickets that change after 100 newer ones are never seen | `DEFAULT_JQL` orders by creation, one page | S6 |
| a ticket left out has no reason | `BoardIntakeResult.skipped` is a number | S6 |
| a card with no visible column for its status is on no board | `BoardService.view` leaves out a card with no column | S3, the base column comes back |
| the calls of a lead have no `taskId` | `src/backend/core/cost/CostRow.ts`; Teams 14, `taskOfRow` | S5, S8 |
