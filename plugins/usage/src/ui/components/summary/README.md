# summary

`DcfHarnessUsageSummaryComponent` (`ngx-decaf-harness-usage-summary`): the totals of each currency and one line for each call. It
only draws. Inputs: `rows`, `loading`, `error`, `catalog`, `usageWidgets`, `theme`, `className`, `uid`.

- While `loading`, a spinner with its text; with `error`, an alert; with neither and no call, an empty state in a live region.
- The names of the usage widgets of `catalog` and `usageWidgets` show as badges.
- No title of its own: the page or the tab has it.

Native elements, and why: `table`, because `ngx-decaf-table` takes a model and a repository and draws no plain rows; `ul`, `dl`
and `p` for lists and text.

**Do not regress:** `ngx-decaf-empty-state` draws its `title` as a heading of level one: give it `subtitle`.

Proof: `summary.component.spec.ts`.
