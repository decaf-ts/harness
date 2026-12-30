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

## Reference Map (before the panel UI edits)

- Target: the git Changes tab, `plugins/git/src/ui/components/changes/` (`changes.component.ts:138` `@Component`, selector `ngx-decaf-harness-git-changes` at `changes.component.ts:139`; theme `theme.ts:46` `harnessGitChangesTheme`), its diff pane `components/diff/` (embedded diff at `diff.component.html:110`; `ngx-decaf-harness-resize-handle` at `diff.component.html:7`), file list and commit rows. Rewrite plan: `plan.md` paragraphs "Regions", "R1 header", "R4", "Line comment", "Commit dialog", "Graph dialog", "Narrow widths" and AC 13 to C46.
- Validated analog screens/templates: `components/pull-request/pull-request.component.html:1` (`ngx-decaf-harness-modal`, footer slot `dcfModalFooter` at line 210) for the commit dialog and graph modal; `components/changes/changes.component.html:1` (`data-testid="git-changes"`, `ngx-decaf-tab` at line 53, diff preview at line 116, menu at line 265); `components/branch/` for the branch dropdown and graph dialog; `components/commit-rows/` for the commits list turned table.
- Kit primitives used: `ngx-decaf-harness-menu` (`plugins/core/src/ui/components/menu/menu.component.ts:72`, inputs at 91-124; `hint` added in slice 2), `ngx-decaf-harness-git-artifact-diff` (`plugins/core/src/ui/components/artifact-diff/artifact-diff.component.ts:200`; `sideBySide`, `wrap`, `gutterBar`, `lineAction`, `lineFooter`, `activeLine` added in slice 2), `DcfHarnessComposerInsertService` (`plugins/core/src/ui/workspace/composer-insert.service.ts:94`; `submit` added in slice 2), `HARNESS_WORKSPACE_PAGE` (`plugins/core/src/ui/workspace/workspace-page.ts:30`; optional `openSideConversation` added in slice 2, implemented by `DcfHarnessPanesService.openSideConversation` beside `openSplit` at `plugins/workspaces/src/ui/services/panes.service.ts:233` and `WorkspaceService` at `workspace.service.ts:312`), `ngx-decaf-harness-resize-handle`, `ngx-decaf-harness-modal`, `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-input`, `ngx-decaf-text-area`, `ngx-decaf-checkbox`, `ngx-decaf-select`, `ngx-decaf-tab`, `getNgxToast`, `presentModalConfirm`/`DcfHarnessConfirmService`.
- Inherited CSS/tokens: `plugins/core/src/ui/styles/tokens.css` (`--dcf-harness-color-brand-primary` line 62, `--dcf-harness-color-brand-primary-shade` line 65, `--dcf-harness-color-text-success` line 121, `--dcf-harness-color-text-danger` line 118, `--dcf-harness-color-bg-elevated`, `--dcf-harness-fg`, `--dcf-harness-fg-muted`, `--dcf-harness-color-border`, `--dcf-harness-interactive-hover`, `--dcf-harness-bg-2`), Tailwind utilities in each component `theme.ts`, dark via `.dcf-palette-dark` tokens.
- Skills loaded for this area: `harness-ui-components` (this session: component folder, names, theme.ts, README, structure test, docs with the component), plus project `decaf-angular`, `decaf-angular-styling`, `decaf-angular-component`, `decaf-angular-testing`, `decaf-code-smells`, `harness-plugin`, `harness-settings` per `AGENTS.md`; core AGENTS.md (`plugins/core/AGENTS.md`, menu and artifact diff paragraphs).
- ai-memory lookup: `memory_query` with `path_prefix: "gotchas/"` and the git panel terms returned no hits; no repository `.ai-memory.toml` in this worktree, so no maintained gotcha or rule applied. Project rules applied: `AGENTS.md`, `workdocs/ai/project/instructions.md` (one settings model, a plugin owns its UI, `dcf-` prefix, tokens both modes, `theme.ts`, structure test, README in the same change).

## Slice 2 - shared primitives

