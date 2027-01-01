# projects

`DcfHarnessWorkspacesProjectsComponent` (`ngx-decaf-harness-workspaces-projects`): the rows of the Projects section
of the settings (key `projects`, group `data`), drawn by the settings standard: a settings card
(`ngx-decaf-harness-settings-card`), the rows through `ngx-decaf-harness-settings-rows`, each row a
`ngx-decaf-harness-settings-item` with the name as label, the whole folder as help text (cut to two lines by the item
and repeated as the row `title`), and the branch, the numbers of active and archived conversations and the last activity
under it (`[itemText]`).

- The title, the Refresh and New workspace buttons and the filter line (order select, count and search, tied by
  `bindSettingsFilter`) are in `../../layout/ProjectsLayoutModel.ts` through `../../handlers/projects-filter.handler.ts`
  and `../../handlers/projects-heading.handler.ts`. The Refresh button and the search field are named by this list
  after render in the language of the page; the order select takes its accessible name from its placeholder and hides
  its clear button.
- The numbers come from `GET /workspaces/baseline` (`sessionIds` and `archivedSessionIds`), never one request per row;
  the branch comes from `GET /workspaces/:id/branch`, one per workspace.
- Search by name or folder; order by last activity or by name.
- Row menu (`ngx-decaf-harness-menu`): Open, New conversation, Rename, Open in (the applications of `open-in-app` while
  the plugin is on), Copy path, Remove from the list. The menu button is the kit icon button
  (`harnessSettingsRowButtonClass`). Remove asks with the library confirmation, says the folder and its files stay and
  that the conversations are kept but leave the workspace, and calls `DELETE /workspaces/:id`.
- The Refresh button of the heading (`ProjectsHeadingModel`) reads the list again; the New workspace button opens
  `ngx-decaf-harness-new-workspace-dialog`.
- Loading, failure with Retry, empty and no results (`ngx-decaf-harness-settings-empty`) are drawn by the settings card
  (`settings-card-loading`, `settings-card-error`, `settings-card-retry`).
- The rename window is the library dialog (`ngx-decaf-dialog`) with the field in its body and Cancel then Rename in its footer
  (`dcfDialogFooter`); Enter saves and a refusal stays in the window.

Test ids: `projects-list`, `projects-row-<id>`, `projects-menu-button-<id>`, `projects-branch-<id>`,
`projects-active-<id>`, `projects-archived-<id>`, `projects-updated-<id>`, `projects-rename-modal`, `projects-empty`,
`projects-no-results`, `projects-rename-cancel`, `projects-rename-save`, `projects-rename-input`, `projects-rename-error`.
Spec: `projects.component.spec.ts` (alone); `../../layout/ProjectsLayoutModel.spec.ts` (inside the screen).
