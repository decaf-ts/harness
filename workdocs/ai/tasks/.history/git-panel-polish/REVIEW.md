# Git panel polish — review

Reviewer: independent clean-context review (read-only on code; no server, no browser).
Scope: `git diff f60afd138^..HEAD`, excluding commit `da0526ced` (cache headers, other
session). Uncommitted working-tree files are ignored (not part of this delivery).
Head under review: `b0ca4cf05`. Base: `7b7b9e7f5`.

## What was run at the head

| Command | Output |
|:--|:--|
| `npx vitest run tests/unit/structure` | 45 files passed, 1 failed; 609/610 tests passed. Only failure: `ui-skill.test.ts` ("generator is too old", environment/pre-existing). `plugin-structure`, `settings-layouts`, `icon-button-tooltips`, `modal-footer`, `plugin-links`, `plugin-list` pass. |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | no output, exit 0 |
| `npx eslint <changed TS/spec files>` | `ESLint: No issues found` |
| `npm run test:frontend --` harness-modal, artifact-diff, harness-file-preview, menu, changes, changes-large, file-row, comment-box, tab, info specs | 10 files, 258 tests passed |
| `npm run test:frontend --` all git specs + changed chat (message-actions, reference-chip, reference-text), files editor, side-panel tabs, voice, workspaces list/panes, core code-block specs | 38 files, 485 tests passed |
| Sensitive-data scan of every added line of the scoped diff plus both `REPORT*.md` files | none found (no credential, token, key, host, PII); no `workdocs/ai/project/secret-allowlist.md` exists |
| `code-reviewer` scripts (`pr_analyzer.py`, `code_quality_checker.py`, `review_report_generator.py`) | score 35/100, printed verdict BLOCK — see Notes: both "critical" reports are regex false positives (`sql_concatenation` matched the words `delete` / `selected` in Angular template bindings; the regex was replayed against the two files and there is no SQL anywhere in them). |

Code index: `codegraph_explore` (`DcfHarnessModalComponent heightClass openFile
requestCloseFileModal markLine HarnessWorkspaceFilesTab hiddenControls
HarnessFilePreviewComponent scrollToHeading DcfHarnessMenuComponent indentStyle`) showed the
dynamic Angular bindings (`heightClass` at `harness-modal.component.html:19`, `markLine` at
`artifact-diff.component.html:158`, `indentStyle` at `menu.component.html:114`,
`hiddenControls` at `tab.component.html:676`) and callers; `requestCloseFileModal` has one
caller (`changes.component.ts:804`) and the index finds no test within 3 hops (it does not
model the `vi.spyOn` in `changes.component.spec.ts` GP-C50, which I read and ran; that test
passes). `openFile` of the files tab is reported as a dynamic boundary (string-keyed
dispatch); the mutating modal flow (`showFileModal` → `openRequest` → `canClose`) was traced
in source and is covered by GP-C39/GP-C50.

## Refusing findings

### Major — new modal height cap, blank body and files-tab controls have no spec coverage

Files: `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts:170,176,259-263`
(`bodySize`, `maxHeight`, `heightClass`), `plugins/core/src/ui/components/harness-modal/theme.ts:113-129`
(`heightCap`, `uncapped`, `framedBlank`, `bodyBlank`),
`plugins/files/src/ui/components/tab/tab.component.ts:334,485-489,524-528` (`hiddenControls`),
`plugins/files/src/ui/components/editor/editor.component.ts:117` (`hideSave`).

The commit `eccd71fce` ("modal height limit, blank body and file modal controls") changes
`.html`, `.ts`, theme, READMEs and `api.json` only — zero spec or story changes. The project
rule (`decaf-angular-testing`, Rules): "Changing a file updates its spec in same change.
Cover happy paths, boundaries and error branches, for a new file and a changed one (update
or add cases in same commit)." Every other item of this delivery added or updated specs
(GP-C48, GP-C49, GP-C50, preview, menu, file-row, info, message-actions), so this is an
omission, not a policy choice.

Proof at head:

```
$ grep -rn "maxHeight\|bodySize\|heightCap" plugins/core/src/ui/components/harness-modal --include=*.spec.ts --include=*.stories.ts
(no output, exit 1)
$ grep -rn "hiddenControls\|hideSave" plugins tests --include=*.spec.ts --include=*.stories.ts
(no output, exit 1)
```

The two spec runs above pass without touching any of these inputs. Existing modal cases
C21-C26 assert `theme.size`, `theme.fullscreen`, `theme.resized` and `theme.framed`
classes; none asserts `heightClass`/`theme.heightCap`/`theme.uncapped`, none sets
`maxHeight` or `bodySize`. `changes.component.spec.ts` GP-C50 asserts the dialog title and
the tab's `openRequest`, not `bodySize="blank"` or `hiddenControls`.