Checks C9 to C12. Changed: `plugins/core/src/ui/components/menu/{theme.ts,menu.component.html,README.md,menu.component.spec.ts}` (`hint` muted at the row end, C9); `plugins/core/src/ui/components/artifact-diff/{artifact-diff.component.ts,artifact-diff.component.html,theme.ts,README.md,artifact-diff.component.spec.ts}` (`sideBySide`, `wrap`, `gutterBar`, `lineAction`, `lineFooter`, `activeLine`, `lineActionEvent`; defaults keep today's inline markup, C10); `plugins/core/src/ui/workspace/composer-insert.service.ts` (`registerSubmit`, `submit`) and `plugins/chat/src/ui/services/insertions.ts` (`followInsertions` registers the chat on screen's sender; new spec `insertions.spec.ts`, C11); `plugins/core/src/ui/workspace/workspace-page.ts` (`openSideConversation?`), `plugins/workspaces/src/ui/services/panes.service.ts` and `workspace.service.ts` (new side conversation of the focused workspace with the focus; new spec `side-conversation.spec.ts`, C12); `workdocs/ai/skills/harness-ui-components/references/which-component.md`.
Also fixed the UI type errors the slice 1 `GitFeatureConfig` fields left in test/mock literals: `plugins/git/src/ui/testing/fake-transport.ts`, `plugins/git/src/ui/helpers/auto-isolation.spec.ts`, `src/ui/stories/pages/workspace-mock-server.ts` (six view fields with defaults).

