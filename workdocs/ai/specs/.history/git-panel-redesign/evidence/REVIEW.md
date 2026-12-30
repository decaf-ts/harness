# Review: Git side panel redesign

- Spec: `workdocs/ai/specs/features/git-panel-redesign` (`plan.md`, `checks.md`, `.specs/STATE.md`)
- Base commit: `b76c9429a01c82c99f2a16f9ab84d701eb499952`
- Head under review: `7a82d3622` (slice 8; clean tree before this review)
- Reviewer docs commit on top: `c1a48210d` (documentation text only, listed under DOC FIXED)
- Date: 2026-12-30
- Mode: no browser validation and no dev server (owner's order); visual claims judged against the specs and code; the owner walks the screens.

## Spec integrity

`plan.md` and `checks.md` were introduced in `0083fadea` and amended once in `c06ce421f`
(commit dialog rule and AC 32 / C32) for the owner's post-spec answer `Q5: a commit requires a
message`, recorded in the dispatch page and in `REPORT.md` "Owner answers after the spec".
No other criterion, check, proof, scope or Approved line changed. Accepted.

## Head and tree check

- Slice 8 landed after the implementer's first `STATUS: DONE`: HEAD is `7a82d3622`
  `DECAF-895 git panel redesign slice 8: find, keys, narrow widths and documents`; worktree clean
  before the review's docs commit (now `c1a48210d`, docs only).
- `DESIGN.md` symlink target rewrite: the symlink changed from `workdocs/ai/design/DESIGN.md` to
  `./workdocs/ai/design/DESIGN.md` only to make the literal `git diff --name-only ... -- DESIGN.md`
  proof of C47 see it; the resolved target is the same file and the content change is in
  `workdocs/ai/design/DESIGN.md`. Judgment: **not reverted now** - reverting breaks a frozen check
  for no behavioural gain; the check should later resolve the symlink (or name the target) instead
  of the link path. Reported as a note.

## Proofs run at head (log: `evidence/review-head-proofs.log`)

| Proof | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npm run lint` | exit 0 (0 errors, 41 warnings) |
| `Run server` (checks.md) | 7 files, 30 tests passed; `[GP-C1]`..`[GP-C8]` all present |
| `Run ui` (checks.md) | 28 files passed; `[GP-C9]`..`[GP-C46]` all present |
| C47 structure set + doc count | 5 files, 152 tests passed; 4 docs changed vs base |
| C48 regression (chat, gen-ui, diff) | 108 files, 1684 tests passed |
| `tests/unit/structure/ui-skill.test.ts` | **1 failed** (new native controls and stale generated API) |
| `tests/unit/structure/modal-footer.test.ts` | **1 failed** (branch footer removed, registry not) |
| `npx vitest run tests/unit/structure` | 4 failed files / 5 failed tests; 3 are pre-existing (see Notes) |
| Review probe spec (temporary, removed) | 5 failed, one per finding below |

Code index: `codegraph explore "DcfHarnessGitChangesComponent DcfHarnessGitDiffComponent GitController GitRepositoryService GitSettingsService DcfHarnessComposerInsertService"` -> 205 symbols across 5 files; the index is the main checkout's (stale, warning shown), so the worktree callers were checked directly: `GitController` calls `GitRepositoryService`/`GitSettingsService`; `GitSettingsController` (`PUT /settings`) calls `GitSettingsService.save`; `DcfHarnessComposerInsertService.registerSubmit` is called by chat `followInsertions`; `openSideConversation` is implemented by `WorkspaceService` over `DcfHarnessPanesService`; consumers of artifact diff (gen-ui, agents versions), menu (all menus) and diff (changes, session, `git.diff` tab) run in C48/C36/C10.

## SENSITIVE DATA

- `workdocs/ai/specs/features/git-panel-redesign/evidence/after-proofs.log:1130` (also `:2301`,
  `:2517`): the local LAN IPv4 address of the builder machine printed by the server bootstrap in
  the C6 test (`Harness server listening on http://<redacted: ipv4>:<port>`).
  Status: `working tree only` - the file is matched by `.gitignore:218` (`**/*.log`) and has never
  been tracked (`git log --all --diff-filter=A -- <path>` is empty); on a remote: **no**.
  The same private address already exists in tracked history in
  `workdocs/ai/specs/.history/workspace-files-tab-parity/evidence/REVIEW.md` (tracked since
  `154ba8f84`, 2026-12-22, on `origin/master`). It is not in the task diff, so it does not refuse
  under the spec's "sensitive data in the diff" rule; it is still a masking miss of common rule 3
  ("mask before you write"): rewrite the log with `<redacted: ipv4>` before it is kept, attached or
  force-added. No other credential, token, key, connection string or PII was found in the diff,
  `REPORT.md`, `evidence/`, `plan.md`, `checks.md` or `STATE.md`.

## Refusing findings (CHANGES REQUESTED)

### F1 - Repo structure gate `tests/unit/structure/ui-skill.test.ts` fails at head

- File: `plugins/core/src/ui/components/artifact-diff/artifact-diff.component.html:143`,
  `plugins/git/src/ui/components/{header,file-list,file-row,commit-dialog,comment-box,find-bar,graph}/*.html`,
  `plugins/git/src/ui/components/diff/diff.component.html:113`, `plugins/git/src/ui/public-api.ts:29-38`,
  `workdocs/ai/skills/harness-ui/api.json`.
- Command: `npx vitest run tests/unit/structure/ui-skill.test.ts` (also
  `node workdocs/ai/skills/harness-ui/scripts/check.mjs plugins/git/src/ui`).
- Actual: `1 failed | 4 passed`; the test lists 30 unexpected pending issues:
  - native `<button>` / `<input>` / `<textarea>` in the new and changed plugin templates that are
    not in `workdocs/ai/skills/harness-ui/pending.json` and push the `native-element` total past the
    ceiling of 107 (pending total is already exactly 107);
  - `unknown tag` for the new components (`ngx-decaf-harness-git-header|file-list|file-row|find-bar|comment-dialog|graph|comment-box`)
    and `unknown input/output` for the new `ngx-decaf-harness-git-artifact-diff` and
    `ngx-decaf-harness-git-diff` inputs, because the generated `api.json`/`INDEX.md`/README tables
    were not regenerated after the new exports (`npm run ui-skill` was not run).
- Required: exit 0. AC 47: "keep the plugin structure and boundary tests green"; `harness-ui`
  skill: run `check.mjs` and `tests/unit/structure/ui-skill.test.ts`. Kit primitives
  (`ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`) or the library controls should be
  used instead of new native controls, and the generated skill files regenerated.

### F2 - Repo structure gate `tests/unit/structure/modal-footer.test.ts` fails at head

- File: `plugins/git/src/ui/components/branch/branch.component.html:189-203` (graph dialog lost the
  `dcfModalFooter`), `tests/unit/structure/modal-footer.test.ts:88`.
- Command: `npx vitest run tests/unit/structure/modal-footer.test.ts`.
- Actual: `AssertionError: expected [ "plugins/agents/src/ui/components/picker/picker.component.html" ] to deeply equal [ ..., "plugins/git/src/ui/components/branch/branch.component.html" ]`
  - the branch component no longer has a self-arranged modal footer (base had one at
  `branch.component.html:208`), but the test's `SELF_ARRANGED` table still lists it.
- Required: exit 0 - either keep the footer arrangement or drop the stale registry entry in the
  same change.

### F3 - 390 px: the file-list toggle cannot open the overlay drawer with the default view

- File: `plugins/git/src/ui/components/changes/changes.component.ts:821-823` (`listVisible`) and
  `:813-819` (`toggleFileList`); default `fileListOpen` is `false`
  (`plugins/git/src/shared/contracts.ts:368-375`).
- Trigger: panel narrower than 480 px, default (or saved) settings with `fileListOpen: false`;
  press the header file-list toggle.
- Actual: `toggleFileList` only flips `drawerOpen`, while `listVisible()` requires
  `view().fileListOpen`; `git-file-list-pane` stays absent, so the file list and Commits section
  cannot be opened at 390 px without first widening the panel and toggling there.
- Required: plan "R4 file list column" / "Narrow widths": "Below 480 px every position is an
  overlay drawer over the diff list, closed by choosing a file, Escape or the toggle"; AC 45.
- Proof (probe-1): `PROBE-1 expected: the toggle opens the overlay drawer at 390 px; actual: pane
  present = false` after `measure(390)` and a click on `git-file-list-toggle`.

### F4 - The Commits section cannot be collapsed

- File: `plugins/git/src/ui/components/changes/changes.component.html:105-126` (binds neither
  `[commitsOpen]` nor `(commitsToggle)`), `plugins/git/src/ui/components/file-list/file-list.component.ts:57-62,124-135`.
- Trigger: open the file list in a repository with commits and press the Commits heading.
- Actual: the heading emits `commitsToggle`, nobody handles it; the rows stay rendered and
  `aria-expanded` stays `"true"`.
- Required: plan "R4 file list column": "Lower part 'Commits', collapsible"; AC 25.
- Proof (probe-2): `PROBE-2 expected: rows=false aria-expanded=false after clicking the Commits
  heading; actual: {"rows":true,"expanded":"true"}`.

### F5 - Switching checkout keeps the typed commit message

- File: `plugins/git/src/ui/components/changes/changes.component.ts:1468-1483` (`chooseWorktree`,
  `chooseRepo`), `:1614-1628` (`clearCheckout` does not clear `commitMessage`); only `reset()`
  (`:1572`) and `onCommitted()` (`:1240`) clear it.
- Trigger: type a commit message in the dialog, close it, switch the worktree or repository.
- Actual: the message is still in the box in the new checkout.
- Required: plan "Commit dialog", rules: "The typed message stays on failure and after closing
  without committing; it is dropped after a commit and on another checkout."
- Proof (probe-3): `PROBE-3 expected: message cleared after another checkout; actual:
  {"before":"typed before checkout switch","after":"typed before checkout switch"}`.

### F6 - Find misses the diff text of deleted files

- File: `plugins/git/src/ui/components/changes/changes.component.ts:1033-1041` (`sectionsOf` only
  keys `^\\+\\+\\+ b/(.+)$`); a deleted file's patch headers are `+++ /dev/null`, so its section is
  dropped from the whole-scope patch, and `findMatches` (`:484-515`) counts only the path for it.
- Trigger: Unstaged filter with a deleted file whose removed lines contain the query; open Find
  and type the word.
- Actual: displayed count `0 of 0` (no match found).
- Required: AC 42: "WHEN Find in changes is used THEN the system SHALL count matches over every
  file of the filter".
- Proof (probe-4): `PROBE-4 expected: 1 of 1; actual: 0 of 0` with a status entry
  `gone.ts` (` D`) and a whole diff whose deleted section contains `-needle in deleted`.

### F7 - Graph rows are not reachable by keyboard

- File: `plugins/git/src/ui/components/graph/graph.component.html:59-70` (`<tr>` with `(click)`
  and `(keydown.shift.f10)` only) and `:35-42, 88, 105` (no keyboard path other than the toolbar).
- Trigger: keyboard-only use of the Git Graph dialog (panel or footer branch selector).
- Actual: the row is a plain `<tr>` with no `tabindex`, no `role`, and no focusable control inside;
  Tab skips it, so details cannot be opened and the row menu (View diff, copies, Revert,
  Cherry-pick) cannot be reached at all (the Shift+F10 handler can never fire).
- Required: plan "Keyboard": "Every control is reachable by Tab, has a name ... and a visible
  focus"; AC 35 requires row details and the row actions; WCAG 2.2 AA 2.1.1.
- Proof (probe-5): `PROBE-5 expected: the graph row (or a control in it) is focusable by Tab;
  actual: {"focusable":false,"role":null,"tabindex":null}`.

## Notes (non-refusing)

- `POST /view-options` and `GET /config` outside a repository: `GitController.viewOptions`
  (`plugins/git/src/backend/http/GitController.ts:428-432`) awaits
  `repositoryRoot()` (`GitRepositoryService.ts:191-202`), which returns `null` outside a repo
  instead of throwing, so the surface table's `404` outside a repository is not produced (only an
  unknown workspace is). Not run-proved; `GET /config` already behaved this way at base.
