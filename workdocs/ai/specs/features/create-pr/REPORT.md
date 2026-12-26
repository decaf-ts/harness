# Report: create a pull request from the changes, in the git plugin

**Base commit:** b3d803b611c21745b58269d0fb2d3bdf0585ad00

## Playbook

feature. Route: spec, because it creates or changes about 30 files besides tests and documents. Source: `workdocs/ai/artifacts/TICKET-26-12-2026-06-create-a-pull-request-from-the-changes.md`, archived with this folder at the end.

## What the code says today

| Question | Answer |
| --- | --- |
| Push, remote or `gh` in the plugin | none: no route, no service. `GitStatusResult` has `upstream`, `ahead` and `behind`, not the remote |
| Who may commit | `requireLocal` in `GitController.ts`: only a caller of this computer, checked before any lookup. Reads need only the REST rule |
| How a command runs | `ManagedGitRunner` (`git-runner.ts`): argument list, 30 s, 8 MiB, inherited `GIT_*` removed, environment filtered by the list of Settings > General (`KEY`, `PASSWORD`, `SECRET`, `TOKEN`). `runManagedProcess` starts the command in a session of its own, so nothing can ask at the terminal of the server |
| Error text | the present routes answer the error of git as it comes (`GitUpstreamError`). A push error can hold the address of the remote with a password, so these routes answer codes |
| Suggestion | `GitCommitMessageService.suggest` reads the changes not committed and refuses a clean tree, which is the usual state here. The model call has to be shared, not the method |
| Where a dialog can live | not in the box: its Escape listener on the document (`info.component.ts`) closes the box, and the dialog with the typed text would go with it. Not in the branch selector either: it is drawn inside the page of the chat, the application keeps the pages of other workspaces alive (`IonicRouteStrategy` in `app.config.ts`, `isOpenPage` in `chat.component.ts`), and all of them receive the workspace that is open, so one request would open two dialogs. So the store of the plugin attaches it to the application |
| The Changes group | not written yet (`session-info`, S6: `components/changes-summary/`, `helpers/info.service.ts`). `ngx-decaf-harness-info-group` does not draw what is projected while `empty` is set |
| Upstream of a branch | a worktree or a branch made from `origin/main` can have `origin/main` as upstream: the upstream is never the destination |
| `gh api` | `--hostname`, `--input -`; code 4 when a sign-in is needed (help of the installed version, 2.93.0). No minimum version is asked: only `gh api` and `gh auth status` are used |
| Claude Code and Codex | `plan.md`, `## Sources`. Here: the same `gh`, the same path (push, then create), and a confirmation the request adds |

## Data shape

One view, `GitPullRequestView`, with at most one `blocked` code; the confirmation sends back the seven fields that name what was seen (`remote`, `repository`, `baseRepository`, `branch`, `base`, `head`, `remoteHead`) and the server compares them with a new view. No set of booleans in the page.

## Throughput

- Blocking first steps: S1 before S2 and S3; the three before S4. S4 also waits for S6 of `session-info` in a commit.
- Independent workstreams: S3 does not depend on S2, but both change `GitController.ts` and the contracts, so they go in sequence.
- Shared mutable state: the remote and the branch, which a running agent may change at any time; that is why the commit is confirmed by its hash.
- Smallest safe decomposition: one implementer, one commit for each slice. S1 to S3 touch no file that other open work touches.

## Decision

Three shapes were weighed before choosing.

