# attribution

`DcfHarnessUsageAttributionComponent` (`ngx-decaf-harness-usage-attribution`): what the calls cost, by project, model, task and
agent. It only draws. Inputs: `rows`, `loading`, `error`, `budget`, `providerLimits`, `guardrails`, `theme`, `className`, `uid`.
Output: `retryEvent`, when Retry is pressed in the card of the overview.

- The overview is the first settings card (`usage-cost-overview`, title "Overview"): the number of calls (the sum of the `calls`
  of the groups, one for a call), the total of each currency, the tokens, the average, today, month to date, the cache savings
  and the projection as plain numbers. With no calls
  it draws one empty state (`usage-cost-empty`); while reading, the card draws its spinner, and on failure its alert with Retry.
  Everything under it is drawn only while there is neither wait nor failure.
- The spend in time (day, month, quarter), the five first projects and models, the spend of each project by day, the tree of
  projects, tasks and agents and the table of projects and models are settings cards with their title above.
- Budget, guardrails and limits are settings cards and show only with their own data; a guardrail that is absent has no line.
- The export buttons (CSV and JSON) are in the title line of the layout; `exportRows` of the screens reads every call of the
  range when pressed and downloads them.
- `ngx-decaf-apex-line-chart` and `ngx-decaf-apex-bar-chart` draw the charts, one for each currency: two currencies never go in
  one chart. By day, the budget is a second line of the chart of its currency.
- The sums are functions of `../../helpers/`: `attribution.ts`, `charts.ts`, `export.ts`, `period.ts`.
- No title of its own: the layout above has it. The titles of the cards are of level two.

Native elements, and why:

- `table`: `ngx-decaf-table` takes a model and a repository and adds search, filter and paging; it draws no plain rows.
- `details` and `summary`: the library has no part that opens and closes.
- `p`, `ul`: text and lists.

**Do not regress**

- `ngx-decaf-empty-state` draws its `title` as a heading of level one, whatever the page: give it `subtitle`.
- `ngx-decaf-badge` and `ngx-decaf-card` take the test id on the host.
- An apostrophe before `=`, `+`, `-` and `@` in the CSV keeps a spreadsheet from running a cell.

Proof: `attribution.component.spec.ts`.
