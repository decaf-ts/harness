# Review round 2: Git side panel follow-ups

- Base reviewed: `8441459af`; head: `7ab1d68b5` (commits `89cb47ac2`, `7ab1d68b5`), working tree clean apart from the untracked reviews (`REVIEW.md`, this file).
- Task page: `prompts/git-panel-followups-reviewer2-m2k6.md` (page_id `01a2c91f-7fda-73b2-8590-deb3edcde8a0`, read in full, not truncated); report: `workdocs/ai/tasks/git-panel-followups/REPORT.md` (`## Fix round 1`).
- Skills invoked: global `code-reviewer` (`SKILL.md`, `rules/universal.md`, `languages/typescript.md`). No code edit (no DOC FIXED needed); read-only on code.
- Code index: `codegraph_explore("DcfHarnessGitDiffStateStore createDiffState resetDiffState ensureState resolveState onCommentLine commentDraft keepFocus closeFileComment fileCommentDraft")` -> `DcfHarnessGitDiffStateStore.state()` is called only from `resolveState` (`diff.component.ts:626`); `resolveState`/`ensureState` from `ngOnInit` (`:615`) and `load` (`:843`); `onCommentLine` from `diff.component.html:126`, `commentDraft` from `diff.component.html:208`, `closeFileComment` from `changes.component.html:191` (8 callers in `changes.component.ts`), `fileCommentDraft` from `changes.component.html:187`, `keepFocus` from `afterEveryRender` (`:634`); no caller outside `plugins/git`. (Index predates engine extraction 30; each file was opened and read locally.)

## Blocker from round 1: fixed

Verified with my own run: temporary probe `plugins/git/src/ui/components/changes/zz-review2-probe.spec.ts` (removed after the run, `git status` clean), 30-file status, open line comment on `src/file0.ts` line 1, type `"keep this line draft"`, scroll `git-diff-scroll` to `scrollTop = 5000` (row unmounted), back to `0`:

```
PROBE blocker: typed line comment draft survives row leaving the window — passed
  textarea value "keep this line draft"; src/file0.ts diff reads before/after: equal
```

The implementer's `[GP-V5]` also passes at head (29 files, 191 tests). The store, the file comment draft, the range and the focus move work for the stated scenario.

Polling refresh is still alive when the reload key changes (`PROBE poll`):

```
PROBE-POLL reads before/after: 2 3
PROBE-POLL shows new content: true old content: false
```

## Refusing findings (2, same root cause)

### [Blocker] Stale patch and comment draft restored after a branch checkout and after a file leaves the list and returns

- Where: `plugins/git/src/ui/helpers/diff-state.ts:73-85` (`states` keyed by `path`, `state()` only resets when `key` differs), `plugins/git/src/ui/components/diff/diff.component.ts:623-629, 840-855` (`keep` restores `state.patch()` whenever the reload key matches), `plugins/git/src/ui/components/changes/changes.component.ts:836-851` (`embeddedFor` key has no branch/HEAD identity), `:977-987` (`chooseBranch` clears nothing) and `:672-696` (`syncFiles` never drops a state when a file leaves `files()`).
- Defect: the fix round made the reload key the sole freshness identity of an embedded diff, and the store now keeps the loaded patch across unmount and across the file leaving the list. That key (`filter|path|from|signature|base|staged|commit|repo|worktree|options|reloadVersion|redact`) has no identity of the checked-out branch/HEAD and no marker for a file leaving and re-entering the filter. Two user flows therefore show a wrong diff with no re-read, where before this round a remount/return re-read the diff from the server:
  1. **Branch checkout in the All branch changes filter.** Two branches based on the same base (`base.hash` is the base branch tip, `GitRepositoryService.ts:422-430`, identical for both), same path changed with the same `letter`/`from`/`additions`/`deletions` (e.g. a one-line version bump on both branches) -> same `signature`, same key. Switching branch via the header selector keeps the previous branch's patch and the comment draft typed on it, and it survives collapse/expand and scroll-out/back.
  2. **File leaves the filter and returns with the same signature.** A modified file discarded (or gone clean) disappears from `files()`; a new edit of the same size brings it back with the same `xy` and counts -> same key -> the old patch is restored without a read.
- Proof at head (my probe spec, temporary, removed after the run; assertions of expected behaviour fail):

