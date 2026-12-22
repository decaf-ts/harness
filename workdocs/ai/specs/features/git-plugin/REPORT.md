# Git plugin - report

## Playbook: feature

Spec route: more than 10 files, public routes and contracts.

The runner has a time limit and safe read options everywhere; the worktree list leaves out checkouts that no longer exist, counts changes and gives `head` and `main`; one graph query (branch filter, full message) feeds both screens.

What gives the branch today: `GET /workspaces/:id/branch` (`src/server/controllers/workspace.controller.ts:282`, `src/core/workspace/WorkspaceRegistry.ts:908`). It stays, for the label with git off; the selector reads the git plugin.

## Throughput

- **Blocking first steps:** K1, alone. It moves types out of a file of the files lanes and touches the shared lists.
- **Independent workstreams:** backend B1 to B4 (`plugins/git/src/backend`, tests); client P1, F1, D1, L1, L2, X1, on a fake transport until W1.
- **Shared mutable state:** the files under "Shared files".
- **Smallest safe decomposition:** two implementers after K1. Nothing is needed from for-angular.

## Slices and lanes

| Order | Backend lane | Client lane | Checks | Waits for |
| --- | --- | --- | --- | --- |
| 1 | K1 package, contracts, wiring, default, moved types | | C1, C2 | files lanes with a clean `workspace-files.ts` |
| 2 | B1 runner, reads, marks | P1 cards of plugins that are off | C3 to C10; C20, C21 | client: slice R5 of files, committed |
| 3 | B2 writes | F1 branch selector, its panels, commit rows, new session | C11, C12; C33 to C35 | |
| 4 | B3 branches, worktrees, events, tool | D1 resize handle moved, diff, preview, diff tab | C13 to C18; C22 to C26, C39 | |
| 5 | B4 commit message, preview address | L1 Git side of the tab | C19, C38; C27 to C31 | |
| 6 | | L2 Session side | C32 | |
| 7 | | X1 settings | C36 | |
| 8 | W1 walk, documents | | C37 | all |

## Shared files

| File | Slices | Neighbour |
| --- | --- | --- |
| `plugins/files/src/shared/workspace-files.ts`, `src/ui/index.ts`, `src/ui/transport/workspace-files.client.ts` and its spec | K1 | both files lanes |
| `src/server/bootstrap.ts`, `src/plugins/PluginHttpRegistry.ts` | B4 | files backend, webhook |
| `src/ui/harness/modal/harness-modal/*` | F1 | none |
| `package.json`, `src/core/config.ts`, `tests/unit/server/boot-config.test.ts` | K1 | files |
| `src/frontend/angular.json`, `tsconfig.json`, `tsconfig.spec.json`, `src/app/plugins/tsconfig.browser-app.json`, `src/tailwind.css` | K1 | any plugin lane |
| `src/ui/harness/right-panel/harness-right-panel/*`, `src/ui/harness/public-api.ts` | P1, F1, D1 | files client |
| `src/ui/harness/workspaces/harness-workspace-chat/*`, `workspace.service.ts` | F1 | commands, browser |
| `src/frontend/src/assets/i18n/en.json`, `pt.json`, `plugin-settings.registry.ts`, `app.config.ts` | P1, F1, L1, X1 | all |
| `src/ui/agent/components/chat-artifact-diff/*`, `src/frontend/src/app/components/shell/*` | D1 | none |

## What slice R5 of files must give (the client lane waits for it)

1. The right panel splits, and a request can ask for the lower pane, with a key and a title per tab.
2. A count or a short text on a tab, given by the plugin and changing while the tab is open; over 99 it reads `99+`.
3. A small saved state per tab, plain data, given to the component and written by it, kept with the layout, for tabs without an instance too.

The names are those of R5. One of the three missing: the client lane stops and says which.

## What stays different

Only the owner's own choices: the branch selector below the chat (AD-066), the card "Enable to use" (AD-067), one plugin (AD-068), and decaf's confirmation for discard, revert and cherry-pick (AD-069).

Fitted to this code base, with the same behaviour on screen: the preview address carries a ticket, because our routes ask for a token that a frame cannot send (`bootstrap.ts:1060-1092`); the Session side reads the names of our tools (`fs_read`, `fs_write`, `fs_edit`, `str_replace`, `apply_patch`); a repository that git does not list is refused; worktrees made by another program stay where they are.

## For the files spec


- Its slice B6 and the routes `files/git/*` (`amendment-1.md:122-124`, checks C60 and C77) are replaced by `/workspaces/:id/git/marks`, `lines`, `blame`, same shapes. K1 changes the three URLs of the files client. Its slice G1 asks only while `isPluginActive("git")`.
- Its AC 256 and the last step of its walk (read-only tree with the plugin off) contradict the newer decision that a panel of a plugin that is off does not open. The code may stay; the walk step must go.

