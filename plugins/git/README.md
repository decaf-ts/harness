# @decaf-ts/harness-git

Git capability for the decaf harness: repository status, branch switching and
creation, managed worktrees, diffs, line marks, blame, commit-message
suggestions, the pull-request state, push and creation against GitHub through
`gh`, a sandboxed preview address and the opt-in `git_worktree` model tool.

## Routes

All routes live under `/workspaces/:workspaceId/git`; they answer `404` while
the plugin is off or for an unknown workspace, and follow the REST token rule.
Change routes (`POST stage`, `unstage`, `commit`, `push`, `discard`, `revert`,
`cherry-pick`, `switch`, `create-branch`, `worktree-add`, `worktree-remove`,
`suggest`, `view-options`) also require a loopback peer and answer `403` before
any lookup to another caller. The pull-request routes (`GET pull-request?base=`, `POST
pull-request`, `POST pull-request/suggest`) take the same loopback rule first.

Reads: `GET status`, `marks`, `lines?path=`, `blame?path=&line=`, `diff`,
`commit-diff`, `branch-changes`, `push`, `show`, `file`, `branches`, `log`,
`graph`, `worktrees`, `config`, `suggest`, `pull-request`, `preview`.

`GET branch-changes` lists merge-base-to-worktree files with status letters,
counts and `commitCount`; its base picks `origin/HEAD`, else local `main`, else
`master`, and answers `base: null` with `200` without a base or in an unborn
repository. `GET diff` also honours `base` (`HEAD` or a hash), `from` (rename
source) and `whitespace=ignore`; `GET commit-diff` honours `whitespace=ignore`.
`POST commit` takes `{ message, includeUnstaged?, paths? }`: `includeUnstaged`
commits untracked files too, `paths` commits exactly those files (adding them
with `git add -A --` and leaving other staged files staged; a set equal to the
staged set or no `paths` commits the index). Empty, over 2000 entries, over
131072 bytes, unchanged, unsafe or contradictory paths answer `400` and change
nothing. `POST push` pushes the current branch to its remote, sets the upstream
when missing and never forces; refusals come back as stable codes (`detached`,
`no-remote`, `behind`, `push-signed-out`, `push-refused`, `push-timeout`) and
`GET push` reports branch, remote, upstream, ahead and blocked. `POST suggest`
accepts `includeUnstaged` or `paths` and builds its prompt from exactly those
changes.

The preview address `/git-preview/<ticket>/<path>` serves a workspace file and
its relative assets without a bearer token; it is bound to one workspace, valid
while the plugin runs, capped at 64 live tickets, and always answers with the
sandbox headers.

## Pull requests

`GET pull-request` reads where the branch stands: branch and head, the remote
of the push address (`%(push:remotename)`, else `origin`, else the only one),
its host and `owner/name`, one `gh api graphql` call (JSON on standard input)
for the repository, its parent, the default base, the branch head on GitHub,
open pull requests and templates, and answers a `GitPullRequestView` with at
most one blocking code (`detached`, `no-remote`, `remote-not-github`,
`gh-missing`, `gh-signed-out`, `github-unreachable`, `repository-not-found`,
`base-not-found`, `on-base`, `behind`, `no-commits`). `POST pull-request`
validates the confirmed fields, reads the state again, refuses `changed` when
one of `host`, `remote`, `repository`, `baseRepository`, `branch`, `base`,
`head` or `remoteHead` differs, reads the push address once more right before
the push (refusing `changed` when it is another), pushes the confirmed commit
by the name of the remote without force, tags or submodules, sets an upstream
when `branch.<name>.remote` or `branch.<name>.merge` is missing (one missing
counts as none), and creates the pull
request through `gh api repos/<owner>/<name>/pulls` with the texts on standard
input. Errors of git and `gh` never leave as text: only stable codes do, and
the log holds codes only. Nothing about a pull request is stored.
`POST pull-request/suggest` sends the subjects of `from..head`, the diff of
`from...head` cut at 12,000 characters and the present description to the same
model and switch as the commit message (`commitAiEnabled`, `commitModel`), and
splits the answer into a title of one line and a description.

