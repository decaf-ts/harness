# pane

`DcfHarnessProvidersPaneComponent` (`ngx-decaf-harness-providers-pane`): what surrounds the form on the right
position of the providers section. It reads the state of `PROVIDERS_STATE` (`services/state.ts`):
`DcfHarnessProvidersService` by default.

- Inputs: `part` (`header` or `status`), `theme`, `className`, `uid`.
- `header`: name (renamed in place: Enter or leaving saves, Escape cancels), switch, connection test and its
  result, menu (`ngx-decaf-harness-menu`: Rename, Delete) with the library confirmation that names the sessions of the provider; it makes the
  section around it the `tabpanel` of the tabs.
- `status`: save notice, failed save with retry, failure of an action.
- A list of installed programs (`state.program`, the CLIs): the header has no test and no menu; it has what is
  known of the program, the command to run with a copy button when something is missing, and the switch in a
  settings row of the core plugin with its help.
- **Do not regress:** the switch listens to `changeEvent`; `checkedChange` also fires on first render.

It exists because no model or library component has these actions of a provider.

Proof: `layout/ProvidersLayoutModel.spec.ts` and `../../cli/ui/layout/CliLayoutModel.spec.ts`.

Spec: `pane.component.spec.ts`, run with `npm run test:frontend`.
