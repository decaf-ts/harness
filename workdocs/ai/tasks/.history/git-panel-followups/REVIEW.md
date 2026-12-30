# Review: Git side panel follow-ups

- Base: `d4256b18a`; head reviewed: `8441459af` (commits `0faac80dc`, `ac842f1b9`, `73e93fe4e`, `555966bfc`, `becdf3f17`, `8441459af`), working tree clean.
- Task page: `prompts/git-panel-followups-implementer-v5c8.md`; report: `workdocs/ai/tasks/git-panel-followups/REPORT.md`.
- Skills invoked: global `code-reviewer` (`rules/universal.md`, `languages/typescript.md`). Repository contracts from `AGENTS.md`, `plugins/git/AGENTS.md` and the component READMEs under review; no repository-local skill was invoked directly (review only, no code edits).

## Refusing finding (1)

### [Blocker] A row leaving the windowed list destroys the open comment box, its typed text and the loaded diff

- Where: `plugins/git/src/ui/components/changes/changes.component.html:162-221` (`@for (file of visibleFiles())`), `plugins/git/src/ui/components/changes/changes.component.ts:170-179` (window signals), `plugins/git/src/ui/components/diff/diff.component.ts:218-219, 563-571, 778-809` (comment state and diff load live in the unmounted child).
- Defect: the windowing added in `0faac80dc` unmounts every file block outside `diffWindow()`. The file comment box (`fileComment` is kept at panel level, but the box's `text` signal is inside `DcfHarnessGitCommentBoxComponent`), the line comment box (`commentLine`/`commentRangeEnd` are signals of `DcfHarnessGitDiffComponent`), the loaded patch, open folds and comment anchor all belong to components destroyed with the row. Before this change rows were never unmounted, so typed text and diff state survived scrolling. Now scrolling a row out of the window silently loses a typed comment (for a file comment the box reopens empty; for a line comment the box disappears) and re-reads the diff from the server on every re-entry.
- Proof at head (probe spec run at head, node `changes.component` with 80 files, temporary spec `plugins/git/src/ui/components/changes/zz-review-probe.spec.ts`, removed after the run; `git status --porcelain` clean): open line comment on `src/file0.ts` line 1, type text, open file comment on `src/file0.ts`, type text, scroll `git-diff-scroll` to `scrollTop = 5000` (out of the initial window), then back to `0`:

```
PROBE after scroll away: block(file0)= UNMOUNTED
PROBE after scroll away: file comment box in DOM= false
PROBE diff reads before/after scroll away: 8 12
PROBE after scroll back: line comment label present= File src/file0.ts
PROBE after scroll back: file comment box present= true
PROBE after scroll back: file comment textarea value= ""
PROBE diff reads after scroll back: 16
```

  - `block(file0)= UNMOUNTED`, `file comment box in DOM= false`: the row with the open boxes is removed from DOM.
  - `file comment textarea value= ""` after scrolling back: typed text (`"typed file comment"`) was lost while the box reopened (panel-level `fileComment` still points at the file).
  - `line comment label present= File src/file0.ts`: the line comment box (`Line 1`) was destroyed (`commentLine` reset on the new `DcfHarnessGitDiffComponent`) and is not restored.
  - diff reads `8 -> 12 -> 16`: each re-entry re-reads the diff; folds and "show all rows" are lost too.
- Required by the task (implementer prompt, owner words item 1): selection/viewed/find/keyboard/go-to-file keep working for rows that are not rendered, and the owner's many-files item is about a usable large diff list; a comment being written across a long list is the main workflow of items 2 and 3. This is a data-loss regression introduced by the change.
- Suggested fix: keep the comment draft/open-target state and the loaded diff patch (`key -> patch`) outside the virtualized row (e.g. in `DcfHarnessGitCommentsService` or a panel-level map keyed by the embedded key), or draw the open comment box outside the `@for` row so unmount does not destroy it; remount then restores state without a new read.

## Notes (not refusing)

- `rowHeights` in `changes.component.ts:177-188` is never invalidated when `expanded()` changes: a row measured while expanded (e.g. 900 px) and then collapsed offscreen by Collapse all keeps its expanded height in the map until it renders again; window geometry then reserves phantom height and jumps when the row is re-measured. Not reproduced by a run (jsdom has no `ResizeObserver`); verify on a real browser.
- Focus/Tab: a focused row that leaves the window is destroyed and focus falls back to `document.activeElement = body`; rows outside the window cannot be reached with Tab until the container itself is scrolled. Go to file and Find do move the window and focus the target (`[GP-V3]` passes).
- Both file-list scroll containers include the heading (and the uncommitted row of Commits) above the windowed rows while `windowRange` starts rows at offset 0; the 160 px overscan hides the constant offset today, a taller header would shift the window.
- `fileComment` is not cleared when the file leaves the filtered `files()` (only filter/checkout/reset); harmless (no box drawn).
- `plugins/git/src/ui/helpers/icons.spec.ts` scans only `plugins/git/src/ui`; the `artifact-diff` component icons are not covered by it (no missing icon there today).
- `tests/unit/structure/ui-skill.test.ts` fails with `generator-outdated` ("it exports no loadConfig") in this environment: allowed by the dispatch (local `for-angular` checkout generator older than the one used to regenerate `api.json`); `harness-ui/scripts/check.mjs` passes on the generated files.
- PR analyzer `critical: sql_concatenation` on `REPORT.md` is a false positive (markdown backtick wording), no SQL in the diff. Code quality checker: `plugins/git/src/ui` A (94.7), `artifact-diff` A (92.0); supporting evidence only.

## Checks that passed

- Design choice (not using a for-angular component) accepted: sibling checkout `/home/demerson/development/pdm/decaf/decaf-ts/for-angular/src/lib/components/list/list.component.*` is an Ionic `ion-list` with `ion-infinite-scroll`/pagination and the dynamic renderer, no virtual scroll; installed `@angular/cdk@21.2.14` `fesm2022/scrolling.mjs` ships only `FixedSizeVirtualScrollStrategy` (no autosize), so it cannot host variable-height rows.
- Item 2 (range comments): `toggleLine`/`handleLineKeydown`/`range`/`inRange` in `artifact-diff.component.ts` implement same-side contiguous ranges, reverse direction normalized, cross-side shift-click restarts on the clicked side, both palettes via `lineRange` ring; covered by `[GP-C46]` (shift-click, Shift+Enter, Shift+Space, cross-side) and `[GP-C46]` comment-box labels.
- Item 3 (file comment): row button `git-file-comment`, same comment box with `[file]`, Send/Pencil wiring, message `` `path`: text ``, chip row named by path; covered by `[GP-C47]` and `[GP-F1]` in file-row spec.
- Item 4 (icon): `pencil-line` -> `pencil`; `icons.spec.ts` verifies every Git panel icon exists in `icons-sprites.svg`; rendered `use` href check in comment-box spec.
- Code index: `codegraph_explore("windowRange VirtualRowObserver commentMessage commentRangeEnd commentRequest toggleFileComment")` -> callers as expected: `windowRange` 6 callers in `file-list` and `changes`, `VirtualRowObserver` 5 callers in both, `commentMessage` 7 callers in `changes`/`diff`/`comments.service`, `commentRangeEnd` bound from `diff.component.html:127`, `commentRequest` bound from `changes.component.html:177`; no unexpected callers.
- Sensitive data: scanned the diff, `REPORT.md` and the task folder; none found.

## Gates run at head

| Command | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx vitest run tests/unit/structure tests/integration/server/git- tests/unit/plugins/git` | 64 files / 743 tests passed; only `tests/unit/structure/ui-skill.test.ts` failed with `generator-outdated` (allowed) |
| `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts'` | 29 files / 190 tests passed |
| `node workdocs/ai/skills/harness-ui/scripts/check.mjs plugins/git/src/ui plugins/core/src/ui/components/artifact-diff` | passed (369 components known) |
| `npx eslint plugins/git/src/ui plugins/core/src/ui/components/artifact-diff` | clean |
| `npx eslint --quiet --config eslint.max-lines.js plugins/git plugins/core` | clean |

## Documentation

No stale doc comment or README left by this change; no DOC FIXED needed.

## Tokens

- reviewer: not available (harness exposes no token counts; never estimated)

CHANGES REQUESTED

STATUS: DONE