The Changes group of the session info box carries the pull-request button beside
the lines added and removed: "Open PR #n" as a link on the confirmed host when
the branch has an open pull request (plain text on any other host), "Create PR"
otherwise, also with a clean tree (one row: "No changes" or the files and lines). `Create PR` opens
one dialog outside the box (`DcfHarnessGitPullRequestStore` attaches it to the
document): a blocking code is said in words with the command to copy and "Check
again"; a ready state shows the host, the repository, the base, the branch, the
commits to push, the files not committed, title, description and draft, with
"Generate" when `commitAiEnabled` is on. The base field reads the state once
after the person stops typing or leaves the field; a base that does not serve,
whatever the code, is said at the base field and the form with what was typed
stays. Confirming sends the eight confirmed fields and the texts the dialog
shows; a refusal keeps what was typed, and `changed` reads again and asks again. The dialog closes when the active workspace or
conversation changes and returns the focus to the session info icon.

`gh` runs from the home of the person, never the repository, through the same
managed start as git (30 s, started in a session of its own), with the command
environment of the harness plus `GH_PROMPT_DISABLED=1`,
`GH_NO_UPDATE_NOTIFIER=1` and `NO_COLOR=1`, and `GH_REPO`, `GH_HOST`,
`GH_DEBUG` and `DEBUG` removed. No token is added, asked or removed by name;
`gh` keeps its own sign-in.

## Task folders

`GitTaskDeliveryService` (`harness-git-task-delivery`) is the git side of the
core `TaskDelivery` seam the task flow takes through `useDelivery`: it never
touches another plugin's code. `open` makes (or finds again) the folder of a
code task through `GitBranchService.addWorktree` with `task-<8 characters>`,
then the whole id and `-2` to `-9` when a name belongs to another task, and
registers the folder as a workspace record carrying the whole `taskId` (such a
record is in no list of the person). After a new folder is made it copies the
ignored files `.worktreeinclude` names at the root of the repository (a real
file up to 64 KiB; only regular files, no link in either path, inside the
folder, not there yet, up to 10 MiB, at most 500; what is passed over is one
warning with the count only). Before `open` and `snapshot` it adds
`/.harness/sessions/` to the exclude file of the repository, so the
conversation files are never committed and never keep a folder alive.
`snapshot` uses a temporary `GIT_INDEX_FILE` and never touches the index of
the person; `changes` caps the patch at 64 KiB (65,537 bytes when cut) and
lists up to 100 files in `summary`. `commitAll` brings commits made on another
branch or with no branch to the branch of the task when they come after it,
refuses diverged work naming both branches, refuses a file with conflict marks
left in it, and finds work left behind in the reflog. `merge` refuses the
wrong branch, an operation in progress and the changes of the person (a staged
change, or a path the merge would touch) in that order, aborts a conflict
unless `leaveConflict` is set, and merges with `--no-ff`. `close` removes the
folder only when nothing would be lost; with `{ keepBranch: true }` it keeps the branch
(`removeWorktree` receives `deleteBranch: false`). `open`, `commitAll`,
`merge` and `close` run one at a time for each repository. `merged` answers
whether the branch of the task is inside its base (`merge-base --is-ancestor`),
which the task flow asks only to finish a merge that a restart cut. `pullRequest`
reads the pull-request view of the folder for the base branch of the task
(`worktree.base`) and confirms `create` with its fields and texts (`draft: false`);
a blocking code or a refusal code becomes the reason, never an exception. The bundle hands the
service to `harness-task-flow` through `useDelivery` inside a `try`; without
the flow the plugin works as before. `pullRequestState` reads one pull
request by number in its host and repository (`GitPullRequestService.state`):
the GraphQL query of `pull-request-state.ts` (`readPullRequestState` is pure
and reads it), at most five pages of checks joined before one result for each
pair of workflow and name, and only the codes `no-program`, `signed-out`,
`unreachable` and `not-found`. `pullRequestLog` asks the failed log of one job
of the actions of the site (`GitPullRequestService.jobLog`: digits only, `gh
run view --job <job> --log-failed -R <host>/<repository>`, the last 20 lines
cut at 500 characters, the last 50 answers kept in memory). `updatePullRequest`
sends the head of the folder to the branch of an open pull request
(`GitPullRequestService.update`, in the queue of the confirmation, the same
push as `create`, never forced): a base that is not a valid branch name is
`refused` with `The base is not a valid branch name`, a blocked state is
`refused` with its code, no
open pull request or another number, host or base repository is `ended`, the
same head pushes nothing, a site head that is not in the history of the head of
the folder is `behind`, and a push failure is `behind` or `refused` with its
code in `detail`. `bring` fetches a branch of the remote and merges it into the
folder, in the queue of the repository: for `from: "branch"` the remote is the
push remote of the branch else `origin`; for `from: "base"` it is the first
remote whose only push address reads as the host and repository of `ref` (the
push remote first), else `no-remote` with `No remote of the folder is
<repository>` and nothing is fetched. The fetch carries `GIT_TERMINAL_PROMPT=0`,
`LC_ALL=C` and the push time limit; a fetched commit already in `HEAD` changes
nothing; `HEAD` inside the fetched commit moves ahead with `merge --ff-only`
(also with `onlyAhead`: a folder with commits or changes of its own is `failed`
and unchanged); anything else merges `--no-ff`, and `leaveConflict` keeps the
marks of a conflict, which names the files and `refs/remotes/<remote>/<name>`.
A merge that fails without a conflict of git answers `failed` with `The branch
could not be merged` and changes nothing.
`close` accepts lost `own-commits` (never uncommitted files) when `pushed`
equals the head of the folder.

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
`POST /workspaces/:workspaceId/git/redaction`. The Changes panel view options
are fields of the same row as well (`diffSideBySide` false, `diffWrap` true,
`diffHideWhitespace` false, `fileListOpen` false, `fileListPosition` `left`,
`fileTree` false), listed by `GET config`, saved partially by
`POST /workspaces/:workspaceId/git/view-options` (unknown field or value `400`)
and surviving `PUT /git/settings`.

