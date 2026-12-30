# Git side panel follow-ups: report

**Base commit:** d4256b18a (master)

Task page: `prompts/git-panel-followups-implementer-v5c8.md` (page_id `01a2c8e2-1180-77c4-a231-98c88d22fd0e`, read in full, not truncated).

## Code index

`codegraph explore "DcfHarnessGitChangesComponent DcfHarnessGitDiffComponent DcfHarnessGitFileListComponent DcfHarnessGitFileRowComponent DcfHarnessGitArtifactDiffComponent"` -> gave the structural list from the main checkout; each local file was opened before editing and compared with it.

## Design (item 1: many files)

Alternatives considered:

1. **`@decaf-ts/for-angular` list (`ngx-decaf-list`)** - repository-backed Ionic list (`ion-list`, `ion-infinite-scroll`, `ngx-decaf-pagination`, renderer items). It requires a Decaf repository/model source and renders items through `ngx-decaf-list-item`/renderer; it has no virtual scroll and cannot host the custom rows (file block with embedded variable-height diff, iframe/preview, file/folder row with context menu and inline controls). Rejected: it would not reuse a virtual scroll (it has none) and would replace the whole row contract.
2. **`@angular/cdk` `/scrolling`** - already installed (`@angular/cdk@21.2.14`, direct dependency of the root and of `@decaf-ts/for-angular`), but this version ships only the fixed `itemSize` strategy (no `AutosizeVirtualScrollStrategy` in its `scrolling` entry). Rows here are variable height (collapsed file row 33 px, expanded diff hundreds/thousands of px, commit rows two lines), so a fixed item size would either clip diffs or reserve wrong scroll geometry. Rejected for variable rows.
3. **Chosen: small windowed renderer (`plugins/git/src/ui/helpers/virtual-list.ts`)** - `windowRange` computes the visible index window plus top/bottom spacer heights; `rowOffset` positions a target row; `VirtualRowObserver` (one `ResizeObserver` per unsorted scroll container) records the measured height of rendered rows and of the container. No new dependency; no change to the shared core menu/renderer. Estimates (33 px collapsed file block, 400 px expanded file block, 28 px file-list row, 40 px commit row) are used until a row renders and reports its measured height. When layout is absent (jsdom in specs, `ResizeObserver` undefined / `clientHeight` 0) a 1200 px viewport fallback keeps short lists fully rendered.

What the measurement showed (reproducible spec `plugins/git/src/ui/components/changes/changes-large.component.spec.ts`, run before the change):

- `[GP-V1]` 500 files: diff list rendered 500 blocks (`expected 500 to be less than 60`); 2000 files: same full render per file in both columns.
- `[GP-V2]` 80 `.ts` files below the Large diff threshold: 80 files all auto-expanded and 160 diff reads issued (`expected 160 to be less than 10`).
- `[GP-V3]` 2000 files: every file block present in DOM, including the last (`expected <div ... data-path="src/file1999.ts"> to be undefined`).
- `[GP-V4]` commit dialog file list: 100 rows at first (already paged by 100 in the spec); commits: one server page of 20 rows. `find` counts are computed over the full `files()` array, unaffected by rendering.

After the change (same spec): `[GP-V1]` <= 60 blocks and <= 60 file-list rows for 500 and 2000 files, 0 diff reads while collapsed; `[GP-V2]` <= 10 diff reads and <= 10 blocks for 80 expanded source files (only the rows around the viewport exist, each diff mounted only while its row is drawn); `[GP-V3]` go-to-file scrolls the window to `src/file1999.ts` and focuses it, viewed mark persists after the row leaves and re-enters the window, and find still counts/steps across all 2000 files; `[GP-V4]` unchanged 100 dialog rows / 20 commit rows.

Semantics kept for rows not rendered: expansion, viewed marks, selection/active path and find matches stay in signals over the full list. `scrollToPath` computes the target offset (`rowOffset`) and moves the window before revealing/focusing the row; `Ctrl+P`/Go to file and Find use it. Expansion state also changes the row estimate (400 px) so initial open does not burst-load every expanded file. Existing `[GP-C18]` assertion of exactly 101 rendered blocks was updated to "rendered blocks fewer than 101 and all collapsed" (the criterion is Large diff + collapsed + Expand all disabled; windowing intentionally bounds rendered rows).