- **At the boundary (chosen):** a service of the plugin that reads one view and acts only on it, `GitRunner` for `git`, a runner for `gh`, `gh api` with JSON by standard input.
- **Minimal:** the page calls `gh pr create --fill`. Lost: it runs its own `git` outside `GitRunner`, takes the title as an argument, and pushes what is there at that moment, not what was shown.
- **Structural:** a generic service of forges with GitHub as one of them. Lost: one implementation, no second one asked for.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: `gh api` with JSON by standard input vs `gh pr create` - same sign-in, but texts never become arguments and every `git` goes through the runner of the plugin.
2. DECISION FLAGGED FOR REVIEW: for a fork, the pull request goes to the parent repository vs to the fork itself or a choice in the dialog - it is what GitHub and `gh` propose, and the dialog names it first.
3. DECISION FLAGGED FOR REVIEW: files not committed are said and do not block vs blocking - `gh` does the same, and the person may have left them out on purpose.
4. DECISION FLAGGED FOR REVIEW: on the default branch it stops and leads to the branch selector vs creating the branch from the dialog - the selector already does it, and a new branch takes the commits with it.
5. DECISION FLAGGED FOR REVIEW: a `gh` signed in only by the variable `GH_TOKEN` shows as signed out, unless the person takes `TOKEN` out of the filter in Settings > General, vs giving that variable to `gh` - credentials of the server stay hidden from commands.
6. DECISION FLAGGED FOR REVIEW: the base starts as the default branch, in a field the person can change, vs fixed - teams that work on another base are common.
7. DECISION FLAGGED FOR REVIEW: also reading the state asks for a page on this computer vs the open rule of the other reads - it uses the account of the person at GitHub.
8. DECISION FLAGGED FOR REVIEW: GitHub is asked when the box opens, when the branch moves and when the dialog opens vs only on the click - without it the button could not say "Open PR #n".
9. DECISION FLAGGED FOR REVIEW: errors are fixed codes with our words vs the text of `git` and `gh` - that text can hold a password of the address; the price is that a refused hook does not show its output, and the text sends the person to the terminal.
10. DECISION FLAGGED FOR REVIEW: an alias of host of the SSH configuration (`github.com-work`) is not recognized vs asking `ssh` for the real name - one more program for a rare case.
11. DECISION FLAGGED FOR REVIEW: the store of the plugin loads the dialog and attaches it to the application vs mounting it in the branch selector, as the other git dialogs - the selector may be drawn more than once, and the box closes with Escape and would take the typed text.
12. DECISION FLAGGED FOR REVIEW: the list of commits may say more than what leaves vs trusting the references here - an old reference would hide commits that leave.
13. DECISION FLAGGED FOR REVIEW: a branch without upstream gets one after the push vs leaving the configuration alone - `gh` does it, and the counts of the Changes tab need it.

Lines for `workdocs/ai/specs/STATE.md`, which the implementer adds with the slice that closes each door: door 1 and door 2 (reading) in S1, completed in S2.

## Where other work meets this

| Work | Files in common | Safe order |
| --- | --- | --- |
| `session-info`, S6 | `panels.ts`, `plugin.ts`, `public-api.ts`, texts, `components/changes-summary/` | S1 to S3 any time; S4 only after S6 is committed |
| `remote-control`, S5 | `requireLocal` in `GitController.ts` | either first: the new routes use the same function and inherit its rule. A tunnel arrives as a caller of this computer, so that delivery has to know these routes too |
| `connections` | the git plugin; step 1 is committed | none open |
| any session with the tree dirty | `PARITY.md`, `AGENTS.md`, `STATE.md` | commit only own lines; wait when the file has work of somebody else |

## Baseline gates

Not measured, by order of the request: no suite runs in this step. **The first step of the implementer** is to run `Build:` and the `Run` lines of `checks.md` whose files exist, and write the results here before the first edit.

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors, 6 warnings: names in the drawing, all marked in the list |
| `validate_checks.py`, without `--execute` | 0 errors |

### Implementer baseline S4 (2026-12-26, before the first edit, at head `4bb70d67`)

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx tsc -p plugins/git/tsconfig.json --noEmit` | exit 0 |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0 |
| `npx eslint plugins/git/src tests/unit/plugins/git tests/integration/server` | exit 0 |
| Run ui (`npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`) | 12 files, 68 tests passed |

`Run unit`, `Run routes` and `Run rules` were not re-measured: the planner baseline and the S1 to S3
reports stand for them and S4 changes no server file.

### Implementer baseline (2026-12-26, before the first edit, at base `a2ed787a`)

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx tsc -p plugins/git/tsconfig.json --noEmit` | exit 0 |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0 |
| `npx eslint plugins/git/src tests/unit/plugins/git tests/integration/server` | exit 0 |
| Run unit (`tests/unit/plugins/git`) | 9 files, 71 tests passed |
| Run routes (`git-commit-message.test.ts`, `git-write.test.ts`; `git-pull-request.test.ts` did not exist yet) | 2 files, 5 tests passed |
| Run rules (`tests/unit/structure`) | 33 files, 387 tests passed |
| Run ui (`npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`) | 10 files, 65 tests passed |

## Complexity

7 - it sends code outside with the account of the person: a wrong destination, a commit not shown or a secret in an error cannot be undone; two external programs, 18 codes, a dialog and a dependency on work in progress. Nothing is stored.

## Regression test

required: `tests/integration/server/git-commit-message.test.ts` (existing), which guards the suggestion of a commit message whose model call is shared now; `tests/integration/server/git-write.test.ts`, whose list of local routes gains the three new ones; `tests/unit/plugins/git/runner-and-reads.test.ts` (existing), which guards the runner. They are checks C20 and C30.

## Tokens

