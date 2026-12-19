# B13 fix round 1 — implementer report

Task: `working/harness-ui-b13-b14-fix1.md` (page id `01a28c83-85a0-7db1-8426-a656ef94df37`,
`truncated: false`, 1,932 chars), read with `memory_read_page`; followed
`working/harness-ui-b15-fix1.md` -> `working/harness-ui-b10-fix1.md` -> `working/harness-ui-b8-fix1.md`
-> `working/harness-ui-b7-fix1.md` -> `working/harness-ui-b3-fix1.md` and
`working/harness-ui-parallel-rules.md` with the B13/B14 substitutions.

Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`, head at start `b1cb971`
(`DECAF-895 refactor(ui-harness): batch B16 decaf standards`). Reviewer report:
`evidence/B13-REVIEWER-REPORT.md` (CHANGES REQUESTED, blocking F1-F3). All three fixed.
B14 blockers are in `evidence/B14-FIX1-IMPLEMENTER-REPORT.md` and the second commit.

## B13-F1 — AA contrast `dark:...primary-400` pairs and dark-surface focus outlines

Replaced every failing `primary-400` occurrence in the B13 folders with the AA-safe
`primary-300` step (`#868686`):

- `chat-artifact-diff/theme.ts:47` `dark:bg-primary-400` -> `dark:bg-primary-300`
  (`dark:text-gray-950` kept).
- `chat-artifact-toolbar/theme.ts:25` `dark:border-primary-400` -> `dark:border-primary-300`.
- `chat-artifact-console/theme.ts:24,31` `focus-visible:outline-primary-400` ->
  `focus-visible:outline-primary-300` (both permanent dark console surfaces).
- `chat-code-block/theme.ts:55,56` (B14 folder, flagged by the B13 reviewer) replaced in the
  B14 commit with `focus-visible:outline-primary-300`.

`grep -rn 'primary-400'` over all 16 B13+B14 folders prints no matches (`NO_PRIMARY_400`).
`contrast_checker.py` proof (old failing pairs and replacement pairs, resolved palette values):

| Pair | Old `primary-400` `#5a5a5a` | New `primary-300` `#868686` |
| --- | --- | --- |
| active mode/badge text on `#030712` | 2.92 text FAIL | **5.53** text PASS |
| border/outline on `#101828` | 2.57 UI FAIL | **4.87** UI PASS |
| console outline on `#1e2939` | 2.13 UI FAIL | **4.03** UI PASS |
| code-block copy outline on `#171717` | 2.60 UI FAIL | **4.92** UI PASS |
| code-block pre outline on `#0a0a0a` | 2.87 UI FAIL | **5.44** UI PASS |
| greeting icon text on `#121927` | 2.55 text FAIL | **4.83** text PASS |

`tests/unit/frontend/harness-ui/b13-standards.test.ts` now fails if any B13 theme contains
`primary-400` or if the `primary-300` replacements/skeleton/diff fixes regress. Corrected the
incorrect `#030712/#e7e8e9` contrast claims in `evidence/B13-IMPLEMENTER-REPORT.md`.

## B13-F2 — migrated `agent-chat` spec selectors ambiguous/impossible

`src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`: scoped the three empty-state
queries to `ngx-decaf-chat-conversation [data-slot="empty"]`, scoped the greeting containment
check the same way, and replaced the impossible self-query
`greeting.querySelector('ngx-decaf-chat-greeting')` with descendant assertions
`greeting.querySelector('.dcf-chat-greeting')` and `greeting.querySelector('[data-slot="title"]')`.

## B13-F3 — vacuous/duplicated theme utilities and assertions

- `chat-artifact-skeleton`: removed the duplicated `flex-col` from `theme.full` and
  `items-center` from `theme.inline` (now supplied only by `variant.full`/`variant.inline`),
  added `[attr.data-variant]="resolvedVariant()"` to both status roots, asserted the resolved
  `data-variant` and per-root variant/class tokens in the spec, and made `expectSlotRendered`
  reject empty token lists.
- `chat-artifact-toolbar`: `expectSlot` rejects an empty token list; the empty `theme.label`
  slot is asserted via `[data-slot="label"]` (count 4, first label text) instead of a vacuous
  class check.
- `chat-artifact-diff`: removed the duplicated `min-w-0` from `theme.sideCell` so
  `sideCellPrevious`/`sideCellCurrent` are the sole providers; the spec now asserts the
  `[data-side="previous"]`/`[data-side="current"]` nodes and their slot tokens (plus non-empty
  token-list guards) instead of the ambiguous generic slot loop.
