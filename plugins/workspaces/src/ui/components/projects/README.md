# projects

`DcfHarnessWorkspacesProjectsComponent` (`ngx-decaf-harness-workspaces-projects`): the rows of the Projects section
of the settings (key `projects`, group `data`), drawn by the settings standard: a settings card
(`ngx-decaf-harness-settings-card`), the rows through `ngx-decaf-harness-settings-rows`, each row a
`ngx-decaf-harness-settings-item` with the name as label, the folder as help text, and the branch, the numbers of
active and archived conversations and the last activity under it (`[itemText]`).

- The title, the New workspace button and the filter line (count on the left; order select and search on the right,
  tied by `bindSettingsFilter`) are in `../../layout/ProjectsLayoutModel.ts` through
  `../../handlers/projects-filter.handler.ts`. The search field is named by this list after render in the language
  of the page; the order select takes its accessible name from its placeholder and hides its clear button.
- The numbers come from `GET /workspaces/baseline` (`sessionIds` and `archivedSessionIds`), never one request per row;
  the branch comes from `GET /workspaces/:id/branch`, one per workspace.
- Search by name or folder; order by last activity or by name.
- Row menu (`ngx-decaf-harness-menu`): Open, New conversation, Rename, Open in (the applications of `open-in-app` while
  the plugin is on), Copy path, Remove from the list. Remove asks with the library confirmation, says the folder and its
  files stay and that the conversations are kept but leave the workspace, and calls `DELETE /workspaces/:id`.
- The New workspace button of the heading (`ProjectsHeadingModel`) opens `ngx-decaf-harness-new-workspace-dialog`.
- Loading, failure with Retry, empty and no results (`ngx-decaf-harness-settings-empty`) inside the card.

Test ids: `projects-list`, `projects-row-<id>`, `projects-menu-button-<id>`, `projects-branch-<id>`,
`projects-active-<id>`, `projects-archived-<id>`, `projects-updated-<id>`, `projects-rename-modal`, `projects-empty`,
`projects-no-results`, `projects-loading`, `projects-error`, `projects-retry`.
Spec: `projects.component.spec.ts` (alone); `../../layout/ProjectsLayoutModel.spec.ts` (inside the screen).
