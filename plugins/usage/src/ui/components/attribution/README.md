# attribution

`DcfHarnessUsageAttributionComponent` (`ngx-decaf-harness-usage-attribution`): what the calls cost, by project, model, task and
agent. It only draws. Inputs: `rows`, `loading`, `error`, `budget`, `providerLimits`, `guardrails`, `theme`, `className`, `uid`.

- Numbers, the spend in time (day, month, quarter), the five first projects and models, the spend of each project by day, the
  tree of projects, tasks and agents, the table of projects and models, and the export to CSV and JSON.
- Budget, guardrails and limits show only with their own data; a guardrail that is absent has no line.
- `ngx-decaf-apex-line-chart` and `ngx-decaf-apex-bar-chart` draw the charts, one for each currency: two currencies never go in
  one chart. By day, the budget is a second line of the chart of its currency.
- The sums are functions of `../../helpers/`: `attribution.ts`, `charts.ts`, `export.ts`, `period.ts`.
- No title of its own: the page or the tab has it. The titles of the cards are of level two.

Native elements, and why:

- `table`: `ngx-decaf-table` takes a model and a repository and adds search, filter and paging; it draws no plain rows.
- `details` and `summary`: the library has no part that opens and closes.
- `p`, `ul`: text and lists.

**Do not regress**

- `ngx-decaf-empty-state` draws its `title` as a heading of level one, whatever the page: give it `subtitle`.
- `ngx-decaf-badge` and `ngx-decaf-card` take the test id on the host.
- An apostrophe before `=`, `+`, `-` and `@` in the CSV keeps a spreadsheet from running a cell.

Proof: `attribution.component.spec.ts`.
