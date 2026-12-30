# attribution

`DcfHarnessUsageAttributionComponent` (`ngx-decaf-harness-usage-attribution`): what the calls cost, by project, model, task and
agent. It only draws. Inputs: `rows`, `monthRows`, `names`, `loading`, `error`, `budget`, `guardrails`, `providerLimits`,
`providerBalances`, `projectBudgets`, `period`, `periods`, `provider`, `providers`, `orchestration`, `agentNames`, `theme`,
`className`, `uid`. Outputs: `retryEvent`, `editBudgetEvent` (Edit opens Budgets), `periodEvent`, `providerEvent`.
The screens give `orchestration` (`OrchestrationUsage`) and `agentNames` (`Record<id, name>`) only as the view Usage of the
orchestration page; the ordinary screen leaves both at their defaults.

- The overview is the first settings card (`usage-cost-overview`, title "Overview"): the number of calls (the sum of the `calls`
  of the groups, one for a call), the total of each currency, the tokens, the average, today (with `{percent}% against
  yesterday` from `monthRows` when given), month to date (with the budget limit when `budget` is given), the cache savings
  and the projection (with `{amount} under/over the limit` with a budget). The head of the card holds the period and
  provider selects (`usage-period`, `usage-provider`, `[disableClear]="true"`). With no calls
  it draws one empty state (`usage-cost-empty`); while reading, the card draws its spinner, and on failure its alert with Retry.
  Everything under it is drawn only while there is neither wait nor failure.
- The spend in time (day, month, quarter), the five first projects and models, the spend of each project by day, the tree of
  projects, tasks and agents and the table of projects and models are settings cards with their title above.
- Budget, guardrails and limits are settings cards and show only with their own data; a guardrail that is absent has no
  line, and with no month limit the budget card and its cap/alert lines are absent (a per-run or ask-above rule of its own
  still shows). The budget card's Edit button (`usage-budget-edit`) emits `editBudgetEvent`. The "Ask before an expensive
  request" line is on when `askAbove` is set, with its amount, whatever the cap action is. Provider limits show each `ok`
  account window (`<provider> · <window>`, `usedPercent`), and balances show as text from `providerBalances`
  (`{amount} left`).
- The tree draws input and output tokens for every node (`nameOf` resolves project, task and agent names; a missing
  name keeps its id); a project with an entry in `projectBudgets` shows its limit with a small progress bar. The
  breakdowns and the attribution table also write names through `nameOf`.
- The export buttons (CSV and JSON) are in the title line of the layout; `exportRows` of the screens reads every call of the
  range when pressed and downloads them.
- `ngx-decaf-apex-line-chart` and `ngx-decaf-apex-bar-chart` draw the charts, one for each currency: two currencies never go in
  one chart. By day, the budget is a second line of the chart of its currency.
- The sums are functions of `../../helpers/`: `attribution.ts`, `charts.ts`, `export.ts`, `period.ts`.
- No title of its own: the layout above has it. The titles of the cards are of level two.
- **With `orchestration`** the overview keeps the total, tokens, the average, the cache savings and adds the cost of each
  finished task (`usage-cost-per-finished`), without today, month to date nor projection; after it, in place of the charts,
  the tree, the attribution table, the budget and the limits, it draws three cards with a table each, in order:
  `usage-orchestration-tasks` (task, state `harness.board.status.<status>`, calls, input, output, cost, tries, review
  rounds; a row with no task reads `noTask`), `usage-orchestration-agents` (the agent name, its id when deleted, or
  `noAgent`) and `usage-orchestration-models` (model, provider, calls, input, output, the share of the cache and the cost
  for a million tokens, from `byKey` and `modelFacts` of `../../helpers/attribution.ts`). The sums by task, by agent and by
  model add up to the same total.

Native elements, and why:

- `table`: `ngx-decaf-table` takes a model and a repository and adds search, filter and paging; it draws no plain rows.
- `details` and `summary`: the library has no part that opens and closes.
- `p`, `ul`: text and lists.

**Do not regress**

- `ngx-decaf-empty-state` draws its `title` as a heading of level one, whatever the page: give it `subtitle`.
- `ngx-decaf-badge` and `ngx-decaf-card` take the test id on the host.
- An apostrophe before `=`, `+`, `-` and `@` in the CSV keeps a spreadsheet from running a cell.

Proof: `attribution.component.spec.ts`.