## Decision

The shape is fixed by the plan and by the owner's words; no proposals were written.

- DECISION FLAGGED FOR REVIEW: `runManagedProcess` as runner vs `harness-subprocess` named in the dispatch - with the default sandbox mode that service refuses every command, `503 SANDBOX_UNAVAILABLE` (`evidence/runner-probe.txt`). Its sandbox is for what the model runs; here the user presses the button. The tool of the agent keeps the sandbox rule.
- DECISION FLAGGED FOR REVIEW: git on by default vs off, as browser and terminal - files is on.
- DECISION FLAGGED FOR REVIEW: browser and terminal cards show "Enable to use" on a default boot, because they are not in the default list, vs adding them - it follows from the owner's rule; the default list is his.
- DECISION FLAGGED FOR REVIEW: an unlisted repository is refused vs falling back to the first one - a discard could reach the wrong repository. Not visible in normal use.
- DECISION FLAGGED FOR REVIEW: Change routes local only vs any client with the token, as the files writes - the safer choice.
- DECISION FLAGGED FOR REVIEW: three optional inputs in `DcfChatArtifactDiffComponent` (first lines, header off, line template) vs wrapping it untouched - untouched, each hunk is numbered from 1 and has its own header, and changed words and colours cannot be drawn.
- DECISION FLAGGED FOR REVIEW: the preview address of door 8 is open to whoever has its ticket vs a frame filled by the client - it is how a page loads its own styles, images and scripts; a page that is shown can read other files of the same workspace through it.
- DECISION FLAGGED FOR REVIEW: files shows HTML by putting at most 50 assets into the document (its AC 239) vs this address - two ways for one thing. The files lane may change to it; this plan does not touch files.
- DECISION FLAGGED FOR REVIEW: one optional input in `DcfHarnessModalComponent`, Escape closes or not, vs closing always - the graph and the manager stay open; without the input nothing changes.
- DECISION FLAGGED FOR REVIEW: settings as the decorated model `GitSettings`, stored in the plugin config, vs a component of its own - rule of the repository, and one component less. The section saves with its button as the other sections.
- DECISION FLAGGED FOR REVIEW: move `ShellResizeHandleComponent` to `src/ui/harness/shell` vs a new handle - a plugin may not import the application.

## Baseline

Measured 2026-12-22 on the shared tree, with neighbours' uncommitted files, a few commits before the base above.

| Gate | Result |
| --- | --- |
| `npx tsc` on root, `plugins/files`, frontend app and spec | exit 0, about 4 s each |
| eslint on right panel, workspaces, `src/plugins` | exit 0 |
| jest `tests/unit/structure` and `boot-config.test.ts` | 8 suites, 54 tests pass, 5 s |
| frontend: right panel, workspace service, workspace chat, app plugins | 55 of 56 pass, 25 s. The failure, `[C85] opens one tab per instance`, was slice R4 of files being written; it was committed later and was not run again |

The specs of the shell and of the chat diff, the integration suites and the full suite were not run.

## Complexity

**8/10.** A new plugin with 27 routes, 11 of which change user repositories, five components, one rule in the right panel for four plugins and a seam in the new-session path. The rules are written in the plan.

## Regression test

required: the present suites of the right panel, the chat footer, `WorkspaceService.newSession`, `DcfChatArtifactDiffComponent`, `DcfHarnessModalComponent` and the shell (resize handle) pass unchanged (C20, C23, C25, C33, C35): their consumers are outside this task.

## Tokens

- planner: not available

## Implementation (backend lane: K1, B1 to B4)

Slices committed, no AI attribution:

- K1: `@decaf-ts/harness-git` package, shared contracts/settings/errors/model, moved files-plugin git types (type-only import), files client URLs to `/workspaces/:id/git/{marks,lines,blame}`, default plugin, frontend wiring, module map and parity entry
- B1: managed git runner, pure parsers, workspace/repository/worktree gate, repository reads, marks/lines/blame/file, settings service over `GitSettings`, `/workspaces/:workspaceId/git` read controller
- B2: stage, unstage, commit, discard, revert, cherry-pick service and local-only routes
- B3: branch switch/create guards, managed worktree add/remove, SSE change stream with shared poll guard, `git_worktree` tool and `agentTool` live sync
- B4: commit message service/routes (`GET/POST suggest`), preview tickets, `/git-preview/*` route
- shared: `isGitPreviewRequest` exemption in `PluginHttpRegistry` and `createRestAuthGuard`
- docs: `PARITY.md` git plugin entry

### Decisions flagged

