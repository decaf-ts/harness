# Create a pull request from the changes, in the git plugin

**Approved**: 2026-12-26 - user: "Pronto, então entra tudo na fila, já faz também, pô. E deixa isso da parte do criar PR como o último ponto da fila, já que é o mais complicado. E concordo, tem que entrar no plugin do Git. E o plugin do Git mesmo lidar com isso aí do GH." (team mode: plan review waived; verification is the team reviewer's)

## Problem

Whoever finishes a change in a conversation leaves the harness to publish it: a terminal to push the branch, the site or `gh` to open the pull request, and the title and description written by hand. The harness knows the branch and the changes and says nothing about the remote. The source gives no numbers.

After this, the box of the session info has, beside the lines added and removed, a button that says where the branch stands. One dialog shows the repository, the base, the branch, the commits that will leave, the title, the description and the draft choice. Nothing leaves the computer before the person confirms there.

## Shape

It reuses the `GitRunner` of the plugin, `requireLocal`, the model call of the commit message, and the shared modal. The rules (what blocks, what is pushed, what an error says) run in `plugins/git/src/backend`, reached by Vitest without a screen; the page only draws the answer.

1. the box opens -> `DcfHarnessGitPullRequestButtonComponent` (new) - inside the Changes group of the session info; asks `GitPullRequestStore` (new) to read
2. `GitPullRequestStore` (new) -> `GitController` (exists) - reads the state by the route of door 1; a late answer for another workspace is dropped
3. `GitController` (exists) -> `GitPullRequestService` (new) - after `requireLocal`; reads branch, head and remote with `GitRunner` (exists)
4. `GitPullRequestService` (new) -> `GhRunner` (new, door 2) - one `gh api graphql` call: repository, parent of a fork, default branch, head of the branch on GitHub, open pull requests, templates; the answer is one view, ready or with one blocking code
5. the person uses the button -> `DcfHarnessGitPullRequestComponent` (new) - the dialog, loaded and attached to the application by `GitPullRequestStore` (new), outside the box and the chat; reads again and shows what would be sent
6. "Generate" -> `GitCommitMessageService` (exists) - the same model, setting and limits, over the commits and the diff of the branch
7. the person confirms -> `GitPullRequestService` (new) - reads all again, refuses when anything differs from what was shown, pushes the confirmed commit with `GitRunner` (exists), creates with `GhRunner` (new, door 2)
8. out: number and address of the pull request; the button becomes the way to open it

```mermaid
flowchart LR
    P((person)) -- 1 --> B[DcfHarnessGitPullRequestButtonComponent]
    B -- 2 --> S[GitPullRequestStore]
    S -- 2 --> C[GitController]
    C -- 3 --> V[GitPullRequestService]
    V -- 3, 7 --> G[GitRunner]
    V -- 4, 7 --> H[GhRunner]
    S -- 5 --> D[DcfHarnessGitPullRequestComponent]
    D -- 5, 7 --> S
    C -- 6 --> A[GitCommitMessageService]
    V -- 8 --> S
```

**What the button and the dialog show.** One view, one code; the first row that holds wins.

| State of the branch | Code | Button | In the dialog, and what the person can do |
| --- | --- | --- | --- |
| no repository, or a page that is not on this computer | - | none | - |
| no branch checked out | `detached` | Create PR | create a branch with the selector below the chat |
| the folder has no remote | `no-remote` | Create PR | add one: `git remote add origin <address>` |
| the remote is not one GitHub repository that `gh` knows | `remote-not-github` | Create PR | says the host; for a GitHub Enterprise: `gh auth login --hostname <host>` |
| `gh` not found | `gh-missing` | Create PR | install it from `https://cli.github.com`, then "Check again" |
| `gh` signed out of the host | `gh-signed-out` | Create PR | `gh auth login --hostname <host>` |
| GitHub did not answer in time or refused to answer | `github-unreachable` | Create PR | "Check again" |
| the account does not see the repository | `repository-not-found` | Create PR | says the repository; `gh auth status` shows the account |
| the branch has an open pull request | - | Open PR #n | a link; no dialog |
| the base that was typed is not on GitHub, or the repository there is still empty and has no default branch | `base-not-found` | Create PR | message at the base field; with no default branch, says that the first branch has to be pushed by hand |
| the branch is the base itself, in the same repository | `on-base` | Create PR | create a branch with the selector below the chat; the commits go with it |
| GitHub has commits of this branch that are not here | `behind` | Create PR | `git pull`, then "Check again"; never a force |
| nothing in the branch that the base does not have, or no commit at all yet | `no-commits` | Create PR | says how many files are not committed, and that the Changes tab commits them |
| branch without upstream, or commits not pushed | - | Create PR | the form; the list of commits that will be pushed |
| all pushed | - | Create PR | the form; "nothing to push" |

Files not committed never block: the form says how many stay out.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing - `GitStatusResult` stays as it is; the state of a pull request is a view of its own |
| stored data | nothing to migrate and no new setting: `commitAiEnabled` and `commitModel` also rule the text of a pull request, and their labels say so |
| readers | the Changes group of the session info gains the button, also with a clean tree |

Data: none - the harness stores nothing about a pull request; GitHub is asked each time

## Surface

All under `/workspaces/:workspaceId/git`, with the optional `repo` and `worktree` of the other routes.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET pull-request` | `base?` | `GitPullRequestView`: `host?`, `remote?`, `repository?`, `baseRepository?`, `branch?`, `base?`, `head?`, `remoteHead?`, `from?`, `push?: { total, commits: [{ hash, subject }] }`, `uncommitted`, `title`, `description`, `existing?: { number, url }`, `blocked?` | `200`, `400`, `401`, `403`, `404` | `requireLocal`, the check of commit; the rest `403` |
| `POST pull-request` | `host`, `remote`, `repository`, `baseRepository`, `branch`, `base`, `head`, `remoteHead`, `title`, `description`, `draft`; `remoteHead` is `null` while the branch is not on GitHub | `{ ok: true, number, url, created }` or `{ ok: false, code, pushed }` | `201`, `400`, `401`, `403`, `404` | same |
| `POST pull-request/suggest` | `from`, `head`, `description` | `{ title, description, provider, model }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | same, and `403` with `commitAiEnabled` off |

`code` of a refusal: the codes of the table above, and `changed`, `push-signed-out`, `push-refused`, `push-timeout`, `draft-unsupported`, `not-allowed`, `create-failed`. No text of `git` or `gh` goes out.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the routes and their codes | the three of `Surface`; `GitPullRequestView`, `GitPullRequestCode` in `plugins/git/src/shared/contracts.ts` | codes added to `GitErrorCode` - that list is of branches and worktrees, and each screen that maps it would have to know these |
| 2. how the plugin speaks to GitHub | `gh api --hostname <host> graphql --input -` to read and `gh api --hostname <host> repos/<owner>/<name>/pulls --input -` to create, JSON through standard input, by `GhRunner` | `gh pr create` - it runs a `git` of its own, outside `GitRunner`, and takes the title as an argument; a GitHub library - a new package, and it would have to hold the token |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the server says where the branch stands (P1)

**Acceptance Criteria**

1. WHEN a page on this computer asks for the state THEN the system SHALL answer the view with at most one blocking code, the first of the table of `Shape` that holds
   - branch `feature/x` made from `origin/main`, whose upstream is `origin/main` → `branch: "feature/x"`, base `main`, not `on-base`; person on `main` → `on-base`; a base typed that is the branch → `on-base`; a fork on its `main` with the `main` of the parent as base → ready
2. The system SHALL take the remote from the push address git gives for the branch, and SHALL accept only one address of the form `owner/name` on a host of letters, digits, dots and hyphens
   - the short form `git@github.com:o/r.git`, the two `ssh` forms (host `github.com`, and `ssh.github.com` with port 443), `https` with a user and a password in it, with and without `.git` → host `github.com`, repository `o/r`; a local path, two push addresses, a host with `;` → `remote-not-github` and no command to copy
3. WHERE the host is not `github.com` nor ends in `.ghe.com` the system SHALL ask `gh auth status --hostname <host>` first and, when it fails, SHALL answer `remote-not-github` and send nothing to that host
4. WHEN `gh` ends with code 4 or answers HTTP 401 THEN the system SHALL answer `gh-signed-out`; IF it cannot start THEN `gh-missing`; IF it takes more than 30 seconds THEN `github-unreachable`
5. WHERE the repository is a fork the system SHALL propose the pull request to its parent, with the default branch of the parent as base, and SHALL name both repositories
6. WHEN the branch has an open pull request from that same repository THEN the system SHALL answer its number and address and no blocking code
   - the same branch name opened from another fork → not it
7. WHEN the head of the branch on GitHub is not in the history of the local head, or is not known here, THEN the system SHALL answer `behind`
8. The system SHALL list as commits to push those of the branch that are neither in its head on GitHub nor in the base, both as GitHub gave them now, at most 50 with the total; `push` SHALL be absent only when GitHub already has the same head
   - a branch of the remote deleted on GitHub whose old reference is still here → its commits are listed; branch at a commit of another pushed branch → its commits are listed, for the list may say more and never less; neither head known here → those that no reference of that remote has
9. The system SHALL propose as title and description the message of the commit when the branch has one, and the name of the branch with the list of subjects when it has more; the first template of the repository, when there is one, SHALL be the description
10. The system SHALL not read the token of `gh`, and SHALL not answer nor log the address of the remote, the text of an error of `git` or `gh`, a title or a description

### S2: the server pushes and creates, only what was confirmed (P1)

**Acceptance Criteria**

11. WHEN the person confirms THEN the system SHALL read the state again and, IF `host`, `remote`, `repository`, `baseRepository`, `branch`, `base`, `head` or `remoteHead` differs from what was sent, SHALL answer `changed`, push nothing and create nothing
12. WHEN there is something to push THEN the system SHALL push exactly the confirmed commit to the branch of the same name on that remote, with no force, no tag and no submodule, whatever the upstream or the configuration says
    - upstream `origin/main`, `push.followTags=true`, `push.default=upstream` → only `refs/heads/feature/x` changes on the remote; a commit made after the confirmation stays out
13. IF the push is refused THEN the system SHALL create nothing and answer `behind`, `push-signed-out`, `push-timeout` or `push-refused`
14. WHEN the push succeeds and the branch had no upstream THEN the system SHALL set it to the branch that was pushed; one that existed SHALL stay
15. The system SHALL give title, description, base, head and draft to `gh` through standard input, as they were typed
    - title `--web $(id) "x"` and a description of 60,000 characters → arrive equal; none of them in the arguments
16. IF the pull request is refused after a push THEN the system SHALL answer the code with `pushed: true`; WHEN the person tries again THEN the system SHALL push nothing more
17. IF the creation takes more than 30 seconds or GitHub says that one exists THEN the system SHALL look for the open pull request of the branch and, when it is there, SHALL answer it with `created: false`
18. IF the title is empty, has a line break or more than 256 characters, or the description more than 65,536, or a field has another type, THEN the system SHALL answer `400` and run nothing
19. IF the caller is not on this computer THEN the three routes SHALL answer `403` before any lookup
20. The system SHALL give the agent no tool for any of this, SHALL not commit and SHALL not sign in

### S3: title and description suggested (P2)

**Acceptance Criteria**

21. WHEN the person asks for a suggestion THEN the system SHALL send to the model of the commit messages the subjects and the diff between base and branch, cut at the same 12,000 characters, with the present description as the form to fill, and SHALL answer a title of one line and a description
22. IF `commitAiEnabled` is off THEN the system SHALL answer `403` and call no model
23. The suggestion of a commit message SHALL go on as it is

### S4: the button and the dialog (P1)

**Acceptance Criteria**

24. WHILE the box shows the Changes of a repository the system SHALL show the button beside the lines added and removed, also when nothing is changed; with an open pull request it SHALL be a link "Open PR #n" that opens the address in a new tab
25. The state SHALL be read when the box opens, when the branch, the upstream or the counts of commits change with the box open, when the dialog opens and after a confirmation; never on a timer nor on each edit of a file
26. WHEN the person uses "Create PR" THEN the system SHALL open one dialog outside the box, with the focus inside; Escape and Cancel SHALL close only it, and the focus SHALL go to the icon of the session info
27. IF the state has a blocking code THEN the dialog SHALL say in words what is wrong and what to do, with the command of the table to copy and "Check again", and SHALL not show the form
28. WHEN the state is ready THEN the dialog SHALL show the repository that receives the pull request, the base in a field, the branch, the commits that will be pushed with their total, how many files are not committed, title, description and draft; the confirm button SHALL say what it does: "Push 3 commits and create PR"; "Push the branch and create PR" when `push` has no commit; "Create PR" only when nothing is pushed
29. WHEN the person changes the base THEN the system SHALL read the state for it, and until the answer comes the confirm button SHALL be off; a base that does not serve SHALL say so at its field; what was typed in title and description SHALL stay
30. WHILE it is being sent the confirm button SHALL be off and say so; a second use SHALL send nothing
31. WHEN it is created THEN the dialog SHALL say so with the link "Open PR #n", and the button of the box SHALL change to it; IF it fails THEN the dialog SHALL say why, say that the commits were already pushed when they were, and keep what was typed
32. WHEN the answer is `changed` THEN the dialog SHALL show the new state and ask again
33. WHEN another conversation or workspace comes on screen THEN the dialog SHALL close and a late answer SHALL change nothing of the new one; a pull request created meanwhile SHALL be told by a notice
34. The dialog SHALL be usable by keyboard, name each field, tie each error to its field and announce the result; every text SHALL exist in en and pt; at 390 px the fields SHALL stack

## Out of scope

| Excluded | Why |
| --- | --- |
| committing from the dialog | the request says the plugin does not commit by itself; the Changes tab commits |
| a tool for the agent | the request leaves it out of this delivery |
| signing in, installing `gh` | the person does it; the dialog gives the command |
| reviewers, labels, checks, merge, comments, closing | the request is to create |
| GitLab, Bitbucket | the request is `gh` |
| an alias of host of the SSH configuration (`github.com-work`) | `gh` resolves it by asking `ssh`; here it shows as `remote-not-github`. To be filed when somebody needs it |
| from a phone | `requireLocal`; the criterion 40 of `remote-control` opens it for the whole plugin later |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| base repository of a fork | the parent | what GitHub and `gh` propose; the dialog names it first | n |
| base branch | the default one, in a field the person may change | the request; teams with another base are common | n |
| draft | off | as GitHub and `gh`; the choice is in the dialog | n |
| files not committed | said, not blocked | `gh` does the same; blocking would stop who left a file out on purpose | n |
| environment of `gh` | the same filter of names the plugin gives to `git` (Settings > General); `GH_REPO`, `GH_HOST`, `GH_DEBUG` and `DEBUG` removed | credentials of the server stay hidden from commands; `gh` keeps its own sign-in | n |
| hooks of the repository | `pre-push` runs, as `pre-commit` does in the commit of the plugin | the push of the person runs it too | n |
| time limits | push 300 s, `gh` 30 s | a `pre-push` hook may run tests | n |
| several repositories in the workspace | the first one found, as the box | the box shows that one | n |
| texts of the setting | "commit messages" becomes "commit messages and pull request texts" | the same switch now rules both | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Skills

In this order, for the implementer and the reviewer; the first seven are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/decorators.md` | service, routes and screens of a plugin |
| `harness-ui-components`, with `references/menus-and-dialogs.md` and `references/transport.md` | dialog, question before an action, transport |
| `decaf-angular` | the entry to the library |
| `decaf-angular-component` | files, `theme.ts`, `@Dynamic` |
| `decaf-angular-styling` | tokens, dark mode, contrast |
| `decaf-angular-testing` | the specs |
| `decaf-code-smells` (reviewer) | templates and class strings |
| `security-check` (global) | an action that sends things outside, commands, credentials |
| `spec-fast` (global) | how this folder is used |

`harness-settings` does not apply: no setting is added, only two labels change.

## Sources

- request of the owner, 2026-12-26 - binding - place, plugin, `gh`
- `workdocs/ai/artifacts/TICKET-26-12-2026-06-create-a-pull-request-from-the-changes.md` - binding - confirmation and cases
- `workdocs/ai/specs/features/session-info/plan.md` - binding - the box and its Changes group
- public documentation of Claude Code, `https://code.claude.com/docs/en/desktop`, read on 2026-12-26 - reference - "Create PR" pushes the branch and calls `gh`, which must be installed and signed in; the pull request then shows in the Changes card. Base, draft and files not committed are not described in what was read
- public documentation of Codex, `https://learn.chatgpt.com/docs/code-review?surface=app`, read on 2026-12-26 - reference - the review pane leads to stage, revert, commit or push; creating a pull request is not described there
- `https://docs.github.com/en/rest/pulls/pulls` - reference - fields of the creation, `head_repo` for a fork of the same organization, drafts not in every plan
