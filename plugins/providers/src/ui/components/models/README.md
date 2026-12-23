# models

`DcfHarnessProvidersModelsComponent` (`ngx-decaf-harness-providers-models`): the models of the provider on
screen. It has no inputs and works on `DcfHarnessProvidersService`.

- "Fetch available models" adds the unknown ones at the end, turned off; it changes and removes nothing.
- "Add model" and the pencil open the harness modal with `CustomProviderModel` drawn by the renderer; Delete is
  in the window, with confirmation.
- A row has a drag handle (`ion-reorder`; arrows on the keyboard), name, context window and vision tags, test,
  edit and switch. With more than 8 models there is a search, and the order is fixed while it filters.

It exists because no library control edits a list of records with these actions: `ngx-decaf-fieldset` rows
hold only a title, a description and a popover.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
