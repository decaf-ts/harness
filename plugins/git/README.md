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
true, `commitModel` empty. Runtime settings are the `GitSettings` singleton row
(`harness_git_settings`) kept through decaf persistence; updates arrive through
the plugin config route and take effect without a restart. Whether the diff viewer masks
secrets (`redactDiff`, default true) is a field of the same row, saved through
`POST /workspaces/:workspaceId/git/redaction`.
