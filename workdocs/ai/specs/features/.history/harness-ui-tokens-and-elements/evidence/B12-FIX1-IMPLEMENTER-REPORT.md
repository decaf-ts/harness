# B12 fix round 1 — implementer report

Task: `working/harness-ui-b12-b16-fix1.md` (workspace `default`, project `decaf-ts-harness`, page id
`01a28c8b-e08b-7633-ab47-d51cb109c332`, `truncated: false`, 1,771 chars), read with `memory_read_page`;
followed `working/harness-ui-b13-b14-fix1.md` -> `working/harness-ui-b15-fix1.md` ->
`working/harness-ui-b10-fix1.md` -> `working/harness-ui-b8-fix1.md` -> `working/harness-ui-b7-fix1.md`
-> `working/harness-ui-b3-fix1.md` and `working/harness-ui-parallel-rules.md` with the B12/B16
substitutions.

Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`, head at start `6e052df`
(`DECAF-895 refactor(ui-harness): batch B18 decaf standards`). Reviewer report:
`evidence/B12-REVIEWER-REPORT.md` (CHANGES REQUESTED, blocking F1-F2). Both fixed.
B16 blockers are in `evidence/B16-FIX1-IMPLEMENTER-REPORT.md` and the second commit.

## B12-F1 — AA contrast failures in the converted B12 themes

Resolved head dark tokens measured with `contrast_checker.py` (and the Chromium palette probe
recorded in the reviewer report): `primary-400 #5a5a5a`, `primary-200 #a9a9a9`,
`primary-300 #868686`, `error-400 #c26256`, `error-300 #d78f85`, `error-600 #7e0004`.
Dark surfaces: content `#181819`, card `#212223`, `gray-900 #101828`, `gray-800 #1e2939`.

Every failing dark pair in the three B12 folders was replaced and every occurrence of
`primary-400` / `dark:text-error-400` is gone:

- `src/ui/harness/graph/run-graph-mini/theme.ts:52` `stateError`
  `dark:text-error-400` -> `dark:text-error-300`.
- `src/ui/harness/graph/run-graph-mini/theme.ts:54` `viewport`
  `dark:focus-visible:outline-primary-400` -> `dark:focus-visible:outline-primary-300`.
- `src/ui/harness/memory/harness-memory-skills/theme.ts:131` `button`
  `dark:focus-visible:outline-primary-400` -> `dark:focus-visible:outline-primary-300`.
- `src/ui/harness/memory/harness-memory-skills/theme.ts:133` `buttonPrimary`
  `dark:text-primary-400` -> `dark:text-primary-200`.
- `src/ui/harness/memory/harness-memory-skills/theme.ts:135` `buttonDanger`,
  `:137` `error`, `:149` `fieldError`, `:160` `blockers`
  `dark:text-error-400` -> `dark:text-error-300` (4 occurrences).
- `src/ui/harness/memory/harness-memory-skills/theme.ts:151` `toggle`
  `dark:focus-within:outline-primary-400` -> `dark:focus-within:outline-primary-300`.
- `src/ui/harness/workspaces/harness-workspaces-list/theme.ts:94` `stateError`,
  `:97` `alert` `dark:text-error-400` -> `dark:text-error-300` (2 occurrences).

`grep -rn 'primary-400\|text-error-400\|outline-primary-400'` over the three B12 folders returns
no matches (`dark:border-error-400` in `inputInvalid` is a border token, 3.93:1 on `#212223`,
>= 3:1 UI, and was not a finding).

Proof (`python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py <fg> <bg> --json`):

| Pair | Ratio | AA normal text | AA UI/large |
| --- | --- | --- | --- |
| old `#5a5a5a` on `#212223` | 2.31 | fail | fail |
| old `#5a5a5a` on `#181819` / `#101828` | 2.57 | fail | fail |
| old `#c26256` on `#212223` | 3.93 | fail | pass |
| old `#c26256` on `#181819` / `#101828` | 4.37 | fail | pass |
| new `primary-200 #a9a9a9` on `#212223` | 6.78 | pass | pass |
| new `#a9a9a9` on `#181819` / `#101828` | 7.55 | pass | pass |
| new `error-300 #d78f85` on `#212223` | 6.19 | pass | pass |
| new `#d78f85` on `#181819` / `#101828` | 6.89 | pass | pass |
| new `primary-300 #868686` focus outline on `#212223` | 4.38 | n/a (UI) | pass (3:1) |
| new `#868686` focus outline on `#181819` / `#101828` | 4.87 | pass | pass |
| new `#868686` focus outline on `#1e2939` | 4.03 | n/a (UI) | pass (3:1) |

