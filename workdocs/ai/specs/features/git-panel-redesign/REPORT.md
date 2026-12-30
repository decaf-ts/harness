# Git side panel redesign: report

**Base commit:** b76c9429a01c82c99f2a16f9ab84d701eb499952

## Playbook: feature

## Trace

Entry: `GitChangesPanel` -> `DcfHarnessGitChangesComponent` -> `GitClient` -> `GitController` -> `GitRepositoryService` / `GitCommitMessageService` / `GitSettingsService` -> git. Other readers of the changed pieces: `git.diff` tab, footer branch selector (graph), gen-ui diff block (artifact diff), every menu user.

## Data shape

View state is one filter (`unstaged`, `staged`, `branch`, `last-turn`, `uncommitted`, commit) from which the file list, counts and diff source derive; persistent view options are fields of `GitSettings`.

## Decision

Rebuild the Changes tab as a composition of a header, a file list, file rows that embed the existing diff component, a commit dialog and a shared graph table. Three shapes were judged; see `evidence/PROPOSALS.md`.

## Throughput

- blocking first steps: build the worktree and record the built baseline; then S1 (routes) and S2 (primitives).
- independent workstreams: n/a: one implementer; S3 to S8 share the `changes` component and the i18n files.
- shared mutable state: the changes component; split into child components in S3 before adding behaviour.
- smallest safe decomposition: one implementer, sequential, one commit per slice.

## Baseline (planner, at `b76c9429a`, this worktree)

