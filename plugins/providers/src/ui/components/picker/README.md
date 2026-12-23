# picker

`DcfHarnessProvidersPickerComponent` (`ngx-decaf-harness-providers-picker`): dialog with search, select all
and one switch per listed model, on the shared `ngx-decaf-harness-modal`. Each is a
`ngx-decaf-harness-settings-item`: the id is its label and the name its helper.

- `models`: what the provider listed. `current`: ids already in the list; empty checks every model.
- `confirmEvent`: the checked ids. The caller applies them.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
