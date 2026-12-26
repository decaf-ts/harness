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

## Complexity

7 - it sends code outside with the account of the person: a wrong destination, a commit not shown or a secret in an error cannot be undone; two external programs, 18 codes, a dialog and a dependency on work in progress. Nothing is stored.

## Regression test

required: `tests/integration/server/git-commit-message.test.ts` (existing), which guards the suggestion of a commit message whose model call is shared now; `tests/integration/server/git-write.test.ts`, whose list of local routes gains the three new ones; `tests/unit/plugins/git/runner-and-reads.test.ts` (existing), which guards the runner. They are checks C20 and C30.

## Tokens

- planner: not available

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`. No product code, no commit.
