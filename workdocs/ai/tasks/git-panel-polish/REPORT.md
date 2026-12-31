# Git panel polish — implementer report

- Base commit: `7b7b9e7f5` (master).
- Owner's modified files present from the start and never staged or changed:
  `plugins/memory/package.json`, `plugins/modlens/package.json`,
  `src/frontend/src/environments/environment.ts`.
- One commit per item, subject `DECAF-895 <summary>`, no attribution line, staged by path.
  Not pushed. `da0526ced` ("DECAF-895 add cache headers for static client files") landed
  on master between item 1 and item 2; it is not part of this work.

## Commits

| Item | Commit | Subject |
|:--|:--|:--|
| 1 | `f60afd138` | DECAF-895 git panel icon buttons use kit tooltip |
| 2 | `7b16add9e` | DECAF-895 mark diff lines from the line numbers |
| 3 | `4bfe955ed` | DECAF-895 open changed files in a large modal |
| 4 | `22b4ab41f` | DECAF-895 flat changes file list without row borders |
| 5 | `330f8b7a7` | DECAF-895 markdown preview navigation menu button |
| 6 | docs/skill commit (this report follows in its own commit) | DECAF-895 document git panel and add harness-git skill |

## Item 1 — kit tooltip on git panel icon buttons

Changed:

- Every icon-only button under `plugins/git/src/ui/components/` now uses
  `[ngx-decaf-tooltip]="{ text: ..., limit: 0, position: 'bottom' }"` and keeps its
  accessible name (`[ariaLabel]` / `aria-label`): file-row toggle, name, from badge,
  comment, viewed, open, menu; header file-list toggle, graph, more; diff fold up/down,
  refresh, open tab, close; comment-box next/send; commit-dialog Generate; find-bar
  prev/next/close; graph refresh; worktrees menu. The branch button is not icon-only and
  keeps its native `title` (existing spec GP-C14).
- Removed all native `title` from `file-row.component.html`, including the root, so no
  parent tooltip shows on top of the kit balloon.
- New structure test `tests/unit/structure/icon-button-tooltips.test.ts`: scans
  `plugins/**/*.html` for an icon-only `<button>` / `<ngx-decaf-button>` carrying
  `title` / `[title]` / `[attr.title]`. Fails if any exists under `plugins/git/` or if the
  pending count changes. Pending offenders outside `plugins/git`: **44 offenders in 19
  files** (chat 9 files, core 2, files 2, side-panel 1, voice 2, workspaces 3). Not fixed,
  as asked.
- Rule written in `workdocs/ai/skills/harness-ui-components/SKILL.md`, "Icon-only buttons
  and tooltips": kit directive, `limit: 0`, no native `title` on a button or its
  ancestor, cleanup on destroy, structure test and shrinking pending table.
- READMEs updated: header, file-row, diff, comment-box, commit-dialog, find-bar, graph,
  worktrees.
- Specs: `file-row.component.spec.ts` GP-C22 updated to assert no native `title` and the
  kit tooltip class; new GP-C48 asserts hover shows `.dcf-tooltip` "Mark as viewed" and
  destroying the row removes the balloon. `comment-box.component.spec.ts` GP-C41 updated
  to assert no native title and the hover tooltip "No conversation on screen".

Verified: `icon-button-tooltips` 2 passed; git specs (28 files, 187 tests) passed;
frontend typecheck and eslint clean.

## Item 2 — comment on several lines, mark first

Changed in `plugins/core/src/ui/components/artifact-diff`:

- Where `lineFooter` is set (comment support), every line number is now a
  `ngx-decaf-button` (`data-slot="line-number"`, `aria-label` / `ariaLabel`
  "Mark line {n}" from `component.agent.artifact_diff.mark_line`, `aria-pressed` while
  marked). Without `lineFooter` line numbers remain plain spans: no behaviour change.
- Click a line number marks it, no box opens. Shift+click another number on the same side
  marks the range above or below; on the other side it starts a new single-line mark.
  Marks get `data-line-selected="true"` and the `lineRange` ring (brand token, light and
  dark). Escape clears the mark.
- Pressing `+` on a marked line opens the comment box anchored at `range.from` with the
  marked range ("Lines n–m"), clearing the mark. The old `+` flow (open with `+`, then
  Shift+click or Shift+Enter on another `+`) still works.
- Keyboard: Enter/Space on a focused line number marks it (Shift extends the range);
  Escape clears. `+` buttons keep Shift+Enter range extension.
- Theme: `numberButton` and `numberSelected` slots added to `theme.ts` (tokens only).
- i18n: `mark_line` added in `en.json` ("Mark line {n}") and `pt.json`
  ("Marcar linha {n}").