Concrete failure scenario: delete `|| this.fullscreen() || this.activeSize()` from
`heightClass` (`harness-modal.component.ts:260`, so fullscreen and a user resize would stay
capped at the preset height), or drop `!this.hiddenControls().includes("tree")` from
`headerShown`/`treeShown` (`tab.component.ts:487,526`), or drop `!hideSave()` from
`editor.component.html:63`. The whole Angular suite stays green, yet the file modal would
lose its fullscreen/resize height, or show the tree/search inside the modal, or keep the
save button. The owner explicitly asked this review to look at resize/fullscreen and the
default cap on other modals; the new logic on a modal shared by 32 callers is completely
unguarded.

What the task requires: add spec cases beside each changed component, per
`decaf-angular-testing`:

- `harness-modal.component.spec.ts`: `heightClass` per `size` with the default
  `maxHeight="inherit"`, `theme.uncapped` with `maxHeight="auto"`, in fullscreen and after a
  resize (the existing C23/C24/C26 cases only check the size class); `bodySize="blank"`
  yields `theme.framedBlank` on the dialog and `theme.bodyBlank` on the body and drops the
  body padding, and the new theme slots are rendered (theme contract test).
- `tab.component.spec.ts`: `hiddenControls` with `'tree'` hides the header, tree pane and
  search; `'path'` shows the spacer instead of the path field; `'reload'` hides the reload
  button; `'save'` passes `hideSave` to the editor.
- `editor.component.spec.ts`: `hideSave` leaves the save button out while Ctrl+S still
  calls `save()`.

Also note `workdocs/ai/skills/harness-ui/api.json` was hand-cleared for these inputs while
the generator test cannot run; the specs are the only guard for the behaviour.

## Notes (not refusing)

- **Line marks are lost when the expanded file row scrolls out of the virtual window.**
  `marks` live in the diff component (`artifact-diff.component.ts:270-272`, private
  `markAnchor`/`markEnd`), while the windowed Changes panel destroys the row of an expanded
  file when it leaves the window (`changes.component.html:163` renders only
  `visibleFiles()`; `changes.component.ts:338` slices `window.start..window.end`) and the
  documented pattern is to keep per-row state in `DcfHarnessGitDiffStateStore`
  (`helpers/diff-state.ts:25-28` holds `commentLine`, `commentRangeEnd`,
  `commentDraft`; the `harness-git` skill states the rule). Scenario: mark lines 2-4 in an
  expanded file, scroll the Changes list until that row leaves the window and back — the
  comment box anchor and draft survive, the mark does not. `changes-large.component.spec.ts`
  GP-V5 proves rows are destroyed/re-created on scroll; I did not add a failing probe
  because this review is read-only and must not write spec files, so this stays a note.
  Fix: keep the mark keys in `GitDiffState` (next to `commentLine`/`commentRangeEnd`) and
  reset them in `resetDiffState`.
- **`aria-controls` never reaches the navigation button.**
  `plugins/core/src/ui/components/harness-file-preview/harness-file-preview.component.html:142`
  binds `[attr.aria-controls]="navUid()"` on the `ngx-decaf-button` host, which has no role;
  `DcfButtonComponent` forwards `aria-haspopup`/`aria-expanded`/`aria-label` to the inner
  native `<button>` through their inputs, but `aria-controls` only through the
  `[ariaControls]` input (`aria-controls` bound on the host dies on the custom element, as
  the component's own JSDoc says). The inner button therefore exposes
  `aria-haspopup="menu"` and `aria-expanded` but no reference to the menu box id. Use
  `[ariaControls]="navUid()"` (and drop the duplicate host `[attr.aria-*]` bindings).
- **Editor README misses the new input.** `plugins/files/src/ui/components/editor/README.md:5-6`
  lists the inputs but not `hideSave` (added in `editor.component.ts:117`); the tab README
  does document `hiddenControls`. The `harness-ui/components/harness-modal/menu` READMEs
  were updated. Task page limits writes to this file, so the fix is left to the implementer.
- **`REPORT.md` final-gate section is stale and hides a change the delivery made.**
  `REPORT.md:174-186,194-196` says `modal-footer.test.ts` fails at head and was "not
  touched", and reports 608/610 structure tests with 2 failures. At head, commit
  `eccd71fce` modified `tests/unit/structure/modal-footer.test.ts` (removed the stale
  `branch.component.html` entry, which is correct — branch's footers no longer carry a
  class — and the test passes: 45/46 files, 609/610 tests, only `ui-skill.test.ts` fails).
  The fix itself is right; the report should say it was made.
- **Unverified layout of the blank modal body.** `changes.component.html:296` replaced the
  fixed `h-[70vh]` on the Files tab inside the modal with `class="flex! min-w-0 flex-col"`
  and the dialog now has only `max-height` (`heightCap.large`), not a definite height. The
  tab root (`tab/theme.ts:92` `h-full`) and the editor's `height="fill"` (`flex-1`, no
  min-height) resolve against an auto-height parent; whether the editor renders at a usable
  height inside the 50.4rem-capped dialog is a layout claim that jsdom cannot prove and no
  browser was allowed in this task. The report already marks visual verification as not
  done; the owner should check the modal at open, after resize and in fullscreen, light and
  dark.