- planner: not available
- implementer: not available (the harness exposes no token count for this run)

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`. No product code, no commit.

## Implementation (S1 to S3)

Delivered on branch `refactoring`; S4 (the button and the dialog) is not part of this dispatch and waits for S6 of `session-info`, as the prompt says.

### Commits

| Commit | Slice | Summary |
| --- | --- | --- |
| `7f78549` | S1 | `DECAF-895 feat(git): say whether a branch can become a pull request` |
| `643a88d` | S2 | `DECAF-895 feat(git): push a branch and create its pull request` |
| `8becf93` | S3 | `DECAF-895 feat(git): suggest the texts of a pull request` |
| `5b3c8b6` | S1–S3 proof | `DECAF-895 test(git): prove the pull request routes over a bare remote and the gh home folder` |

### What was built

- **Shared contracts** (`plugins/git/src/shared/contracts.ts`): `GitPullRequestView`, `GitPullRequestRequest`, `GitPullRequestCreateResult`, `GitPullRequestSuggestRequest`, `GitPullRequestSuggestion`, `GitPullRequestCode` with `GIT_PULL_REQUEST_CODES` (18 codes) and `GIT_PULL_REQUEST_BLOCKING_CODES` (11, in table order); limits `GIT_PUSH_TIMEOUT_MS` 300000, `GIT_PR_TITLE_MAX` 256, `GIT_PR_DESCRIPTION_MAX` 65536, `GIT_PR_COMMITS_MAX` 50. `GitErrorCode` is untouched.
- **Runners**: `runManagedCommand` in `git-runner.ts` (one managed start and error mapping shared by `ManagedGitRunner` and `GhRunner`; `ManagedGitRunner` behaviour unchanged) and `GitRunOptions.env` for per-call variables applied after inherited `GIT_*` are removed. `gh-runner.ts` runs `gh` from the home of the person with the plugin's environment builders, `GH_PROMPT_DISABLED=1`, `GH_NO_UPDATE_NOTIFIER=1`, `NO_COLOR=1`, and `GH_REPO`, `GH_HOST`, `GH_DEBUG`, `DEBUG` removed; no token is touched; spawn failure, timeout and stop are distinct errors.
- **Pure rules** (`pull-request.ts`): remote address parser, block order, branch-in-words and proposed texts, request validation, push and create error tables, "already exists" detection, https-only URL check, answer split, prompt builder.
- **Service** (`GitPullRequestService`, `harness-git-pull-request`): `view` (branch/head, push remote, push address, optional `gh auth status --hostname`, one GraphQL call by standard input, `from`, push list with the GitHub-given exclusions, uncommitted count, texts, one blocking code); `create` (validate, re-read view for the base, existing, compare seven fields, push `--porcelain --no-follow-tags --recurse-submodules=no <remote> <head>:refs/heads/<branch>` with `GIT_TERMINAL_PROMPT=0` and `LC_ALL=C`, upstream only when none, create through `gh api repos/<owner>/<name>/pulls --input -`, late/duplicate re-read). Confirmations are serialized per workspace and checkout. Answers and logs carry codes only.
- **Suggestion**: `GitCommitMessageService.suggestPullRequest` shares the model choice and stream call with `suggest` (`model` and `streamPrompt` private); subjects of `from..head`, diff of `from...head` cut by `truncateDiff`, present description as form to fill; output split in one-line title and description.
- **Routes** (`GitController`): `GET pull-request`, `POST pull-request`, `POST pull-request/suggest`, all `requireLocal` first.
- **Bundle**: `GitPullRequestService` configured with `ctx.commandEnvironment`, runner reset, disposed with the plugin.
- **Labels**: `commitAiEnabled` and `commitModel` in `en.json`/`pt.json`, `GitSettings` doc comments/view description, manifest settings description say they also rule pull request texts.
- **Docs**: `plugins/git/AGENTS.md`, `README.md`, `PARITY.md` §14, `STATE.md` AD-108 and AD-109.

### Files changed

- `plugins/git/src/shared/contracts.ts`
- `plugins/git/src/shared/models/GitSettings.ts`
- `plugins/git/src/backend/gh-runner.ts` (new)
- `plugins/git/src/backend/git-runner.ts`
- `plugins/git/src/backend/git-parsers.ts`
- `plugins/git/src/backend/pull-request.ts` (new)
- `plugins/git/src/backend/bundle.ts`
- `plugins/git/src/backend/index.ts`
- `plugins/git/src/backend/http/GitController.ts`
- `plugins/git/src/backend/services/GitPullRequestService.ts` (new)
- `plugins/git/src/backend/services/GitCommitMessageService.ts`
- `plugins/git/src/ui/i18n/en.json`, `plugins/git/src/ui/i18n/pt.json`
- `plugins/git/package.json` (manifest settings description)
- `plugins/git/AGENTS.md`, `plugins/git/README.md`
- `tests/unit/plugins/git/git-support.ts`
- `tests/unit/plugins/git/pull-request.test.ts` (new)
- `tests/integration/server/git-pull-request.test.ts` (new)
- `tests/integration/server/git-write.test.ts`
- `tests/unit/structure/git-plugin-structure.test.ts`
- `tests/unit/structure/child-environment.test.ts`
- `PARITY.md`, `workdocs/ai/specs/STATE.md`
- `workdocs/ai/specs/features/create-pr/REPORT.md`, `checks.md`, `evidence/after-routes.txt`

### Proofs at the final head (`5b3c8b6`)

Build line:

- `npx tsc -p tsconfig.json --noEmit` → exit 0
- `npx tsc -p plugins/git/tsconfig.json --noEmit` → exit 0
- `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` → exit 0
- `npx eslint plugins/git/src tests/unit/plugins/git tests/integration/server` → 0 issues
- `npm --prefix plugins/git run build` → exit 0 (dist rebuilt for the route runs)

Run unit (`tests/unit/plugins/git`): 10 files, 89 tests passed. Lines:

```
✓ PR1 one code for each state of the branch
✓ PR2 the remote is one repository of a host
✓ PR3 asks nothing of a host gh does not know
✓ PR4 missing, signed out and silent gh
✓ PR5 a fork proposes to its parent
✓ PR6 finds the pull request of this branch only
✓ PR7 never proposes over commits that are not here
✓ PR8 lists what will be pushed
✓ PR9 proposes title and description
✓ PR10 neither the answer nor the log holds a secret
✓ PR11 refuses what is not what was shown
✓ PR12 pushes the confirmed commit and nothing else
✓ PR13 a push that fails creates nothing
✓ PR14 sets an upstream only when there is none
✓ PR15 texts go by standard input
✓ PR16 a second try does not push again
✓ PR17 finds the one that already exists
✓ PR18 refuses a request that is not valid
✓ C3 the argument list never goes through a shell
```

Run routes (`git-pull-request.test.ts`, `git-commit-message.test.ts`, `git-write.test.ts`): 3 files, 7 tests passed. Lines:

```
✓ PR19 creates a pull request by the routes
✓ PR22 suggests the texts of a pull request
✓ C19 the message comes from the pending changes
✓ C11 writes change the repository and commits run hooks
✓ C12 changes are local only
```

Run rules (`tests/unit/structure`): 33 files, 532 tests passed. Lines:

```
✓ PR21 the agent gets no tool for a pull request
```

Run ui (`npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`): 12 files, 67 tests passed. Lines include `✓ C34` of the branch selector (unchanged behaviour).

Evidence: `evidence/after-routes.txt` is the verbose output of `tests/integration/server/git-pull-request.test.ts` at the head (PR19 and PR22 green), with home-folder paths removed.

### Deviations and difficulties

- `GitPullRequestService.create` was written in the S1 file but not routed nor tested until S2; the S1 commit therefore includes the service method unused, and S2 adds the route and its tests.
- A fourth commit (`5b3c8b6`) completes the proofs: the integration PR19 pushes to a bare remote beside the false `gh` (wrapped runner, `pushInsteadOf` plus protocol limits) and the unit PR10 asserts `gh` ran from the user home.
- S4 is not part of this dispatch, by the prompt: `plugins/git/src/ui/components/changes-summary/` (S6 of `session-info`) was not touched and the button, dialog and their checks C23 to C29 remain for the S4 dispatch.
- While the slices ran, other agents' unfinished work made two unrelated gates red at moments (`usage-plugin-structure` C47 and the Angular compile of `notices.service.spec.ts`); both were green again at the final head and nothing of them was touched.

### Flagged decisions

- `DECISION FLAGGED FOR REVIEW`: `ssh.github.com` on port 443 parses as host `github.com` vs keeping `ssh.github.com` — C2 expects host `github.com` for that SSH form, and `gh` speaks to the API host.
- `DECISION FLAGGED FOR REVIEW`: several remotes without `origin` answer `no-remote` vs `remote-not-github` or taking the first — the plan says `origin`, else the only one; no unique choice means the branch has no destination.
- `DECISION FLAGGED FOR REVIEW`: `view.remoteHead` is `null` when GitHub answered and the branch is absent, a string when present, absent when blocked before the read vs always omitting — the confirmation body needs `null` while the branch is not on GitHub.
- `DECISION FLAGGED FOR REVIEW`: on confirmation, a re-read blocked by `base-not-found` answers `changed` vs answering `base-not-found` — C11 expects `changed` when the base differs from what was shown, and `changed` makes the dialog re-read and show the base error at its field.
- `DECISION FLAGGED FOR REVIEW`: confirmations are serialized per workspace and checkout in-process vs letting concurrent confirmations push in parallel — AC 17 asks two confirmations at once to end in one pull request; the second waits and reads the existing one.
- `DECISION FLAGGED FOR REVIEW`: `tests/unit/structure/child-environment.test.ts` gained ACCEPTED entries for `runManagedCommand` (start and spawn-error factory) and its users (`gh-runner.ts` via `runManagedCommand`; `GitBranchService` and `GitRepositoryService` via `ManagedGitRunner`) vs keeping the per-runner inline start — the shared start is the plan's requirement and the rule's own path for a call that hands the builder-built environment on.
- `DECISION FLAGGED FOR REVIEW`: `plugins/git/package.json` settings description updated vs leaving the manifest — the structure rule `manifest repeats the @panel` requires it once the panel description mentions pull request texts.

## Implementation (S4, the button and the dialog)

Delivered on branch `refactoring` in `4d54dfcb` (`DECAF-895 feat(git): create a pull request from
the changes`) after S6 of `session-info` was committed (`9adaf2d3`) and `plugins/git/src/ui/components/changes-summary/`
was clean.

### What was built

- **Store** (`plugins/git/src/ui/helpers/pull-request.service.ts`, `DcfHarnessGitPullRequestStore`, in `GitPlugin.providers`):
  `workspaceId` and `view` signals; `enter` (resets the view for a new or re-opened box), `read` (drops late answers of
  another workspace or a superseded read; a refusal leaves no view so no button is drawn), `suggestInfo`, `suggest`,
  `create`, `noticeCreated` (toast when the dialog was gone), `open(from)` (one dialog at a time also while the dynamic
  import loads; keeps the control whose `aria-controls` names the `role="dialog"` around the button) and `close`
  (destroys the dialog, restores focus). The store injects neither the host service nor the dialog statically; it closes
  and clears the view when `activeWorkspaceId` or `activeSessionId` of the optional `WorkspaceService` changes and
  destroys the dialog through `DestroyRef` when the plugin is turned off.
- **Button** (`components/pull-request-button/`): `DcfHarnessGitPullRequestButtonComponent` reads for the workspace
  when the box opens and again only when `branch`, `upstream`, `ahead` or `behind` of the status changes; no store
  (component drawn without the plugin) draws nothing; a view with `existing` draws the link "Open PR #n"
  (`target="_blank"`, `rel="noopener noreferrer"`), any other view draws "Create PR" and opens the dialog.
- **Changes group** (`components/changes-summary/`): the "No changes" text is a row (`data-testid="info-clean"`) and no
  longer the `empty` input of the group, so the button is drawn with a clean tree; the button is the one added line.
- **Dialog** (`components/pull-request/`): `DcfHarnessGitPullRequestComponent` reads again on mount; a blocking code is
  said in words (all 18 codes have a text; an unknown code falls back to the general text) with Copy and the command
  made only from the code and the server-validated `host` (`no-remote`, `remote-not-github` and `gh-signed-out` with a
  host, `repository-not-found`, `behind`), and "Check again"; a ready state shows repository, base field, branch,
  commits with their total, files not committed, title, description and draft, with Generate when `enabled`; the base
  field re-reads on each change (confirm off while reading; `base-not-found` shown at the field with the texts kept); the
  confirm label is "Create PR", "Push the branch and create PR", "Push 1 commit and create PR" or "Push N commits and
  create PR", off while sending and saying "Sending…"; created shows the link "Open PR #n" and reads again; a refusal
  says the code and, with `pushed`, that the commits already left, keeping the texts and reading again; `changed` reads
  again and asks again. Escape, the close button, the mask and Cancel close through the store; the focus goes back to the
  session info icon.
- **Transport**: `pullRequest`, `createPullRequest`, `suggestPullRequest` in `IGitTransport`, `GitClient` and
  `fakeTransport` (`FAKE_PULL_REQUEST`).
- **Texts**: `harness.git.pullRequest` in `en.json` and `pt.json` (18 codes, commands, dialog, confirm, result, errors).
- **Docs**: `plugins/git/AGENTS.md`, `plugins/git/README.md`, README of the three components.

### Files changed

- `plugins/git/src/ui/helpers/pull-request.service.ts` (new)
- `plugins/git/src/ui/components/pull-request/` (new: component, html, scss, theme, spec, README)
- `plugins/git/src/ui/components/pull-request-button/` (new: component, html, scss, theme, spec, README)
- `plugins/git/src/ui/components/changes-summary/` (component, html, README)
- `plugins/git/src/ui/transport/git.transport.ts`, `plugins/git/src/ui/transport/git.client.ts`
- `plugins/git/src/ui/testing/fake-transport.ts`
- `plugins/git/src/ui/plugin.ts`, `plugins/git/src/ui/public-api.ts`
- `plugins/git/src/ui/i18n/en.json`, `plugins/git/src/ui/i18n/pt.json`
- `plugins/git/AGENTS.md`, `plugins/git/README.md`
- `workdocs/ai/specs/features/create-pr/REPORT.md`, `checks.md`

### Proofs at the head (`4d54dfcb`)

- Build: `npx tsc -p tsconfig.json --noEmit` → `TypeScript: No errors found`; `npx tsc -p plugins/git/tsconfig.json
  --noEmit` → `TypeScript: No errors found`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` →
  `TypeScript: No errors found`; `npx eslint plugins/git/src tests/unit/plugins/git tests/integration/server` →
  `ESLint: No issues found`.