- Specs: `artifact-diff.component.spec.ts` GP-C49 (mark, Shift+click range, `+` opens box
  with range text `current:2-3`, mark below anchor, other side resets, Escape clears,
  keyboard Enter/Shift+Enter, old `+` Shift+click range); first describe asserts no
  `[data-slot="line-number"]` without `lineFooter`.
- READMEs: artifact-diff (line marking contract) and git diff.

Verified: artifact-diff 20 passed; git diff 15 passed; typecheck and eslint clean.

## Item 3 — open file from Changes in a modal

Changed:

- `plugins/git/src/ui/components/changes`: the row open arrow and the file menu "Open
  file" call `openFile(file)` which now opens the harness modal
  (`ngx-decaf-harness-modal`, `size="large"`, title = relative path) hosting the existing
  Files viewer `ngx-decaf-harness-workspace-files-tab` with an `openRequest`
  (`{ path, token }`). No new viewer.
- Close guard: `onFileModalOpen(false)` awaits `fileTab().canClose()`. Allowed closes the
  modal; refused keeps the modal open on the same file by reopening with a fresh request
  token after a tick (the modal destroys its body when closed). Unsaved text also stays in
  the files page buffer, so closing never silently drops it (with the files setting
  `askUnsaved` off no prompt is shown and the buffer is kept).
- `openFile` of `IGitHost` (`transport/git-host.ts`): documented as a capability flag
  (presence says the workspace files view can open a path); the panel opens the modal
  itself. `host.openFile` is no longer called by Changes.
- Specs: `changes.component.spec.ts` GP-C39 asserts the modal dialog (aria-label
  `src/b.ts`) and the tab's `openRequest`, that `host.openFile` is not called, and closing
  through the modal close button; new GP-C50 covers row open arrow, large modal with the
  Files viewer, close when allowed, and refused `canClose` reopening on the same file with
  a new token and new tab instance. Test providers gained fake workspace-files transport,
  extras and `HARNESS_UPDATES` (imported dynamically to keep the hoisted `vi.mock`).
- READMEs: changes, git-host doc comment.

Verified: changes 28 passed; changes-large 7 passed; typecheck and eslint clean.

DECISION FLAGGED FOR REVIEW: the modal reuses the whole
`HarnessWorkspaceFilesTab` (tree hidden by default, so file view only, but the editor bar
and all Files-tab capabilities are present) instead of extracting a lighter viewer from
the tab. Smallest clean reuse; if a lighter modal viewer is wanted later, extract one
component shared by the tab and this modal.

## Item 4 — flat changes list without row borders

Changed:

- `file-row/theme.ts`: root drops `border-b border-[var(--dcf-harness-color-border)]`;
  adds `hover:bg-[var(--dcf-harness-interactive-hover)]` and
  `focus-within:bg-[var(--dcf-harness-interactive-hover)]`; focus rings unchanged.
- `changes/theme.ts`: `fileBlock` adds
  `data-[expanded=true]:my-1 data-[expanded=true]:border-y
  data-[expanded=true]:border-[var(--dcf-harness-color-border)]`, so an expanded diff is
  separated from the next row.
- READMEs: file-row, changes.

Verified: file-row spec 6 passed.

## Item 5 — markdown preview navigation button

Changed:

- `plugins/core/src/ui/components/menu`: new optional `indent` field on
  `IHarnessMenuItem`; `indentStyle()` sets `padding-inline-start: calc(0.5rem + indent *
  0.75rem)` only when `indent > 0` (theme padding otherwise). README and menu spec
  updated.
- `plugins/core/src/ui/components/harness-file-preview`: the "Contents" `<details>` box
  is removed. When the document starts with a level-1 heading, a small list icon button
  (`data-testid="harness-file-preview-toc-toggle"`, tooltip via kit, `aria-haspopup`,
  `aria-expanded`) sits right after the title row; without a title it sits at the top of
  the content; with no headings there is no button. Clicking opens
  `ngx-decaf-harness-menu` with one row per heading, indented by level (`indent =
  level - 1`); choosing a row scrolls to the heading (`scrollIntoView` block start,
  smooth) and closes the menu. `scrollToHeading` finds `[data-slug]` by attribute value
  (works without `CSS.escape`). Theme slots `toc`/`tocItem` replaced by `titleRow` and
  `navButton`.
- Shared places that change with this: the one `ngx-decaf-harness-file-preview` is used
  by the Files tab preview, the Files editor preview, the git diff Markdown reading view
  and the undrawn workspaces page — all get the new navigation button in place of the
  box. README updated with the gotcha and the list.
- Specs: preview spec covers button inside title row, labels and indent widths
  (`''`, `calc(1.25rem)`, `calc(2.75rem)`), scroll call on `data-slug="deep"`, untitled
  document (button row above content), document without headings (no button). Theme
  contract updated.

Verified: preview spec 56 passed; menu spec passed; files editor + git diff specs 38
passed; typecheck and eslint clean.

