# list

`DcfHarnessProvidersListComponent` (`ngx-decaf-harness-providers-list`): the registered providers, with
test, edit, remove and set default. The bottom position of `ProvidersLayoutModel`.

- A `ngx-decaf-harness-settings-section` with one `ngx-decaf-harness-settings-item` per provider and, for an
  enabled one, a second row for its default model. Load error and empty list are rows too. The buttons are
  `ngx-decaf-button` with the library colours.

- It has no inputs: the state and the requests are in `services/providers.service.ts`, shared with the
  form. Edit puts the provider in the form.
- Remove opens a dialog that names the sessions that run on the provider.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
