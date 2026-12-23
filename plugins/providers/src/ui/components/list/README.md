# list

`DcfHarnessProvidersListComponent` (`ngx-decaf-harness-providers-list`): the providers screen, the one
position of `ProvidersLayoutModel`. It has no inputs: state, saves and requests are in
`services/providers.service.ts`.

- Title, text, refresh and "Add provider" outside one card.
- Left: the providers as tabs (`role="tab"`, arrows, Home, End), each with a status dot that has a text for
  screen readers.
- Right: name (renamed in place), switch, connection test, menu (Rename, Delete), the form of the model
  `CustomProvider`, the models and the save notice.
- Delete opens a dialog that names the sessions that run on the provider. A draft is just discarded.

It exists because the tabs with a status, the header actions and the removal have no model or library
component: `ngx-decaf-tab` draws only a title and an icon per tab.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