- `chat-approval` / `chat-agent-step`: replaced the first-token `outerHTML.toContain(...)`
  checks with per-slot `[data-slot]` queries asserting the element exists and carries every
  token of its theme slot (plus non-empty guard).

Mutation proof (component specs under `src/ui` are not executable in this repo config: a
targeted `ng test --include=...` reports `No tests found` and the builder warns the
custom-esbuild target is unsupported; same accepted environment note as B15 round 2). Each
rewritten assertion was exercised by mutating the theme/template in place with a throwaway
node/jsdom harness executing the rewritten assertion expressions, then restoring and verifying
SHA-256 unchanged:

| Mutation | Rewritten assertion result |
| --- | --- |
| skeleton `variant.full` `'flex-col'` -> `''` | FAIL `empty token list` |
| skeleton template drops `theme.variant[resolvedVariant()]` | FAIL `missing flex-col` |
| toolbar `toolState.active` -> `''` | FAIL `empty token list` |
| toolbar template removes `data-slot="label"` | FAIL `label slots found: 0 (expected 4)` |
| diff `sideCellPrevious` -> `''` | FAIL `sideCellPrevious has no tokens` |
| diff template drops `theme.sideCellPrevious` | FAIL `missing min-w-0` |
| approval `header` -> `''` | FAIL `empty token list` |
| approval template removes `data-slot="header"` | FAIL `missing data-slot header` |
| approval template removes `[ngClass]="theme.header"` | old first-token check still PASS (proves prior vacuity); new per-slot check FAIL |
| agent-step `header` -> `''` | FAIL `empty token list` |
| agent-step template removes `data-slot="summary"` | FAIL `missing data-slot summary` |
| agent-chat composed DOM with history `empty` first | old selector resolves `LI`; new scoped selector resolves conversation `DIV` |
| agent-chat conversation `data-slot="empty"` removed | FAIL scoped selector returns null |
| agent-chat greeting `.dcf-chat-greeting` removed | FAIL descendant assertion null |
| agent-chat greeting self-query old expression | old `greeting.querySelector('ngx-decaf-chat-greeting')` null; new descendants resolve |

The executable standards specs were also mutated and run with jest (each failed the new
regression test, restore verified by SHA-256): `chat-artifact-diff` `dark:bg-primary-300` ->
`primary-400`, `chat-artifact-toolbar` `dark:border-primary-300` -> `primary-400`,
`chat-artifact-console` outline `primary-300` -> `primary-400`, skeleton `full` re-adds
`flex-col`, skeleton `data-variant` removed from template, diff `sideCell` re-adds `min-w-0`.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` -> `Test Suites: 2 passed, 2 total; Tests: 16 passed, 16 total`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 15 passed, 16 total; Tests: 2 failed, 154 passed, 156 total`; only accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 43 `ERROR` blocks (neighbouring-lane/other-folder TS2420 drift + `Model<false>`); grep for the 16 B13/B14 folder paths -> 0 matches.
- `./node_modules/.bin/eslint` on changed TS files -> only pre-existing findings (`EVENTS_URL` unused in `agent-chat.component.spec.ts:56`, `iconNames` unused in `chat-history-item.component.spec.ts:112`).
- `git diff --check` -> `CHK:0`.
- Visual verification: `not visually verified` (same build environment; dev server 4210 untouched).

## Files changed (B13)

- `src/ui/agent/components/agent-chat/agent-chat.component.spec.ts`
- `src/ui/agent/components/chat-agent-step/chat-agent-step.component.spec.ts`
- `src/ui/agent/components/chat-approval/chat-approval.component.spec.ts`
- `src/ui/agent/components/chat-artifact-console/theme.ts`
- `src/ui/agent/components/chat-artifact-diff/chat-artifact-diff.component.spec.ts`
- `src/ui/agent/components/chat-artifact-diff/theme.ts`
- `src/ui/agent/components/chat-artifact-skeleton/chat-artifact-skeleton.component.html`
- `src/ui/agent/components/chat-artifact-skeleton/chat-artifact-skeleton.component.spec.ts`
- `src/ui/agent/components/chat-artifact-skeleton/theme.ts`
- `src/ui/agent/components/chat-artifact-toolbar/chat-artifact-toolbar.component.spec.ts`
- `src/ui/agent/components/chat-artifact-toolbar/theme.ts`
- `tests/unit/frontend/harness-ui/b13-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B13-IMPLEMENTER-REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B13-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B13 review round 1" --only --pathspec-from-file`),
only the paths above.

### Tokens

- implementer B13 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
