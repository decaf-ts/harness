# summary

`DcfHarnessUsageSummaryComponent` (`ngx-decaf-harness-usage-summary`): the widgets the plugins registered and one line for each
call. It only draws. Inputs: `rows`, `total`, `names`, `moreError`, `moreLoading`, `loading`, `error`, `catalog`,
`usageWidgets`, `theme`, `className`, `uid`. The project, task and agent columns show `names` by id (`nameOf`); an id
with no name stays the id. Outputs: `retryEvent`, when Retry is pressed in the card of the calls; `moreEvent`, when Show more is pressed
(to read the next page of calls).

- Two settings cards: the widgets (`harness.ai.usage.widgets`), only with widgets, as badges; and the calls
  (`harness.ai.usage.calls`), with the badge `usage-summary-calls` naming `total` (the rows given when `total` is absent), then
  the table of every row given, the most recent first as the server gives them, and Show more (`usage-summary-more`). Show
  more is drawn while `rows().length < total()` and stays off while `moreLoading` is true, so each press reads one page.
- A failed page keeps the rows: when `moreError` is set, its text is drawn after the rows (`usage-summary-more-error`) and Show
  more asks again when pressed. Nothing is asked again by itself.
- While `loading` or with `error`, the card of the calls draws the spinner or the alert with Retry; with neither and no call,
  an empty state in a live region (`data-slot="empty"`, `role="status"`).
- The names of the usage widgets of `catalog` and `usageWidgets` show as badges.
- No title of its own: the page or the layout above has it. It is a table, not a `settings-rows` list.

Native elements, and why: `table`, because `ngx-decaf-table` takes a model and a repository and draws no plain rows; `ul`
for lists.

**Do not regress:** `ngx-decaf-empty-state` draws its `title` as a heading of level one: give it `subtitle`.

Proof: `summary.component.spec.ts`.
