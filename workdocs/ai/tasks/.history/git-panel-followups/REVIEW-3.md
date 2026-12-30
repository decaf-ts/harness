# Review round 3: Git panel follow-ups

- Base reviewed: `7ab1d68b5`; head: `7e4407ea3` (commits `25d197bb9`, `7e4407ea3`); working tree clean apart from the untracked review files.
- Task page: `prompts/git-panel-followups-reviewer3-w3n8.md` (page_id `01a2c938-c3c6-752f-b920-d7645b44d28b`, read in full, not truncated); report: `workdocs/ai/tasks/git-panel-followups/REPORT.md` (`## Fix round 2`).
- Skills invoked: global `code-reviewer` (`SKILL.md`, `rules/universal.md`, `languages/typescript.md`). No code edit; read-only on code.
- Code index: `codegraph_explore("DcfHarnessGitDiffStateStore drop clear DcfHarnessGitChangesComponent syncFiles noteCheckout checkoutIdentity dropFileState dropCheckout embeddedFor")` -> `syncFiles -> dropFileState -> drop`; `noteCheckout -> dropCheckout -> clear/closeFileComment`; `embeddedFor` bound in `changes.component.html:216`; no caller outside `plugins/git` (each file read locally at head).

## Verdict on the round-2 blocker flows

Both flows fixed at head and verified with my own run (temporary probe spec `zz-review3-probe.spec.ts`, deleted after the run; 3/3 passed):

```
✓ PROBE-BRANCH switch shows the new patch, re-reads, closes boxes and survives scroll
✓ PROBE-RETURN a file leaving the list drops its state and reads fresh on return
✓ PROBE-POLL drafts and loaded diff survive an ordinary poll, a no-change poll and scrolling
```

- Branch switch: `checkoutIdentity` (`changes.component.ts:948`) carries `status.branch` plus the current worktree branch/head into the embedded reload key (`:847`) and `noteCheckout` (`:953`) drops every state via `dropCheckout` (`:959`); the new patch is read, the old one gone, both comment boxes closed, and the state stays fresh after scroll-out/back.
- Leave and return: `syncFiles` (`:673`) drops the state, embedded cache entry, measured height and open file comment of any path no longer in `files()` via `dropFileState` (`:935`); the returning file reads its new diff and no draft returns.
- Round-1 fix intact: typed line and file drafts, fold reveal and loaded diff survive scrolling and survive both an ordinary status poll (status JSON changed elsewhere, same branch/list) and a poll that changes nothing, with no extra diff read. `[GP-V5]` still passes.
- `DcfHarnessGitDiffStateStore.drop`/`clear` (`diff-state.ts:91,97`) empty states in place, so mounted diffs keep their signal identities; `clear()` no longer discards entries while a diff may still hold one.

## Notes (not refusing)

- `checkoutIdentity` (`changes.component.ts:949`) reads the worktree marked `current` (workspace-root checkout), not the selected target when another worktree is chosen with `chooseWorktree`. A HEAD move in that selected linked worktree without a branch-name change (e.g. amend/reset in a terminal) would not alter the `head` part; branch switches are still caught via `status.branch` and list changes via `syncFiles`. Match the worktree entry to `this.worktree() ?? status.root` if detached-HEAD moves in a linked worktree matter.
- On first load with real worktrees, `noteCheckout` runs twice (status-only key `branch||`, then with worktrees `branch|branch|head`): the second call drops states/embedded targets created in between, so a row that mounted in the gap reads its diff once more. Benign (fresh data, generation guard); pre-seeding the identity from worktrees before setting status would avoid the extra read.
- Pre-existing from round 2 notes still open: unbounded per-path state map for the panel session, `signature` does not change when content changes without counts (`Reload` covers it), nested `git-diff-file` testid in `keepFocus`; `pickCommit`/`pickUncommitted` now close the file comment and clear states, closing the earlier note.
- Quality Gate scripts (supporting evidence only): PR analyzer 0 critical / 0 high (one medium false positive: `!` in the spec), code quality `plugins/git/src/ui` A, combined report 95/100 APPROVE.

## Gates run at head

| Command | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx vitest run tests/unit/structure` | 44/45 files, 607/608 tests; only `ui-skill.test.ts` (`generator-outdated`, allowed) |
| `npx vitest run tests/unit/plugins/git tests/integration/server/git-` | 20 files, 136 tests passed |
| `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts'` | 29 files, 193 tests passed (`[GP-V5]`, `[GP-V6]`, `[GP-V7]` included) |
| `npx eslint plugins/git/src/ui/helpers/diff-state.ts plugins/git/src/ui/components/changes/changes.component.ts plugins/git/src/ui/components/changes/changes-large.component.spec.ts` | clean |
| temporary probe `zz-review3-probe.spec.ts` (removed) | 3/3 passed |

## Documentation

README updates of `changes` and `diff` match the implemented dropping rules; new private helpers carry JSDoc; no stale doc comment found. No DOC FIXED.

## Sensitive data

Scanned `git diff 7ab1d68b5..HEAD`, `REPORT.md`, the review files and the temporary probe: no credential, token, key, connection string, infrastructure detail, PII or client data.

## Tokens

- reviewer: not available (harness exposes no token counts; never estimated)

APPROVED

STATUS: DONE
