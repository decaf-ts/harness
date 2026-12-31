# AGENTS.md - git

`@decaf-ts/harness-git`: git capability for the decaf harness (v2 plugin, id
`git`, on by default). It serves status, marks, branches, worktrees, diffs,
commit-message suggestions and the sandboxed preview address, plus the opt-in
`git_worktree` model tool and the plugin-owned git screens.

- `src/ui/components/worktrees/` (`ngx-decaf-harness-git-worktrees`, section `worktrees` of the settings, group
  `data`, layout `src/ui/layout/WorktreesLayoutModel.ts`, handler `src/ui/handlers/worktrees-section.handler.ts`): one
  list of the worktrees of every registered workspace with a workspace filter, count and search in the filter line,
  each row naming its workspace with branch, folder, who made it, changes and last use, last used first, and the row
  actions (Open conversation, Open in, Copy path, Remove with a second question for losses) in a menu; Remove the
  unused ones in the title line. It calls the git transport only; `GET .../git/worktrees` also reports `ownCommits`.
## Boundaries

- `src/shared/` holds pure, isomorphic contracts, settings, name rules, errors
  and the decorated `GitSettings` model. It never imports `node:*` or Nest.
- `src/backend/` holds the git runner, the `gh` runner (`gh-runner.ts`, run from
  the home of the person with the builders of the plugin, `GH_PROMPT_DISABLED`,
  `GH_NO_UPDATE_NOTIFIER`, `NO_COLOR` and `GH_REPO`/`GH_HOST`/`GH_DEBUG`/`DEBUG`
  removed), parsers, pull-request rules (`pull-request.ts`), repository, branch,
  commit message, pull-request and preview services, the `/workspaces/:workspaceId/git` and `/git/settings` controllers (the second
  one, with its model, stays after a disable: `registerAlways`),
  the `/git-preview/*` route, the `git_worktree` tool and the `GitWorkspace` update source
  (`updates/GitWorkspaceSource.ts`): a page follows a workspace through the updates entry
  (`HARNESS_UPDATES.observe(GIT_WORKSPACE_UPDATES, workspaceId, ...)`), whose item is the workspace id;
  one poll loop per workspace tells every page that follows it. Pull-request
  routes answer codes only, never the text of git or `gh`, and store nothing.
- `src/ui/` holds the Angular screens (branch selector with its dialogs,
  worktree toggle for a new conversation, Changes panel, diff preview) and the transport.
  The Changes panel (`components/changes/`) is the redesigned git panel (its diff list and the file
  list column draw only the rows around the viewport, through the library `*dcfVirtualFor` directive): header (`components/header/`),
  file list and commits (`components/file-list/`), file rows (`components/file-row/`), embedded diff with
  folds and line comments (`components/diff/`, `components/comment-box/`), find bar (`components/find-bar/`),
  commit dialog (`components/commit-dialog/`) and Git Graph (`components/graph/`, also read-only in the
  footer branch selector). Pure filter/view rules live in `helpers/git-panel.ts`, comments chip in
  `helpers/comments.service.ts`, embedded diff state kept across windowed rows in `helpers/diff-state.ts`,
  optional open-in-app calls in `helpers/open-in-app.ts` (optional peer).
  View options are the six `GitViewOptions` fields of `GitSettings`, saved by `POST .../git/view-options`.
  The panel reads `GET branch-changes`, `GET push`, `POST push`, `POST commit` with chosen paths,
  `POST suggest` with the selection and `GET/POST diff` with `base`, `from` and `whitespace`.
  A late answer of a workspace or checkout left behind is dropped, and a
  destructive action checks the branch again after its question. It imports only
  `../shared`, the harness UI entries, the `ui/shell` of the core, files, open-in-app and providers plugins and `@decaf-ts/harness-plugin-sdk/utils`, never `../backend`.