```
PROBE-BRANCH after switch: shows branchAold: true shows branchBold: false
PROBE-BRANCH src/a.ts diff reads before/after switch: 1 1
PROBE-BRANCH comment draft after switch: "draft from branch A"
AssertionError: expected 'a.tssrc+1−1src/a.ts+1−1+1−branchAoldc…' to contain 'branchBold'
(a second run before the assertion was added showed the same stale content after collapse + expand, reads still 1)

PROBE-RETURN shows firstOld: true shows secondOld: false
PROBE-RETURN reads before/after return: 2 2
AssertionError: expected 'file0.tssrc+1src/file0.ts+1−1+1−first…' to contain 'secondOld'
```

  - At `8441459af` `load()` (`git show 8441459af:plugins/git/src/ui/components/diff/diff.component.ts`) always reset and re-read on every mount, so the returning file and the remounted row showed fresh content; the store in this round is what keeps the stale patch. (The in-window branch switch was already stale before this round from the same key; the fix round extends it to unmounted rows and to a file returning to the list.)
- Required by the dispatch: no stale patch or comment draft for another checkout, filter or file. A comment draft written on branch A can be sent under branch B, and a discarded change is shown as the current diff of the re-edited file.
- Suggested fix: include the branch/HEAD identity in the embedded reload key (e.g. `status()?.branch` plus HEAD hash when available) and drop the path's state when it leaves `files()` (or bump a per-path epoch on `syncFiles` membership change / on `chooseBranch` and branch change in `pollStatus`, and on `pickCommit`/`pickUncommitted` close the file comment like `chooseFilter` does); a regression test for both flows beside `[GP-V5]`.

## Notes (not refusing)

- `DcfHarnessGitDiffStateStore.states` has no per-path eviction while the panel lives: every expanded file scrolled through keeps its parsed patch, folds and fold rows until a filter change, reload, workspace reset or worktree/repo change (`clear()`), plus `embeddedCache`. Bounded to one panel session, but on a large repo it grows with the number of files the person expands; an LRU cap or dropping the patch when a file collapses would bound it.
- `pickCommit` (`changes.component.ts:1281-1296`) and `pickUncommitted` (`:1274-1279`) switch the filter without `closeFileComment()`, unlike `chooseFilter`; a file comment draft for a path that also exists in the commit view follows it there. Pre-existing from round 1.
- `keepFocus` tests `active.closest('[data-testid="git-diff-file"]')`; the embedded diff also renders a nested `data-testid="git-diff-file"` (`diff.component.html:92`), so focus inside the preview/tab diff counts as "in a row". Harmless today (focus only moves when the active element becomes body/disconnected), worth a distinct row attribute later.
- Polling compares the status JSON and the reload key uses `signature` (`xy:additions:deletions`): editing an untracked file or changing content without changing the counts does not refresh any diff (pre-existing signature semantics, shared with the viewed marks); the Reload menu covers it.
- Visual/on-screen checks (focus ring, narrow panel, light/dark) were not run: no browser validation per the dispatch.
- Quality Gate scripts (supporting evidence only): PR analyzer 0 critical / 0 high (one medium false positive: `!` in the spec file), code quality `plugins/git/src/ui` A, `artifact-diff` A; combined report 95/100 APPROVE. The manual findings above stand regardless of the score.
- `tests/unit/structure/ui-skill.test.ts` fails with `generator-outdated` ("it exports no loadConfig") with the local `for-angular` checkout: allowed by the dispatch; `harness-ui/scripts/check.mjs` is not the failing part.

## Gates run at head

| Command | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx vitest run tests/unit/structure tests/integration/server/git- tests/unit/plugins/git` | 64/65 files, 743/744 tests passed; only `tests/unit/structure/ui-skill.test.ts` (`generator-outdated`, allowed) |
| `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts'` | 29 files / 191 tests passed, `[GP-V5]` included |
| temporary probe spec `zz-review2-probe.spec.ts` (removed) | blocker probe + poll probe passed; branch-switch and leave-and-return probes failed as above |

## Documentation

No stale doc comment or README left by this round; the READMEs, `plugins/git/AGENTS.md` and `api.json` match the behaviour implemented. No DOC FIXED.

## Sensitive data

Scanned `git diff 8441459af..HEAD`, `REPORT.md`, `REVIEW.md` and this file: no credential, token, key, connection string, infrastructure detail, PII or client data. None found.

## Tokens

- reviewer: not available (harness exposes no token counts; never estimated)

CHANGES REQUESTED

STATUS: DONE