`tests/unit/frontend/harness-ui/b12-standards.test.ts` gained a guard test that fails on any
`primary-400`, `dark:*text-error-400`, or missing `dark:` counterpart for the reviewed focus
outlines, and pins `dark:text-error-300` counts (4 in memory-skills, 1 in run-graph-mini, 2 in
workspaces-list) plus `dark:text-primary-200` and the `primary-300` outlines.
`evidence/B12-IMPLEMENTER-REPORT.md` now records the corrected resolved head token values.

## B12-F2 — hook removal turned theme-slot spec assertions vacuous

`src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.html` now carries a
`data-slot` hook on every themed element: `root`, `header`, `heading`, `title`, `hint`, `actions`,
`button`, `button-primary`, `button-danger`, `error`, `panel`, `panel-title`, `field`, `label`,
`input`, `field-hint`, `field-error`, `toggle`, `dedupe`, `list-inline`, `code`, `code-after`,
`preview`, `preview-header`, `table`, `table-preview`, `visually-hidden`, `skill-name`, `badge`,
`blockers`, `fieldset`, `facts`, `muted`, `ledger`, `ledger-row`, `ledger-name`, `empty`.

`harness-memory-skills.component.spec.ts` `expectSlotRendered` now takes a `data-slot` selector
and asserts **every** matching element carries **every** token of the theme slot string
(`[data-slot="badge"][data-state="..."]` for badge states; `theme.badge + ' ' + badgeState`
for preview badges). The duplicated `flex flex-col gap-1` slots (`heading`, `field`, `dedupe`,
`previewHeader`) are now isolated by selector: removing `[class]="theme.field"` leaves the
`[data-slot="field"]` element without the tokens and the assertion fails.

Mutation proof (jsdom harness evaluating the real template bindings against the real `theme.ts`;
baseline 43/43 assertions pass, 43/43 slot mutations caught). On-disk mutations, restored by
sha256:

```
B12 html field binding removed -> exit 1, restored=true
   FAIL baseline B12 memory-skills [data-slot="field"]: [data-slot="field"] missing flex
B12 html dedupe binding removed -> exit 1, restored=true
   FAIL baseline B12 memory-skills [data-slot="dedupe"]: [data-slot="dedupe"] missing flex
B12 html preview-header binding removed -> exit 1, restored=true
   FAIL baseline B12 memory-skills [data-slot="preview-header"]: [data-slot="preview-header"] missing flex
B12 theme error-300 -> error-400 -> exit 1, restored=true
   ✕ keeps AA-safe dark contrast pairs and focus outlines on the B12 themes
B12 theme primary-200 -> primary-400 -> exit 1, restored=true
   ✕ keeps AA-safe dark contrast pairs and focus outlines on the B12 themes
B12 theme focus outline primary-300 -> primary-400 -> exit 1, restored=true
   ✕ keeps AA-safe dark contrast pairs and focus outlines on the B12 themes
```

Added a `data-slot` paragraph line to `harness-memory-skills/README.md` for the new hooks.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b12-standards|b16-standards)" --runInBand --verbose` -> `Test Suites: 2 passed, 2 total; Tests: 18 passed, 18 total` (`b12-standards` 9/9, `b16-standards` 9/9).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 17 passed, 18 total; Tests: 2 failed, 173 passed, 175 total`; only accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 43 `ERROR` blocks outside B12/B16; grep for the 11 B12/B16 folder paths -> 0 matches.
- `./node_modules/.bin/eslint` on the changed TS/spec/test files -> exit 0, zero diagnostics.
- `git diff --check -- <B12 paths>` -> clean.
- Visual verification: `not visually verified` (accepted environment; build emits no bundle; dev server 4210 untouched).

## Files changed (B12)

- `src/ui/harness/graph/run-graph-mini/theme.ts`
- `src/ui/harness/memory/harness-memory-skills/README.md`
- `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.html`
- `src/ui/harness/memory/harness-memory-skills/harness-memory-skills.component.spec.ts`
- `src/ui/harness/memory/harness-memory-skills/theme.ts`
- `src/ui/harness/workspaces/harness-workspaces-list/theme.ts`
- `tests/unit/frontend/harness-ui/b12-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B12-IMPLEMENTER-REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B12-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B12 review round 1" --only --pathspec-from-file`),
only the paths above. The commit verification output (`git log --oneline -3`,
`git status --short -- <folders>`) is quoted in the final implementer report.

### Tokens

- implementer B12 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
