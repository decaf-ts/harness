# screens

`DcfHarnessUsageScreensComponent` (`ngx-decaf-harness-usage-screens`): the attribution and, under it, the summary, with
the saved calls of the last 92 days. The page `/usage` and the usage section of the settings (`/settings/usage`) draw the
same layout `UsageLayoutModel` and so this same component.

- It reads `GET /ai/cost/groups?from&to` (the calls equal where the screens group them, added up by the server) and
  `GET /ai/cost/page?from&to&page=1&limit=50` (the first page of calls and the total) together once, when it is created,
  and again on Retry (`load()`), with `USAGE_COST_CLIENT` (`../../transport/cost.client.ts`), a token of the root because
  the page draws it outside the injector of the plugin. A failure of either fails the two as one, on the card of the
  attribution. The days are local, never UTC. It never asks `GET /ai/cost?from&to` while opening.
- The groups go to the attribution; the page of calls and the total go to the summary. Show more asks the next page
  (`more()`); a row already on screen, by its `id`, is not repeated when a call recorded meanwhile moves the pages, and a
  short page (the last one) makes `total` the rows read so Show more goes away even if the server total rose meanwhile; a
  failed page keeps the rows and says why. Page 1 is read again only by opening the screen or Retry.
- The title line (title, Export CSV, Export JSON, and the text naming the 92 days) comes from `UsageLayoutModel`, not from
  this component. The two buttons of `UsageHeadingHandler` are disabled while there are no groups and while the export is
  reading; the component registers itself in `UsageHeadingHandler.screens` and leaves on destroy. `exportRows(format)`
  reads every call of the range (`GET /ai/cost?from&to`) only when a button is pressed and downloads them; a failure is a
  toast.
- It has no title, button or card of its own. No budget, limit or guardrail is given: nothing serves them to it.
- It loads the charts: reach it only by a dynamic `import()` or from a lazy page.

Proof: `screens.component.spec.ts`, and `../../places.spec.ts` for the two places.

## As the view Usage of the orchestration page

With `workspaceId` and `sessionId` (both `input<string | null | undefined>(undefined)`), and
`workspaceId` not `undefined`, the same component is the view Usage (`orchestration.view`, panel
`usage.orchestration`, order 40). It reads `HarnessUiApi.boardUsage(sessionId)` and the agent names
(`HarnessUiApi.agents()`, falling back to an empty map) together, at the start, when an input
changes and again at each `BOARD_UPDATES` update; an old answer never replaces a newer one. It does
not join `UsageHeadingHandler.screens` (that joining, with its `onDestroy`, happens in `ngOnInit`
for the ordinary screens only), does not draw the summary nor Show more, and gives the attribution
its `orchestration` and `agentNames` inputs. A failure shows the danger alert with
`harnessErrorMessage` and keeps what was on screen. With no orchestration open (`sessionId` null) it
draws `ngx-decaf-harness-settings-empty` inside a card (`usage-orchestration-empty`,
`harness.ai.usage.orchestration.empty`) and reads nothing. Without `workspaceId` nothing changes.

Proof: `screens.component.spec.ts`.

