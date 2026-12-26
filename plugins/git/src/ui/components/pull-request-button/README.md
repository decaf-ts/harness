# pull-request-button

`DcfHarnessGitPullRequestButtonComponent` (`ngx-decaf-harness-git-pull-request-button`): the
pull-request action of the Changes group of the session info box, beside the lines added and removed.

- Input `workspaceId`. Injects `DcfHarnessGitInfoService` and, optionally, `DcfHarnessGitPullRequestStore`
  (`helpers/pull-request.service.ts`). Without the store (a component drawn without the plugin) it draws
  nothing.
- A view with `existing` draws the link "Open PR #n" (`target="_blank"`, `rel="noopener noreferrer"`);
  any other view draws "Create PR", which opens the dialog through the store. No view (outside a
  repository, off this computer, `403`, or before the first read) draws nothing.
- Reads the state when the box opens and again when `branch`, `upstream`, `ahead` or `behind` of the
  status change; a change of the changed files alone reads nothing.

Spec: `pull-request-button.component.spec.ts`.
