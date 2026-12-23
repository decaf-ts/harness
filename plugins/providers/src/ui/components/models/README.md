# models

`DcfHarnessProvidersModelsComponent` (`ngx-decaf-harness-providers-models`): the models of the provider on
screen. It has no inputs and works on `DcfHarnessProvidersService`.

- "Fetch available models" adds the unknown ones at the end, turned off; it changes and removes nothing.
- "Add model" and the pencil open the harness modal with `CustomProviderModel` drawn twice by the renderer:
  the basic fields, and under a closed `<details>` the advanced ones (open when one has a value or an error).
  One Save reads both. Delete is in the window, with confirmation; the last model can be deleted.
- A row has its name, the "Default" badge, context window and vision tags, and the buttons default (a star,
  `aria-pressed`), test, edit and delete, then the switch. With more than 8 models there is a search.
- The rows are in the infinite list of the settings (`ngx-decaf-harness-settings-rows`).
- The default is the one of the whole application (`PUT /providers/default`), one provider and one model. Only a model that is
  on, of a provider that is on, can be it. The server clears it when that model is deleted or turned off, so it is read
  again after every save.
- A deleted model comes back, turned off, on the next "Fetch available models": nothing remembers it.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