| Command | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npm run lint` | exit 0 (0 errors, 41 warnings) |
| `npx vitest run tests/integration/server/git- tests/unit/plugins/git tests/unit/structure/git-plugin-structure tests/unit/structure/plugin-structure tests/unit/structure/settings-layouts tests/unit/structure/remote-policy` | exit 1: 124 passed, 3 failed, 12 skipped; 20 of 22 files failed. Suites do not load: `@decaf-ts/harness-plugin-sdk/*` and `lib/esm` are not built in this worktree. The 3 failed tests (`git-plugin.test.ts` C9 and "404 while the plugin is off", `git-settings-off.test.ts`) have no confirmed cause |
| `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts' ...` | exit 1: does not build, `src/frontend/node_modules` (a link to `../../node_modules` in the main checkout) is missing here |

Full suite: not run.

**Before the first edit** (the planner could write only under `workdocs/ai/`): run
`ln -s ../../node_modules src/frontend/node_modules`, `npm run build:plugins`, `npm run build`, then
the two test commands above, and record the results under `## Baseline (built)` in `REPORT.md`.
A failure left after the build is the base's: file it, do not fix it here. No `npm ci` / `npm install`.

## Baseline (built)

Built in this worktree before the first edit: `ln -s ../../node_modules src/frontend/node_modules`, `npm run build:plugins` (exit 0), `npm run build` (exit 0).

| Command | Result |
| --- | --- |
| `npx vitest run tests/integration/server/git- tests/unit/plugins/git tests/unit/plugins/required-fields.test.ts tests/unit/structure/git-plugin-structure tests/unit/structure/plugin-structure tests/unit/structure/settings-layouts tests/unit/structure/remote-policy` | exit 0: 23 files, 291 tests passed (19.3 s) |
| `node bin/plugin-list.mjs && (cd src/frontend && npx ng test harness-client --watch=false --include='../../../plugins/git/src/ui/**/*.spec.ts' --include='../../../plugins/core/src/ui/components/menu/*.spec.ts' --include='../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts')` | exit 0: 18 files, 140 tests passed (8.5 s) |
| `npx tsc -p tsconfig.json --noEmit` / `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 (planner; rechecked per slice) |

The planner's baseline failures came from the missing frontend link and unbuilt artifacts; with the build in place they do not reproduce.

Code index: `codegraph explore "DcfHarnessGitChangesComponent DcfHarnessGitDiffComponent GitController GitRepositoryService GitSettingsService DcfHarnessComposerInsertService"` -> 205 symbols across 5 files: the git controller and repository service, the changes and diff components, the composer insert service and its callers (chat `followInsertions`, files, voice, workspaces panes). The index is from the main checkout's branch, so each file was opened from this worktree before editing.

## Regression test

required: the existing specs of the changes, diff, branch, menu and artifact-diff components and the git integration tests keep the behaviour the change touches (shared code, public contract); covered by checks C47 and C48. A test whose expected screen this spec ends is rewritten with the claim that replaces it.

## Complexity

10 - over 40 files across five plugins, new routes and two cross-plugin contracts, a commit-subset write path, and a full screen rebuild with 48 checks.

## Flagged decisions (planner)

- DECISION FLAGGED FOR REVIEW: filter opens on Unstaged vs on all uncommitted — first row of the source menu.
- DECISION FLAGGED FOR REVIEW: Commits section kept in the file list vs dropped — drawn in screenshot 3 and it carries the History tab.
- DECISION FLAGGED FOR REVIEW: filter after the branch dropdown, `⋯` last vs other places — the owner did not place them.
- DECISION FLAGGED FOR REVIEW: comment pencil adds to the next message, arrow sends now vs both only filling the composer.
- DECISION FLAGGED FOR REVIEW: a partially staged file in a chosen subset is committed whole vs index content only.
- DECISION FLAGGED FOR REVIEW: the extra rows (Stage all, Unstage all, Session history, Group by folder, Hide secrets, Stage, Discard, Open diff in tab) vs dropping them — no capability may be lost.
- DECISION FLAGGED FOR REVIEW: panel shortcuts are not listed in Settings > Keyboard shortcuts vs registering them — `Ctrl+P` would conflict with `files.open`.
- DECISION FLAGGED FOR REVIEW: the planner did not build the worktree or add the `src/frontend/node_modules` link, so the test baseline is partial vs writing outside `workdocs/ai/` — the dispatch allows writes there only. The test runs it made wrote an `.angular` cache, which it removed.
- DECISION FLAGGED FOR REVIEW: departures from the screenshots are recorded as AD-001 to AD-004 in the spec folder's `.specs/STATE.md`, sourced from the dispatch page and the owner's quoted words.

## Questions for the owner

1. Which filter opens first? Recommended: Unstaged.
2. Keep the Commits list beside the file list, now that the graph is a dialog? Recommended: keep.
3. Comment box: arrow sends now, pencil adds to your next message? Recommended: yes.
4. Committing chosen files: a partially staged file goes whole. Recommended: accept, the dialog says so.
5. Empty message: generate and commit without showing it first? Recommended: yes, as the placeholder says.
6. "Last turn" lists only changes made by the file tools, not by shell commands. Recommended: accept.

## Owner answers after the spec (implementer)

- Q1 Unstaged default, Q3 arrow sends now and pencil appends to the next message, Q4 partially staged file committed whole with a notice, Q6 "Last turn" lists file-tool changes only: the planner's recommendations hold.
- Q2: the Commits section stays under the file list (`evidence/refs/3.png`); the graph opens in a modal (`10.png`).
- Q5: a commit requires a message. `Commit` and `Commit and push` are disabled while the message box is empty; Generate writes the text into the box for the person to review and commit. `plan.md` (commit dialog, rules, texts, AC 32, assumption row) and `checks.md` (C32) amended; both spec-lean validators exit 0 (plan: 1 pre-existing warning, checks: 2 pre-existing warnings). Committed alone before any code.

## Out-of-scope findings

- `workdocs/ai/artifacts/BUG-30-12-2026-03-npm-ci-fails-because-package-lock-is-out.md`

## Tokens

- planner: not available

## Slice 1 - server reads and writes

Checks C1 to C8. Changed: `plugins/git/src/shared/contracts.ts`, `plugins/git/src/shared/settings.ts`, `plugins/git/src/shared/models/GitSettings.ts`, `plugins/git/src/backend/git-parsers.ts`, `plugins/git/src/backend/services/{GitRepositoryService,GitSettingsService,GitCommitMessageService}.ts`, `plugins/git/src/backend/http/GitController.ts`, `src/shared/remote/device-routes.ts`. New tests: `tests/integration/server/git-changes.test.ts` (C1, C2, C7, C8), `tests/integration/server/git-commit-push.test.ts` (C3, C4, C5, C6). Existing tests updated to the new contract (same criteria): `tests/integration/server/git-read.test.ts` C9 `GET config` now includes the six view fields (AC 8), `tests/unit/plugins/git/defaults.test.ts` C1 keeps the form configuration equal to the manifest schema and reads the six view fields as row fields beside `redactDiff` (AC 8).

Gates: server gate (git-changes, git-commit-push, git-plugin, git-read, git-write, git-commit-message, tests/unit/plugins/git, required-fields, remote-policy) 18 files 153 passed; plugin-structure + settings-layouts 124 passed; `npx tsc -p tsconfig.json --noEmit` exit 0; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run lint` exit 0 (41 pre-existing warnings). `npm --prefix plugins/git run build` and `npm run build` rebuilt for the integration tests.

- DECISION FLAGGED FOR REVIEW: the new `POST` routes (`push`, `view-options`) answer Nest's default `201` like the existing git `POST` routes (`commit`, `suggest`, `stage`) vs `200` in the plan Surface table — body and errors match the table; changing only the new routes would make two conventions. Any check only asserts 400/403 on them.
- DECISION FLAGGED FOR REVIEW: `GET config` parity test in `git-read.test.ts` and manifest config test in `defaults.test.ts` updated to the six new fields (AC 8 / C8) vs keeping the old literal — the criterion requires the fields in `GET config` and `diffWrap: true` differs from the form-field-only comparison.
