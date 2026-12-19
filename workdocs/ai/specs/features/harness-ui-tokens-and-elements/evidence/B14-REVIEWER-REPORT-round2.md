# B14 reviewer report — round 2 (incremental, parallel mode)

Reviewer task: `working/harness-ui-b13-b14-reviewer-round2.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c8a-17ea-7031-95f5-c382f856857b`, `truncated: false`, 1,772
chars). Followed `working/harness-ui-b15-reviewer-round2.md` ->
`working/harness-ui-b10-reviewer-round2.md` -> `working/harness-ui-b8-reviewer-round2.md` ->
`working/harness-ui-b9-reviewer-round2.md` -> `working/harness-ui-b6-reviewer-round2.md` ->
`working/harness-ui-b3-reviewer-round2.md` and `working/harness-ui-parallel-rules.md` (all read
with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`, head `9b7fe39`
- Judged commit (B14): `9b7fe39354c58c33f1518e001f51919c9b16b08b` (`DECAF-895 fix(ui-harness):
  batch B14 review round 1`), 10 files, 151 insertions, 13 deletions. The B13 fix commit
  `99d1c6e0247d27e89e4100ed3eed679ed446eaed` is reviewed in
  `B13-REVIEWER-REPORT-round2.md`; only these two commits and the B13/B14 row folders are
  judged.
- Scope judged: `9b7fe39` (B14 folders `chat-attachment-input`, `chat-code-block`,
  `chat-conversation`, `chat-greeting`, `chat-header`, `chat-history`, `chat-history-item`,
  `chat-icon`, `tests/unit/frontend/harness-ui/b14-standards.test.ts`, the B14 fix/implementer
  evidence reports). `git show --name-only --format= 9b7fe39` matches that set; no other lane's
  file is in the commit. No uncommitted change exists in any B13/B14 folder at head
  (`git status --short -- <rows>` empty).
- Round-1 report re-read: `evidence/B14-REVIEWER-REPORT.md` (F1-F3, CHANGES REQUESTED).
  Fix report re-read: `evidence/B14-FIX1-IMPLEMENTER-REPORT.md` (all three fixed).
- Reviewer doc-only fixes: none required (the stale `chat-history-item` spec title was fixed in
  this commit; no other stale JSDoc/TSDoc/README/comment found in the changed surface). No
  reviewer commit.

## Round-1 findings re-checked at `9b7fe39` — all FIXED

### B14-F1 — AA contrast `dark:...primary-400` pairs — FIXED

Current lines (all `primary-400` replaced by `primary-300`):

- `chat-header/theme.ts:26` `... dark:bg-primary-300 dark:text-gray-950`
- `chat-history-item/theme.ts:33` `... dark:border-primary-300 ...`
- `chat-greeting/theme.ts:44` `... dark:border-primary-300 dark:bg-primary-500/10 dark:text-primary-300 ...`
- `chat-attachment-input/theme.ts:17-18` `... dark:focus-visible:ring-primary-300/30 ... dark:focus-visible:outline-primary-300`
- `chat-code-block/theme.ts:55,56` `focus-visible:outline-primary-300` (both)

Proof re-run at current head — resolved palette probe (Chromium, `variables.css` +
`tokens.css`, imports stripped): `--color-primary-400` = `#5a5a5a` and `--color-primary-300` =
`#868686` in both light and dark.

```
$ python3 .../accessibility-audit/scripts/contrast_checker.py '#030712' '#5a5a5a' --json
ratio 2.92 | AA Normal Text:4.5:False; AA UI Components:3.0:False
$ python3 .../contrast_checker.py '#030712' '#868686' --json
ratio 5.53 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#101828' --json
ratio 4.87 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#121927' --json
ratio 4.83 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#171717' --json
ratio 4.92 | AA Normal Text:4.5:True; AA UI Components:3.0:True
$ python3 .../contrast_checker.py '#868686' '#0a0a0a' --json
ratio 5.44 | AA Normal Text:4.5:True; AA UI Components:3.0:True
```

`grep -rn '\bprimary-400\b' <16 B13+B14 folders> --include='theme.ts'` -> **no matches**
(`ZERO_PRIMARY_400_IN_THEMES`). B14 standards test new guard (`keeps dark accents on the
AA-safe primary-300 step and the attachment root positioned`) passes and fails on every
mutation (see below). Report contrast claims corrected for the badge pair.

### B14-F2 — `chat-history` spec queried non-existent `[data-active="true"]` — FIXED

`src/ui/agent/components/chat-history/chat-history.component.spec.ts:244-246` now queries
`ngx-decaf-chat-history-item [data-state="active"]` (length 1) and asserts the active row has
`[data-state="active"]` while the inactive row does not.

Round-1 proof commands re-run:

```
$ grep -rn 'data-active' src/ui/agent/components | head -5
(no matches)
$ grep -n 'data-state' src/ui/agent/components/chat-history-item/chat-history-item.component.html
1:<article ... [attr.data-state]="active() ? 'active' : confirming() ? 'confirming' : 'default'" [attr.aria-current]="active() ? 'true' : null">
$ sed -n '240,250p' src/ui/agent/components/chat-history/chat-history.component.spec.ts
...(5 entries; activeId: 'c2')
expect(element(fixture).querySelectorAll('ngx-decaf-chat-history-item [data-state="active"]')).toHaveLength(1);
expect(rendered[1].querySelector('[data-state="active"]')).not.toBeNull();
expect(rendered[0].querySelector('[data-state="active"]')).toBeNull();
```

jsdom DOM probe over five history items (only `c2` active):

```
{ "chatHistoryActiveMatches": 1, "oldDataActiveMatches": 0 }
```

The stale spec title at `chat-history-item.component.spec.ts:212` was also corrected.

### B14-F3 — Dropped authored `relative` in `chat-attachment-input` root — FIXED

Round-1 proof command re-run:

```
$ git show 23fc38a~1:src/ui/agent/components/chat-attachment-input/theme.ts | sed -n '15p'
  root: 'dcf-chat-attachment-input chat-attachment-input relative inline-flex items-center gap-2',
$ sed -n '15p' src/ui/agent/components/chat-attachment-input/theme.ts
  root: 'dcf-chat-attachment-input relative inline-flex items-center gap-2',
```

`relative` restored; legacy `chat-attachment-input` hook stays removed; the `sr-only absolute`
file input keeps its positioned containing block; B14 standards test asserts the root string and
fails when `relative` is dropped.

## Mutation proof for rewritten assertions

Component specs under `src/ui` are not executable in this repo config (jest `testRegex` covers
`tests/**` and `src/frontend/src/**.spec.ts`; accepted environment note). Every rewritten
component assertion was exercised in a throwaway node/jsdom harness importing the real
theme/template files; each theme slot was mutated to `''` in place, the assertion failed, and
the file was restored with matching SHA-256:

| Component | Mutated theme slot -> result |
| --- | --- |
| `chat-history` selector | template `data-state` active -> `'default'`: FAIL active-state check |
| `chat-history-item` spec title only | assertion unchanged (`data-state` + `aria-current`), template check passes |
| `chat-attachment-input` root | standards test `relative` removal: FAIL standards suite |
| `chat-greeting` root | `dcf-chat-greeting` removed: FAIL descendant class assertion |
| `chat-header` badge | `dark:bg-primary-300` -> `primary-400`: FAIL b14 standards |
| `chat-history-item` active border | `dark:border-primary-300` -> `primary-400`: FAIL b14 standards |
| `chat-greeting` icon | `primary-300` -> `primary-400`: FAIL b14 standards |
| `chat-attachment-input` | outline `primary-300` -> `primary-400`: FAIL b14 standards; ring `primary-300/30` -> `primary-400/30`: FAIL b14 standards |

Every B14 standards mutation ran with jest
(`--testPathPatterns=tests/unit/frontend/harness-ui/b14-standards --runInBand`) and produced
`Test Suites: 1 failed, 1 total; Tests: 1 failed, 7 passed, 8 total`; every file restored and
hash-checked.

## Contrast recomputation over both rows' theme files

Method: resolved every colour token in `src/ui/harness/styles/variables.css` +
`tokens.css` in Chromium (Playwright; light and `.dcf-palette-dark` host mode) to hex; composed
alpha surfaces (`primary-500/10`, `/15`, `primary-500/[0.12]`, `warning-tint/20`, `/90`, etc.)
and computed WCAG ratios with `contrast_checker.py` over 295 text/border/outline/fill
pair-modes across all 16 B13+B14 `theme.ts` files. All fix-changed pairs pass (5.53 text,
4.87/4.92/5.44 UI, 4.83 icon text). No new failing pair was introduced by `9b7fe39`; the full
table matches the round-1 passing matrix.

Pre-existing, acceptance-triaged observations (non-blocking notes, same triage as B15 round 2):
- `chat-attachment-input/theme.ts:17` low-alpha focus ring (`focus-visible:ring-primary-500/20`
  / `dark:focus-visible:ring-primary-300/30`; 1.51/1.53 raw alpha comparison): round-1 noted
  this pattern as pre-existing; the fix only stepped `primary-400/30` -> `primary-300/30`
  (slightly lighter, not worse). Owner visual verification remains the accepted note.
- `chat-history-item/theme.ts:53` `confirmDelete` `focus-visible:outline-error-700` on the dark
  confirm surface (`#560002` vs `#101828`) is 1.18 UI; the line is untouched by `9b7fe39` and
  was not flagged in round 1 (pre-existing; light outline on white passes). Recorded as note.
- `chat-conversation/theme.ts:53` `dark:text-primary-300` on `dark:bg-gray-800` is 4.03 UI
  (`<4.5` text, passes 3:1 UI); round 1 accepted it as an icon-only control.

## Known defect classes — no new defect introduced

- **ARIA/data hooks:** no ARIA changes in `9b7fe39`; `data-state`, `[data-slot]` and
  `HarnessInnerAriaDirective` inner-control hooks unchanged; no duplicate `aria-live`.
- **Stale selectors:** `[data-active="true"]` removed from spec; remaining spec assertions use
  `data-state`, `.dcf-chat-history-item`, `[data-slot]`, `.dcf-chat-greeting`; grep for
  `data-active` over `src/ui/agent/components` returns no matches.
- **Dropped rules:** `relative` restored on attachment root; all utility changes are
  `primary-300` replacements; no layout/focus rule lost.
- **Stale docs:** none in changed surface; the stale spec title is fixed; READMEs agree with
  the `data-state`/utility contracts.
- **Specs not executable:** `tsconfig.spec.json` includes `src/frontend/src` only; proof by
  static templates + jsdom/DOM probes.

## Gates re-run at `9b7fe39`

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B13/B14 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b13-standards|b14-standards)" --runInBand --verbose` | `Test Suites: 2 passed, 2 total; Tests: 16 passed, 16 total` |
| All harness-ui units | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 2 failed, 16 passed, 18 total; Tests: 3 failed, 169 passed, 172 total`: accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` plus untracked neighbouring-lane `b17-standards.test.ts` (not B13/B14) |
| Whitespace | `git diff --check 9b7fe39~1 9b7fe39` | `CHK14=0` |
| Scoped eslint | `./node_modules/.bin/eslint` on changed TS files | 2 pre-existing findings only (`EVENTS_URL` unused in B13 `agent-chat.component.spec.ts:56`, `iconNames` unused in `chat-history-item.component.spec.ts:112`) |
| Commit scope | `git show --name-only --format= 9b7fe39` | B14 folders/tests/evidence only; no other lane/REPORT.md/shared stylesheet |
| Visual | — | `not visually verified` (build environment unchanged; dev server 4210 untouched) |

## Documented symbols check

No public method/input/output signature changed. `chat-history-item` active state remains
`data-state="active"` + `aria-current="true"`; theme summaries and README still match rendered
classes.

## Fixed by the reviewer (documentation-only)

None. No documentation-only commit was made.

## Token report

`evidence/B14-FIX1-IMPLEMENTER-REPORT.md` carries its `### Tokens` line (`input: not available,
output: not available`). Reviewer tokens: `not available`.

VERDICT: APPROVED
STATUS: DONE