Remaining cost not changed (flagged): the go-to-file menu (`ngx-decaf-harness-menu`) still renders all file rows when opened for 2000 files; it is the shared core menu, out of this item's component scope.

## Item 2: comment on several lines

- `DcfHarnessGitArtifactDiffComponent` (`plugins/core/src/ui/components/artifact-diff`): new `rangeEnd` two-way model; `ArtifactDiffLineRange` type; `lineFooter` context gains `range: { side, from, to }`; shift+click on a line action, or Shift+Enter/Shift+Space on the focused action, extends the open footer to a contiguous range on the anchor's side. A shift-click on the other side (removed vs added) starts a new single-line selection there. Lines in the range get `data-line-selected="true"` and the new `lineRange` theme slot (brand ring, `inset`, works in both palettes and over added/removed backgrounds). Clicking the anchor closes; clicking another line without Shift opens one line there.
- `DcfHarnessGitCommentBoxComponent`: `line` is now optional (needed by item 3), new `lineEnd` input; label shows `Lines {from}–{to}` / `Lines {from}–{to} (removed)` (sorted from/to) and `File {path}` when no line; new i18n keys `comment.lines`, `comment.linesRemoved`, `comment.file` in `en.json` and `pt.json`.
- `DcfHarnessGitDiffComponent`: `commentRangeEnd` signal bound to each embedded artifact-diff; `commentFooter` passes `range` to the comment box and to `sendComment`/`addComment`.
- `commentMessage(path, line, text, lineEnd?)`: single line stays `` `path` line n: text ``; range is `` `path` lines n-m: text ``; no line (file) is `` `path`: text ``. `DcfHarnessGitCommentsService` stores `lineEnd` and labels chip rows `Lines n–m` (file comments label by path).

## Item 3: comment on the file

- `DcfHarnessGitFileRowComponent`: new "Add comment" button (`data-testid="git-file-comment"`, icon `message`, label `harness.git.comment.add`) and `commentRequest` output; placed before the viewed toggle in the file row (the diff list header row).
- `DcfHarnessGitChangesComponent`: `fileComment` signal; that button opens the same `ngx-decaf-harness-git-comment-box` under the file row (even when the file is collapsed) with `[file]="file.path"` and the same two actions: Send calls `composerInsert.submit(commentMessage(path, undefined, text))` and closes on success; pencil adds `comments.add(path, undefined, text)` to the composer chip. One file box at a time; closes on filter/checkout/reset.

## Item 4: missing icon

`comment-box.component.html` used `pencil-line`, which is not in `@decaf-ts/for-angular/assets/icons-sprites.svg`; replaced with `pencil` (present). Added `plugins/git/src/ui/helpers/icons.spec.ts` which scans every `ngx-decaf-icon` static/bound literal in Git panel templates and `icon:`/`iconOf` literals in its TS (strips legacy `ti-`) and asserts the sprite has `id="tabler-<name>"`. Added a rendered comment-box assertion that every `use` href resolves to a sprite id. No other Git panel icon was missing after the fix.

## Commits

1. `0faac80dc DECAF-895 window the git file and diff lists`
2. `ac842f1b9 DECAF-895 fix the missing comment pencil icon and guard git panel icons`
3. `73e93fe4e DECAF-895 comment on a range of diff lines`
4. `555966bfc DECAF-895 comment on a whole file from its row`
5. `becdf3f17 DECAF-895 refresh the harness ui skill api for the git panel additions`

## Files changed

- `plugins/git/src/ui/helpers/virtual-list.ts` (new), `virtual-list.spec.ts` (new), `git-panel.ts`, `git-panel.spec.ts` (new), `comments.service.ts`, `icons.spec.ts` (new)
- `plugins/git/src/ui/components/changes/{changes.component.ts,changes.component.html,changes.component.spec.ts,changes-large.component.spec.ts(new),README.md}`
- `plugins/git/src/ui/components/file-list/{file-list.component.ts,file-list.component.html,README.md}`
- `plugins/git/src/ui/components/file-row/{file-row.component.ts,file-row.component.html,file-row.component.spec.ts,README.md}`
- `plugins/git/src/ui/components/diff/{diff.component.ts,diff.component.html,diff.component.spec.ts,README.md}`
- `plugins/git/src/ui/components/comment-box/{comment-box.component.ts,comment-box.component.html,comment-box.component.spec.ts,README.md}`
- `plugins/git/src/ui/i18n/{en,pt}.json`
- `plugins/core/src/ui/components/artifact-diff/{artifact-diff.component.ts,artifact-diff.component.html,theme.ts,README.md}`
- `plugins/git/AGENTS.md`
- `workdocs/ai/skills/harness-ui/api.json` (regenerated)

