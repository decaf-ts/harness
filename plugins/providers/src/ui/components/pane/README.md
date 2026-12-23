# pane

`DcfHarnessProvidersPaneComponent` (`ngx-decaf-harness-providers-pane`): what surrounds the form on the right
position of the providers section. It reads `DcfHarnessProvidersService`.

- Inputs: `part` (`header`, `key` or `status`), `theme`, `className`, `uid`.
- `header`: name (renamed in place: Enter or leaving saves, Escape cancels), switch, connection test and its
  result, menu (Rename, Delete) and the confirmation that names the sessions of the provider.
- `key`: under the form, that a key is stored.
- `status`: save notice, failed save with retry, failure of an action.
- **Do not regress:** the switch listens to `changeEvent`; `checkedChange` also fires on first render.

It exists because no model or library component has these actions of a provider.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
