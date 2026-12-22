# list

`DcfHarnessProvidersListComponent` (`ngx-decaf-harness-providers-list`): the registered providers, with
test, edit, remove and set default. The bottom position of `ProvidersLayoutModel`.

- It has no inputs: the state and the requests are in `services/providers.service.ts`, shared with the
  form. Edit puts the provider in the form.
- Remove opens a dialog that names the sessions that run on the provider.

Proof: `layout/ProvidersLayoutModel.spec.ts`.
