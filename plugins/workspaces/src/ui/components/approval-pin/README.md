# approval-pin

`ngx-decaf-harness-workspaces-approval-pin`: the rows of the optional PIN of approvals, inside the
Workspace card of Settings > General: Enable PIN, PIN length and the PIN (create, change, remove).
No inputs and no outputs.

- Off by default. On needs a saved PIN: turning it on without one opens the form that creates it.
- `GET /workspace-settings/pin` answers `{ enabled, saved, length }`; `PUT` takes
  `{ enabled, pin, currentPin }`, an empty `pin` removes it. The length is `approvalPinLength` of
  `PUT /workspace-settings`; a saved PIN keeps the length it was created with.
- The forms are models (`shared/models/ApprovalPinForm`) with the library PIN field, in a modal.
- Do not regress: the PIN is never kept in the browser, the server never answers its hash, and
  turning off, changing and removing ask the current PIN.

Contract spec: `approval-pin.component.spec.ts` (`npm run test:frontend`).