## Item 6 — documentation

- New skill `workdocs/ai/skills/harness-git/SKILL.md`: components table, and the
  behaviours (kit tooltips, line marking, open in modal, flat list), shared preview nav,
  tests and boundaries.
- Listed in the project skills table of `README.md` (linked) and in the Frontend skill
  table of `AGENTS.md`; the "three `harness-*` skills" wording adjusted.
- Component READMEs were updated in the same commit as each component change (items 1–5).
- Code comments: doc comments on new public/protected members and changed contracts
  (`markLine`, `clearMark`, `handleLineNumberKeydown`, `toggleLine`, `numberLabel`,
  `selected`, `IGitHost.openFile`, `openFile`, `showFileModal`, `onFileModalOpen`,
  `requestCloseFileModal`, `IHarnessMenuItem.indent`, `indentStyle`, `toggleNav`,
  `chooseHeading`, `scrollToHeading`, `titleBlock`, `restRuns`, theme slots).

## Gates (final head)

- `npx vitest run tests/unit/structure` at head `b0ca4cf05`: 45 files passed, 1 failed;
  609 tests passed, 1 failed. The only failure is `ui-skill.test.ts` ("generator is too
  old": `../decaf/decaf-ts/for-angular/bin/build-ui-skill.mjs` exports no `loadConfig`),
  an environment issue recorded in earlier reports. `modal-footer.test.ts` was fixed in
  `eccd71fce` (the stale `branch.component.html` entry was removed from its pending
  list) and passes. Mandatory `plugin-structure.test.ts` and `settings-layouts.test.ts`
  passed; `icon-button-tooltips.test.ts`, `plugin-links.test.ts`, `plugin-list.test.ts`
  passed.
- Frontend typecheck `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: no
  output (pass).
- Affected Angular specs at head: 10 files, 258 tests (harness-modal, artifact-diff,
  harness-file-preview, menu, changes, changes-large, file-row, comment-box, tab, info)
  and 38 files, 485 tests (git specs, changed chat, files editor, side-panel tabs, voice,
  workspaces list/panes, core code-block) passed.
- `npx eslint` on all changed TS/spec files: no issues.

## Not verified (owner decision)

Not visually verified. The owner's decision (relayed by the peer session) dropped
browser checks and screenshots; no browser was opened. What the owner must check on
screen, light and dark:

- Icon tooltips on git icon buttons (file row actions, header, diff fold arrows and
  refresh/open/close, comment box, find bar, graph refresh, commit Generate, worktrees
  menu), and no native tooltip on hover over a row; no balloon left when a virtualised
  row scrolls away.
- Embedded diff line numbers: click marks, Shift+click range above/below, `+` opens the
  box with "Lines n–m", Escape clears, keyboard Enter/Space/Shift; marks visible in light
  and dark.
- Changes: row arrow and menu "Open file" open the large modal with the Files viewer;
  edit, preview, save, close with unsaved text (prompt on with `askUnsaved` on; refuse
  and reopen on the same file).
- Changes list: no borders between rows, hover/focus-within highlight and visible focus
  ring, expanded diff separated from the next row.
- Markdown preview: nav button after an H1 title, at top when there is no title, absent
  without headings; menu rows indented by level; choosing scrolls; in Files tab, editor
  preview and git diff reading view.

## Code index

Code index: `DcfHarnessArtifactDiffComponent DcfHarnessMarkdownComponent DcfHarnessGitFileRowComponent DcfHarnessGitHeaderComponent DcfHarnessGitDiffComponent`
-> showed the diff/theme and call paths (changes → header/file-row/diff; markdown →
file preview, text editor, message); the index predates the current engine and
`DcfHarnessArtifactDiffComponent` is absent there (class is
`DcfHarnessGitArtifactDiffComponent`), so the components were read in source after it.

## Tokens

Implementer: not available (harness exposes no token report). Planner: not available.

## Documented symbols

`DcfHarnessGitChangesComponent.openFile/showFileModal/onFileModalOpen/requestCloseFileModal`,
`IGitHost.openFile`, `DcfHarnessGitArtifactDiffComponent.markLine/clearMark/handleLineNumberKeydown/toggleLine/numberLabel/selected/lineOf/inRange/markedRange`,
`IHarnessMenuItem.indent`, `DcfHarnessMenuComponent.indentStyle`,
`HarnessFilePreviewComponent.toggleNav/chooseHeading/scrollToHeading/titleBlock/restRuns/navItems`,
theme slots of file-row/changes/artifact-diff/harness-file-preview; READMEs of artifact-diff,
harness-file-preview, menu, changes, comment-box, commit-dialog, diff, file-row,
find-bar, graph, header, worktrees; `harness-ui-components` and new `harness-git` skills.

## Review fixes

Addresses `REVIEW.md` (CHANGES REQUESTED at head `b0ca4cf05`).

1. **Spec coverage for the modal height cap, blank body and files-tab controls (major).**
   - `harness-modal.component.spec.ts`: `SlotsHostComponent` gained `bodySize` and
     `maxHeight` inputs. New `[C32]` checks `theme.heightCap[preset]` for every `size`
     with the default `maxHeight="inherit"`, `theme.uncapped` (and no preset cap) with
     `maxHeight="auto"`, in fullscreen, and after a drag resize; `[C33]` checks
     `bodySize="blank"` puts `theme.framedBlank` on the dialog and `theme.bodyBlank` on
     the body, drops the `gap-4 p-5` and `-mx-5 -my-1 px-5 py-1` padding and keeps the
     header/footer slots; a second `[C33]` renders the new theme slots (`heightCap` per
     preset, `uncapped`, `framedBlank`, `bodyBlank`) through the DOM.
   - `tab.component.spec.ts`: new `hiddenControls` describe. `'tree'` hides the header,
     tree pane, search and tree toggle (with and without a file open); `'path'` draws the
     `theme.filePathSpacer` as the first element of the editor bar instead of the path
     field; `'reload'` hides the reload button; `'save'` passes `hideSave` to the editor
     (save button absent) while the tree toggle stays; an empty list keeps reload and
     save rendered.
   - `editor.component.spec.ts`: `hideSave` removes `workspace-files-save` while a
     Ctrl+S keydown still calls `transport.save("w1", "a.ts", "two", "v1")`.

2. **Line marks kept across the virtual window.**
   - `artifact-diff.component.ts`: `markAnchor` and `markEnd` are now two-way `model()`
     signals (input/output pair) instead of private signals; the core component still
     depends on nothing of git.
   - `plugins/git/src/ui/helpers/diff-state.ts`: `GitDiffState` holds `markAnchor` and
     `markEnd` signals, created in `createDiffState` and cleared in `resetDiffState`.
   - `diff.component.ts` / `.html`: getters delegate to the stored state; the embedded
     artifact-diff binds `[markAnchor]`/`(markAnchorChange)` and `[markEnd]`/
     `(markEndChange)` when embedded (`null` otherwise).
   - Specs: `artifact-diff.component.spec.ts` GP-C49 "keeps the mark through the
     markAnchor and markEnd models" (external set selects lines; a click writes the
     models back); `changes-large.component.spec.ts` new GP-V5 "keeps marked lines across
     scrolling a row out" (marks `previous:1..2`, scrolls the row out and back, asserts
     the two `data-line-selected` lines and `aria-pressed` buttons return).
   - Docs: `artifact-diff`, git `diff` and `changes` READMEs and the `harness-git` skill
     mention the kept marks; `workdocs/ai/skills/harness-ui/api.json` hand-updated with
     `markAnchor`/`markEnd` inputs and `markAnchorChange`/`markEndChange` outputs (the
     generator still reports "too old").
3. **`aria-controls` of the preview navigation button.**
   - `harness-file-preview.component.html`: `[ariaControls]="navUid()"` replaces the
     host `[attr.aria-controls]`; the duplicate host `[attr.aria-haspopup]` and
     `[attr.aria-expanded]` bindings are dropped (the kit button forwards them to the
     inner native button).
   - `harness-file-preview.component.spec.ts`: the toggle's inner button carries
     `aria-controls` ending in `-nav`, no `aria-controls` on the kit host,
     `aria-haspopup="menu"`, `aria-expanded` flipping `false` to `true`, and the opened
     menu box has the id it names.
4. **Editor README and stale gate lines.**
   - `plugins/files/src/ui/components/editor/README.md` lists `hideSave`.
   - `REPORT.md` "Gates (final head)" above corrected: `modal-footer.test.ts` was fixed
     in `eccd71fce`; at head only `ui-skill.test.ts` (generator too old) fails.

### Review fixes — proofs

- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> no output, exit 0.
- `npx eslint <9 changed .ts/.spec.ts files>` -> `ESLint: No issues found`, exit 0.
- `npm run test:frontend --` the 7 changed specs (harness-modal, artifact-diff,
  harness-file-preview, git diff, changes-large, files editor, files tab) ->
  `Test Files 7 passed (7)`, `Tests 239 passed (239)`.
- `npx vitest run tests/unit/structure` -> `Test Files 1 failed | 45 passed (46)`,
  `Tests 1 failed | 609 passed (610)`; the only failure is the known
  `ui-skill.test.ts` "generator is too old".
- `graphify update .` run before the commits.

Note: the owner's pre-existing modified files (`plugins/memory/package.json`,
`plugins/modlens/package.json`, `src/frontend/src/environments/environment.ts`,
`plugins/providers/src/ui/components/models/*`) were never staged or changed.

STATUS: DONE
