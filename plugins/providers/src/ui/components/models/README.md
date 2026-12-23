# models

`DcfHarnessProvidersModelsComponent` (`ngx-decaf-harness-providers-models`): the `models` field of the
model `CustomProvider`, drawn by the renderer. The library has no control that edits a list of records
in place. Its `@uielement` has `fullWidth: true`, so the settings form gives it the whole width: it is its
own `ngx-decaf-harness-settings-section`, titled by `label`.

- One row per `CustomProviderModel`; the labels come from its metadata. The list is the value of the form
  control it receives, and its validator replaces the ones of the library.
- "Fetch available models" sends what the form holds, saved or not, and opens `picker`.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
