# Integrations page

`HarnessIntegrationsPage` (`ngx-decaf-harness-integrations-page`) draws the integration bindings
of a project or workspace: the effective bindings, their source scope and credential reference,
and the add, override and remove actions through the harness API client. It is presentational
around the API service the host supplies through its inputs/providers. No route or slot draws it
today.

The scoped credential and integration panels are shared components in the core plugin
(`plugins/core/src/ui/undrawn/harness-scoped-credentials` and
`plugins/core/src/ui/undrawn/harness-scoped-integrations`). Specs and stories sit beside the page.

Run the specs from the repository root:

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/components/harness-integrations/**/*.spec.ts'
```