## Screens

`GitPlugin` (`@decaf-ts/harness-git/ui/shell`) is the plugin in the browser: the panels, the `en`/`pt` texts (the ones of
the application win), the settings section and, in its injector, the host of the screens (`GIT_HOST`) with the isolation
of new sessions. The application lists it with `provideHarnessPlugins`; turned off, all of that ends. Four of its screens
(`ngx-decaf-harness-git-pull-request`, `...-pull-request-button`, `...-branch-line`, `...-changes-summary`) are declared
in `components` of the plugin: a page that places one by hand with `@uislot` creates it with the plugin's injector while
the plugin is on, and draws nothing while it is off. A file opens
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

The session info box gets from this plugin the branch line of Environment (`workspace.info.environment`) and the
Changes group (`workspace.info.group`): files, lines added and removed, one read of
`GET /workspaces/:workspaceId/git/status` shared by both, read again when `GitWorkspace` says the workspace changed.

The Changes panel (`ngx-decaf-harness-git-changes`, `plugins/git/src/ui/components/changes/`) is one screen:
header with file-list toggle, graph, branch, filter, Large diff chip, Commit and more menu; a collapsible
file list (`ngx-decaf-harness-git-file-list`) with the branch commits; an inline diff list
(`ngx-decaf-harness-git-file-row` + embedded `ngx-decaf-harness-git-diff`) with folds, both line numbers,
side-by-side, wrap, hide-whitespace, find (`ngx-decaf-harness-git-find-bar`) and line comments
(`ngx-decaf-harness-git-comment-box`, composer chip); a commit dialog (`ngx-decaf-harness-git-commit-dialog`)
with message, Generate, chosen paths and push; a Git Graph dialog (`ngx-decaf-harness-git-graph`, also used
read-only by the footer branch selector); and Session history. Filters are Unstaged, Staged, All branch changes,
Last turn, Uncommitted and a single commit. View options persist in `GitSettings`; `Ctrl/Cmd+P`,
`Ctrl/Cmd+Shift+Y` and `Ctrl/Cmd+F` act while focus is in the panel; below 640 px side-by-side is inline and
Automatic stacks, below 480 px the list is an overlay and Commit is icon only. File actions use the optional
open-in-app plugin for Open in and Show in file manager, and `HARNESS_WORKSPACE_PAGE.openSideConversation` for
Ask in side conversation when the page supports it.

## Settings

The settings sections are **Git** (worktree folder, isolation, commit messages and pull request texts) and
**Worktrees** (`/settings/worktrees`, key `worktrees`, group `data`): the worktrees of the registered workspaces,
with who made them, their uncommitted changes, last use, removal (a second question when something would be lost)
and removal of the unused ones.
