# projects

`DcfHarnessWorkspacesProjectsComponent` (`ngx-decaf-harness-workspaces-projects`): the Projects section of the settings
(key `projects`, group `data`). It lists the registered workspaces of the workspace registry.

- Subtitle line of a row: branch when the folder has one, number of active and archived conversations, last activity.
  The numbers come from `GET /workspaces/baseline` (`sessionIds` and `archivedSessionIds`), never one request per row;
  the branch comes from `GET /workspaces/:id/branch`, one per workspace.
- Search by name or folder; order by last activity or by name.
- Row menu (`ngx-decaf-harness-menu`): Open, New conversation, Rename, Open in (the applications of `open-in-app` while
  the plugin is on), Copy path, Remove from the list. Remove asks with the library confirmation, says the folder and its
  files stay and that the conversations are kept but leave the workspace, and calls `DELETE /workspaces/:id`.
- The New workspace button of the heading (`ProjectsHeadingModel`) opens `ngx-decaf-harness-new-workspace-dialog`.
- Empty state, no-results line, loading and the failure with Retry.

Test ids: `projects-list`, `projects-search`, `projects-sort`, `projects-row-<id>`, `projects-menu-button-<id>`,
`projects-rename-modal`, `projects-empty`, `projects-error`, `projects-retry`.
Spec: `projects.component.spec.ts`.
