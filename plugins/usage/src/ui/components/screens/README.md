# screens

`DcfHarnessUsageScreensComponent` (`ngx-decaf-harness-usage-screens`): the attribution and, under it, the summary, with the saved
calls of the last 92 days. The page `/usage` and the usage section of the settings (`/settings/usage`) draw this same component.

- It reads `GET /ai/cost?from&to` once, when it is created, with `USAGE_COST_CLIENT` (`../../transport/cost.client.ts`), a token of
  the root because the page draws it outside the injector of the plugin. The days are local, never UTC.
- It has no title, button or card of its own. No budget, limit or guardrail is given: nothing serves them to it.
- It loads the charts: reach it only by a dynamic `import()` or from a lazy page.

Proof: `screens.component.spec.ts`, and `../../places.spec.ts` for the two places.
