# checks

`DcfHarnessWorkspacesChecksComponent` (`ngx-decaf-harness-workspaces-checks`): the rows of the Checks section of the
settings (key `checks`, group `agents`, order 55), and the Checks tab of the right panel (`panels.ts`,
`workspaces.checks`, order 120, `props.icon` `checklist`, `props.hostInputs` `workspaceId`).

**Settings (`place: "settings"`, given by the layout):** one settings card for the checks (`ngx-decaf-harness-settings-card`,
rows of `ngx-decaf-harness-settings-item` with the whole command as help text and the minutes, last result and last run
time under it), then the setup card and the `.harness/checks.json` card while a workspace is chosen.

**Right panel (`place: "panel"`, the default):** one scroll of the tab (`theme.panel`), the checks card titled
`settings.menu.checks`, the hint `checks-blocked` (`role="status"`) when the file waits or is wrong, the link
`checks-edit-link` to `/settings/checks?workspace=<ownerWorkspaceId>`, and the second card `checks-history` with the runs
of the workspace (`GET /workspaces/:id/checks/runs`, 10 first, then "Show more" and the scroll through
`SessionPages<CheckRunView>` with `keyOf` `id`; reloaded at each `changed` of `WorkspaceChecks`): each row the check name,
`ran` with the date and seconds, the task title (`HarnessUiApi.tasks({ workspaceId })`, once for each unknown task id,
only while the plugin `board` is active; the first 8 characters of the id when none answers) or `ofPerson`, the result
badge and the log button. The menu of a row offers only Run and See the log. The setup card, the file card, the edit and
suggest windows, Suggest and Add and the about/from-main/full hints are not drawn. With no `workspaceId` it draws the
`noWorkspace` empty state and no link. The tab follows the input: another workspace replaces the checks and the history,
closes the log window and drops answers still on their way.

The title, the Suggest and Add buttons and the filter line (workspace select and count, tied by `bindSettingsFilter`)
are in `../../layout/ChecksLayoutModel.ts` through `../../handlers/checks-section.handler.ts`. The handler holds the
list static (`ChecksSectionHandler.list`) so the layout buttons can reach `openSuggest()` and `openAdd()`; the list
names the Refresh button after every render in the language of the page and turns the Suggest and Add buttons on and
off.

- Inputs: `workspaceId` (optional in the settings: the chosen workspace wins over the address `?workspace=` and the
  active one; in the panel it is the workspace of the conversation on screen) and `place` (`"panel"` default or
  `"settings"`). Outputs: none.
- Reads `GET /workspaces/baseline` for the workspace list (settings only), `GET /workspaces/:id/checks` and
  `GET /workspaces/:id/checks/last` together (`forkJoin`), the history in the panel (`GET /workspaces/:id/checks/runs`),
  and follows the item `WorkspaceChecks` of the updates entry for the chosen workspace (`HARNESS_UPDATES.observe`).
- A view with a file rule (`view.file`) is read-only: the rows are those of the file, Edit and Remove are hidden, the
  menu cannot run an unapproved (or changed) file, and the Suggest and Add buttons are off. The file card offers:
  Write `.harness/checks.json` (`POST /workspaces/:id/checks/file`) when there is no file, Approve
  (`POST /workspaces/:id/checks/approve-file` with the hash on screen) when the file is not approved; a `409` re-reads
  the view and says the file changed meanwhile.
- Edit and Add open the same window (`ngx-decaf-harness-modal`): name (`/^[a-z0-9-]{1,40}$/`, unique), command
  (1..2,000 characters) and minutes (1..60 for a check, 1..120 for the setup); the whole list is saved with
  `PUT /workspaces/:id/checks` and the `updatedAt` on screen. A `409` says the checks changed meanwhile and offers to
  read again; a `400` is mapped to the field its message names. Enter saves. Remove asks with the confirmation
  (`HARNESS_WORKSPACES_CHECKS_CONFIRM`) and saves the list without the check. At 10 checks Add is off and the line
  `checks-full` says why.
- Setup row: the command and minutes, with an Edit button (hidden with file rules).
- Suggest (`GET /workspaces/:id/checks/suggest`) opens a window that lists the suggested setup and checks; Use
  replaces the stored list and setup with the suggestion (`PUT`), and is hidden when nothing was suggested.
- Row menu (`ngx-decaf-harness-menu`): Run (one check), Log (only when the check has a run in the last results),
  Edit and Remove (stored checks only). Run all (`POST /workspaces/:id/checks/run` with no names) and Stop
  (`POST /workspaces/:id/checks/stop`) sit under the list; Stop shows while `view.running` is set. Running needs an
  approved file (or none); the Run rows are absent while a run is marked running.
- The log opens in `ngx-decaf-harness-settings-preview` (`GET /workspaces/:id/checks/runs/:runId/log`), after the read
  answers.
- A call that answers `401` (Stop included) asks the approval question (`DcfHarnessApprovalService`, question
  `ngx-decaf-harness-approval-question`) and repeats once with the approval; any other failure stays in the card
  (`checks-action-error`) and the view is not lost. The question is drawn inside its own `ngx-decaf-harness-modal`
  (`checks-approval-modal`), opened after the edit or suggestion window, so it sits in the top layer above that
  window. Cancelling it (question Cancel, Escape or the modal close) releases the edit or suggestion window, which
  stays usable with what was typed.
- All texts are keys of `harness.workspaces.checks.*` in `../i18n/{en,pt}.json`.

Test ids: `checks-list`, `checks-card`, `checks-row`, `checks-minutes`, `checks-ran`, `checks-never`, `checks-result`,
`checks-menu-button-<name>`, `checks-menu-<name>`, `checks-empty`, `checks-actions`, `checks-run-all`, `checks-stop`,
`checks-action-error`, `checks-blocked`, `checks-edit-link`, `checks-history`, `checks-history-row`,
`checks-history-ran`, `checks-history-owner`, `checks-history-result`, `checks-history-log`, `checks-more`,
`checks-more-loading`, `checks-more-error`, `checks-more-retry`,
`checks-setup`, `checks-setup-command`, `checks-setup-minutes`, `checks-setup-edit`,
`checks-file`, `checks-file-wrong`, `checks-file-commands`, `checks-file-write`, `checks-file-approve`, `checks-edit`,
`checks-edit-name`, `checks-name-help`, `checks-edit-name-error`, `checks-edit-command`,
`checks-edit-command-error`, `checks-edit-time`, `checks-edit-time-error`, `checks-edit-error`,
`checks-edit-conflict`, `checks-edit-cancel`, `checks-edit-save`, `checks-suggest`, `checks-suggest-replace`,
`checks-suggest-setup`, `checks-suggest-check`, `checks-suggest-empty`, `checks-suggest-conflict`,
`checks-suggest-cancel`, `checks-suggest-use`, `checks-log`, `checks-approval`, `checks-approval-modal`,
`checks-from-file`, `checks-from-main`,
`checks-full`, `checks-about`.
Spec: `checks.component.spec.ts` (alone); `../../layout/ChecksLayoutModel.spec.ts` (inside the screen).
