# picker

`DcfHarnessProvidersPickerComponent` (`ngx-decaf-harness-providers-picker`): dialog with search, select all
and one checkbox per listed model, on the shared `ngx-decaf-harness-modal`.

- `models`: what the provider listed. `current`: ids already in the list; empty checks every model.
- `confirmEvent`: the checked ids. The caller applies them.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