- Run ui (`npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`): 14 files, 76 tests passed. Lines:
  `✓ PR23 the button follows the state`
  `✓ PR24 reads the state only when the branch moves`
  `✓ PR25 opens outside the box and gives the focus back`
  `✓ PR25 removes the dialog when the plugin is turned off`
  `✓ PR26 says what is missing and what to do`
  `✓ PR27 sends what the person saw and typed`
  `✓ PR28 tells the result and drops late answers`
  `✓ PR29 every state has a text and every field a name`
  `✓ C34 creates a branch, refuses an invalid name and closes the form on Escape`
- Run rules (`npx vitest run tests/unit/structure --reporter=verbose`): 33 files, 544 tests passed.
- Structure (`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`):
  2 files, 111 tests passed.
- Run unit and Run routes were not re-run: S4 changed no server file.

### Deviations and difficulties

- The clean text of the Changes group is now a row in `changes-summary` instead of the `empty` input, so the
  pull-request button stays visible with a clean tree (AC 24).
- `DcfHarnessGitPullRequestStore` gained `suggestInfo` and `noticeCreated` helpers beyond the listed `read`/dialog so
  the dialog can read the Generate switch and the late creation is told by a toast.
- `createPullRequest`/`suggestPullRequest` are typed to return `Promise<GitPullRequestCreateResult>` and
  `Promise<GitPullRequestSuggestion>`; `fakeTransport` was typed accordingly.