- `src/backend/services/GitTaskDeliveryService.ts` (`harness-git-task-delivery`) gives the core task flow its
  `TaskDelivery` seam through `useDelivery` (guarded by `try` in `bundle.ts`): `open` (via `GitBranchService.addWorktree`,
  registering the folder with the whole `taskId`, copying the ignored files `.worktreeinclude` names, without ever
  following a link or naming them in a log), `present`, `head`, `summary` (at most 100 files), `available`,
  `mainFolder` (the folder of the primary worktree when the path is a linked worktree git lists, else `undefined`), `start`,
  `commitAll` (conflict marks refused; work committed on another branch or with no branch brought to the task branch
  when it comes after it, diverged work refused with both names; reflog work left behind found), `snapshot` (a
  temporary `GIT_INDEX_FILE`; `/.harness/sessions/` is added to `info/exclude` before it and `open`), `changes` (the
  patch capped at 64 KiB plus one byte), `merge` (`wrong-branch`, `busy`, `dirty`, then `--no-ff`; conflict aborted
  unless `leaveConflict`), `close` (no losses accepted, except `own-commits` when `pushed` equals the head of the
  folder; refused keeps the folder with the message), `pullRequestState` (`GitPullRequestService.state`),
  `pullRequestLog` (`GitPullRequestService.jobLog`: digits only, `gh run view --job <job> --log-failed -R
  <host>/<repository>`, last 20 lines cut at 500 characters, last 50 answers in memory), `updatePullRequest`
  (`GitPullRequestService.update`: in the serialize queue, `ended`, `behind`, or `refused` with the code in
  `detail`; never forced) and `bring` (queue of the repository: remote of the branch or the first remote of `ref`
  for the base, fetch with `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C` and the push timeout, ff-only when only ahead, else
  `--no-ff`; conflict names the files and the remote-tracking ref; a merge that fails without a conflict is `failed`
  with `The branch could not be merged`). `pull-request-state.ts` holds the GraphQL query
  and the pure `readPullRequestState`; `git-parsers.ts` has `fetchArgv` and `fastForwardArgv`. `open`,
  `commitAll`, `merge`, `bring` and `close` run one at a time for each repository. The seam is declared again in
  `src/shared/contracts.ts`; the plugin backend never imports the core.
- The session info box gets from this plugin the branch line in Environment (`workspace.info.environment`) and the
  Changes group (`workspace.info.group`), both declared in `src/ui/panels.ts`. `helpers/info.service.ts`
  (`DcfHarnessGitInfoService`) reads the workspace status once for both and reads it again on `GIT_WORKSPACE_UPDATES`.
  The Changes group also carries the pull-request button (`components/pull-request-button/`): "Open PR #n" as a link
  when the branch has an open pull request, "Create PR" otherwise, drawn also with a clean tree (the clean text is a
  row, not the `empty` input of the group). `helpers/pull-request.service.ts` (`DcfHarnessGitPullRequestStore`, in
  the providers of `GitPlugin`) holds the view of the workspace, reads it again on demand and attaches the dialog
  (`components/pull-request/`) to `document.body` outside the box, one at a time and loaded only when it opens;
  it closes when `activeWorkspaceId` or `activeSessionId` of `HARNESS_WORKSPACE_PAGE` changes, is destroyed when the plugin
  is turned off, and gives the focus back to the control whose `aria-controls` names the session info box. A pull
  request link is drawn only for an `https://` address on the confirmed host (`helpers/pull-request-link.ts`). Never
  import `host.service.ts` from either, and never place the dialog inside the box or the branch selector.
- The plugin registers its own UI. `src/ui/plugin.ts` (`GitPlugin`, in the light `ui/shell` entry, which never
  imports a component) lists the panels of `src/ui/panels.ts`, the texts, the settings model and the providers.
  `src/ui/helpers/host.service.ts` lives in the plugin's injector and is never imported by a component: the screens
  ask for `GIT_HOST` and work without it. The worktree toggle (`components/worktree-toggle/`) reads the worktree choice
  of the new conversation from `HARNESS_WORKSPACE_PAGE`, the contract the application binds to `WorkspaceService`.
- Texts live in `src/ui/i18n/{en,pt}.json`, the same keys in both; a text of the application wins.
- `DEFAULT_GIT_SETTINGS` holds every default of the row. `normalizeGitSettings` answers only the fields of the
  plugin configuration: `id`, `enabled` and `redactDiff` are never set
  through `PUT /git/settings` nor `POST /plugins/git/config`. New sessions isolate
  only from the first message, through the registered `NewSessionIsolationProvider`;
  the checkbox in the new-conversation row follows `autoIsolate` and lasts for that
  conversation only. A conversation left while the worktree is created discards only the
  clean worktree the provider just made and its registration.
- Every git command runs through `GitRunner`: no shell, the limits of the
  plugin contracts, inherited `GIT_*` variables removed, read commands without
  repository hooks, external diff or text conversion.
- Change routes answer only a loopback peer and refuse before any lookup; the
  device policy lists `GET branch-changes` and `GET push` and omits the new
  `POST` routes (`commit`, `push`, `suggest`, `view-options`).
- Preview files are confined by real path to the ticket's workspace; the ticket
  is never logged.
- Failures are `BaseError` subclasses from `src/shared/errors.ts`; never raw
  `Error`, never `console.*`. Services log through `logCtx` without contents,
  messages or diffs.

## Tests

Non-UI tests live in the repository root `tests/unit/plugins/git/**/*.test.ts`,
`tests/unit/structure/git-plugin-structure.test.ts` and
`tests/integration/server/git-*.test.ts`. Angular specs stay beside their
source in `src/ui/**/*.spec.ts`. Tests use real temporary repositories created
inside the test, never a checkout of the workspace.
