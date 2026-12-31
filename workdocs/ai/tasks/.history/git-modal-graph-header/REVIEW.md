# Review: git commit modal, infinite lists, duplicate file header

**Repository:** `/home/demerson/development/pdm/harness`, branch `master`
**Range reviewed:** `git diff d67ad4888..HEAD` = `9bb4bbe28` (commit modal), `dbb3b38f7` (infinite lists + outer row), `7c2b9d5fc` (report). Untracked `workdocs/ai/tasks/git-modal-graph-header/` (`REPORT.md`, `evidence/`, `refs/`) also read and scanned.
**Uncommitted tree:** only the pre-existing `plugins/memory/package.json`, `plugins/modlens/package.json`, `src/frontend/src/environments/environment.ts` — untouched by this delivery.
**Verdict:** **CHANGES REQUESTED** (2 Major findings, 1 of them the prompt's item 5).

## Gates re-run at head

| Gate | Command | Result |
|:--|:--|:--|
| Frontend tsc | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | `TypeScript: No errors found` (exit 0) |
| Git UI specs | `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'` | `Test Files 28 passed (28)` / `Tests 183 passed (183)` |
| Structure tests | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts` | `Test Files 2 passed (2)` / `Tests 124 passed (124)` |
| ESLint on changed source | `npx eslint` on the 11 changed `.ts` files under `plugins/git/src/ui/components` | `ESLint: No issues found` |
| harness-ui check | `node workdocs/ai/skills/harness-ui/scripts/check.mjs` | `generator is too old: it exports no loadConfig ...` → pre-existing environment issue (`bin/build-ui-skill.mjs` in the read-only sibling checkout); `api.json` parses and the two new entries (`statsEvent`, `commitsError`) are present and match the inputs/outputs |
| code-reviewer scripts | `pr_analyzer.py` / `code_quality_checker.py` / `review_report_generator.py` on `d67ad4888..HEAD` | Score **75/100**, "APPROVE WITH SUGGESTIONS"; 0 critical/high, 4 medium (null-forgiving `!` in specs — heuristic noise) |
| Commit messages | `git log --format='%h %s%n%b' d67ad4888..HEAD` | `DECAF-895 ...`, no AI attribution/co-author |

## Refusing findings

### Major 1 — Commit modal file list hides the folder of every nested file (item 5)
- **Where:** `plugins/git/src/ui/components/commit-dialog/theme.ts:48` (`fileFolder` carries `@max-[390px]:hidden`), interacting with `plugins/git/src/ui/components/changes/theme.ts:34` (`root` is an `@container`).
- **Why:** `@max-[390px]:hidden` is a **container query**, and the nearest container ancestor of the commit modal is the Changes panel root (`@container`, 319 px wide at the owner's 1400 px window), not the modal (512 px wide). So the folder is hidden even though the modal has room for it, and every nested file in the list shows only its basename (`history.json`, `tasks.json` repeated with no folder).
- **Proof (live, head, owner server `http://127.0.0.1:4210`, 1400×900, dsh workspace, Changes tab, Commit modal open, Include unstaged off):**
  ```
  path=workdocs/ai/specs/features/providers-grok-build/verification.md
  | verification.md[disp=block w=90]
  | workdocs/ai/specs/features/pro[disp=none w=0]
  | modalW=512 containerW=319
  ```
  Also visible in the delivery's own `evidence/commit-modal-checkbox-off.png` (lines 2–10 of the list: `history.json`/`tasks.json` with no folder).
- **Required:** the folder is distinguishable in the commit file list (owner complaint: "the user cannot tell which one they select").
- **Fix:** make the query resolve against the modal, not the panel. Add `@container` to the commit dialog's own content (`t.body` or `t.files` in `plugins/git/src/ui/components/commit-dialog/theme.ts`), so `@max-[390px]:hidden` matches the ~470 px body at the `default` preset and only hides at a genuinely narrow modal; or drop `@max-[390px]:hidden` from `fileFolder`. Pre-existing class, but the task is this modal and the review page calls it major.

### Major 2 — First-page graph error offers no Retry (branch dialog is a dead end)
- **Where:** `plugins/git/src/ui/components/graph/graph.component.html:33-38` — when `entries()` is empty and `error()` is set, only the error text is drawn; the Retry row exists only in the `@else` branch with entries (`graph.component.html:94-108`).
- **Why:** the requirement is "on error stop and offer retry (no loop)". The branch dialog passes no `toolbar` (`plugins/git/src/ui/components/branch/branch.component.html:194-202`), so after a failed first load the modal shows only "The operation failed. Please try again." with no Retry and no refresh; the only recovery is close + reopen.
- **Proof (live probe, head, owner server, footer branch selector → Git Graph, `window.fetch` patched to reject `/git/graph`):**
  ```
  dialog=true retry=false moreErr=false text=The operation failed. Please try again.
  ```
  The spec only covers the error-with-entries path (`plugins/git/src/ui/components/graph/graph.component.spec.ts`, "shows a loading row while loading more, and a retry row instead of looping on error").
- **Fix:** draw the same Retry row (or at least the `git-graph-retry` button) in the empty-entries error branch too, wired to `retry()`; in the branch dialog `retry()` → `loadMoreGraph()` → `loadGraph(GRAPH_INITIAL)` when `graphEntries().length === 0` (`Math.min(0 + GRAPH_STEP, GRAPH_MAX)` currently asks 100 instead of the initial 200 — acceptable, or use `Math.max(GRAPH_INITIAL, entries + STEP)`), and add a spec for empty-entries error + Retry.

## Notes (not refusing)

- **Item 4 — header overlap (`origin/main → task/providers-s5` painted over by "Unstaged"): pre-existing (predates `d67ad4888`).** `plugins/git/src/ui/components/header/` is not touched by the range (`git diff d67ad4888..HEAD -- plugins/git/src/ui/components/header` is empty; last change `c672ec632`, confirmed ancestor of base). Live measurement at 1400×900, Changes panel 319 px:
  ```
  git-branch-select=1147..1243(w96) | git-branch-base=1153..1222(w69) | git-branch-name=1238..1341(w103)
  | git-filter-select=1245..1331(w86) | git-filter-label=1251..1310(w59) | git-commit-button=1335..1362(w27)
  inner=1147..1362 (hostW=96)
  ```
  Cause: the branch `<ngx-decaf-button>` host (`header.component.html:32-35`, `class="... min-w-0 max-w-[16rem] shrink"`) shrinks to 96 px, but its inner `<button>` (`header/theme.ts:32-33`, `theme.branch`) uses `max-w-[16rem]` and sizes to content (215 px), overflowing the host and painting under the `shrink-0` filter button (`theme.filter`). **Fix:** constrain the inner button to the host — replace `max-w-[16rem]` in `theme.branch` with `max-w-full` (or add `overflow-hidden` on the host as a belt-and-braces), so `theme.base`/`theme.branchName` truncate inside the host and the filter select no longer overlaps. The same inner `max-w-[14rem]` pattern exists in `commit-dialog`'s branch button (`commit-dialog/theme.ts:33-34`) and should get `max-w-full` too (it fits at the `default` preset today). Visible in `evidence/expanded-untracked-file.png`.
- **Item 1 — infinite lists checked:** one request at a time (graph `requested`/`loading`/`loadingMore` guards, file-list `loadRequested`/`loadingMore`/`commitsError`); short-first-page fill (`graph.component.ts:287-295`, `file-list.component.ts:256-264`, real-layout only, once per length); error + Retry with no loop (`graph.component.spec.ts`, `file-list.component.spec.ts`); ancestor scroll listeners live in `listened: Set<EventTarget>` and are removed in `destroyRef.onDestroy` (`graph.component.ts:265-268`); 10 pages cap (`GRAPH_MAX`/`graphFull`, backend `parseCount(count, 100, 1000)` at `GitRepositoryService.ts:936`); branch uses a `seq` guard for stale responses (`branch.component.ts:414-444`). No loop found.
- **Item 1 — stale-response race in Changes graph (pre-existing, newly reachable):** `plugins/git/src/ui/components/changes/changes.component.ts:1601-1604` — the success path guards `count !== this.graphCount() || branch !== this.graphBranch()`, but `catch`/`finally` guard only `generation`. A superseded filter/refresh request can set `graphError` after a newer success, or clear `graphLoading` while the newer request is in flight (which lets `moreGraph()` fire a concurrent request). Data is still guarded by the count/branch check so no wrong rows are shown, and it does not loop. **Fix:** apply the same count/branch guard to `catch`/`finally` (or a `seq` counter as in `branch.component.ts`).
- **Item 2 — hidden inner diff header checked:** embedded diff hides its header (`diff.component.html:93`, `@if (!operation() && !embedded())`) and `embeddedViews()` forces `open: true` (`diff.component.ts:442-...`); the row toggle still reaches the file; standalone preview, diff tab and `[bare]`/operation paths (`changes.component.html:206`, `operation()` truthy) keep/omit headers correctly. Outer row now shows `Added`/`Deleted`/`Renamed` (or `Binary`), counts, and `← old path` (`file-row.component.html`, `file-row.component.ts:51-59`); untracked counts come from `statsEvent` (`diff.component.ts:200, 616-627`) through `changes.fileView`/`recordDiffCounts` (`changes.component.ts:835-850`), cleared in `reset()` and `clearCheckout()` (`changes.component.ts:1779, 1832`). Renamed/deleted covered by spec; i18n keys exist in en/pt.
- **Item 3 — commit modal checked:** `headless` removed, framed modal header/close/body/footer (`commit-dialog.component.html:2-11, 119-156`); kit buttons, primary Commit last; `min-w-[22rem]` removed (`theme.ts:31`); footer `flex-wrap`; measured at 1400×900: dialog 512×340, footer `scrollW 470 cw 470` (no overflow). Busy/disabled states covered by `[GP-C33]`. **Minor:** the relocated `(keydown)="handleKey($event)"` (`commit-dialog.component.html:10`, `commit-dialog.component.ts:277-282`) has no spec asserting Ctrl+Enter commits and that two presses (or a press while busy) run one commit; `run()`'s synchronous `busy` set guards it by reading, but the changed wiring is untested. Add a spec dispatching Ctrl+Enter from the modal body and from a footer button.
- **Minor:** `file-list.component.ts:114, 256-264` — `lastCommitFill` is not reset when the commits list is replaced by a different list with the same length (e.g. workspace switch where both have 20 commits): the auto-fill check is skipped once for that length; scrolling still works.
- **Minor (pre-existing, visible in `evidence/graph-branch-dialog.png`):** in the branch dialog (`size="large"`, `branch.component.html:189`) the Author column is clipped at the modal edge ("der") and the Commit column is off-screen; the graph's `@max-[560px]:hidden` column classes (`graph/theme.ts:50, 61-62`) have no container ancestor on this dialog path. Use `size="xlarge"` for the branch graph dialog or declare the graph root as `@container`.
- **Documented symbols:** the changed public symbols (`statsEvent`, `commitsError`, `from`, `tag`, `loadMoreGraph`, `GRAPH_STEP/GRAPH_MAX`, `fileView`, `recordDiffCounts`, graph/file-list methods and theme slots) carry updated JSDoc and the seven READMEs were updated. No documentation fix was needed in this review (no commit made).
- **Sensitive data scan:** no credentials, tokens, keys, connection strings or PII in the diff, `REPORT.md`, `evidence/` or `refs/` (grep for key/token/password/Bearer/PEM patterns: no hits). Screenshots contain only the owner's local paths/workspace names.
- **Token report:** not available (this harness exposes no token counts for the run).

## Code index

`Code index: DcfHarnessGitGraphComponent.handleScroll/requestMore/checkFill/retry DcfHarnessGitFileListComponent.requestLoadMore DcfHarnessGitDiffComponent.statsEvent DcfHarnessGitCommitDialogComponent.handleKey -> callers: retry wired at graph.component.html:104; handleKey at commit-dialog.component.html:11; graph used by branch.component.html:194 and changes.component.html:262; file-list and diff wired in changes.component.html:111, 128, 192, 219; CodeGraph index predates the engine (v1.6.2 vs v1.6.7) and sources were re-read from disk.`

## Verdict

CHANGES REQUESTED

STATUS: DONE
