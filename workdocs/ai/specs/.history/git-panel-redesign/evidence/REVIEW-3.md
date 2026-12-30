# Review, round 3: Git side panel redesign — layout-only increment

- Spec: `workdocs/ai/specs/features/git-panel-redesign`
- Diff under review: `c1377af10..HEAD` (head `48f039f47`; fix commit `c672ec632` plus `REPORT.md`)
- Context read: `REPORT.md` `## Fix round 2`, `evidence/REVIEW-2.md` notes 1 and 3, `checks.md`
- Date: 2026-12-30
- Mode: no browser validation, no dev server (dispatch)

## Diff and scope

23 files, 170 insertions, 8 deletions: host layout classes on every `ngx-decaf-button` that REVIEW-2 named, `theme.generate` loses `absolute` (moved to the host), the graph dialog `dcfModalFooter` div moves inside `@if (graphHasMore())`, branch README updated, host-class assertions added to 11 specs, `REPORT.md` report commit. No behaviour change outside the templates, one theme line and one spec line. `plan.md`, `checks.md` and `.specs/STATE.md` unchanged. Spec integrity: accepted.

Code index: `codegraph explore "DcfHarnessGitFileListComponent DcfHarnessGitFileRowComponent DcfHarnessGitCommitDialogComponent DcfHarnessGitBranchComponent DcfHarnessGitGraphComponent DcfHarnessGitDiffComponent DcfHarnessGitHeaderComponent DcfHarnessGitFindBarComponent DcfHarnessGitCommentBoxComponent"` -> 119 symbols; 7 names not in the index (the main-checkout index is stale), branch and diff resolved: `DcfHarnessGitDiffComponent` callers `changes.component.ts` and `public-api.ts`, `DcfHarnessGitBranchComponent` callers `public-api.ts`. Templates opened from this worktree; changed symbols are template class bindings and one theme slot (`generate`), only `commit-dialog` reads it (grep).

## Gate results at `48f039f47`

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npm run lint` | exit 0 (0 errors, 41 pre-existing warnings) |
| `npx vitest run tests/unit/structure` | 43 files passed, 605 tests passed, 3 failed; only `chat-split.test.ts` and `terminal-plugin-structure.test.ts` fail (the two allowed) |
| `Run ui` (checks.md) | 28 files, 195 tests passed, exit 0; `[GP-C9]`..`[GP-C46]`, `[GP-F1]`..`[GP-F7]` all present |

## Checks from the dispatch

- **Host layout for every control REVIEW-2 named.** file-list folder/file hosts `block min-w-0 flex-1`, commit rows `block! w-full shrink-0`; file-row name `block min-w-0 flex-1`, chevron `inline-flex size-5 shrink-0`, viewed/open/menu `inline-flex size-6 shrink-0`; diff fold text `block min-w-0 flex-1`, arrows `inline-flex size-5 shrink-0`; commit-dialog branch `inline-flex h-7 min-w-0 max-w-[14rem] shrink`, generate `absolute right-1 top-1 inline-flex size-7`, three action rows `block! w-full shrink-0`; header and find-bar fixed sizes and `shrink-0`; comment-box, graph refresh/copy and artifact-diff line action sized and `shrink-0`. `block!` is the repo convention for filled kit hosts (`plugins/agents/src/ui/components/versions/versions.component.html:29`). Verified in the templates and by the passing specs.
- **No class lost or duplicated harmfully.** The only removed class is `absolute` from `theme.generate` (`commit-dialog/theme.ts:46`), now on the host beside `right-1 top-1`; parent `messageWrap` stays `relative`. Duplicated tokens on host and inner theme (`branch`, `filter`, `commit`, `action`, `iconButton`, `foldArrow`, `chevron`) are identical values. `block!` is in the Tailwind build: `src/frontend/src/tailwind.css` `@source "../../../plugins/git/src/ui/**/*.{html,ts}"` covers the templates.
- **Graph footer.** `branch.component.html:202-214` wraps `dcfModalFooter` in `@if (graphHasMore())`; `modal-footer.test.ts` passes (`SELF_ARRANGED` still lists the branch file); `[GP-F2]` passes both ways (footer with the Load more button inside `modal-footer` and outside `git-graph-body`; no footer and no Load more when `hasMore` is false). The modal reads slots on `ngAfterContentChecked`/`afterEveryRender`, and the footer case is reached after the async graph load in the test.

## Sensitive data

Scanned `git diff c1377af10..HEAD` and the flow folder's `REPORT.md`, `evidence/REVIEW.md`, `evidence/REVIEW-2.md`: no credential, token, key, connection string, PII or client data. The only match is the local variable `tokens` in `header.component.spec.ts`, not a secret. No `workdocs/ai/project/secret-allowlist.md` in this worktree.

## Notes (non-refusing)

- `class="block min-w-0 flex-1"` on the file-list, file-row and diff-fold hosts likely does not change the host display: `ngx-decaf-button` declares `:host{display:inline-flex}` in an unlayered component style, which outranks layered Tailwind utilities; only `block!` in these same templates does. The growth the fix needs comes from `flex-1`/`min-w-0`, which apply either way (the host is blockified as a flex item), and host click delegation keeps the hit area; the only possible remainder is the diff fold button's background shrinking to its text width inside the host's inner `div`. No layout engine in this runner, so it cannot be run-proved: for the owner's screen walk.
- The new specs assert literal class tokens on the hosts (`block`, `inline-flex`, `size-*`, `shrink-0`, `block!`, `absolute`); with no layout engine they are the only runnable check of the host-class contract. Minor.
- `absolute` on the Generate host and `block!` on the filled hosts work as the analogues do; confirmed through the templates, not pixels.

## Verdict

Every dispatch gate passes at `48f039f47`; every control REVIEW-2 named carries host layout classes, the Generate positioning moved cleanly to the host with no duplicate `absolute`, and the graph footer condition is covered both ways by passing specs. No refusing finding.

Reviewer tokens: not available.

APPROVED

STATUS: DONE
