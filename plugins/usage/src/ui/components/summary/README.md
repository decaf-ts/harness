# summary

`DcfHarnessUsageSummaryComponent` (`ngx-decaf-harness-usage-summary`): the widgets the plugins registered and one table of
calls, conversations, agents or the statement of a month, by `kind`. It only draws. Inputs: `kind` (`"calls" | "sessions" |
"agents" | "statement"`, default `"calls"`), `rows`, `lines`, `statement`, `month`, `agentLimits`, `total`, `names`, `moreError`,
`moreLoading`, `loading`, `error`, `catalog`, `usageWidgets`, `theme`, `className`, `uid`. The project, task and agent columns
show `names` by id (`nameOf`); an id with no name stays the id. Outputs: `retryEvent`, when Retry is pressed in the card;
`moreEvent`, when Show more is pressed (to read the next page); `sessionEvent`, with the id of the conversation opened or
closed into its calls (`null` closes it).

- Two settings cards: the widgets (`harness.ai.usage.widgets`), only with widgets, as badges; and the table of the kind
  (`harness.ai.usage.calls`, `sessions.title`, `agents.title` or `statement.title` with its month), with the badge
  `usage-summary-calls` naming `total` (the lines given when `total` is absent), the head slot `[summaryHead]`, and Show more
  (`usage-summary-more`). Show more is drawn while fewer lines than `total` and stays off while `moreLoading` is true, so each
  press reads one page. The statement has no badge.
- `calls`: the table of every row given, the most recent first as the server gives them; a row without a known price says so
  beside the known amount. `sessions`: name, project, calls, input and output tokens, cost, last call. The name is a clear
  button (`usage-session-toggle-<id>`, `ariaExpanded`) that emits `sessionEvent`; a deleted conversation has a "deleted" badge,
  and one that is alive in a workspace has the open button (`usage-session-open-<id>`, external-link icon) that goes to
  `/workspace/<workspaceId>?sessionId=<id>`; a conversation with no title says `sessions.untitled`. `agents`: agent, calls,
  input and output tokens, cost, finished tasks, cost of each finished task, tries again and their cost (a dash when none);
  under the name, `ngx-decaf-progress` (`theme.meterBar`) when `agentLimits[agentId]` has a positive cap; a line with no
  `agentId` says `agents.noAgent`. `statement`: project (its name, its id or `statement.noProject`), billing code (dash when
  none), calls, input and output tokens, cost, one line for each project and currency; `tfoot` has one row for each currency
  with the total (`usage-statement-total-<currency>`); under the table, when `callsWithoutPrice` is above 0 over the totals,
  `budget.noPrice` (`usage-statement-no-price`). Its title names the chosen `month` (the statement's own when `month` is
  empty), plus `statement.untilToday` while it is the present month; an empty statement says `statement.none`.
- A failed page keeps the lines: when `moreError` is set, its text is drawn after the table (`usage-summary-more-error`) and
  Show more asks again when pressed. Nothing is asked again by itself.
- While `loading` or with `error`, the card of the table draws the spinner or the alert with Retry; with neither and no line,
  an empty state in a live region (`data-slot="empty"`, `role="status"`).
- The names of the usage widgets of `catalog` and `usageWidgets` show as badges.
- No title of its own for the page: the page or the layout above has it. It is a table, not a `settings-rows` list.
- Theme slots: `sessionName` and `agentName` on the first cell, `meterBar` on the agent limit bar, `note` under the statement
  for the calls without a known price; an override replaces only its sub-keys.

Native elements, and why: `table`, because `ngx-decaf-table` takes a model and a repository and draws no plain rows; `ul`
for lists.

**Do not regress:** `ngx-decaf-empty-state` draws its `title` as a heading of level one: give it `subtitle`; a deleted
conversation and one with no workspace have no open link.

Proof: `summary.component.spec.ts`.