- DECISION FLAGGED FOR REVIEW: settings live in the `GitSettings` singleton row (`harness_git_settings`) through decaf `ModelService`, seeded from the manifest defaults and updated from `onConfigChange`, vs plugin-config patch only — required by the dispatch overriding the plan; the manifest keeps the door 7 defaults and schema.
- DECISION FLAGGED FOR REVIEW: `marks` derives `copied` from `git diff --cached --name-status -C` for staged adds vs never returning `copied` — git status porcelain does not emit the `C` status.
- DECISION FLAGGED FOR REVIEW: removing the main checkout answers `worktree-is-main` before the managed-folder containment check and a symlink argument is refused, vs the order first written returning `worktree-not-found` — the checks require the `worktree-is-main` code.
- DECISION FLAGGED FOR REVIEW: extra files outside the prompt list — `plugins/git/src/backend/workspace-gate.ts` (workspace/repository/worktree gate and local-only rule), `plugins/git/src/backend/services/GitSettingsService.ts` (settings persistence), `tests/unit/plugins/git/git-support.ts`, `tests/integration/server/git-server-support.ts` (test helpers).
- DECISION FLAGGED FOR REVIEW: branch value is empty when HEAD is detached vs `HEAD` — consistent across status, branches and graph.
- DECISION FLAGGED FOR REVIEW: preview tickets have no expiry, capped at 64 with oldest evicted, vs time-boxed tickets — door 8 of the plan.

### Difficulty

- `GitSettings.ts` was concurrently extended by the client lane (`enabled`, commit-model options, i18n metadata); the backend service reads/writes the six door 7 fields and leaves `enabled` defaulting to true. X1 integration must reconcile the extra field.

### Files changed (backend lane)

- `plugins/git/**` (shared, backend, tests helper, package manifest and configs; UI files belong to the client lane)
- `plugins/files/package.json`, `plugins/files/src/shared/workspace-files.ts`, `plugins/files/src/ui/transport/workspace-files.client.ts`, its spec
- `src/core/config.ts`, `tests/unit/server/boot-config.test.ts`, `tests/unit/structure/agents-module-map.test.ts`
- `src/frontend/tsconfig.json`, `src/frontend/tsconfig.spec.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json`, `src/frontend/src/tailwind.css`
- `src/plugins/PluginHttpRegistry.ts`, `src/server/bootstrap.ts`
- `package.json`, `AGENTS.md`, `README.md`, `PARITY.md`
- `tests/unit/plugins/git/**`, `tests/unit/structure/git-plugin-structure.test.ts`, `tests/integration/server/git-*.test.ts`

### Proofs (last lines)

- unit (`tests/unit/plugins/git tests/unit/server/boot-config.test.ts tests/unit/structure`): `Tests: 73 passed, 73 total`
- integration (six `git-*.test.ts` suites): `Tests: 19 passed, 19 total`
- typecheck root/git/files/frontend app and spec: exit 0
- eslint (plugins/git/src, plugins/files/src, listed UI areas): exit 0
- files client transport spec (`workspace-files.client.spec.ts`): `Tests 3 passed (3)`
- git UI specs: 4 files passed; `harness-git-changes.component.spec.ts` fails in the client lane's own mock setup (not touched by this lane)

### Tokens

- implementer: not available

### What is not proven

- Client slices P1, F1, D1, L1, L2, X1 and W1 walk were not run by this lane.
- The 30 s HTTP timeout was proven at runner/service level (unit), not over HTTP.
- Full suite not run.

## Fix round 1 (server review)

Findings of `evidence/REVIEW-server.md`. Each test failed before its fix.

| Item | Change | Test |
|---|---|---|
| R1 | `resolveTarget` (workspace-gate) is the one base: git runs at the top of the selected checkout; `toCheckoutPath`/`toWorkspacePath` serve marks, lines, blame | `checkout-base.test.ts` (2 failed first) |
| R2 | clean checks pass `--untracked-files=all --ignore-submodules=none`; a failed status refuses the removal | `removal.test.ts` |
| R3 | reads override signature, merge driver, submodule diff and pager settings and allow no transport; `filter.*` limit in the README | `read-programs.test.ts` (3 failed first) |
| R4 | `GitUpstreamError` instead of `Error` | `refusals.test.ts` |
| N2 | preview refuses `.git` paths, links included (403) | `refusals.test.ts` |
| default folder | `.harness/worktrees` | `defaults.test.ts` (2 failed first) |
| N5 | `branch -D` only with `force`; otherwise `worktree-dirty` when the `wt/` branch has commits no other branch holds | `removal.test.ts` |

Tests of items R2, N5, R4 and N2 were committed after their sources.

