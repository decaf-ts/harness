# Review, round 2: Git side panel redesign

- Spec: `workdocs/ai/specs/features/git-panel-redesign` (`plan.md`, `checks.md`, `.specs/STATE.md`)
- Base of the redesign: `b76c9429a`
- Incremental diff under review: `c1a48210d..c1377af10` (49 files; fix round `2d1dc1565` plus the report commit `c1377af10`)
- Head under review: `c1377af10`, tree clean (only untracked round-1 `evidence/REVIEW.md`)
- Date: 2026-12-30
- Mode: no browser validation and no dev server (owner's order); visual claims judged through specs and code; the owner walks the screens.

## Spec integrity

`plan.md`, `checks.md` and `.specs/STATE.md` are unchanged since `c1a48210d` (`git diff --stat c1a48210d..HEAD -- plan.md checks.md .specs/STATE.md` empty). The owner amendments already accepted in round 1 (Q1-Q6, commit message, C32) stand. Accepted.

## Head and tree check

`git status --short` at head: only `?? workdocs/ai/specs/features/git-panel-redesign/evidence/REVIEW.md` (round 1 evidence, untracked). `src/frontend/node_modules -> ../../node_modules` and the build artifacts (`dist/`, `lib/`, `plugins/*/dist`) are present from the implementer's build.

Code index: `codegraph explore "DcfHarnessGitChangesComponent DcfHarnessGitDiffComponent GitController GitRepositoryService GitSettingsService DcfHarnessComposerInsertService"` -> 205 symbols across 5 files; the index belongs to the main checkout and its stale pre-redesign copy of `changes.component.ts`, so its blast radius was re-checked against the worktree source: `clearCheckout` (4 callers: `chooseWorktree`, `chooseRepo`, `reset`), `openMore`/`openBranch`/`openFilter` anchors (`currentTarget` of the kit button's emitted native event is the inner button), `DcfHarnessGitFileListComponent.commitsToggle`/`allChangesDisabled` bound only by `changes.component.html`, `rowKeydown` used only by the graph row, and the `ngx-decaf-button` API from `angular-lib/fesm2022/decaf-ts-for-angular.mjs` (`ariaLabel`/`ariaExpanded`/`ariaPressed`/`ariaHasPopup` land on the inner button; `disabled` blocks `clickEvent`).

## Proofs run at head (log: `evidence/review-head-proofs.log`)

| Proof | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npm run lint` | exit 0 (0 errors, 41 pre-existing warnings) |
| `npx vitest run tests/unit/structure` | 43 files passed, 2 pre-existing failures only (`chat-split.test.ts`, `terminal-plugin-structure.test.ts`); 605 passed, 3 failed |
| `npx vitest run tests/unit/structure/ui-skill.test.ts tests/unit/structure/modal-footer.test.ts` | 2 files, 7 tests passed (`ui-skill` prints that the generator is absent in this env and skips the generated-file comparison; see generator check below) |
| `Run server` (checks.md) | 7 files, 30 tests passed; `[GP-C1]`..`[GP-C8]` all present |
| `Run ui` (checks.md) | 28 files, 194 tests passed; `[GP-C9]`..`[GP-C46]` and `[GP-F1]`..`[GP-F7]` all present |
| C47 structure set | 5 files, 152 tests passed; 4 docs changed vs `b76c9429a` |
| C48 regression (chat, gen-ui, diff) | 108 files, 1685 tests passed |
| Generator check | ran `renderSkill` of `DECAF-26-ui-skill-generator` (decaf/for-angular checkout) with this worktree's `config.json`: `MATCH: api.json, INDEX.md and 10 guides identical to generator output` |

## F1 to F7 verified at head

- **F1 (kit controls + generated API).** All new/changed templates use `ngx-decaf-button`, `ngx-decaf-input` or `ngx-decaf-text-area` (`header`, `file-list`, `file-row`, `find-bar`, `comment-box`, `commit-dialog`, `graph`, `diff` folds, `artifact-diff` line action); remaining native `<button>`s in `plugins/git/src/ui` were already pending rows (`session`, `branch-line`, `branch`, `commit-rows`, `diff` file/fold/expand, `changes` session back). Events are wired through `(clickEvent)`; disabled states through the kit `disabled` model (blocks `clickEvent`); `ariaLabel`/`ariaExpanded`/`ariaPressed`/`ariaHasPopup` reach the inner button; focus return in `artifact-diff.closeFooter` and `changes.scrollToPath` targets the inner button (specs updated and passing); `ui-skill.test.ts` passes (5/5, pending total 104 = ceiling 104, no row added, one row lowered 4 -> 1). Claim verified by `ui-skill` run and the template diff.
- **F2 (graph footer).** `branch.component.html:202-214` restores `dcfModalFooter` with the centred Load more button outside `git-graph-body`; `modal-footer.test.ts` passes; `[GP-F2]` passes.
- **F3 (390 px drawer).** `changes.component.ts:157` `drawerOpen = signal(false)`, `listVisible()` at `:806-808` returns `drawerOpen` below 480 px; toggle opens, `pickFileFromList` and Escape close. `[GP-F3]` passes.
- **F4 (collapsible Commits).** `changes.component.ts:191` `commitsOpen`, bound to `file-list` inputs/outputs at `changes.component.html:118-122`. `[GP-F4]` passes.
- **F5 (message cleared on checkout change).** `clearCheckout()` at `changes.component.ts:1600-1616` sets `commitMessage.set("")`; `chooseWorktree`/`chooseRepo` call it. `[GP-F5]` passes.
- **F6 (deleted-file find).** `sectionsOf()` at `changes.component.ts:1017-1027` falls back to `--- a/<path>` when `+++ b/` is absent. `[GP-F6]` passes (1 of 1).
- **F7 (graph keyboard).** `graph.component.html:49-58` row has `tabindex="0"`, `aria-label` subject, `(keydown)="rowKeydown(...)"` (Enter/Space details, Shift+F10/ContextMenu menu); theme `row` has a focus-visible outline. `[GP-F7]` passes.

Notes the implementer fixed, verified: detached label is `HEAD` in `en.json`/`pt.json` and header + commit dialog (`header.component.ts:62-65`, `commit-dialog.component.ts:85-88`; header test passes); `All changes` disabled with the no-base title (`[GP-NOTE-allChanges]` passes); binary commit row shows the label (`git-panel.ts:170-175`, `diff-rows.ts:330-338`, `[GP-NOTE-binary]` passes); dead code `showToolbar`, `iconOf`, `asOpTarget`, `noBase` in `changes` and `expandFolder` in `file-list` removed (grep clean).

## api.json regeneration and the ceiling (item 4)

- `api.json`, `INDEX.md` and the 10 shared-guide tables are byte-identical to the output of `renderSkill` from `bin/build-ui-skill.mjs` of the `DECAF-26-ui-skill-generator` branch of the `for-angular` checkout, run over this worktree's `config.json` and `plugins/*/src/ui/public-api.ts`. That is the branch `bin/ui-skill.mjs` names in its own error ("branch DECAF-26-ui-skill-generator or a newer lib:sync"); the current checkout (`DECAF-26_newForAngular`) and the installed package lack the configurable generator (`loadConfig`), which is why the test's generated-file comparison is skipped in this env. Judgement: **accepted**; the commit is reproducible from that generator, not hand-edited.
- The regeneration also refreshed `plugins/core/src/ui/components/settings/rows/README.md` (`moreError` default `null`, `total` type `number`), which matches the current source (`rows.component.ts:105,107`) and is a rendering improvement of the newer generator, not a behaviour change.
- Ceiling `native-element` 107 -> 104: the resolved pending count is 104 (one row lowered 4 -> 1, no row added, no ceiling raised); `ui-skill.test.ts` enforces `total === ceiling` and passes. Judgement: **accepted**, required by the test's own rule.

## Sensitive data

Scanned `git diff c1a48210d..HEAD`, `REPORT.md`, `evidence/REVIEW.md`, the proof logs and the generator check: no credential, token, key, connection string, PII or client data. The LAN IPv4 the server bootstrap prints in the C6 test was masked as `<redacted: ipv4>` in `after-proofs.log` and again in the logs this review produced; the logs are gitignored (`**/*.log`) and untracked.

## Notes (non-refusing)

- **Layout of the converted kit buttons (owner should check on the screen walk).** `ngx-decaf-button` renders `<ngx-decaf-button style="display:inline-flex"><div><button class="...caller classes...">`; the caller's layout classes now sit on the inner button while the host (the flex item the parent lays out) carries none. Repo convention puts layout on the host (`plugins/providers/src/ui/components/onboarding/onboarding.component.html:84` `class="block min-w-0 flex-1"`, `plugins/agents/src/ui/components/versions/versions.component.html:27` `class="block! w-full"`). In this change the host has no class, so:
  - `file-list.component.html:44-56` (`rowButton` `flex-1`) and `63-72` (`folderButton` `flex-1`): row buttons no longer grow; long names do not truncate (`min-w-0 truncate` inside an unconstrained box).
  - `file-list.component.html:92-131` (`commitRow` `w-full`, `commitSubject` `truncate`): commit rows keep the host width but the hover/active background and the button box shrink to content; long subjects are not truncated.
  - `file-row.component.html:24-52` (`nameButton` `flex-1`): name no longer pushes the viewed/open/menu controls to the right edge and no longer truncates.
  - `diff.component.html:148-156` (`fold` text `flex-1`): fold text no longer stretches between the up and down arrows.
  - `commit-dialog.component.html:118-156` (`action` `w-full`, `justify-between`): the three action rows and their right-aligned hints no longer span the dialog width.
  A temporary probe (`plugins/git/src/ui/probe-layout.spec.ts`, removed) printed computed `display: inline-flex` for these hosts; the Angular spec runner here has no layout engine (all widths 0), so the pixel effect cannot be run-proved in this env and this stays a note. Fix: put the layout classes on the host (as the analogues above do), e.g. `class="block! w-full"` for `commitRow`/`action`, `class="block min-w-0 flex-1"` for `rowButton`/`nameButton`/`fold`.
- `find-bar.component.html:4-14` (`ngx-decaf-input`, `[label]="''"`) and `comment-box.component.html:6-17` (`ngx-decaf-text-area`, `[label]="''"`) no longer carry an `aria-label`: the library field template binds no `aria-label` and `[attr.aria-label]` on the host dies there (its README says so). The accessible name now comes only from the placeholder (same text as before). Acceptable, but weaker than the previous explicit name.
- `branch.component.html:202` projects the `dcfModalFooter` div unconditionally: when `graphHasMore()` is false the modal still sees a footer node (`modal hasFooter`) and draws an empty footer bar with its padding. Wrapping the div in `@if (graphHasMore())` avoids it. Visual; check on the screen walk.
- `REPORT.md` `## Tokens` still carries only planner/implementer `not available`; the fix round added no line of its own (the value is still `not available`, not estimated).
- Notes from round 1 that were not in the fix round and remain open: `GET /config` and `POST /view-options` do not answer `404` outside a repository (`GitController` vs `repositoryRoot()` returning null); `POST /suggest` with `includeUnstaged` names untracked files without their patch; `Copy` is hidden in the Last turn filter; three earlier notes (detached label, All changes disabled, binary commit label) and the dead code are fixed.

## Tests

The 18 new tests across 11 specs render the real components over the fake transport and exercise the fixed behaviour (F1-F7 and the three notes); `[GP-F1]` specs assert the kit tags as F1 required. No deletion-only test. Regression requirement is met by C47/C48, both green at head.

## Verdict

No refusing finding: every gate of the dispatch passes at `c1377af10` (structure except the two allowed pre-existing files, both tsc projects, lint, server and ui proofs with all 46 check tags, C47, C48), F1-F7 and the fixed notes are verified by run proofs, the generated API matches the generator branch byte-for-byte and the lowered ceiling is the resolved count. The notes above are for the owner's screen walk.

Reviewer tokens: not available.

APPROVED

STATUS: DONE
