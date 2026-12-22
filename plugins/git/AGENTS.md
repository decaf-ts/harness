# AGENTS.md - git

`@decaf-ts/harness-git`: git capability for the decaf harness (v2 plugin, id
`git`, on by default). It serves status, marks, branches, worktrees, diffs,
commit-message suggestions and the sandboxed preview address, plus the opt-in
`git_worktree` model tool and the plugin-owned git screens.

## Boundaries

- `src/shared/` holds pure, isomorphic contracts, settings, name rules, errors
  and the decorated `GitSettings` model. It never imports `node:*` or Nest.
- `src/backend/` holds the git runner, parsers, repository, branch, commit
  message and preview services, the `/workspaces/:workspaceId/git` controller,
  the `/git-preview/*` route and the `git_worktree` tool.
- `src/ui/` holds the Angular screens (branch selector with its dialogs,
  Changes tab with its Git and Session sides, diff preview) and the transport,
  whose change stream is one per browser and connects again after it closes. A
  late answer of a workspace or checkout left behind is dropped, and a
  destructive action checks the branch again after its question. It imports only
  `../shared` and the harness UI entries, never `../backend` or another plugin.
- Every git command runs through `GitRunner`: no shell, the limits of the
  plugin contracts, inherited `GIT_*` variables removed, read commands without
  repository hooks, external diff or text conversion.
- Change routes answer only a loopback peer and refuse before any lookup.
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
