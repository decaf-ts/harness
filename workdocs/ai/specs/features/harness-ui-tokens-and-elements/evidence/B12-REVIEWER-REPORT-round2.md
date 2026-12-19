# B12 reviewer report — round 2

Task page read with `memory_read_page` (workspace `default`, project `decaf-ts-harness`):
`working/harness-ui-b12-b16-reviewer-round2.md`, page id
`01a28c92-8483-7c82-8dfa-12e3c0e2f9ae`, `truncated: false`, 1,655 chars (matches the id the
orchestrator gave). It pointed at `working/harness-ui-b13-b14-reviewer-round2.md` ->
`working/harness-ui-b15-reviewer-round2.md` -> `working/harness-ui-b10-reviewer-round2.md` ->
`working/harness-ui-b8-reviewer-round2.md` -> `working/harness-ui-b9-reviewer-round2.md` ->
`working/harness-ui-b6-reviewer-round2.md` -> `working/harness-ui-b3-reviewer-round2.md` and
`working/harness-ui-parallel-rules.md` (all read, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`; HEAD `1e4920a`.
- Judged commit for B12: `5a4ebaf90f624b39d0c8fb78f1d3a384058fa73d`
  (`DECAF-895 fix(ui-harness): batch B12 review round 1`), 9 files; scope is that commit plus the
  three B12 folders (`harness/graph/run-graph-mini`, `harness/memory/harness-memory-skills`,
  `harness/workspaces/harness-workspaces-list`), `tests/unit/frontend/harness-ui/b12-standards.test.ts`
  and `evidence/B12-*`. Other lanes' commits/files on the shared branch were not judged.
- No B12 path has uncommitted changes (`git status --short -- <B12 paths>` empty). All on-disk
  mutations below were restored and SHA-256-verified.

## Blocking findings

None. Round-1 F1 and F2 are fixed.

### B12-F1 — fixed

Round-1 proof commands re-run at this head (old failing pairs still fail the checker as baseline,
the shipped themes no longer use them):

```
$ python3 .../accessibility-audit/scripts/contrast_checker.py '#5a5a5a' '#101828' --json
  "ratio": 2.57, "level": "AA Normal Text", required 4.5, pass false
  "level": "AA UI Components", required 3.0, pass false
$ python3 .../contrast_checker.py '#5a5a5a' '#212223' --json
  "ratio": 2.31 ... AA Normal Text pass false; AA UI Components pass false
$ python3 .../contrast_checker.py '#c26256' '#212223' --json
  "ratio": 3.93 ... AA Normal Text pass false; AA UI Components pass true
```

Current tokens in the three B12 themes:

```
$ grep -rn 'primary-400\|text-error-400' \
    src/ui/harness/graph/run-graph-mini src/ui/harness/memory/harness-memory-skills \
    src/ui/harness/workspaces/harness-workspaces-list
(no matches; GREP_EXIT=1)
```

The only remaining `error-400` is `dark:border-error-400` in
`harness-memory-skills/theme.ts:147` (`inputInvalid`), a border token: `#c26256` on dark card
`#212223` is 3.93:1 (>= 3:1 UI) and was already noted non-blocking in round 1.

Replacement pairs recomputed from the Chromium-resolved palette (light and
`.dcf-palette-dark` host; the `--color-*` scales resolve identically in both modes, as accepted
in round 1) and `contrast_checker.py`:

```
$ python3 .../contrast_checker.py '#868686' '#212223' --json   -> "ratio": 4.38 (AA UI pass, AA normal text fail; outline only)
$ python3 .../contrast_checker.py '#a9a9a9' '#212223' --json   -> "ratio": 6.78 (AA normal text pass)
$ python3 .../contrast_checker.py '#d78f85' '#212223' --json   -> "ratio": 6.19 (AA normal text pass)
$ python3 .../contrast_checker.py '#868686' '#101828' --json   -> "ratio": 4.87 (AA normal text/UI pass)
```

Additional composites: `primary-200 #a9a9a9` on `dark:bg-primary-500/[0.12]` over card
`#212223` = 6.78, over content `#181819` = 7.55; `error-300 #d78f85` on
`dark:bg-error-500/10` over card = 6.14, over gray-900 = 6.82; `primary-300 #868686` on
`#181819`/`#101828` = 4.87 and on `#1e2939` = 4.03 (all >= 3:1 UI). Light pairs unchanged and
passing (`text-error-600 #7e0004` on white 11.12; `outline-primary-500 #1f1f1f` on white 16.48).

Reads of the fixed files confirm the exact replacements: `run-graph-mini/theme.ts:52`
`stateError` `dark:text-error-300`, `:54` viewport `dark:focus-visible:outline-primary-300`;
`harness-memory-skills/theme.ts:131` `button` `dark:focus-visible:outline-primary-300`, `:133`
`buttonPrimary` `dark:text-primary-200`, `:135/:137/:149/:160` `dark:text-error-300` (4),
`:151` `toggle` `dark:focus-within:outline-primary-300`;
`harness-workspaces-list/theme.ts:94/:97` `dark:text-error-300` (2). The standards guard fails
on mutation:

```
$ # memory-skills theme.ts dark:text-primary-200 -> dark:text-primary-400
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest \
    --testPathPatterns="tests/unit/frontend/harness-ui/b12-standards" --runInBand
  ✕ keeps AA-safe dark contrast pairs and focus outlines on the B12 themes
  Tests: 1 failed, 8 passed, 9 total        (restored=true by sha256)
```

### B12-F2 — fixed

Round-1 probe re-run at this head: the four slots still share the same string, so isolation now
comes from `data-slot` (the helper queries by slot selector, not any descendant):

```
heading => "flex flex-col gap-1"
field => "flex flex-col gap-1"
dedupe => "flex flex-col gap-1"
previewHeader => "flex flex-col gap-1"
```

`harness-memory-skills.component.html` now carries `data-slot` on the themed elements for the
slot selectors used by the spec (`root`, `header`, `heading`, `field`, `dedupe`,
`preview-header`, etc.); `expectSlotRendered` asserts every element matched by the slot selector
carries every token of the theme slot string (badge states via
`[data-slot="badge"][data-state="..."]`).

Mutation proof using a throwaway node/jsdom harness that reads the real template and theme and
runs the same `expectSlotRendered` assertion shape (template binding removed from the matching
element; class list cleared):

```
B12 memory-skills: baseline 42 pass, mutations 42 caught, failures 0
```

On-disk template mutation (remove `[class]="theme.field"` from `<div data-slot="field">`), same
harness over the live file:

```
B12 memory-skills: baseline 41 pass, mutations 41 caught, failures 1
  FAIL field/field: no theme binding for slot field:
restored=true
```

## Notes (non-blocking)

- **Two themed elements have no `data-slot`:** `harness-memory-skills.component.html:95`
  (`<p [class]="theme.label">` inside `dedupe`) and `:318`
  (`<p [class]="theme.fieldHint" data-testid="memory-history-empty">`). The implementer report's
  "data-slot hook on every themed element" is therefore slightly overstated. The `label` and
  `fieldHint` slot assertions still pass and fail on their other `data-slot` elements; only
  removing the binding on these two specific occurrences would not be caught. Not blocking
  round-1 F2 (the duplicated slots `heading`/`field`/`dedupe`/`previewHeader` are all isolated
  and mutation-caught); worth a follow-up consistency cleanup.
- **Empty-token guard:** `expectSlotRendered` does not reject an empty `classes` string (a
  theme slot set to `''` would loop zero tokens). The slots are non-empty at this head and the
  binding-removal mutations above fail; adding a `tokens.length > 0` guard (as B13/B14 did) is
  hardening, not a round-1 requirement.
- **Contrast sweep over both rows' themes:** resolved all palette tokens in Chromium
  (Playwright; light and `.dcf-palette-dark` host mode) to hex, composed alpha surfaces and
  recomputed every text/outline token pair in the B12 and B16 `theme.ts` files with
  `contrast_checker.py`. No failing pair remains; only the intentional `dark:border-error-400`
  border (3.93 UI pass) and `#868686` outline-on-`#212223` (4.38, outline only, used off the
  card surface where it reaches 4.87/4.38 UI) are below 4.5 normal text. Every focus outline in
  the 11 B12+B16 themes has a `dark:` counterpart (a script scanning all theme literals printed
  no `MISSING DARK OUTLINE`).
- **Docs/JSDoc:** `harness-memory-skills/README.md` was updated for the `data-slot` hooks; the
  JSDoc class maps match the files. No stale documentation-only fix became necessary.
- Visual verification: `not visually verified` (accepted environment).

## Gates re-run at this head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| B12/B16 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b12-standards|b16-standards)" --runInBand --verbose` | `Test Suites: 2 passed, 2 total; Tests: 18 passed, 18 total` |
| All harness-ui unit suites | same jest over `tests/unit/frontend/harness-ui` | `Test Suites: 1 failed, 17 passed, 18 total; Tests: 2 failed, 173 passed, 175 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 39 `ERROR` blocks; grep for the 11 B12/B16 folder paths = 0 matches |
| Lint (changed TS/spec/tests) | `./node_modules/.bin/eslint <changed files>` | `ESLINT_EXIT=0` (2 HTML files ignored warnings only) |
| Whitespace | `git diff --check 5a4ebaf~1 5a4ebaf` | clean (`0`) |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | only triaged landmark/heading findings on reusable fragments |
| Stale hooks/selectors | B12 hook grep / B12 standards stale-hook test | zero matches; standards suite 9/9 |

## Fixed by the reviewer (documentation-only)

None.

## Token report

`evidence/B12-FIX1-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available,
output: not available`); `REPORT.md` was not edited. Reviewer tokens: `not available`.

VERDICT: APPROVED
STATUS: DONE