- `base-not-found` while the form is already open is shown at the base field (not as a blocked panel), matching AC 29.
- The dialog closes through the modal's `closeEvent` rather than `openChange`: handling `openChange` destroyed the
  dialog before the modal emitted `closeEvent`, which raised NG0953.

### Flagged decisions

- `DECISION FLAGGED FOR REVIEW`: the command to copy exists for `no-remote` (`git remote add origin <address>`, literal
  placeholder), `remote-not-github` and `gh-signed-out` (`gh auth login --hostname {host}`, only with a host),
  `repository-not-found` (`gh auth status`) and `behind` (`git pull`); the other blocking codes show only their text vs
  giving every code a copyable line — these are the codes whose plan table names a command; `gh-missing` points to
  `https://cli.github.com` in its text without Copy.
- `DECISION FLAGGED FOR REVIEW`: the dialog's `Generate` is shown when `GET suggest` says `enabled` and disabled until
  `from` and `head` are known and `available` vs hiding it when unavailable — the control stays visible so the person
  sees why it cannot run.
- `DECISION FLAGGED FOR REVIEW`: a base read that fails (`400` invalid branch name) shows the generic base error at the
  field and keeps the form and texts vs replacing the view; `base-not-found` from the server arrives as the view's
  blocked code and is shown at the field once the form was seen.