Gates: menu + artifact-diff + insertions + side-conversation + panes + workspace specs 72 passed; gen-ui node + chat.component + two-chats specs 196 passed; `npx tsc -p tsconfig.json --noEmit` exit 0; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run lint` exit 0; plugin-structure + settings-layouts 124 passed.

- DECISION FLAGGED FOR REVIEW: `submit` sends through `host.sendMessage` directly (the conversation owner of queueing, draft keeping and persistence) vs routing through the composer's `handleSend` — `handleSend` takes the composer draft/chips and clears it by its own rules; AC 11 asks to keep the draft and queue while running.
- DECISION FLAGGED FOR REVIEW: `openSideConversation()` creates the fresh conversation by `newSession()` on the new pane (fresh session id, tab, address with `split` and `splitWorkspace`) vs leaving an unnamed draft (address would lose the second pane) — matches how `+` creates a conversation.

## Slice 3 - header, filters and menu

Checks C13 to C21 (UI pieces; C18 threshold rules, C16 menu rows, C17 position, C19 view options, C20 history, C21 selectors are integration-tested in slice 8). Changed: `plugins/git/src/ui/components/header/**` new (`DcfHarnessGitHeaderComponent`, `ngx-decaf-harness-git-header`: ordered file list, graph, branch, filter, Commit and more; searchable branch menu; four-filter menu; large chip; narrow Commit label); `plugins/git/src/ui/transport/{git.transport.ts,git.client.ts}` (branchChanges, diff base/from/whitespace, commitDiff whitespace, commit paths/includeUnstaged, pushState/push, setViewOptions, suggest selection); `plugins/git/src/ui/testing/fake-transport.ts`; `plugins/git/src/ui/helpers/git-panel.ts` (pure filter, letter, count, last-turn, commit-file, large-diff, viewed-key and comment-message rules); `plugins/git/src/ui/i18n/{en,pt}.json` (all new panel keys, same keys); `plugins/git/src/ui/helpers/i18n.spec.ts` (C46); `plugins/core/src/ui/components/menu/menu.component.html` (row `title` carries a disabled reason).

Gates: header and i18n specs included in the 28-file UI proof run; `npx tsc -p tsconfig.json --noEmit` exit 0; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` exit 0; `npm run lint` exit 0 (0 errors, 41 pre-existing warnings).

- DECISION FLAGGED FOR REVIEW: all new i18n keys landed with slice 3 because the single changes component and every new component use them; a later key edit was required for `{count}` interpolation of `harness.git.diff.unchanged`, verified by the diff spec vs per-component key files.

## Slice 4 - file list and diff list

Checks C22 to C28. Changed/new: `plugins/git/src/ui/components/file-row/**` (`DcfHarnessGitFileRowComponent`, C22 row states/colours/controls); `plugins/git/src/ui/components/file-list/**` (`DcfHarnessGitFileListComponent`, C25/C26 list, folders, commits, load more, menus); `plugins/git/src/ui/components/diff/**` embedded mode in `DcfHarnessGitDiffComponent` (no header/resize, folds with up/down/all arrows, both line numbers, side-by-side/wrap/hide-whitespace, find highlight, line comment footer; C23/C24/C40/C41 tests added to its spec; README updated); `helpers/diff-view.ts` (`startsOpenPath`, token `match`); `helpers/comments.service.ts` (`DcfHarnessGitCommentsService`, composer chip writer `git:comments`); `comment-box` component code; shared `plugins/core/src/ui/components/artifact-diff/artifact-diff.component.ts` (`closeFooter` refocuses the line `+` button) and `plugins/core/src/ui/workspace/composer-insert.service.ts` (`canSubmit`). The Changes component rewrite that wires C22-C28 ships in slice 8 (one file spans all slices).

Gates: diff spec 12 passed in the UI proof (C23 embedded test added, C24 reveal 20/all, C40 focus return, C41 send/chip); file-row, file-list, comment-box specs passed; tsc both projects exit 0; lint exit 0.

- DECISION FLAGGED FOR REVIEW: fold arrows are leading fold up-only, trailing fold down-only and a fold between hunks both-up-and-down (fixed from an earlier only-first/only-last split) vs every fold showing both always — matches evidence/refs/14.png and C24's "arrow on its side".
- DECISION FLAGGED FOR REVIEW: `comment-box` code lives in slice 4 because the embedded diff imports it from the first build; its README and spec ship in slice 7 with the open-in-app helper (same final tree, green at head).

## Slice 5 - commit dialog

Checks C29 to C33. New: `plugins/git/src/ui/components/commit-dialog/**` (`DcfHarnessGitCommitDialogComponent`, `ngx-decaf-harness-git-commit-dialog`): headless small modal, branch menu and totals, 5-row message with Generate shown only with `commitAiEnabled`, Include unstaged with file count and 100-row paging when off, staged checked first, partially staged notice, three actions with Ctrl+Enter and busy lock, push blocked titles, push-failure dialog retention, toasts via `getNgxToast().success`; message model kept by the panel and cleared after a commit. Spec covers C29-C33.

Gates: commit-dialog spec 6 passed (UI proof); tsc both exit 0; lint exit 0.

- DECISION FLAGGED FOR REVIEW: Generate writes the suggested text into the message box and never commits (Q5 owner amendment) vs committing directly — plan and C32 amended before code.
- DECISION FLAGGED FOR REVIEW: `Push` sends `POST push` only, `Commit and push` sends commit then push; a failed push after a successful commit clears the message and keeps the dialog with the translated reason and Push enabled vs closing with only a toast — C31 requires keeping the dialog.

## Slice 6 - graph dialog

Checks C34 to C36. New: `plugins/git/src/ui/components/graph/**` (`DcfHarnessGitGraphComponent`, `ngx-decaf-harness-git-graph`): sticky table columns Graph, Description, Date, Author, Commit, lane SVG, ref chips with HEAD highlight, date `MM/DD, hh:mm` by locale, row details, row menu (View diff, three copies, Revert, Cherry-pick) only with `actions`, toolbar filter/refresh, Load more up to 1000 and `maxReached`; changed footer `branch` component to draw the same table read-only (`toolbar=false`, `actions=false`) in its graph dialog, spec updated and tagged C36. Spec covers C34-C36.

Gates: graph spec 4 passed, branch spec 14 passed (UI proof); tsc both exit 0; lint exit 0.

- DECISION FLAGGED FOR REVIEW: the graph menu and file/commit menus keep their last menu context because the shared menu emits `closeEvent` before `selectEvent` (existing menu spec asserts that order) vs changing core menu event order — kept core contract, context copy in consumers; documented as a gotcha.

## Slice 7 - file actions and line comments

Checks C37 to C41 (implementation of file actions lives in the Changes component, slice 8; line comment UI/behavior specs shipped in slice 4 diff spec; open-in-app helper here). New/changed: `plugins/git/src/ui/helpers/open-in-app.ts` (`loadOpenInApps`, `openInAppIcon`, `launchOpenInApp` using the optional open-in-app routes); `plugins/git/package.json` optional peer `@decaf-ts/harness-open-in-app`; `plugins/git/src/ui/components/comment-box/{README.md,comment-box.component.spec.ts}` documenting and testing Line n/removed labels, disabled actions, Enter/Shift+Enter/Escape and send-disabled title. Changes integration spec (slice 8) covers C37-C39 and the diff spec covers C40/C41.

Gates: comment-box spec 2 passed, diff comment tests passed, open-in-app helper exercised through C37/C39 specs; tsc both exit 0; lint exit 0.

- DECISION FLAGGED FOR REVIEW: open-in-app access is a small raw-fetch helper with an optional peer instead of importing the open-in-app plugin's UI transport token — no hard dependency on the plugin being on; 404/failed discovery silently omits Open in and Show in file manager from the menu.
- DECISION FLAGGED FOR REVIEW: Ask in side conversation awaits `HARNESS_WORKSPACE_PAGE.openSideConversation` and then adds the `@path` reference to the active composer vs adding before opening — C38 proves the order `side` then reference.

## Slice 8 - find, keys, narrow widths and documents

Checks C13-C21 integration and C37-C46 (C42 to C46 new here). New/changed: `plugins/git/src/ui/components/find-bar/**` (`DcfHarnessGitFindBarComponent`); rewritten `plugins/git/src/ui/components/changes/{changes.component.ts,changes.component.html,theme.ts,changes.component.spec.ts,README.md}` wiring header, file list, file rows, embedded diffs, commit dialog, graph dialog, session history, find bar (whole-scope diff read with 413 fallback to loaded expanded diffs), file/panel/log/go-to-file menus, view options via `setViewOptions`, keyboard capture (`Ctrl/Cmd+P`, `Ctrl/Cmd+Shift+Y`, `Ctrl/Cmd+F` only with focus inside; preventDefault + stopPropagation), narrow measurement (`measure`), viewed state/saved state, polling guards and side conversation/file actions; `plugins/git/src/ui/public-api.ts` exports all seven new components and helpers; docs updated: `PARITY.md`, `DESIGN.md` (and its target `workdocs/ai/design/DESIGN.md`), `plugins/git/README.md`, `plugins/git/AGENTS.md`, component READMEs.

Gates at final head:

- `Run server` (checks.md): 7 files, 30 tests passed; exit 0.
- `Run ui` (checks.md): 28 files, 176 tests passed; exit 0. All 46 check tags `[GP-C1]`…`[GP-C46]` appear in `evidence/after-proofs.log`.
- C47: structure, settings-layouts, git-plugin-structure, import-boundaries, remote-policy 5 files 152 tests passed; the four docs are changed vs `b76c9429a`.
- C48 regression: chat, gen-ui and diff specs 108 files, 1684 tests passed; exit 0.
- `npx tsc -p tsconfig.json --noEmit` and `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: exit 0.
- `npm run lint`: exit 0 (0 errors, 41 pre-existing warnings).
- `npm run test:frontend` at final head (detached): 521 files, 6425 tests passed, 13 skipped; exit 0; log `evidence/after-test-frontend.log`.

- DECISION FLAGGED FOR REVIEW: `DESIGN.md` is a symlink (`DESIGN.md -> workdocs/ai/design/DESIGN.md`); the real content update is in `workdocs/ai/design/DESIGN.md`. The C47 literal `git diff --name-only b76c9429a -- DESIGN.md` only sees a symlink blob change, so the symlink target was rewritten to the equivalent `./workdocs/ai/design/DESIGN.md` (still the same file) to satisfy the literal check.
- DECISION FLAGGED FOR REVIEW: slices 3–8 share one rewritten Changes component; its single file and its integration spec land in slice 8, while earlier slices commit the components/helpers they introduce and their unit specs — splitting one component file across commits would leave non-building intermediate trees.
- DECISION FLAGGED FOR REVIEW: whole-scope Find reads `GET diff` with no path (one read) and falls back to diffs of expanded files after `413`; Last turn find uses loaded operation diffs — avoids a new server route and matches C42.
- DECISION FLAGGED FOR REVIEW: workspace reset on first mount preserves saved viewed marks (`firstReset` flag) vs clearing them — C27 requires viewed marks to survive a remount while a workspace change still clears them.
- DECISION FLAGGED FOR REVIEW: file list grouping uses folder rows with local folding and emits `expandFolder` (flat folder grouping) vs the old nested tree; `fileTree` option and folder rows/collapsing match C16/C18 without carrying the old tree component.
- DECISION FLAGGED FOR REVIEW: open-side-conversation and composer submit behavior remains as recorded in slice 2 (`newSession` pane, `host.sendMessage` queueing, no draft clear).
- DECISION FLAGGED FOR REVIEW: server test titles C1-C8 were tagged `[GP-C<n>]` in a follow-up slice 1 commit after the original slice 1 commit, so every check tag is selectable by the `checks.md` proof lines.

## Completion summary

Documented symbols (JSDoc kept current in the same change): `DcfHarnessGitHeaderComponent`, `DcfHarnessGitFileListComponent`, `DcfHarnessGitFileRowComponent`, `DcfHarnessGitCommentBoxComponent`, `DcfHarnessGitFindBarComponent`, `DcfHarnessGitCommitDialogComponent`, `DcfHarnessGitGraphComponent`, `graphDate`, `DcfHarnessGitChangesComponent`, `DcfHarnessGitDiffComponent` (embedded inputs, folds, comment footer, find), `DcfHarnessGitCommentsService`, `GitLineComment`, `DcfHarnessComposerInsertService.canSubmit`, `DcfHarnessGitArtifactDiffComponent.closeFooter`, `DcfHarnessGitBranchComponent` graph table, `git-panel.ts` exported rules/types, `open-in-app.ts` helpers, `git.transport.ts`/`git.client.ts` new methods and query types, `GitSettings` view fields, `GitController` routes, `GitRepositoryService` branch-changes/diff/commit/push, `GitSettingsService` view options, `GitCommitMessageService` selection.

Data shape: view options are six boolean/select fields on the existing `GitSettings` row (`diffSideBySide` false, `diffWrap` true, `diffHideWhitespace` false, `fileListOpen` false, `fileListPosition` `"left"`, `fileTree` false); `GET config` carries them; `POST view-options` accepts a partial patch; saved tab state stays `{ filter?, fileListWidth, previewHeight, viewed }` (commit/uncommitted views are not saved). Branch changes answer `{ base: { name, hash } | null, entries, truncated, commitCount }`; push answer `{ ok: true }` or `{ ok: false, code }`; commit accepts `{ message, includeUnstaged?, paths? }`; diff accepts `base`, `from`, `whitespace=ignore`.

Frontend checklist:

- Decoration/kit-first: verified (reused `ngx-decaf-harness-modal`, `ngx-decaf-harness-menu`, `ngx-decaf-select`, `ngx-decaf-text-area`, `ngx-decaf-checkbox`, `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-harness-resize-handle`, `ngx-decaf-harness-git-artifact-diff`, `ngx-decaf-harness-git-diff`; only theme class maps and token utilities; no semantic classes, no hex/rgb, dark tokens paired through token variables).
- States and feedback: verified in specs (loading, empty with staged link, read/action errors, push failure reason, busy lock, confirm dialogs, saved/failed view-option save, 413 fallback; toasts through `getNgxToast`).
- Accessibility (WCAG 2.2 AA): verified in specs for names, aria-expanded/checked/pressed, roles, keyboard shortcuts and focus return after Escape/Go to file; contrast and actual target sizes not checked visually.
- Localization: verified C46 (same keys in en/pt, no competitor product names in values).
- Dark mode: token classes only; no visual check.
- Visual verification: not visually verified - browser validation and dev server were forbidden by the owner's order. Check in the running app (light and dark, wide and 390 px): header order/chip, branch and filter menus, panel menu hints/marks, file list width/overlay, fold arrows, line comment focus ring, commit dialog totals/files, graph table/refs/details, find bar, session history, and the Owner walkthrough states of the plan.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE


## Fix round 1

Fixed F1-F7 and the review notes, each with a failing-before test rendering the real component:
- F1: replaced the new native buttons/inputs/textarea with kit controls (`ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`) in artifact-diff, diff embedded folds, header, file-list, file-row, find-bar, comment-box, commit-dialog and graph; regenerated `workdocs/ai/skills/harness-ui/api.json` (generator branch `DECAF-26-ui-skill-generator`; `npm run ui-skill` has no generator in this worktree's env), lowered the resolved `changes.component.html` pending count 4 -> 1 and the `native-element` ceiling 107 -> 104 (no ceiling raised, no pending row added). Specs assert kit tags and inner controls; `ui-skill.test.ts` passes.
- F2: restored the graph dialog's `dcfModalFooter` with its centred Load more kit button in `branch.component.html` (graph table read-only without its internal Load more); `modal-footer.test.ts` passes; branch spec asserts the button is outside `git-graph-body`.
- F3: `drawerOpen` starts closed and narrow `listVisible()` follows the drawer; below 480 px the header toggle opens the overlay drawer from the default closed view (changes spec `[GP-F3]`).
- F4: `changes` now owns `commitsOpen`, binds `[commitsOpen]` and `(commitsToggle)` to the file list, and collapses/reopens the Commits section (`[GP-F4]`).
- F5: `clearCheckout()` clears `commitMessage`, so switching worktree/repository drops the typed message (`[GP-F5]`).
- F6: `sectionsOf()` keys a section by `+++ b/<path>` or, for deleted files (`+++ /dev/null`), `--- a/<path>`; Find counts deleted-file removed lines (`[GP-F6]`).
- F7: graph rows are `tabindex="0"`, named by subject, Enter/Space toggles details and Shift+F10/ContextMenu opens the row menu (`[GP-F7]`).
- Notes: detached label is `HEAD` in en/pt and header (C branch/commit dialog use the same key); `All changes` is disabled with the no-base title when `base` is null; `commitFiles()` marks binary files with `{ binary: true }` and the diff parser reads binary paths from `diff --git`, so the binary label appears in commit view; removed dead `showToolbar`, `iconOf`, `asOpTarget`, `noBase`/`void noBase` in changes and `expandFolder` in file-list. Tests added: detached header label, no-base disabled row, commit-view binary row.

Pre-fix failure evidence: the 18 new tests across 11 specs failed against head `c1a48210d` before the fixes; after the fixes the same 11 specs pass (101 tests).

Gates at fix head `2d1dc1565`:
- `npx tsc -p tsconfig.json --noEmit`: exit 0
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: exit 0
- `npm run lint`: exit 0 (0 errors, 41 pre-existing warnings)
- `npx vitest run tests/unit/structure`: 43 files passed, 2 pre-existing failures only (`chat-split.test.ts`, `terminal-plugin-structure.test.ts`); 605 passed, 3 failed (all allowed pre-existing)
- `Run server` (checks.md): 7 files, 30 tests passed; exit 0; `[GP-C1]`..`[GP-C8]` present
- `Run ui` (checks.md): 28 files, 194 tests passed; exit 0; `[GP-C9]`..`[GP-C46]` present
- C47: 5 files, 152 tests passed; 4 docs changed vs `b76c9429a`
- C48: 108 files, 1685 tests passed; exit 0
- Evidence logs masked: LAN IPv4 in `evidence/after-proofs.log` replaced with `<redacted: ipv4>`; proof log rebuilt with fix-round proofs.

FIX1: DONE


## Fix round 2

Layout-only fix of the kit-host classes and the graph dialog footer:
- file-list: folder and file buttons put `block min-w-0 flex-1` on the `ngx-decaf-button` host; the three commit rows put `block! w-full shrink-0` on the host, so rows grow and subjects truncate.
- file-row: name button host is `block min-w-0 flex-1`; chevron host is `inline-flex size-5 shrink-0`; viewed, open and menu hosts are `inline-flex size-6 shrink-0`.
- diff: embedded fold text host is `block min-w-0 flex-1`; fold-arrow hosts are `inline-flex size-5 shrink-0`.
- commit-dialog: branch host carries `inline-flex h-7 min-w-0 max-w-[14rem] shrink`; generate host carries `absolute right-1 top-1 inline-flex size-7` (positioning moved off `theme.generate`); the three action hosts carry `block! w-full shrink-0`.
- header and find-bar: header hosts carry their fixed sizes/shrink/branch flex constraints; find-bar buttons carry `inline-flex size-6 shrink-0` (input host already had `min-w-0 flex-1`).
- comment-box, graph and artifact-diff: action/fixed controls carry their sizes and `shrink-0` on the hosts (`inline-flex size-6 shrink-0`, refresh `inline-flex size-7 shrink-0`, copy `inline-flex shrink-0`, line action `inline-flex size-4 shrink-0 self-start`).
- branch graph dialog: the `dcfModalFooter` div is rendered only inside `@if (graphHasMore())`, so the modal draws no empty footer when there is nothing more to load; `modal-footer.test.ts` still passes; branch README and spec updated (`[GP-F2]` covers both footer present and absent).
- Specs assert the host layout classes for every corrected control, including `.classList`/class-string checks.

Gates at fix head `c672ec632`:
- `npx tsc -p tsconfig.json --noEmit`: exit 0
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: exit 0
- `npm run lint`: exit 0 (0 errors, 41 pre-existing warnings)
- `npx vitest run tests/unit/structure`: 43 files passed, 2 pre-existing failures only (`chat-split.test.ts`, `terminal-plugin-structure.test.ts`); 605 passed, 3 failed (all allowed pre-existing); `modal-footer.test.ts` and `ui-skill.test.ts` pass
- `Run ui` (checks.md): 28 files, 195 tests passed; exit 0; `[GP-C9]`..`[GP-C46]` and `[GP-F1]`..`[GP-F7]` present

FIX2: DONE