## Documentation updated

- Component READMEs: `changes`, `file-list`, `file-row`, `diff`, `comment-box`, `artifact-diff` (new inputs/outputs, range/file comment contracts, windowing gotcha, icon gotcha).
- `plugins/git/AGENTS.md`: windowed diff/file lists note.
- Doc comments: `commentMessage` JSDoc (JSDoc with param-free summary), `windowRange`/`rowOffset`/`VirtualRowObserver`/`IVirtualWindow`/`IVirtualRowSink`/`VirtualEstimate` JSDoc, `ArtifactDiffLineRange`/`ArtifactDiffLineFooterContext` JSDoc, `toggleLine`/`handleLineKeydown`/`lineClass`/`cellClass`/`closeFooter` comments, `inRange`, `DcfHarnessGitCommentBoxComponent` class summary + new inputs/computed label docs, `DcfHarnessGitFileRowComponent` class summary + `commentRequest` doc, `DcfHarnessGitChangesComponent` class summary, `DcfHarnessGitFileListComponent` class summary, `DcfHarnessGitCommentsService`/`GitLineComment` docs, `DcfHarnessGitDiffComponent` comment methods comments.

## Gate results

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts'` | exit 0: 29 files, 190 tests passed (8.02 s) |
| `DECAF_FOR_ANGULAR_DIR=<DECAF-26-ui-skill-generator worktree> npx vitest run tests/unit/structure tests/integration/server/git- tests/unit/plugins/git` | exit 0: 65 files, 744 tests passed |
| same without env override (`DECAF_FOR_ANGULAR_DIR` in `.env.local` points at a `for-angular` checkout whose `bin/build-ui-skill.mjs` exports no `loadConfig`) | 1 failed, 64 passed: `tests/unit/structure/ui-skill.test.ts` "keeps the generated api..." reports `generator-outdated`; passes with the env override above. All other structure tests (incl. `plugin-structure`, `settings-layouts`, `git-plugin-structure`) pass |
| `node workdocs/ai/skills/harness-ui/scripts/check.mjs plugins/git/src/ui plugins/core/src/ui/components/artifact-diff` | `harness-ui check passed: 369 components known; 19 pending case(s) kept` |
| `npx eslint plugins/git/src/ui plugins/core/src/ui/components/artifact-diff` | clean |
| `npx eslint --quiet --config eslint.max-lines.js plugins/git plugins/core` | clean |
| `npm run lint` (whole repo) | pre-existing environment failure: `eslint .` walks the stray build output of another job under `.claude/jobs/41984e88/tmp/ng-build/browser` and reports 31,649 errors there (none in files changed here), then OOMs at default heap; with `NODE_OPTIONS=--max-old-space-size=12288` it completes with those same unrelated errors. Not caused by this change |
| `npm run build:plugins` | exit 0 |

Proof excerpts (windowed measurement, before -> after):

```
# before (changes-large.component.spec.ts on base+d4256b18a)
[GP-V1] bounds the rendered rows for 500 and 2000 files ... → expected 500 to be less than 60
[GP-V2] 80 source files ... → expected 160 to be less than 10
[GP-V3] go to file, find and viewed marks ... → expected <div ...> to be undefined
Test Files  1 failed (1) / Tests 3 failed | 1 passed (4)

# after (final tree)
Test Files  29 passed (29) / Tests 190 passed (190)

# icon fix before -> after
[GP-F1] draws icons the library sprite ships → missing icon pencil-line (assets/icons-sprites.svg#tabler-pencil-line)
[icons] uses only icon names the library sprite ships → expected [ [ 'pencil-line', ... ] ] to deeply equal []
# after: 5 passed (2 files)
```

## DECISION FLAGGED FOR REVIEW