- `DECISION FLAGGED FOR REVIEW`: after a confirmation that created a pull request, the dialog reads the state again
  through the store (button turns into the link on reopen) and keeps showing its own created block; the box button is
  not visible while the dialog is open because the box closes on focus-in.
- `DECISION FLAGGED FOR REVIEW`: `PARITY.md` and `workdocs/ai/specs/STATE.md` were not edited because both had
  another agent's uncommitted lines; the lines to add:
  - `PARITY.md` §14 git entry, after the Pull requests paragraph: "**Frontend pull request:** the Changes group of the
    session info box draws `DcfHarnessGitPullRequestButtonComponent` (Open PR #n link or Create PR, also with a clean
    tree); `DcfHarnessGitPullRequestStore` attaches `DcfHarnessGitPullRequestComponent` (blocked code with Copy and
    Check again, or the ready form with base re-read, Generate, draft and the confirm label by push count) to
    `document.body` outside the box, one at a time, closes it on a change of workspace or conversation and returns the
    focus to the session info icon; the texts live under `harness.git.pullRequest` in en and pt."
  - `workdocs/ai/specs/STATE.md` decisions table, `AD-112`: "The pull-request button and dialog live in the git plugin:
    the store (`DcfHarnessGitPullRequestStore`) reads the view for the workspace and attaches the dialog to the
    document outside the box, closing on a change of `activeWorkspaceId` or `activeSessionId` and on plugin off; the
    dialog takes the command from the code and the validated host only | the box closes on Escape and on focus-out
    and would take the typed texts; the branch selector is drawn once per page; spec `create-pr` S4 | active |
    2026-12-26 |".

