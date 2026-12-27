# Runners page

`HarnessRunnersPage` (`ngx-decaf-harness-runners-page`) draws the runner catalogue of the runners
plugin: the runner cards, their health and readiness state, and the actions to refresh the list,
register an external CLI runner and assign a runner. It is presentational: the host passes the
catalogue snapshot through inputs and handles the action outputs. No route or slot draws it today.

- Inputs: `catalog`, `runners`, `snapshot`, `loading`, `error`, `pending`.
- Outputs: `refresh`, `registerRunner`, `assignRunner`, `assign` and the per-runner actions
  declared by the page.
- Shared types: `plugins/core/src/ui/api/cost-types.ts`.
- Specs and stories sit beside the page.

Run the specs from the repository root:

```bash
npm run test:frontend -- '../../../plugins/runners/src/ui/components/harness-runners/**/*.spec.ts'
```