- **The two flagged implementer decisions are acceptable as described.** (1) Reusing
  `HarnessWorkspaceFilesTab` in the modal (tokens `WORKSPACE_FILES_TRANSPORT`,
  `WORKSPACE_FILES_EXTRAS`, `HARNESS_UPDATES` are `providedIn: "root"`/`provideHarnessFiles`,
  and the Open file control only shows when `GIT_HOST.openFile` is present, i.e. the files
  plugin is active); (2) keeping the 3 native `title`s on the file-view controls of
  `tab.component.html` (the tab spec "the file view holds no tooltip that would widen its
  scroll box" forbids a kit tooltip there; they stay in `PENDING` of
  `icon-button-tooltips.test.ts`). `IGitHost.openFile` is now a presence-only capability
  flag whose implementation is never invoked; documented in `git-host.ts`, harmless.
- **Tooltips replacing `title` on disabled buttons** (comment-box Send, find-bar
  prev/next, file-row Open on a deleted file, editor Save): the tooltip directive listens
  on the `ngx-decaf-button` host, which wraps the disabled inner `<button>`, and keeps its
  `aria-label`; the existing specs prove the balloon on the host (`comment-box` GP-C41,
  `file-row` GP-C48, `info` C17). jsdom cannot prove hover over a disabled native button in
  the real engine; the directive is the shared kit one and the disabled state carries no
  `pointer-events-none`. No defect found in the changed bindings; worth a glance in the
  owner's visual pass.
- **Analyzer score is not evidence here.** `pr_analyzer.py` flagged
  `message-actions.component.html:26` and `artifact-diff.component.html:153` as critical
  `sql_concatenation`; replaying its regex (case-insensitive) on those files shows it
  matched `delete` in a `data-action` and `selected` in `[attr.data-line-selected]`. No SQL
  exists in the diff. The 35/100 score follows from those two false criticals plus a
  `console_log` hit in the excluded `da0526ced` test file.

## Contract checks (pass)

- Icon-only buttons: `icon-button-tooltips.test.ts` passes; git templates have none with a
  native `title`; `file-row` root lost its `title` so no native tooltip sits over the kit
  balloon; specs assert balloon presence and removal on destroy (`GP-C48`).
- Line marking (`artifact-diff.component.ts`, template, i18n `en`/`pt` `mark_line`): click
  marks, Shift+click/Shift+Enter/Space extends on the same side, other side starts a new
  mark, Escape clears, `+` on a marked line opens the footer with `range` (GP-C49);
  `aria-pressed` mirrors the mark; line numbers stay plain spans without `lineFooter`
  (first describe asserts no `[data-slot="line-number"]`).
- Changes modal: `GP-C50` proves the large modal hosts the Files tab, `canClose()` refusal
  reopens on the same file with a new token, allowed close closes; unsaved text survives
  because the buffers are module-level (`plugins/files/src/ui/helpers/buffers.ts`).
- Flat list: `file-row` root has no divider border, hover/focus-within highlight, expanded
  block gets `data-[expanded=true]` borders/margin (`changes/theme.ts`).
- Preview navigation: button in the title row (or top row without H1, absent without
  headings), menu rows indented through `IHarnessMenuItem.indent`, scroll on select, old
  `<details>` removed; shared consumers' specs (tab, editor, git diff) pass.
- i18n: `mark_line` added to both `en.json` and `pt.json`.
- Tasks/READMEs: harness-git skill created and listed in `AGENTS.md` and `README.md`; changed
  component READMEs updated except the editor note above.

CHANGES REQUESTED

STATUS: DONE

# Review round 2 — fixes