Proofs: `tests/unit/plugins/git` `Tests: 38 passed, 38 total`; git integration suites, on a built
`git archive` copy of the head, `Tests: 19 passed, 19 total`; typecheck (root, git plugin) and
ESLint (plugin backend and shared, new tests) exit 0. Full suite not run.

Flagged decisions:

- DECISION FLAGGED FOR REVIEW: the unproven-branch refusal reuses `worktree-dirty` vs a new code.
  The client has no code for it; its text speaks of uncommitted changes and its retry forces.
- DECISION FLAGGED FOR REVIEW: without `force` the proven branch is deleted with
  `update-ref -d <ref> <oid>` vs `branch -d`, which refuses a branch merged elsewhere than HEAD.
- DECISION FLAGGED FOR REVIEW: files outside the review's list changed (`workspace-gate.ts`,
  `git-parsers.ts`, `git-runner.ts`) vs route-by-route fixes.

Not covered: commits on a detached HEAD of a managed worktree are still lost by a removal
without `force`; a `core.worktree` set in the repository configuration is followed.

Tokens: implementer (fix round 1): not available.

## Fix round 2

| Item | Change | Test |
|---|---|---|
| R5 | removal without `force` refuses a HEAD with commits no branch, tag or remote holds | `removal.test.ts` (2 failed first) |
| R6 | `GitOperationError.losses` and a message for each loss | `removal.test.ts` (3 failed first) |
| R7 | the work tree must contain the folder at discovery; each checkout is proven before use | `checkout-root.test.ts` (3 failed first) |
| R8 | two unused imports removed | ESLint |
| N10-N12 | `file` refuses `.git`; unstaging a rename restores both sides; a kept branch answers a `warning` | `notes.test.ts` (5 failed first) |

Proofs: `tests/unit/plugins/git` `Tests: 56 passed, 56 total`; git integration suites on a built
`git archive` copy `Tests: 19 passed, 19 total`; typecheck (root, git plugin) and ESLint (plugin
backend and shared, git unit tests) with no error. Full suite not run.

What the screen must read (`plugins/git/src/ui` not touched):

- `result.error.losses` on `worktree-dirty`: `"uncommitted-files"`, `"own-commits"`, or both, in
  that order. The confirmation before "Force remove" must name what is listed.
- `result.warning` on `ok: true`: the worktree is gone and the branch was kept.

Flagged decisions:

- DECISION FLAGGED FOR REVIEW: `file` refuses `.git` for every workspace vs only a subfolder one;
  one rule, the same as the preview.
- DECISION FLAGGED FOR REVIEW: besides the check in discovery, each checkout is proven again
  before use (one more git call per request) vs the discovery check alone, which the 60 s cache
  and a per-worktree configuration pass by.
- DECISION FLAGGED FOR REVIEW: `PARITY.md` updated, outside the items of the round.

Tokens: implementer (fix round 2): not available.

## Client lane and closing

The client lane left no report; this is read from its commits.

- Screen transport, host token and diff helpers; commit rows with their rails.
- Changes tab (Git and Session sides) and diff preview; branch selector below the chat with its four dialogs; registration of the changes and diff panels; cards of plugins that are off; git settings.
- Fixes of the screens: diff lines fit the panel, plain error text, masked rows, graph selects only, Markdown images, worktree paths.
- Closing, after `evidence/REVIEW-client.md`: blank line alone in a hunk; untracked binary or too large file; change stream reconnects; each loss of a removal named and the server warning shown; target checked again after a question; late answers of a workspace left are dropped; native controls replaced by the library's; a `core.worktree` naming a repository above is refused.
- Left as they are, from the review notes: a change of only the final newline draws an unchanged row and its note; diffs are not masked, only session operations are; Markdown reading loads external images; the session and commit-rows components have no spec of their own; on a detached HEAD only the branch name is compared after a question.


## Live walk

The 25 steps of the walk were run once on a clean copy with its own ports and data, on a clone of a test application and throwaway repositories, with a scripted OpenAI-compatible model for the session steps.

Fixed during the walk, each with a test: the update time drawn as a field of the settings form; a refused worktree folder replaced by the default and reported as saved; the branch panel cutting its action texts; a rewritten line counted twice in the preview; a staged rename previewed as a new file, then drawn without its names; the file name squeezed out of the preview header; an empty Markdown reading of a file written by a patch.

Outside the plugin or left open: the bugs and the ticket of the walk in `workdocs/ai/artifacts/`. A reload does not bring the panel tabs back, because the panel now lives in the memory of the page.

## Final review

A forced removal could delete commits its question never showed. The request now carries `acceptLosses`, the server looks again and refuses with the present losses, a bare `force` accepts nothing (HTTP and `git_worktree`), and a change of the box drops the question. A revert or cherry-pick also compares the commit of HEAD.