- `POST /suggest` uses `git diff HEAD` (`GitCommitMessageService.ts:141-168` `rangeDiff`), which
  does not include untracked file contents; with `includeUnstaged: true` the untracked files are
  named but their patch is absent from the prompt. C7 passes because it asserts names and the
  staged/unstaged hunks only. Code observation, not run-proved.
- File menu hides `Copy` in the Last turn filter (`changes.component.ts:404`); the plan hides only
  Stage/Unstage/Discard in commit and Last turn views.
- Detached label shows "Detached HEAD" (`plugins/git/src/ui/i18n/en.json:49`) where the plan says
  "Detached: the label is `HEAD`".
- Commits "All changes" row is not disabled when there is no base; clicking silently no-ops through
  `chooseFilter` (`changes.component.ts:840`).
- Dead code in `changes.component.ts`: `noBase` + `void noBase` (`:325, :339-341`), unused
  `showToolbar`, `iconOf`, `asOpTarget`; `file-list.component.ts` `expandFolder` and the unbound
  `commitsOpen` (also F4).
- Commit view of a binary file shows no "binary" label: `commitFiles` builds
  `counts: { additions, deletions }` without the binary marker (`helpers/git-panel.ts:170`) while
  rows test `"binary" in counts`.
- Pre-existing structure failures not caused by this change: `tests/unit/structure/chat-split.test.ts`
  (`plugins/chat/src/ui/components/chat/chat.component.ts` is 909 lines, untouched by the diff) and
  `tests/unit/structure/terminal-plugin-structure.test.ts` (`rxjs` import and peer list, plugin
  untouched by the diff).
- Implementer flagged decisions are recorded in `REPORT.md` and were reviewed; two of them are
  contradicted by the code (F3 and F5).
- Tests: the new/changed specs render the real components over the fake transport and assert
  behaviour; the only module mock is `presentModalConfirm` in the changes spec. No deletion-only or
  tautological test found. Regression test requirement is met by C47/C48.
- Sensitive data: see SENSITIVE DATA above (masking miss in a gitignored evidence log).
- Token report: reviewer `not available`; planner/implementer `not available` (no estimates).

## DOC FIXED

Committed as `c1a48210d` `DECAF-895 docs(git): correct path limit wording and plugin imports`
(docs only; `npx tsc -p tsconfig.app.json --noEmit` exit 0, `npm run lint` exit 0):

- `plugins/git/README.md:30` - "over 2000 characters" -> "over 2000 entries" (matches `GIT_COMMIT_PATHS_MAX = 2000` entries).
- `plugins/git/AGENTS.md:42` - import list now names the open-in-app plugin's `ui/shell`.
- `plugins/git/src/ui/components/changes/README.md:59` - "contests by" -> "opens by".

## Verdict

CHANGES REQUESTED

STATUS: DONE
