# screens

`DcfHarnessUsageScreensComponent` (`ngx-decaf-harness-usage-screens`): the Usage screen with its tabs — Overview
(attribution and summary), Conversations (the conversations of the period with what each cost), Agents (cost of each
agent, finished tasks, cost of each and tries again), Budgets (every limit of the installation or of a project, and
its changes) and Statement (one month by project, with its billing code and a total for each currency) — and the window
that changes a limit. The page `/usage` and the settings section `/settings/usage` draw the same `UsageLayoutModel` and
so this same component. The layout gives `routed: true`; the tabs read and write the address only when the path is
`/usage`, and keep the open tab and project in memory in the settings.

- Reads together `GET /ai/cost/groups?from&to` and `GET /ai/cost/page?from&to&page=1&limit=50` (the first two fail as
  one, as before), `GET /ai/cost/names?from&to` (`HarnessCostClient.names`), `GET /ai/budgets` (`HarnessUiApi.budgets`)
  and `GET /usage/accounts` (`UsageAccountTransport.accounts`, token `USAGE_ACCOUNT_TRANSPORT` provided in the root with a
  factory like `USAGE_COST_CLIENT`). A failure of the names, the budgets or the accounts leaves its part absent. The
  budgets tab shows its own failure with Retry; when the item `Budget` changes, only the budgets are read again.
- Conversations and Agents read when their tab is opened the first time, once by key (`period|project` for conversations,
  `period` for agents): going back to Overview and returning reads nothing again; a new period or project reads again
  and closes the conversation open.
  Conversations reads `HarnessCostClient.sessions(range, project, page, 50)` (page 2 on Show more; the project select in
  the card head calls it again when changed, `null` means all projects). A second summary below the table, `kind="calls"`
  (`usage-sessions-calls`), shows the calls of the conversation opened by `sessionEvent`, read with
  `HarnessCostClient.page(range, page, 50, sessionId)` (Show more reads the next page; Retry opens it again). Agents reads
  `HarnessCostClient.agents(range)` and gives the summary the month limit of each agent from the company layer of the
  budgets (`agentLimits`, when the cap is positive). Statement reads `HarnessCostClient.statement(month)` when its tab
  is opened and again when the month changes: the select in the card head offers the present month and the eleven before
  (`usage-statement-month`), the summary draws `kind="statement"` with its total row for each currency, Retry reads the
  chosen month again, and an error says `harness.ai.usage.error`.
- The period is `7`, `14`, `30` or `92` days (92 when absent) and the provider is chosen from those in the calls. A
  change reads the calls again; the provider filters the rows on the client. Today, month to date and the projection
  always read the day and the month of every provider: when the period is shorter than the days gone in the month,
  `groups` is read also from the first day of the month and given to the attribution as `monthRows`; with a provider
  chosen and no extra month read, the unfiltered `groups` go to it. A name that is not there shows its id:
  `attributionOf`, `breakdownOf`, `drilldownOf` and `spendCharts` keep ids and the templates use `nameOf(kind, id)`.
- The alert banner over the tabs takes the worst alert of `GET /ai/budgets` (a `hard-stop` before a warning), says
  "and N more" and opens the budgets tab.
- Budgets: scope select (`All projects` and each project, from the address in `/usage`), the limits card with a line for
  each limit (`None` when absent), the limits of providers and agents, the projects with a limit (the ones at alert
  first, a click chooses one) and the card Changes read by page with `HarnessUiApi.changes("budget", <subject>, page, 10)`.
  A change of the scope during a read starts the read of the new subject and drops the old answer.
- The window "Change" (`ngx-decaf-harness-modal`) edits the layer of the scope shown. Save sends one `PUT /ai/budget`
  with the scope and only the fields that differ from the values read when the window opened; an emptied field is
  `null`; `limit` and `currency` go together when one changed; `providerCaps` and `agentCaps` go whole and only when
  they changed. Numbers are validated with the decimal mark of the language; an invalid field shows
  `harness.ai.usage.budget.notNumber` beside it and sends nothing. A refusal shows in the alert and what was typed
  stays. A budget change elsewhere while the window is open keeps what was typed.
- The title line (title, Export CSV, Export JSON, and the text naming the periods) comes from `UsageLayoutModel`.
  `UsageHeadingHandler` disables the export buttons while there are no groups or the export is reading; with Statement
  open they are on with the lines of its month. `exportRows(format)` writes the loaded statement
  (`harness-statement-<YYYY-MM>.csv` or `.json`) while Statement is open, else reads every call of the chosen period only
  when pressed, with the project names, their billing codes and the try of each call (`downloadUsage`).
- It loads the charts and the modal: reach it only by a dynamic `import()` or from a lazy page.

Proof: `screens.component.spec.ts`, `../../places.spec.ts` for the two places, `../../helpers/address.spec.ts`.

## As the view Usage of the orchestration page

With `workspaceId` and `sessionId` (`input<string | null | undefined>(undefined)`) and `workspaceId` not `undefined`,
the component keeps what slice 16 of `teams` gave it: there is no tab, alert, period, budget, modal or address. It reads
`HarnessUiApi.boardUsage(sessionId)` and `HarnessUiApi.agents()` together, at the start and at each `BOARD_UPDATES`
update, does not join `UsageHeadingHandler.screens` nor draw the summary, and gives the attribution `orchestration`
and `agentNames`. A failure shows the danger alert with `harnessErrorMessage`; with `sessionId` null it draws the empty
state `usage-orchestration-empty` and reads nothing.
