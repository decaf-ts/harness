# archive-dialog

`DcfHarnessWorkspacesArchiveDialogComponent` (`ngx-decaf-harness-workspaces-archive-dialog`): the question shown
before archiving a conversation whose work is still running.

## Behaviour

- Closed while `archiveDialog` of `DcfHarnessWorkspacesListStore` is `null`.
- Open, it shows the title, the description with the conversation title, the activity lines of the work the
  server reported (turn, subagents, jobs, schedules and other), the pending line while the stop-and-archive
  request runs, and the error inside the dialog when that request fails.
- Cancel calls `dismissArchiveDialog` (ignored while busy); Confirm calls `confirmArchiveDialog`, which sends
  `stopActivity: true` through the store.
- The host element is `display: contents`; the modal is drawn by `ngx-decaf-harness-modal`.

Spec: `archive-dialog.component.spec.ts`.