Scope: `git diff b0ca4cf05..84ef9e3aa`, restricted to the fix commits. Reviewed `a631f37f7`
("fix git panel review findings", code/specs/docs); read `338c5fb13` (REPORT.md "Review
fixes" + this file) and `84ef9e3aa` (`FIX-STATUS.md`). Skipped the i18n commits
`b8d654aed` and `9b64c7bd0` (evals/gen-ui/hooks texts + i18n report, unrelated to the
findings). Head under review: `84ef9e3aa`.

## Verification at the fix head

| Command | Output |
|:--|:--|
| `npm run test:frontend --` harness-modal, artifact-diff, harness-file-preview, git diff, changes-large, files editor, files tab specs | 7 files, 239 tests passed |
| `npx vitest run tests/unit/structure` | 45 files passed, 1 failed; 609/610 tests passed (only `ui-skill.test.ts` "generator is too old", environment/pre-existing) |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | no output, exit 0 |
| `npx eslint` on the changed TS/spec files | `ESLint: No issues found` |
| Sensitive-data scan of the fix source diff | none found |

## Findings from round 1

1. **Major — missing spec coverage: fixed.** `harness-modal.component.spec.ts` adds
   `[C32]` (`theme.heightCap[preset]` for every `size` with `maxHeight="inherit"`,
   `theme.uncapped` with `maxHeight="auto"`, fullscreen and after a resize, and the cap
   absent in each uncapped case) and two `[C33]` cases (`bodySize="blank"` puts
   `theme.framedBlank`/`theme.bodyBlank`, drops the `gap-4 p-5` and
   `-mx-5 -my-1 px-5 py-1` padding, keeps header/footer; the new theme slots render
   through the DOM). `tab.component.spec.ts` adds the `hiddenControls` describe: `'tree'`
   hides header, tree pane, search and toggle; `'path'` draws `theme.filePathSpacer` in
   place of the path field; `'reload'` hides reload; `'save'` passes `hideSave` (save
   button gone) while the tree toggle stays; empty list keeps reload and save.
   `editor.component.spec.ts` proves `hideSave` removes the save button while Ctrl+S
   still calls `transport.save("w1", "a.ts", "two", "v1")`. All pass at head. Deleting
   `|| this.fullscreen() || this.activeSize()` from `heightClass` or
   `!hiddenControls().includes("tree")` now fails `C32` / the `hiddenControls` cases.
2. **Line marks lost across the virtual window: fixed.** `markAnchor`/`markEnd` are now
   two-way `model()` signals (`artifact-diff.component.ts:268-271`) and no longer private;
   `GitDiffState` holds both (`diff-state.ts:31-34`), created in `createDiffState` and
   cleared in `resetDiffState`; `diff.component.ts` getters delegate to the stored state
   and `diff.component.html:129-132` binds both only while embedded (`null` otherwise).
   `artifact-diff.component.spec.ts` GP-C49 proves external set restores the selection and
   a click writes the models back; `changes-large.component.spec.ts` GP-V5 marks
   `previous:1..2`, scrolls the row out of the window (`block("src/file0.ts")` null) and
   back, and asserts the two marked lines and `aria-pressed="true"` return. The other
   consumers (`agents/versions`, `gen-ui/node`) pass neither `lineFooter` nor the new
   models, so line numbers stay plain spans and their default local state is unchanged.
3. **`aria-controls` on the preview toggle: fixed.** `harness-file-preview.component.html`
   now uses `[ariaControls]="navUid()"` and drops the duplicate host `[attr.aria-haspopup]`
   / `[attr.aria-expanded]`; the spec asserts the inner button carries `aria-controls`
   ending in `-nav`, the kit host has no `aria-controls`, `aria-haspopup="menu"`,
   `aria-expanded` flips `false` to `true`, and the opened menu box id exists.
4. **Editor README: fixed** (`hideSave` listed); the `artifact-diff`, git `diff` and
   `changes` READMEs, the `harness-git` skill and `harness-ui/api.json` (inputs
   `markAnchor`/`markEnd`, outputs `markAnchorChange`/`markEndChange` on
   `ngx-decaf-harness-git-artifact-diff`) match the code.
5. **Stale `REPORT.md` gates: fixed.** The final-gate section now matches head (45/46
   structure files, only `ui-skill.test.ts` failing; `modal-footer.test.ts` fixed in
   `eccd71fce`) and a "Review fixes" section records each change with its proofs;
   `FIX-STATUS.md` records the commit and gates.

## Notes

- No new defect found in the fix commit. The blank-body modal layout inside the 50.4rem
  cap remains visually unverified (jsdom cannot prove it; no browser in this task), as
  recorded in round 1 and in `REPORT.md` "Not verified (owner decision)".

APPROVED

STATUS2: DONE
