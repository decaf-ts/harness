# Review round 2: git commit modal, infinite lists, file header, header overlap

**Repository:** `/home/demerson/development/pdm/harness`, branch `master`
**Range reviewed:** fixes `469a3fb51`, `5fdd06610`, `273b52752` (`git diff 7c2b9d5fc..HEAD`); whole delivery `d67ad4888..HEAD`. `REPORT.md` fix rounds 1–3 and `evidence/` read and scanned. Uncommitted tree: pre-existing `plugins/memory/package.json`, `plugins/modlens/package.json`, `src/frontend/src/environments/environment.ts` plus untracked `workdocs/ai/tasks/git-modal-graph-header/REVIEW.md` — none touched by this delivery.
**Live surface:** owner server `http://127.0.0.1:4210` (not stopped/restarted), 1400×900, dark theme, workspace `dsh`, dedicated playwright session `review2` (closed at the end). Never pressed Commit, Commit and push, Push or Generate; no stage/discard/delete.
**Verdict:** **APPROVED** (0 refusing findings).

## Gates re-run at head

| Gate | Command | Result |
|:--|:--|:--|
| Frontend tsc | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | `TypeScript: No errors found` (exit 0) |
| Git UI specs | `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'` | `Test Files 28 passed (28)` / `Tests 187 passed (187)` |
| Structure tests | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts` | `Test Files 2 passed (2)` / `Tests 124 passed (124)` |
| ESLint changed files | `npx eslint` on the 13 changed `.ts`/spec files | `ESLint: No issues found` (exit 0) |
| code-reviewer scripts | `pr_analyzer.py` / `code_quality_checker.py` / `review_report_generator.py` on `7c2b9d5fc..HEAD` | Score **85/100**, `approve_with_suggestions`; 0 critical/high, 3 medium (null-forgiving `!` in specs — heuristic noise) |
| Commit messages | `git log --format='%h %s%n%b' 7c2b9d5fc..HEAD` | `DECAF-895 ...`, no AI attribution/co-author |

## Round 1 findings verified fixed (live, head, owner server)

### Major 1 — commit modal file list hid folders: FIXED
Opened Changes > Commit (header button `git-commit-button`), toggled Include unstaged off (component-local state only):
```
dialog=512  git-commit-body=470  bodyClass @container=true
first rows: history.json | .agent-tmp/automation-tasks-1bvr5E | U
spans: history.json d=block w=68 | .agent-tmp/automation-tasks-1bvr5E d=block w=221 | U d=flex w=8
```
Folder is rendered (block, 221 px) next to the basename; `@container` on `git-commit-body` resolves `@max-[390px]:hidden` against the 470 px modal body instead of the 319 px panel. The modal body fits, footer intact.

### Major 2 — first-page graph error had no Retry: FIXED
Patched `window.fetch` to reject `/git/graph`, branch footer selector > Git Graph:
```
dialog text: "... The operation failed. Please try again. | Retry"
retry=true  entries=0
```
Clicked `git-graph-retry` while still failing: exactly one request, `count=200` (initial page, not 100), no loop. Restored fetch and clicked Retry: `rows=200`, subtitle `200 commits across 2 lanes`. Branch dialog still scrolls to more pages after the fix: one scroll request `count=300`, `rows 200 -> 300`, `maxInflight=1`.

### Header overlap at 319 px and wide: FIXED
Narrow panel (319 px):
```
header 1081..1400 | git-branch-select 1147..1243 (w96) | git-filter-select 1245..1331 (w86) | git-commit-button 1335..1362
base disp=none, arrow disp=none, name "task/providers-s5" 1153..1222 (ellipsis)
host right 1243 < filter left 1245 → overlap=false
title = aria-label = "origin/main → task/providers-s5"
```
Wide panel (right panel dragged to 699 px, then restored to 319 px):
```
git-branch-select 767..982 (w215) | git-filter-select 984..1050 → overlap=false
origin/main 773..842 (visible), → 846..854, task/providers-s5 858..961, chevron 965..976
```
Inner button `max-w-full`, host `overflow-hidden [&>div]:min-w-0`; base hidden only below 480 px and preserved in `title`/`aria-label`.

### Branch graph dialog columns: FIXED
```
modal-dialog 896 px (252..1148) | graph root @container w=854 | table 854 (273..1127), scrollWidth 854
cells: 5 columns all table-cell: graph 273..353, description 353..811, date 811..923, author 923..1041, commit 1041..1127
```
No clipped column, no horizontal overflow.

## Other checks named by the prompt

- **Changes graph stale guard:** `changes.component.ts:1589-1617` adds `graphSeq` and a `current()` guard (`generation`, `seq`, `count`, `branch`) used in success, catch and finally; a superseded request neither writes `graphError` nor clears `graphLoading`. Callers `openGraph`, `filterGraph`, `refreshGraph`, `moreGraph`, `loadGraph` after refresh read. Live: Changes > Git Graph scroll → `count=200`, `count=300`, rows 100 → 300, `maxInflight=1`, no Load more button.
- **Ctrl+Enter spec:** `commit-dialog.component.spec.ts` "commits with Ctrl+Enter from the body and a footer button, once while busy" — passes in the 187 run (not pressed live: would commit).
- **Commits fill:** `file-list.component.ts:256-265` keys the fill guard `${length}:${first hashFull}:${last hashFull}`; spec "re-checks the commits fill when the list is replaced with another of the same length" passes.
- **File row identity at narrow width:** `git-file-row` and `git-file-name` both carry `title="workdocs/ai/specs/features/providers-grok-build/verification.md"` on the live 319 px panel.

## Notes (not refusing)

- **Minor (doc formatting):** `plugins/git/src/ui/components/commit-dialog/README.md:38-41` — the three continuation lines after "…hint on it." are not indented under the bullet, so they render as a separate paragraph. Text is accurate; indentation only.
- **Note (product choice, documented):** below 480 px the base branch and arrow are hidden from the header and kept in `title`/`aria-label` (`header/theme.ts:33-35`, `header.component.ts:74-79`). Verified live; the owner may decide whether to keep this or truncate both. Not a defect.
- **Note:** the `for-angular` `build-ui-skill.mjs` generator-outdated failure of `harness-ui/scripts/check.mjs` is pre-existing environment (unchanged from round 1).

## Documented symbols

No public signature changed in this round; JSDoc/READMEs updated: `DcfHarnessGitHeaderComponent.branchTitle` (new computed, documented), `DcfHarnessGitBranchComponent.loadMoreGraph` (first-page retry asks `GRAPH_INITIAL`), `DcfHarnessGitGraphComponent.retry`, `DcfHarnessGitFileListComponent.checkCommitsFill`/`lastCommitFill`, and the READMEs of branch, commit-dialog, file-list, file-row, graph and header. No documentation fix was needed (no commit made).

## Code index

`Code index: DcfHarnessGitHeaderComponent.branchTitle DcfHarnessGitChangesComponent.loadGraph DcfHarnessGitGraphComponent.retry DcfHarnessGitFileListComponent.checkCommitsFill DcfHarnessGitBranchComponent.loadMoreGraph -> branchTitle bound at header.component.html:41; retry event at graph.component.html:44 (and 117); loadMoreGraph bound at branch.component.html:202; loadGraph has 5 callers in changes.component.ts (openGraph, filterGraph, refreshGraph, moreGraph, refresh after load); checkCommitsFill called in afterEveryRender (file-list.component.ts:130); CodeGraph index predates the engine (v1.6.2 vs v1.6.7) and the two large components changed on disk, so their current sources were read from disk.`

## Sensitive data scan

No credentials, tokens, keys, connection strings or PII in the fix diff, `REPORT.md`, `evidence/` or `refs/` (grep for key/secret/password/token/Bearer/PEM/connection-string patterns: only variable names `tokens` in a spec and "token counts" in prose). Screenshots contain only the owner's local paths/workspace names.

## Token report

- Reviewer: not available (this harness exposes no token counts for the run).

## Verdict

APPROVED

STATUS: DONE
