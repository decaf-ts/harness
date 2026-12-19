# B13 reviewer report — round 2 (incremental, parallel mode)

Reviewer task: `working/harness-ui-b13-b14-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c8a-17ea-7031-95f5-c382f856857b`, `truncated: false`, 1,772
chars). Followed `working/harness-ui-b15-reviewer-round2.md` ->
`working/harness-ui-b10-reviewer-round2.md` -> `working/harness-ui-b8-reviewer-round2.md` ->
`working/harness-ui-b9-reviewer-round2.md` -> `working/harness-ui-b6-reviewer-round2.md` ->
`working/harness-ui-b3-reviewer-round2.md` and `working/harness-ui-parallel-rules.md` (all read
with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`, head `9b7fe39` (`DECAF-895 fix(ui-harness): batch
  B14 review round 1`)
- Judged commit (B13): `99d1c6e0247d27e89e4100ed3eed679ed446eaed` (`DECAF-895 fix(ui-harness):
  batch B13 review round 1`), 14 files, 258 insertions, 50 deletions. The B14 fix commit
  `9b7fe39354c58c33f1518e001f51919c9b16b08b` is reviewed in `B14-REVIEWER-REPORT-round2.md`;
  only these two commits and the B13/B14 row folders are judged.
- Scope judged: `99d1c6e` (B13 folders `agent-chat`, `chat-agent-step`, `chat-approval`,
  `chat-artifact-console`, `chat-artifact-diff`, `chat-artifact-skeleton`,
  `chat-artifact-toolbar`, `chat-artifact-version-footer`, `tests/unit/frontend/harness-ui/
  b13-standards.test.ts`, the B13 fix/implementer evidence reports). `git show --name-only
  --format= 99d1c6e` matches that set; no other lane's file is in the commit. No uncommitted
  change exists in any B13/B14 folder at head (`git status --short -- <rows>` empty).
- Round-1 report re-read: `evidence/B13-REVIEWER-REPORT.md` (F1-F3, CHANGES REQUESTED).
  Fix report re-read: `evidence/B13-FIX1-IMPLEMENTER-REPORT.md` (all three fixed).
- Reviewer doc-only fixes: none required (no stale JSDoc/TSDoc/README/comment found in the
  changed surface; the stale `chat-history-item` spec title was already fixed in the B14 commit).
  No reviewer commit.

## Round-1 findings re-checked at `9b7fe39` — all FIXED

### B13-F1 — AA contrast `dark:...primary-400` pairs and dark-surface focus outlines — FIXED

Current lines (all `primary-400` replaced by `primary-300`):

- `chat-artifact-diff/theme.ts:47` `... dark:bg-primary-300 dark:text-gray-950 ...`
- `chat-artifact-toolbar/theme.ts:25` `... dark:border-primary-300 ...`
- `chat-artifact-console/theme.ts:24,31` `focus-visible:outline-primary-300` (both)
- `chat-code-block/theme.ts:55,56` (B14 folder, fixed in `9b7fe39`) `focus-visible:outline-primary-300`

Proof re-run at current head — resolved palette probe (Chromium, `variables.css` +
`tokens.css`, imports stripped): `--color-primary-400` = `oklch(0.467998 ...)` = `#5a5a5a` in
both light and dark; `--color-primary-300` = `oklch(0.619997 ...)` = `#868686` in both light and
dark.

```
$ python3 .../accessibility-audit/scripts/contrast_checker.py '#030712' '#5a5a5a' --json
ratio 2.92 | AA Normal Text:4.5:False; AA UI Components:3.0:False
$ python3 .../contrast_checker.py '#030712' '#868686' --json
ratio 5.53 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#101828' --json
ratio 4.87 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#1e2939' --json
ratio 4.03 | AA Normal Text:4.5:False; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#171717' --json
ratio 4.92 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#0a0a0a' --json
ratio 5.44 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#121927' --json
ratio 4.83 | AA Normal Text:4.5:True; AA UI Components:3.0:True
```

`grep -rn '\bprimary-400\b' <16 B13+B14 folders> --include='theme.ts'` -> **no matches**
(`ZERO_PRIMARY_400_IN_THEMES`). B13 standards test new guard (`keeps dark accents on the
AA-safe primary-300 step...`) passes and fails on mutation (see below). Implementer report
contrast correction verified accurate (`#5a5a5a`/`#e7e8e9` explanation matches the probe).

### B13-F2 — Migrated `agent-chat` spec selectors ambiguous/impossible — FIXED

`src/ui/agent/components/agent-chat/agent-chat.component.spec.ts:344,352,354,357,362` now uses
`ngx-decaf-chat-conversation [data-slot="empty"]` for the empty/greeting/after-send queries and
descendant assertions `greeting.querySelector('.dcf-chat-greeting')` and
`greeting.querySelector('[data-slot="title"]')`.

Round-1 proof commands re-run:

```
$ grep -n 'data-slot="empty"' src/ui/agent/components/chat-history/chat-history.component.html src/ui/agent/components/chat-conversation/chat-conversation.component.html
chat-history.component.html:35:      <li [ngClass]="theme.empty" data-slot="empty">
chat-conversation.component.html:4:      <div [ngClass]="theme.empty" data-slot="empty">
```

Chromium/jsdom DOM probe over the composed markup (`history <li data-slot="empty">` first,
conversation `<div data-slot="empty">` containing the greeting `<section class="dcf-chat-greeting">`
with `<h2 data-slot="title">`):

```
{ "oldEmptyTag": "LI", "newEmptyTag": "DIV", "greetingClosest": true,
  "descendantRootClass": true, "descendantTitle": true, "oldSelfQuery": null }
```

`greeting.closest('ngx-decaf-chat-conversation [data-slot="empty"]')` matches the conversation
empty div; the old selector resolves the history `LI`; the old self-query is still `null`.

### B13-F3 — Vacuous/duplicated theme utilities and assertions — FIXED

Round-1 `node -e` probes re-run over the current theme modules:

```
skeleton.full has flex-col: false | variant.full: flex-col | variant.full tokens: 1
skeleton.inline has items-center: false | variant.inline: items-center | variant.inline tokens: 1
toolbar.label tokens: 0 | empty every() was: true
diff.sideCell has min-w-0: false | sideCellPrevious: min-w-0 | sideCellCurrent: min-w-0
```

- `chat-artifact-skeleton`: duplicates removed; template renders
  `[attr.data-variant]="resolvedVariant()"` on both roots; spec asserts `data-variant` and
  per-root `expectSlotOn(root, theme.variant[...])`; `expectSlotRendered` now rejects empty token
  lists (`tokens.length > 0`) and `expectSlotOn` is non-vacuous.
- `chat-artifact-toolbar`: `expectSlot` rejects empty token lists; the empty `theme.label` is no
  longer class-asserted; spec asserts `[data-slot="label"]` count 4 and first text `text`
  (`template` line 14 carries `data-slot="label"`).
- `chat-artifact-diff`: `sideCell` no longer duplicates `min-w-0`; `sideCellPrevious` /
  `sideCellCurrent` are the sole providers; spec asserts `[data-side="previous"]` /
  `[data-side="current"]` nodes carry the side-cell tokens and non-empty token guards.
- `chat-approval` / `chat-agent-step`: token checks replaced with per-slot `[data-slot]`
  queries asserting node existence, non-empty token list and every theme token on the node
  (templates carry `data-slot` for every asserted slot; `runId` maps to `run-id`).

Mutation proof (component specs under `src/ui` are not executable in this repo config: jest
`testRegex` covers `tests/**` and `src/frontend/src/**.spec.ts`; accepted environment note).
Every rewritten assertion was exercised in a throwaway node/jsdom harness importing the real
theme/template files; each theme slot was mutated to `''` (or template `data-slot` removed in
the toolbar label case) in place, the assertion failed, and the file was restored with matching
SHA-256:

| Component | Mutated theme slot -> result |
| --- | --- |
| `agent-step` | `header`, `icon`, `heading`, `name`, `chip`, `panes`, `pane`, `summary`, `json` each `-> ''`: FAIL `empty token list` |
| `approval` | `header`, `heading`, `title`, `tool`, `chip`, `run`, `runId`, `payload`, `json`, `actions`, `emptyPayload` each `-> ''`: FAIL `empty token list` |
| `diff` | `sideCell`, `sideCellPrevious`, `sideCellCurrent`, `root`, `header`, `sideCellEmpty` each `-> ''`: FAIL `empty token list` |
| `skeleton` | `full` `-> ''`: FAIL `empty token list`; `variant.full` / `variant.inline` `-> ''`: FAIL `empty variant token list` |
| `toolbar` | `root`, `tool`, `icon`, `toolState.active`, `toolState.inactive` each `-> ''`: FAIL `empty token list`; template drops `data-slot="label"`: FAIL `missing data-slot label` |
| `agent-chat` | `chatGreetingTheme.root` drops `dcf-chat-greeting`: FAIL descendant class check |
| `chat-history-item` (B14 spec) | template `data-state` active -> `'default'`: FAIL active-state check |

Executable standards-test mutations (jest, `1 failed, 7 passed, 8 total` each, restored
SHA-256): `chat-artifact-diff` `dark:bg-primary-300` -> `primary-400`; `chat-artifact-toolbar`
`dark:border-primary-300` -> `primary-400`; `chat-artifact-console` outline `primary-300` ->
`primary-400`; skeleton `full` re-adds `flex-col`; skeleton `inline` re-adds `items-center`;
diff `sideCell` re-adds `min-w-0`.

## Contrast recomputation over both rows' theme files

Method: resolved every colour token in `src/ui/harness/styles/variables.css` +
`tokens.css` in Chromium (Playwright; both light and the `.dcf-palette-dark` host mode, which
resolves identically for the `--color-*` palette tokens as round 1 documented) to hex; composed
alpha surfaces (`primary-500/10`, `/15`, `warning-tint/20`, etc.) and computed WCAG ratios with
`contrast_checker.py` over 295 text/border/outline/fill pair-modes across all 16 B13+B14
`theme.ts` files. Fix-changed pairs all pass (5.53 text, 4.87/4.03/4.92/5.44 UI, 4.83 icon
text). No new failing pair was introduced by `99d1c6e`; the full table matches the round-1
passing matrix.

Pre-existing, unchanged-by-this-commit observations (non-blocking notes, same triage as B15
round 2):
- `chat-agent-step/theme.ts:36` `dark:focus-visible:outline-primary-tint` resolves to
  `rgba(33,33,33,0.12)` (1.01 UI on `#101828`) and `chat-approval/theme.ts:38`
  `dark:focus-visible:outline-primary-tint` resolves identically (1.01 UI on `#1e2939`). Both
  lines are untouched by `99d1c6e` and were not flagged in round 1; to be revisited with the
  shared focus-ring token (the fix did not introduce them).
- `chat-conversation` `dark:text-primary-300` on `dark:bg-gray-800` is 4.03 (<4.5 text, passes
  3:1 UI); round 1 accepted it as an icon-only control (`>=3` UI).

## Known defect classes — no new defect introduced

- **ARIA/data hooks:** no ARIA changes in `99d1c6e`; `data-variant` added on the native
  skeleton roots; existing inner-control `data-slot` hooks untouched.
- **Stale selectors:** no removed hook selectors; rewritten selectors match rendered markup
  (`ngx-decaf-chat-conversation`, `ngx-decaf-chat-greeting`, `data-side`, `data-slot`).
- **Dropped rules:** skeleton `full` keeps `flex` and gains `variant.full: 'flex-col'`; skeleton
  `inline` keeps `flex` and gains `variant.inline: 'items-center'`; diff side cells keep
  `min-w-0` through `sideCellPrevious`/`sideCellCurrent`; template binds all three. No visual
  utility lost.
- **Stale docs:** none in the changed surface; READMEs and JSDoc still match.
- **Specs not executable:** `tsconfig.spec.json` includes `src/frontend/src` only (same accepted
  note as round 1); proof by static templates + jsdom/DOM probes.

## Gates re-run at `9b7fe39`

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B13/B14 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` | `Test Suites: 2 passed, 2 total; Tests: 16 passed, 16 total` |
| All harness-ui units | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 2 failed, 16 passed, 18 total; Tests: 3 failed, 169 passed, 172 total`: accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` plus untracked neighbouring-lane `b17-standards.test.ts` (not B13/B14, committed baseline unchanged) |
| Whitespace | `git diff --check 99d1c6e~1 99d1c6e` | `CHK13=0` |
| Scoped eslint | `./node_modules/.bin/eslint` on changed TS files | 2 pre-existing findings only (`EVENTS_URL` unused in `agent-chat.component.spec.ts:56`, `iconNames` unused in `chat-history-item.component.spec.ts:112`) |
| Commit scope | `git show --name-only --format= 99d1c6e` | B13 folders/tests/evidence only; no other lane/REPORT.md/shared stylesheet |
| Visual | — | `not visually verified` (build environment unchanged; dev server 4210 untouched) |

## Documented symbols check

No public method/input/output signature changed. `theme` fields stay documented; new
`ChatArtifactSkeletonVariant` behavior asserted via template `data-variant`. `README.md` and
theme summaries match the rendered utilities after the fix.

## Fixed by the reviewer (documentation-only)

None. No documentation-only commit was made.

## Token report

`evidence/B13-FIX1-IMPLEMENTER-REPORT.md` carries its `### Tokens` line (`input: not available,
output: not available`). Reviewer tokens: `not available`.

VERDICT: APPROVED
STATUS: DONE
