# Usage and budgets: what must not be lost

- Date: 2026-12-29
- `P` is the product plan, `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section. `U` is the image `usage`, `C` the image `usage-cost`. `T` is `workdocs/ai/specs/features/teams/COVERAGE.md`; `F` is the usage of the fork, by behaviour. The last column is a slice of `plan.md`, a named spec, or the reason why it does not fit.

| Item | Where | State in the code today | Lands in |
| --- | --- | --- | --- |
| Overview: today, month, tokens, savings of the cache | P 5.8, U, C | drawn; the cache as a share, no money | S4; money S5 |
| Daily spend with the line of the budget | P 5.8, U | drawn, the line has no data | S4 |
| By project, model, agent | P 5.8, U, C | project and model drawn, by id | names S4; agent S5 |
| Projected end of the month against the limit | C | drawn, with no limit | S4 |
| Period and provider | U, C | 92 days fixed | S4 |
| Spend of each conversation, down to the turn; the most expensive | P 5.8 | a list of calls | S5 |
| Cost by agent, for each finished task; waste of the tries | P 5.8, 5.8.1 | in one orchestration only (`teams` S16) | S5 |
| Limits: installation ("workspace"), project, provider | P 5.8, U, C | stored, by a request made by hand; no month | S1, S4 |
| Limits: agent, run | P 5.8, U, C | absent | S2, S4 |
| Limit: task | P 5.8.1, C | `teams` S14 | the one for each task S2 |
| Limit of a day | F | absent | S1, S4 |
| Alert at a share of the limit, in the page | P 5.8, U, C | a state in the answer, told to nobody | S3, S4 |
| Alert by e-mail | C | the program sends no mail | does not fit |
| Stop, or ask | P 5.8, U | stop in `teams` S14 | ask S2 |
| Fallback to a cheaper model | P 5.8, 5.12, U, C | reserves used on a failure only | S2, only a reserve that costs less |
| Ask before something expensive | U | absent | S7, by the estimate of the request |
| Checked before each call; what was done is kept; the task goes on later | P 5.8 | `teams` S14 | S1, S2 keep it |
| Cost preview in the composer | P 5.8 | absent | S7 |
| Cost preview before a branch of the graph | P 5.8, C | `projectCost`, `teams` S15B | the graph `teams` S15B; the card of a task S7, by the same function |
| `usageWidget`: a view of cost of a plugin in the page | P 7.1 | two entries with a label and a text and no view (`plugins/usage/src/backend/bundle.ts`), drawn by the summary only when a catalogue is given, which the page does not do | does not fit here: no plugin gives a view of cost today; the slot is made with the first one that needs it. Told to the owner |
| Changes of a limit: who, when, before, after | P 5.8, C | absent | S3, S4 |
| Export CSV and JSON | P 5.8, U, C | built (`plugins/usage/src/ui/helpers/export.ts`) | name, billing code and try S6 |
| Invoices, billing codes | P 5.8, U, C | absent | S6; the code is written in the project (`projects-page` S6) |
| Stored call with its price, for ever | P 5.8.1, 8.10 | built (`src/backend/core/cost/CostRow.ts`) | the try S5 |
| `retryOf` | P 5.8.1, 8.10 | absent | S5, as the number of the try: the same conversation goes on, so there is no other run to point at |
| `runnerId`, and cost by runner | P 5.8.1, C | the program belongs to the provider (`T`, section 4) | does not fit apart: by provider (S4) |
| Table project → task → agent with tokens, model, cost, retries, cost for success, budget | P 5.8.1, C | tree with calls and cost | tokens and budget S4; the others by agent S5 |
| Limits of use of each provider beside the spend | P 5.8.1, C | read (`plugins/usage/src/backend/UsageAccountsService.ts`), not drawn | S4 |
| Requests per minute; memory of the graphics card | C | not read | does not fit: nothing gives them |
| Budget in the information of a conversation | - | drawn (`plugins/workspaces/src/ui/components/conversation`) | goes on; its numbers become of the month (S1) |
| Meter of the budget in the rail | P 4.2, 8.5 | the rail is the menu of the library | does not fit: the alert is over the tabs and in a toast (S3, S4), by `SCREENS.md` |
| Creator mode | P 5.8, U | its own plugin | P 5.9, not of this page |
| Budgets as a section of the settings | P 5.10 | the usage section draws the same screens | S4 |
| A cost that is not complete is not shown as if it were | F | `priceKnown` | S1, S4, S6 |