- Windowing through a small local renderer (`windowRange` + `VirtualRowObserver` + spacer divs) vs reusing `ngx-decaf-list` or fixed-size CDK virtual scroll — `ngx-decaf-list` is repository-backed Ionic infinite scroll with renderer items (no virtual scroll), CDK 21 `scrolling` has only fixed `itemSize`, and rows vary from 33 px to thousands of px because of embedded diffs; no dependency was added.
- jsdom fallback viewport 1200 px vs the code's only measured height — spec environment has no layout/ResizeObserver; fallback keeps short lists fully rendered for existing tests; browser uses measured `clientHeight`.
- Existing `[GP-C18]` test block-count assertion changed from `toHaveLength(101)` to bounded `< 101` (windowed rendering); Large diff chip, all collapsed and Expand all disabled assertions kept.
- Range across removed/added lines: shift-click on the other side restarts as a single-line selection on the clicked side vs mapping the range across sides — there is no common line numbering between sides; same-side range is the documented contract and tested.
- File comment trigger: a button on the file row (diff list header row) vs only a file-menu row — button is visible/reachable and also works for collapsed files; a file-menu entry was not added.
- File comment label/message: `File {path}` label and `` `path`: text `` message vs `line`-style prefix — uses no line number, chip row named by path.
- Item 2 commit carries the i18n `comment.file` key and the `file` input of the comment box (scaffolding needed to type the optional `line`), while item 3 commits the trigger and wiring.
- `workdocs/ai/skills/harness-ui/api.json` regenerated with the generator from the `for-angular` worktree `DECAF-26-ui-skill-generator` (the `.env.local` checkout's generator is older and refuses to write); `ui-skill.test.ts` in the plain environment fails on that outdated generator, not on the generated files.
- Go-to-file menu still renders all options for a very large file list (shared core menu, unchanged); if it becomes a problem, windowing belongs in `ngx-decaf-harness-menu`.

## What the owner must check on screen

1. Open a repository with hundreds/thousands of changed files: file list and diff list scroll smoothly, the scrollbar stays proportional, expanding a file shows its diff and resizing settles without the list jumping; Go to file (Ctrl+P) and Find (Ctrl+F) jump to a far file and focus it; marking a far file viewed collapses/dims it and the mark survives scrolling away and back.
2. Open 80+ source changes (below Large diff): only the visible files read their diff; scroll down and the next visible expanded file reads its diff.
3. Open a diff line `+` box, press Shift+click on another line of the same side: rows between are ringed and the box reads "Lines n–m"; Send goes to the conversation and the pencil chip shows "Lines n–m". Shift+click a removed line then an added line: selection starts fresh on the clicked line (no cross-side range). Shift+Enter/Space on a focused `+` extends the range.
4. Click the new comment-bubble button on a file row (expanded and collapsed): box opens under the row reading "File path", Send and pencil work like line comments (message `` `path`: text ``).
5. The pencil of the comment box shows an icon (no blank button) in light and dark.
6. Light/dark and narrow panels (390 px) still look right with the added row button and range ring.

## Tokens

- implementer: not available (harness exposes no token counts; never estimated)

STATUS: DONE

## Fix round 1

Blocker fixed: the state of an embedded diff and the comment drafts now live outside the virtualized
row.

- `plugins/git/src/ui/helpers/diff-state.ts` (`DcfHarnessGitDiffStateStore`, provided per
  `DcfHarnessGitChangesComponent`): holds `patch`, `toggled`, `openFolds`, `failedFolds`,
  `uncapped`, `foldRows`, `foldReveals`, `commentLine`, `commentRangeEnd` and `commentDraft` as
  signals keyed by file with a reload key; a different reload key resets in place, and the store is
  cleared on filter change, reload, workspace reset and checkout change.
- `DcfHarnessGitDiffComponent` binds its signals to that state (`ensureState`/`resolveState`); a
  remounted embedded diff with the same reload key restores patch and folds and skips the diff
  read. Line comment range and typed draft come back with the box; switching the anchor line clears
  the draft, extending a range keeps it.
- `DcfHarnessGitCommentBoxComponent.text` is now a `model`; the line box binds it to the diff
  state's `commentDraft` and the file box to the panel's `fileCommentDraft`. The file box draft and
  open file path survive its row leaving the window; the box only autofocuses when it is empty.
- `DcfHarnessGitChangesComponent`: measured row heights for paths whose expanded state changed are
  dropped (even off screen), and the diff scroll container is `tabindex="-1"` so when the focused
  row leaves the window focus moves to the scroll container instead of `document.body`. The file
  comment also closes when its file leaves the filter.
- Test `[GP-V5]` in `changes-large.component.spec.ts` renders the real component, opens a line
  range comment with typed text, a file comment with typed text, reveals a fold, shows all rows of
  a 650-row file, scrolls the rows out (`scrollTop = 5000`) and back (`0`), and checks the typed
  drafts, range label/selection, fold, show-all, focus and that the diff read counts did not grow.
  With the source changes temporarily reverted the test fails (`expected <body> to be <div ...>`);
  with the fix: 5 passed.

Commits:

- `89cb47a` `DECAF-895 keep windowed diff and comment state across rows`
- report commit follows

Gates:

- `npx tsc -p tsconfig.json --noEmit` — pass
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` — pass
- git UI + artifact-diff specs — 29 files, 191 tests passed
- `tests/unit/structure` (with `DECAF_FOR_ANGULAR_DIR` worktree override) — 45 files, 608 tests passed
- `tests/unit/plugins/git` + `tests/integration/server/git-*.test.ts` — 20 files, 136 tests passed
- scoped ESLint on changed files — clean (full `npm run lint` still fails on unrelated stray files of another job, as before)
- `npm run ui-skill` regenerated `workdocs/ai/skills/harness-ui/api.json` (comment box `text` model); build side-effect edits to `plugins/memory/package.json` and `plugins/modlens/package.json` restored
- `npm run build:plugins` — exit 0

Files: `plugins/git/src/ui/helpers/diff-state.ts` (new), `changes.component.{ts,html}`,
`diff.component.{ts,html}`, `comment-box.component.ts`, their READMEs, `plugins/git/AGENTS.md`,
`changes-large.component.spec.ts`, `workdocs/ai/skills/harness-ui/api.json`.

FIX1: DONE

## Fix round 2

Stale kept state removed with the simplest freshness rules:

- `DcfHarnessGitDiffStateStore.drop(path)` and `clear()` empty each state in place (same signal
  identity) instead of deleting entries: a mounted diff keeps reacting, a dropped path starts
  with `patch` undefined and reads again on return, and stale comment drafts are cleared.
- `DcfHarnessGitChangesComponent`: `syncFiles` drops the state of every path that left the file
  list (`diffStates.drop`, `embeddedCache.delete`, measured height removed, open file comment
  closed). `noteCheckout` tracks the branch/HEAD identity (`status.branch`, current worktree
  branch and HEAD oid) after each status read and after worktrees refresh; a change runs
  `dropCheckout()` (clears the diff states, embedded cache, heights and closes the file comment).
  The embedded reload key also carries that checkout identity, so mounted rows get a new input and
  reload. `pickCommit` and `pickUncommitted` close the file comment and clear diff states.
- Regression tests in `changes-large.component.spec.ts`, rendering the real component:
  - `[GP-V6]`: All branch changes filter, line and file comment drafts typed on branch A, branch
    switched via the header selector; the new diff (`branchBold`) is shown, `branchAold` gone,
    the diff was read again, and both comment boxes are closed.
  - `[GP-V7]`: file with a line comment draft leaves the status list (empty `pollStatus`), then
    returns with the same signature but new content; the new diff (`secondold`) is shown, the
    diff was read again and the comment box is gone.
  With the source changes reverted both tests fail (`expected ... to contain 'branchBold'` /
  `'secondold'`); with the fix: 7 passed in the file.

Commit:

- `25d197bb9` `DECAF-895 drop stale diff state on checkout and file list changes`
- report commit follows

Gates:

- `npx tsc -p tsconfig.json --noEmit` — pass
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` — pass
- git UI + artifact-diff specs — 29 files, 193 tests passed
- `tests/unit/structure` (with `DECAF_FOR_ANGULAR_DIR` worktree override) — 45 files, 608 tests passed
- `tests/unit/plugins/git` + `tests/integration/server/git-*.test.ts` — 20 files, 136 tests passed
- scoped ESLint on changed files — clean
- `npm run build:plugins` — exit 0; build side-effect edits to `plugins/memory/package.json` and `plugins/modlens/package.json` restored

Files: `plugins/git/src/ui/helpers/diff-state.ts`, `changes.component.ts`,
`changes-large.component.spec.ts`, changes and diff READMEs.

FIX2: DONE