### Reference Map

- **Target:** `plugins/git/src/ui/components/pull-request-button/` and `plugins/git/src/ui/components/pull-request/`
  (dialog), mounted in the Changes group `plugins/git/src/ui/components/changes-summary/`.
- **Analog:** dialog frame and fields: `plugins/git/src/ui/components/branch/branch.component.html:130-181` and
  `submitCreate` in `branch.component.ts:354-386` (pending/epoch/error); text area: `plugins/chat/src/ui/components/feedback-dialog/feedback-dialog.component.html:30`;
  draft checkbox: `plugins/git/src/ui/components/worktree-toggle/worktree-toggle.component.html:3-19` and its `theme.checkbox`;
  Generate: `plugins/git/src/ui/components/changes/changes.component.html:139-150` and `suggest()` in `changes.component.ts:542-556`;
  external link: `plugins/gen-ui/src/ui/components/node/node.component.html:868`; info rows: `harnessInfoRowTheme`
  in `plugins/core/src/ui/components/info-group/theme.ts:27-34`.
- **Kit primitives:** `ngx-decaf-harness-modal`, `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-checkbox`, `ngx-decaf-harness-info-group` (`plugins/core/src/ui/components/info-group`).
- **Styles and tokens:** `harnessInfoRowTheme`; dialog slots in `pull-request/theme.ts` with `--dcf-harness-*` tokens;
  checkbox override copied from the worktree toggle theme.
- **Repository rules applied:** `harness-plugin`, `harness-ui-components` (menus-and-dialogs, transport),
  `decaf-angular-*` component/styling/testing, structure test (`plugin-structure`, `settings-layouts`).
- **Gaps:** none; the box focus behaviour was re-proven with a stand-in `role="dialog"` box in the spec.

### Frontend report

- **Deviations from the analog:** the dialog uses `size="default"` instead of `small` (more fields); `Generate` sits
  below the description instead of in the commit row.
- **Quality checklist:** decoration none (`verified` by template review); states loading/blocked/ready/sending/created/
  refused/changed (`verified` by PR26-PR28); accessibility: labels for each field, errors tied with
  `aria-describedby` and `role="alert"`, results in `role="status"`, focus restored to the session info icon
  (`verified` by PR25, PR29); WCAG contrast not measured in a browser (`not checked`).
- **Visual verification:** `not visually verified` — no browser opened by order of the request. States for the owner:
  button with changes and with a clean tree; link Open PR #n; dialog blocked for each code with Copy and Check again;
  ready form with commits/uncommitted/Generate; sending; created link; refused with pushed; changed; 390 px and wide,
  light and dark.
- **Kit findings worth a ticket:** none.
- **Flagged decisions:** see above.

### Documented symbols (S4)

- `plugins/git/src/ui/helpers/pull-request.service.ts`: `DcfHarnessGitPullRequestStore` (`workspaceId`, `view`,
  `enter`, `read`, `suggestInfo`, `suggest`, `create`, `noticeCreated`, `open`, `close`).
- `plugins/git/src/ui/transport/git.transport.ts`: `IGitTransport.pullRequest`, `createPullRequest`,
  `suggestPullRequest`.
- `plugins/git/src/ui/transport/git.client.ts`: `GitClient.pullRequest`, `createPullRequest`, `suggestPullRequest`.
- `plugins/git/src/ui/testing/fake-transport.ts`: `FAKE_PULL_REQUEST`, `fakeTransport` (pullRequest, createPullRequest,
  suggestPullRequest).
- `plugins/git/src/ui/components/pull-request-button/`: `DcfHarnessGitPullRequestButtonComponent`,
  `harnessGitPullRequestButtonTheme`, `IHarnessGitPullRequestButtonTheme`.
- `plugins/git/src/ui/components/pull-request/`: `DcfHarnessGitPullRequestComponent`, `harnessGitPullRequestTheme`,
  `IHarnessGitPullRequestTheme`, `IHarnessGitPullRequestCheckboxTheme`.
- `plugins/git/src/ui/components/changes-summary/changes-summary.component.ts`: class summary updated.
- `plugins/git/src/ui/plugin.ts`: `GitPlugin.providers` (store).
- `plugins/git/src/ui/public-api.ts`: the two components.

### Tokens (S4)

- implementer: not available (the harness exposes no token count for this run)

### Documented symbols (doc comments added or updated)

