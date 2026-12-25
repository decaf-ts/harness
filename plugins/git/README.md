# @decaf-ts/harness-git

Git capability for the decaf harness: repository status, branch switching and
creation, managed worktrees, diffs, line marks, blame, commit-message
suggestions, a sandboxed preview address and the opt-in `git_worktree` model
tool.

## Routes

All routes live under `/workspaces/:workspaceId/git`; they answer `404` while
the plugin is off or for an unknown workspace, and follow the REST token rule.
Change routes (`POST stage`, `unstage`, `commit`, `discard`, `revert`,
`cherry-pick`, `switch`, `create-branch`, `worktree-add`, `worktree-remove`,
`suggest`) also require a loopback peer and answer `403` before any lookup to
another caller.

Reads: `GET status`, `marks`, `lines?path=`, `blame?path=&line=`, `diff`,
`commit-diff`, `show`, `file`, `branches`, `log`, `graph`, `worktrees`,
`config`, `events`, `suggest`, `preview`.

The preview address `/git-preview/<ticket>/<path>` serves a workspace file and
its relative assets without a bearer token; it is bound to one workspace, valid
while the plugin runs, capped at 64 live tickets, and always answers with the
sandbox headers.

## Programs a read can run

Reads disable hooks, the file-system monitor, signature programs, merge
drivers, external diff, text conversion, the pager and every transport. One
program named by the repository's configuration still runs:
`filter.<name>.clean` (or `.process`), on status, diff, lines, blame and marks.
Turning it off would show wrong changes in repositories that use Git LFS.

## Settings

Manifest config defaults: `autoIsolate` false, `autoBaseline` `current`,
`worktreesPath` `.harness/worktrees`, `agentTool` false, `commitAiEnabled`
true, `commitModel` `default` (the harness default model). Runtime settings are the `GitSettings` singleton row
(`harness_git_settings`) kept through decaf persistence; `GET`/`PUT /git/settings` read and save it, also after the plugin is turned off at run time (a refused
value answers 400), and a change through the plugin config route writes the keys it changed. Both take effect without a
restart. Whether the diff viewer masks
secrets (`redactDiff`, default true) is a field of the same row, saved through
`POST /workspaces/:workspaceId/git/redaction`.

## Screens

`GitPlugin` (`@decaf-ts/harness-git/ui/shell`) is the plugin in the browser: the panels, the `en`/`pt` texts (the ones of
the application win), the settings section and, in its injector, the host of the screens (`GIT_HOST`) with the isolation
of new sessions. The application lists it with `provideHarnessPlugins`; turned off, all of that ends. A file opens
through `WORKSPACE_FILES_TABS` of the files plugin; without it, or with files off, no "open file" control is drawn.

The new-conversation row above the composer gets the branch seat and the worktree checkbox
(`ngx-decaf-harness-git-worktree-toggle`, slot `chat-region.composer.worktree`) from this plugin.
The host registers a `NewSessionIsolationProvider`; `inspect` reports whether the workspace can
isolate and the `autoIsolate` default, and `isolate` creates and registers the managed worktree
(base `origin/HEAD` when `autoBaseline` is `default`) or rejects with the reason. The worktree is
created only when the first message is sent and the checkbox is checked; a failure leaves the
draft in place and shows the reason. The `+` action creates no worktree on click. `discard` removes
only a worktree this provider just created and registered, with no accepted losses: a worktree with
changes is left for the user and its workspace registration stays.
