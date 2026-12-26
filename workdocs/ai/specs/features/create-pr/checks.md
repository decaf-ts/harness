# Create a pull request from the changes, in the git plugin: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p plugins/git/tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/git/src tests/unit/plugins/git tests/integration/server`
Run unit: `npx vitest run tests/unit/plugins/git --reporter=verbose`
Run routes: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/git-pull-request.test.ts tests/integration/server/git-commit-message.test.ts tests/integration/server/git-write.test.ts --reporter=verbose`
Run rules: `npx vitest run tests/unit/structure --reporter=verbose`
Run ui: `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/create-pr/plan.md`

Each test starts its title with the name of its check, `PR1` to `PR29` (C30 is the existing ones), so the line is found in the output (`C1` and the others are taken in these files). The text after `|` is the line to look for; when a run shows it is written in another way, correct it here with the line copied from the run.
`Run routes` boots the server from the builds on disk: `npm run build` first when `lib` is older than `src/backend`, and `npm --prefix plugins/git run build` after each change of `plugins/git/src`.
No test touches the network or the real account: `gh` is a script of the test in a temporary folder, `GH_CONFIG_DIR` an empty one, and the remote a bare repository beside it.

30 checks in 4 slices · 2 one-way doors · 0 open, of which 0 block

## Checks

### S1 - state

**C1** - Each of the 11 blocking codes is answered by a repository and a `gh` that produce it, the first of the table wins when two hold, and the ready state has no code; a branch whose upstream is `origin/main` is not `on-base`, and a base typed equal to the branch is; a branch with no commit gives `no-commits`, an empty repository on GitHub `base-not-found`, and a fork on its `main` against the parent's `main` is ready (AC 1)
Proof: run unit | ✓ PR1 one code for each state of the branch

**C2** - The four address forms of the plan, with and without `.git`, give `github.com` and `o/r`; a local path, two push addresses and a host with `;` give `remote-not-github` with no `host`; the push address wins over the fetch one (AC 2)
Proof: run unit | ✓ PR2 the remote is one repository of a host

**C3** - Host `git.example.test`: `gh auth status --hostname git.example.test` fails and no `gh api` runs; when it succeeds the read goes with `--hostname git.example.test` (AC 3)
Proof: run unit | ✓ PR3 asks nothing of a host gh does not know

**C4** - `gh` ending with 4, and with 1 and HTTP 401, give `gh-signed-out`; a `PATH` with only `git` gives `gh-missing`; one that never ends gives `github-unreachable` with a limit shortened by the test, and its process is gone; HTTP 500 and an answer that is not JSON give `github-unreachable` (AC 4)
Proof: run unit | ✓ PR4 missing, signed out and silent gh

**C5** - A fork answers `repository: "me/r"`, `baseRepository: "up/r"` and the default branch of the parent, and the creation sends `head: "me:<branch>"` and `head_repo: "r"` (AC 5)
Proof: run unit | ✓ PR5 a fork proposes to its parent

**C6** - An open pull request of the branch from the same repository is answered as `existing` with no code; one of another fork with the same branch name is not (AC 6)
Proof: run unit | ✓ PR6 finds the pull request of this branch only

**C7** - Branch on GitHub ahead of the local one, apart from it, and at a commit unknown here: `behind` in the three; behind the local one: ready (AC 7)
Proof: run unit | ✓ PR7 never proposes over commits that are not here

**C8** - 60 commits not on the remote give `total: 60` and 50 rows, newest first; commits held only by an old reference of a branch that GitHub no longer has are in the list; the base known here takes its own commits out; the same head on both sides gives no `push`; three files not committed give `uncommitted: 3` (AC 8)
Proof: run unit | ✓ PR8 lists what will be pushed

**C9** - One commit gives its subject and body; three give the name of the branch in words and three subjects; a template gives its own text as the description in both (AC 9)
Proof: run unit | ✓ PR9 proposes title and description

**C10** - Remote `https` with a fake password, a `gh` and a `git push` that print it in the error: neither the answers nor the log of the services hold the password, the address, the title nor the description; `gh auth token` and `--show-token` never appear in the arguments; the environment of `gh` has no `GH_REPO`, `GH_HOST`, `GH_DEBUG`, `DEBUG`, nor `GH_TOKEN` with the default filter, and has `GH_PROMPT_DISABLED` (AC 10)
Proof: run unit | ✓ PR10 neither the answer nor the log holds a secret

### S2 - push and create

**C11** - Each of the eight fields (`host`, `remote`, `repository`, `baseRepository`, `branch`, `base`, `head`, `remoteHead`), changed one at a time, gives `changed`; the bare remote has the same refs as before and `gh` got no creation (AC 11)
Proof: run unit | ✓ PR11 refuses what is not what was shown

**C12** - Upstream `origin/main`, `push.followTags=true`, an annotated tag, `push.default=upstream`: after the creation only `refs/heads/feature/x` is new in the bare remote, at the confirmed commit; a commit made between the read and the push, by a hook of the runner in the test, is not there; the arguments of the push hold no `--force`, no `-f` and no `+` before the reference (AC 12)
Proof: run unit | ✓ PR12 pushes the confirmed commit and nothing else

**C13** - A bare remote that got another commit gives `behind`; a `pre-push` hook that fails and a `pre-receive` that refuses give `push-refused`; an error of authentication gives `push-signed-out`; a push that never ends gives `push-timeout`; no creation in any (AC 13)
Proof: run unit | ✓ PR13 a push that fails creates nothing

**C14** - A branch without upstream gets `origin/feature/x`; one with `origin/main` keeps it (AC 14)
Proof: run unit | ✓ PR14 sets an upstream only when there is none

**C15** - Title `--web $(id) "x"` and a description of 60,000 characters with accents reach the standard input of `gh` equal, with base, head and draft; none of them is in the arguments (AC 15)
Proof: run unit | ✓ PR15 texts go by standard input

**C16** - `gh` refuses with 403, 422 of draft and 422 of another kind after the push: `not-allowed`, `draft-unsupported`, `create-failed`, each with `pushed: true`; the second try has no `git push` in the record of the runner (AC 16)
Proof: run unit | ✓ PR16 a second try does not push again

**C17** - "Already exists", and a creation past the limit whose pull request is there on the next read, give `ok: true`, `created: false` with its number; past the limit and not there gives `create-failed`; two confirmations at once end in one pull request, and the second gets its number or `changed` (AC 17)
Proof: run unit | ✓ PR17 finds the one that already exists

**C18** - Title empty, with a line break, of 257 characters; description of 65,537; `draft: "yes"`; `head: "--all"`; base `-x`: `400`, and neither `git push` nor `gh` runs (AC 18)
Proof: run unit | ✓ PR18 refuses a request that is not valid

**C19** - By HTTP on the real server, with the false `gh`: read, create, and the number comes back; `401` with no token and `404` for an unknown workspace; `400` for a title that is empty and for `base=-x`. It is the live scenario (AC 1, 11, 18)
Proof: run routes | ✓ PR19 creates a pull request by the routes

**C20** - From an address that is not of this computer the three routes answer `403`, also for a workspace that does not exist (AC 19)
Proof: run routes | ✓ C12 changes are local only

**C21** - The bundle registers one tool at most, `git_worktree`, and only with `agentTool`; no source of the plugin has `gh auth login`, `gh auth token` or `--force` in the arguments of a push or of `gh` (AC 20)
Proof: run rules | ✓ PR21 the agent gets no tool for a pull request

### S3 - suggestion

**C22** - Two commits and a template: the prompt has both subjects, the diff between base and head, the description given, and is cut at 12,000 characters of diff; the answer is split in a title of one line and a description; `commitAiEnabled` off gives `403` and no call; an empty answer gives `502`; no model gives `503`; a `from` that is not a commit gives `400`, no token `401`, an unknown workspace `404` (AC 21, 22)
Proof: run routes | ✓ PR22 suggests the texts of a pull request

### S4 - screen

**C23** - The button shows with changes and with a clean tree; `existing` turns it into a link with `target="_blank"`, `rel="noopener noreferrer"` and the name "Open PR #12"; with a `403` or no repository there is none (AC 24)
Proof: run ui | ✓ PR23 the button follows the state

**C24** - One read when the box opens; one more when the branch or the ahead count changes; none when only the number of changed files does (AC 25)
Proof: run ui | ✓ PR24 reads the state only when the branch moves

**C25** - A click on the button opens one dialog with the focus inside; it is not inside the box, and stays when the box is destroyed; Escape and Cancel close it, take it out of the page and give the focus to the control whose `aria-controls` is the box; a second click while it loads opens no other; turning the plugin off removes it (AC 26)
Proof: run ui | ✓ PR25 opens outside the box and gives the focus back

**C26** - Each of the 11 codes shows its text and, where the table has one, its command; "Copy" writes it; "Check again" reads again and shows the form when the state is ready; an unknown code shows a general text (AC 27)
Proof: run ui | ✓ PR26 says what is missing and what to do

**C27** - The form shows repository, base, branch, commits with the total, files not committed; typing title and description, turning draft on, changing the base and confirming sends exactly the fields shown; the confirm button is off while the base is read, with an empty title, and while sending, and a second click sends nothing; a base that is not there says so tied to its field and keeps the texts; the name of the button says the number of commits, and that it pushes also when there is none in the list (AC 28, 29, 30)
Proof: run ui | ✓ PR27 sends what the person saw and typed

**C28** - Success shows the link and turns the button of the box; a refusal with `pushed: true` says both things and keeps the texts; `changed` shows the new state and asks again; another workspace or conversation closes the dialog and a late answer touches nothing of it; "Generate" fills both fields and is absent with the setting off (AC 31, 32, 33, 21)
Proof: run ui | ✓ PR28 tells the result and drops late answers

**C29** - Every field has a name, each error is tied to its field, the result is announced; en and pt have the same keys and no code of `GitPullRequestCode` is left without a text (AC 34)
Proof: run ui | ✓ PR29 every state has a text and every field a name

### Regression - what existed goes on

**C30** - The suggestion of a commit message, the commit with hooks, the runner and the dialogs of the branch selector go on as they are (existing tests, not changed except the list of routes of `C12 changes are local only`) (AC 23)
Proof: run routes | ✓ C19 the message comes from the pending changes
Proof: run routes | ✓ C11 writes change the repository and commits run hooks
Proof: run unit | ✓ C3 the argument list never goes through a shell
Proof: run ui | ✓ C34 creates a branch, refuses an invalid name and closes the form on Escape

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| blocking codes (11) | `detached` C1 · `no-remote` C1 · `remote-not-github` C1 · `gh-missing` C1 · `gh-signed-out` C1 · `github-unreachable` C1 · `repository-not-found` C1 · `base-not-found` C1 · `on-base` C1 · `behind` C1 · `no-commits` C1 | - |
| codes of the confirmation (7) | `changed` C11 · `push-signed-out` C13 · `push-refused` C13 · `push-timeout` C13 · `draft-unsupported` C16 · `not-allowed` C16 · `create-failed` C16 | - |
| texts of the codes on screen (18) | C26 and C29, table-driven over all 18 | - |
| fields of the confirmation (8) | C11, table-driven over all 8 | - |
| `GET pull-request` statuses (5) | 200 C19 · 400 C19 · 401 C19 · 403 C20 · 404 C19 | - |
| `POST pull-request` statuses (5) | 201 C19 · 400 C19 · 401 C19 · 403 C20 · 404 C19 | - |
| `POST pull-request/suggest` statuses (7) | 201 C22 · 400 C22 · 401 C22 · 403 C22 · 404 C22 · 502 C22 · 503 C22 | - |
| doors (2) | routes and codes C19 · `gh api` by standard input C15 | - |
| address forms, AC 2 (4) | short C2 · `ssh` C2 · `ssh` by port 443 C2 · `https` with password C2 | - |
| controls of the dialog (8) | base C27 · title C27 · description C27 · draft C27 · Generate C28 · confirm C27 · Copy C26 · Check again C26 | - |
| ways out of the dialog (3) | Escape C25 · Cancel C25 · change of workspace C28 | - |

## Swept

- validation: C18
- failure modes: C13, C16
- idempotency: C16, C17
- authorization: C20
- concurrency: C11, C12, C17
- data lifecycle: n/a - nothing about a pull request is stored
- dependency failure: C4, C17
- state transitions: C1, C28
- observability: C10

## Handoff

- **Implementer:** the one of the team, by the score of `REPORT.md`
- **Settled mid-build:** S1 to S3 delivered (`7f78549`, `643a88d`, `8becf93`, proof completion `5b3c8b6`), S4 delivered (`4d54dfcb`): C1 to C18 proven by `run unit`, C19, C20, C22 by `run routes`, C21 by `run rules`, C23 to C29 by `run ui` (`PR23` to `PR29`), C30 by the existing `run routes`/`run unit`/`run ui` lines, all at the final head.
- **Dispatched:** none
- **Boundary:** none yet
- **Abandoned:** none
- **Walked:** nobody opened a browser, by order of the request; the states to look at are listed in `REVIEWER-PROMPT.md`