- `plugins/git/src/shared/contracts.ts`: `GIT_PUSH_TIMEOUT_MS`, `GIT_PR_TITLE_MAX`, `GIT_PR_DESCRIPTION_MAX`, `GIT_PR_COMMITS_MAX`, `GIT_PULL_REQUEST_BLOCKING_CODES`, `GIT_PULL_REQUEST_CODES`, `GitPullRequestCode`, `GitPullRequestCommit`, `GitPullRequestPush`, `GitPullRequestExisting`, `GitPullRequestView`, `GitPullRequestRequest`, `GitPullRequestCreateResult`, `GitPullRequestSuggestRequest`, `GitPullRequestSuggestion`.
- `plugins/git/src/backend/git-runner.ts`: `GitRunOptions.env`, `ManagedCommandErrors`, `ManagedCommandSpec`, `runManagedCommand`.
- `plugins/git/src/backend/gh-runner.ts`: `GH_TIMEOUT_MS`, `GhRunOptions`, `GhRunner`, `GhMissingError`, `GhTimeoutError`, `GhFailedError`, `ghEnvironment`, `ManagedGhRunnerOptions`, `ManagedGhRunner.run`, `ManagedGhRunner.dispose`.
- `plugins/git/src/backend/git-parsers.ts`: `currentBranchArgv`, `pushRemoteArgv`, `remotesArgv`, `remotePushUrlsArgv`, `verifyCommitArgv`, `isAncestorArgv`, `revListNotArgv`, `prPushListArgv`, `prRangeCommitsArgv`, `prPushDetailArgv`, `pushArgv`, `setUpstreamArgv`, `rangeCountArgv`, `rangeDiffArgv`, `rangeSubjectsArgv`.
- `plugins/git/src/backend/pull-request.ts`: `PullRequestRemote`, `parseRemoteAddress`, `isGitHubHost`, `firstBlockingCode`, `branchInWords`, `PullRequestCommitText`, `suggestPullRequestTexts`, `validatePullRequestRequest`, `classifyPushFailure`, `classifyCreateFailure`, `saysAlreadyExists`, `isPullRequestUrl`, `splitPullRequestSuggestion`, `buildPullRequestPrompt`.
- `plugins/git/src/backend/services/GitPullRequestService.ts`: class `GitPullRequestService`, `GitPullRequestOptions`, `GitPullRequestTimeouts`, `configureEnvironment`, `resetRunner`, `useGhRunner`, `useTimeouts`, `dispose`, `view`, `create`.
- `plugins/git/src/backend/services/GitCommitMessageService.ts`: class summary updated; `suggestPullRequest`; private `model`, `streamPrompt`.
- `plugins/git/src/backend/http/GitController.ts`: `pullRequest`, `createPullRequest`, `suggestPullRequest`.
- `plugins/git/src/shared/models/GitSettings.ts`: class description, `commitAiEnabled`, `commitModel` comments.
- `tests/unit/plugins/git/git-support.ts`: `GITHUB_REMOTE_URL`, `GhAnswer`, `GhCall`, `FakeGh`, `installFakeGh`, `installGitOnlyPath`, `pushWrappedRunner`, `pullRequestService`.

### What the screen (S4) needs to know

- Route contracts are final: `GET /workspaces/:workspaceId/git/pull-request?base=&repo=&worktree=` → `GitPullRequestView`; `POST .../git/pull-request` with the seven confirmed fields plus `title`, `description`, `draft` (and optional `repo`/`worktree`) → HTTP 201 with `{ ok: true, number, url, created }` or `{ ok: false, code, pushed }`; `POST .../git/pull-request/suggest` with `{ from, head, description }` (plus optional `repo`/`worktree`) → HTTP 201 `{ title, description, provider, model }`. Validation errors are 400, non-loopback 403 before any lookup, unknown workspace 404, missing token 401.
- `remoteHead` is `null` while the branch is not on GitHub; the confirmation must send the same seven fields the view showed (`remote`, `repository`, `baseRepository`, `branch`, `base`, `head`, `remoteHead`). After a refusal with `pushed: true` or a `changed` answer, read the state again: the next confirmation sends the new `remoteHead`.
- 18 codes of `GitPullRequestCode` (`GIT_PULL_REQUEST_CODES`): 11 blocking (`detached`, `no-remote`, `remote-not-github`, `gh-missing`, `gh-signed-out`, `github-unreachable`, `repository-not-found`, `base-not-found`, `on-base`, `behind`, `no-commits`) and 7 of confirmation (`changed`, `push-signed-out`, `push-refused`, `push-timeout`, `draft-unsupported`, `not-allowed`, `create-failed`).
- `view.push` absent only when GitHub already has the same head; otherwise `{ total, commits }` with at most 50 newest-first rows. `uncommitted` never blocks.
- `host` is present when the push address parsed (`git.example.test` included) and absent for an unparseable or doubled address (copy command only for `host` values returned by the server).
