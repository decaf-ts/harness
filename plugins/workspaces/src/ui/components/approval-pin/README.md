# approval-pin

`ngx-decaf-harness-workspaces-approval-pin`: the optional PIN of approvals, a card under the
Workspace group of Settings > General. No inputs and no outputs.

- Off by default; Allow or Deny then decides on one click.
- `GET /workspace-settings/pin` answers `{ enabled }`; `PUT` takes `{ pin, currentPin }`, an empty
  `pin` removes it. Never autosave: under the row, the settings form of one model per action
  (`shared/models/ApprovalPinForm`), with the library PIN field (`ngx-decaf-pin`, 6 boxes, 4 to 6 digits).
  Cancel sits in the row.
- Do not regress: the PIN is never kept in the browser, and the server never answers its hash.

Contract spec: `approval-pin.component.spec.ts` (`npm run test:frontend`).
