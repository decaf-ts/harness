# S1 reviewer report — harness UI token layer

Reviewer task: slice S1 only (AC 1–14, AC 26–30, S1 parts of AC 44–46) on
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/` per `REVIEWER-PROMPT.md`.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`, head `73ef8b0`
  (`DECAF-895 refactor(ui-harness): wire the harness token layer`)
- Base for the slice: `db960b8` (spec base `11ac144`); working tree clean
- S1 commit files: `src/frontend/angular.json`, `src/ui/harness/styles/{README.md,tokens.css,variables.css}`,
  `tests/unit/frontend/harness-ui/tokens-css.test.ts` (new), `REPORT.md`, `checks.md`,
  `evidence/S1-IMPLEMENTER-REPORT.md` (new)
- Commits between spec base and head: `e0e9955` (planner spec round 2), `430d6d6` (handoff doc),
  `db960b8` (owner `AGENTS.md` "Project docs" edit, separate commit), `73ef8b0` (S1)
- The whole `git diff 11ac144..HEAD` and `git status --porcelain` were read, not the report alone.
- S2/S3/S4 batches, B0–B18, B11 and the S2/S3/S4 test files are out of scope for this run and are
  not reported missing.

## Gates at head

Evidence saved in `evidence/review-head-2026-12-18.txt`.

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | exit 0 |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | **exit 1**, 3 TS errors — environment finding (below) |
| Scoped eslint | `./node_modules/.bin/eslint tests/unit/frontend/harness-ui --no-error-on-unmatched-pattern` | exit 0 |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 37 passed, 2 failed (C1/C10 compiled-CSS assertions: `ENOENT dist/client2/browser/styles.css`, consequence of the build env failure) |
| Angular app tsc | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.app.json --noEmit)` | exit 2: 249 pre-existing TS6059 + 1 TS2344 (same symlink clash) |
| Primitives (unchanged) | `jest --testPathPatterns="tests/unit/frontend/primitives" --runInBand` | 8 passed; `tests/unit/frontend/primitives` and `src/frontend/tsconfig.json` unchanged vs `11ac144` |
| Accessibility baseline | `a11y_scanner.py src/ui --format text` | 495 issues (9 critical / 381 serious / 105 moderate), identical to planner baseline |
| Accessibility styles | `a11y_scanner.py src/ui/harness/styles --format text` | 6 issues, all `landmarks`; triaged false positives |

### Environment finding (not an S1 defect, per task note)

The `node_modules/@decaf-ts/for-angular` symlinks (root and `src/frontend/node_modules`) point to
`/home/demerson/development/pdm/decaf/for-angular/dist/lib`. Resolving from that path yields
`/home/demerson/development/pdm/decaf/decaf-ts/for-angular/node_modules/@decaf-ts/core@1.1.0`
(via `createRequire('/home/demerson/development/pdm/decaf/for-angular/dist/lib/x.js').resolve('@decaf-ts/core')`)
and `@decaf-ts/decorator-validation@1.26.1`, while the harness tree has `@decaf-ts/core@1.1.2`
and `@decaf-ts/decorator-validation@1.26.2`. The two copies of the `Model` type are incompatible,
so `ng build --configuration development` exits 1 with:

```
ERROR TS2322: Type 'Model<false>' is not assignable to type 'string | Model<false> | undefined'.
  Type 'Model<false>' is missing the following properties from type 'Model<false>': isTransient, segregate
  src/app/components/main/main.component.html:22:13 (MainComponent)
ERROR TS2344: Type 'ShellModel' does not satisfy the constraint 'Model<false>'.
  Type 'ShellModel' is missing the following properties from type 'Model<false>': isTransient, segregate
  src/app/components/shell/root-shell.component.ts:139:58
ERROR TS2322: Type 'string | Model<false>' is not assignable to type 'string | Model<false> | undefined'.
  Type 'Model<false>' is missing the following properties from type 'Model<false>': isTransient, segregate
  ../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46:33
```

The `dist/client2/browser` output is empty after the failure, so the Jest assertions that read
`dist/client2/browser/styles.css` ([C1] compiled cascade order and [C10] compiled
`.bg-primary-500`) fail with `ENOENT` at head. No S1-changed file is involved (S1 touched no app
TS/HTML). The task note says to report this as an environment finding and keep reviewing what
runs; the compiled-CSS portions of AC 1 (cascade in `dist`) and AC 10 (compiled `.bg-primary-500`)
could not be executed at head. The source-level parts of C1/C10 were verified independently
(`angular.json` styles exact; zero `@theme` in both harness sheets; S1 did not edit any Tailwind
theme source).

## Slice S1 verification

Independent script checks plus the Jest suite:

- **AC 1** (partly env-blocked): `src/frontend/angular.json` `projects.harness-client.architect.build.options.styles`
  is exactly `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]`;
  no direct `node_modules/@decaf-ts/for-angular/assets/...` style entry (the remaining `assets`
  globs copy `icons-sprites.svg` / images, not styles). Compiled cascade order not runnable (env).
- **AC 2**: first non-comment statements of `variables.css` are the three imports in order
  (`@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`,
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`,
  `@import "./tokens.css";`).
- **AC 3 / 30**: all 125 Table A for-angular names are declared in `variables.css` as
  `--<for-angular-name>: var(--dcf-harness-<Rule N1 slug>);` in every declaration (140 declarations
  across all blocks where those names appear; selector/block membership unchanged vs base). Zero
  user-suggestion literals. Table C: 204 names remain byte-identical to `11ac144` with zero harness
  overrides (independent check of all 329 unique variable names: 354 declarations at base and head,
  no selector list differences).
- **AC 4 / 27**: `tokens.css` has only two blocks (`:root` 548 declarations,
  `.dcf-palette-dark` 245 declarations); every declaration is `--dcf-harness-*`; zero bare
  `--dcf-*`, zero `--dcfh-*`, zero old `var(--dcf-*)` chains; the only non-harness `var()` is the
  external `--ao-window-zoom` with fallback `1`.
- **AC 5 / 6**: light values resolve to `oklch(0.985 0 0)`, `oklch(1 0 0)`, `oklch(0.985 0 0)`,
  `oklch(0.24 0 0)`, `oklch(0.18 0 0)`; dark values resolve to `oklch(0.210 0.002 250)`,
  `oklch(0.250 0.002 250)`, `oklch(0.210 0.002 250)`, `oklch(0.900 0.002 250)`,
  `oklch(0.970 0.002 250)`; zero `prefers-color-scheme` in either harness sheet.
- **AC 7 / 29**: all 14 named text/surface pairs (10 harness pairs + 4 `state-*-strong`
  `color-mix(in srgb, state 55%, text-primary)` pairs) compute >= 4.5:1 in light and dark from
  the `tokens.css` values. Independent values match `evidence/TOKEN-MAP.md` for the pairs listed:
  18.01/16.25, 18.81/14.67, 18.81/12.50, 17.14/17.24, 6.26/7.14, 6.54/6.45, 15.08/13.15, 7.90/5.15.
- **AC 8**: `--dcf-alias-text-tertiary` = `var(--dcf-harness-alias-text-tertiary)` (muted-foreground
  `oklch(0.48 0 0)` / `oklch(0.720 0.002 250)`); `--dcf-alias-text-disabled` =
  `var(--dcf-harness-alias-text-disabled)` (text-passive `oklch(0.62 0 0)` / `oklch(0.48 0 0)`).
- **AC 9**: no `--dcf-alias-text-*` declaration maps to or resolves to the success/in-review
  colours on the light theme.
- **AC 10** (partly env-blocked): zero `@theme`/`@theme inline` blocks in `tokens.css` and
  `variables.css`; compiled `.bg-primary-500` assertion could not run (env build failure).
- **AC 11**: `variables.css` declares `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)`;
  `src/frontend/src/theme/variables.scss` still declares Montserrat and loads after the harness
  entry (flagged).
- **AC 12**: `src/frontend/src/global.scss`, `tailwind.css`, `theme/variables.scss` have zero
  changed lines vs `11ac144`.
- **AC 13**: `README.md` documents the single entry in place of the two for-angular entries, the
  three-import layering, `tokens.css` under `--dcf-harness-*`, and points at `TOKEN-MAP.md`; the
  "not wired anywhere yet" wording is removed.
- **AC 14**: precondition verified at base `11ac144`: commit in history, owner paths clean,
  `variables.css` tracked, `tokens.css` had 491 distinct `--dcf-*` names, 0 `--dcfh-`, 0
  `--dcf-harness-`. The implementer's recorded start-of-run greps match the base state.
- **AC 26 / 28**: join holds — every declared `--dcf-harness-*` is referenced by `variables.css`
  or listed in Table B (0 orphans), every `var(--dcf-harness-*)` in `variables.css` resolves (118
  referenced names, 0 dangling). All 548 tokens have `:root` light values and a resolved dark
  value; explicit `.dcf-palette-dark` declarations exist exactly for the 245 tokens whose dark
  differs (0 missing, 0 mismatches, 0 redundant). All 548 light/dark values match the first-row
  `evidence/TOKEN-MAP.md` Tables A+B values (the two conflicting radius rows are handled as
  flagged below).
- **AC 44–46 (S1 parts)**: contrast verified (above); skills rerun — global `accessibility-audit`
  (`a11y_scanner.py` + `contrast_checker.py`), boosters `fixing-accessibility`/`baseline-ui`
  reviewed; S1 changes no templates or motion, only CSS tokens. Scanner on
  `src/ui/harness/styles` reports 6 `landmarks` findings at `tokens.css:1`/`variables.css:1`; all
  are false positives (HTML document-structure rules applied to plain CSS token sheets), triaged
  line-accurately. Zero real Critical/Serious issues in changed files; repo-wide `src/ui` scan
  unchanged at 495 baseline issues.

### Tests exist and assert their claims

`tests/unit/frontend/harness-ui/tokens-css.test.ts` holds `[C1]`–`[C14]` and `[C25]`–`[C30]`
(39 assertions). Each named test exists and asserts its stated claim; `[C1]`/`[C10]` each have a
source/config assertion that passes and a compiled-CSS assertion that fails only due to the
missing build artifact recorded above. Notes on strength (non-blocking, actual state verified
independently): `[C3]` does not compare block membership to base, `[C14]` does not assert the
base-`11ac144` 491-name precondition inside the test, and `[C25]` scans `src/ui` +
`src/frontend/src` rather than all of `src/`. Independent checks confirmed every one of those
claims holds at head (all `src/` has zero forbidden path references).

## Out-of-scope and diff checks

- `tokens.css`: only the `--dcf-harness-*` rename from Tables A/B (values match the map; comment
  rewrites; 7 `--ao-code-*` advisory comments dropped, flagged by implementer).
- `src/frontend/src/theme/variables.scss` untouched (Montserrat stays in the app).
- Owner `AGENTS.md` edit: present in separate commit `db960b8` ("update", 19:02) before S1
  `73ef8b0` (19:23); S1 commit does not stage, revert or reformat it.
- No `src/ui/primitives/**`, no `@harness/primitives` alias, no primitives import, no `tsconfig`
  change, no `tests/unit/frontend/primitives` change.
- Zero references to `/home/demerson/development/pdm/decaf/for-angular` or `upstream/deepseek`
  under `src/**` (grep over all of `src/`; also asserted by `[C25]` for `src/ui` and
  `src/frontend/src`).
- Read-only for-angular repo: `git -C /home/demerson/development/pdm/decaf/for-angular status
  --porcelain` shows pre-existing local modifications (`src/assets/core.css`, workdocs skill
  files). Their mtimes are 2026-12-17 22:29 and 2026-12-18 17:37 (-0300), before the S1 work
  (commit 19:23 / build report 22:22Z = 19:22 -0300); no evidence of a task write there.

## Documentation check (documented symbols)

No TypeScript/API signature changed in S1. Updated doc comments/sections checked:
- `src/ui/harness/styles/tokens.css`: header comment (harness naming, single value catalogue,
  resolved literals, `--ao-window-zoom` external fallback), section comments (Colour, Radius,
  Spacing, Typography, Shadow, Motion, Layout, Mapped formula aliases), dark-palette comment.
- `src/ui/harness/styles/variables.css`: header comment (single entry, import layering, Table C
  unchanged, TOKEN-MAP pointer), gen-ui palette block comment, harness view aliases block comment.
- `src/ui/harness/styles/README.md`: single-entry/layering sections, naming rule, sources,
  "Adding a variable later".
No stale "not wired anywhere yet", "step 1", for-angular-exact-value or Unresolved wording remains
in the changed docs.

## Token report

Blocking finding below: the implementer's `## Tokens` line is missing from `REPORT.md` (only the
planner line exists). My own token counts: not available.

## Blocking findings

1. **Missing implementer `## Tokens` line in `REPORT.md`** (Common rules §2).
   - Command run at head:
     `grep -n '^## Tokens' -A3 workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
   - Output at head:
     ```
     230:## Tokens
     231-
     232-- planner: not available
     ```
   - Required output: the implementer's token report line under `## Tokens` in `REPORT.md`
     ("The implementer's `## Tokens` line must be present in `REPORT.md`; a missing or estimated
     token report is a finding."). No implementer token line exists in `REPORT.md` or
     `evidence/S1-IMPLEMENTER-REPORT.md`.

## Notes (non-blocking)

- **Environment finding**: `ng build --configuration development` fails on the owner-set
  for-angular symlink dependency clash (`@decaf-ts/core@1.1.0` / `decorator-validation@1.26.1`
  resolved through `dist/lib` vs harness `1.1.2`/`1.26.2`); C1/C10 compiled-CSS tests fail with
  `ENOENT dist/client2/browser/styles.css` as a result. Per task note this is not an S1 defect;
  compiled cascade order and compiled `.bg-primary-500` remain unverified at head.
- **Flagged decision on Table A radius conflict**: `evidence/TOKEN-MAP.md` has two conflicting
  rows for `--dcf-harness-radius-md` (`calc(0.625rem * 0.8)` from `--dcf-radius-md` / for-angular
  `--dcf-radius-md` vs `calc(0.625rem * 0.6)` from `--dcf-radius-sm` / for-angular `--radius-md`)
  and similarly for `--dcf-harness-radius-sm` (`0.6` vs `0.4`). Implementer followed first-row /
  US-name-aligned values (`radius-md = 0.8`, `radius-sm = 0.6`) and flagged it; surfaced in
  `REPORT.md`, not silently reversed. Needs owner/planner confirmation if the other rows were
  intended.
- `evidence/TOKEN-MAP.md` WCAG table lists warning-strong ratios 7.63 light / 7.26 dark; computed
  from the resolved harness values they are 9.58 light / 8.95 dark. Both pass AA; the table entry
  appears stale (planner evidence), no delivery impact.
- Implementer report says "141 declarations of the 125 Table A for-angular names" and "213 Table C
  declarations"; actual counts are 140 Table A declarations and 214 Table C declarations (354
  total, unchanged). Report wording only.
- `checks.md` S1 rows are already pre-marked `✓` by the planner; C1/C10 compiled proofs actually
  fail at head because of the environment build failure.
- Live scenario not run: S1 changes only the token layer, the dev server on port 4210 belongs to
  the owner and must not be touched, and the Angular build fails on the environment clash, so no
  compiled CSS or screenshots were produced.
- No `evidence/screens` for S1 (implementer notes visual verification is deferred to S2/S3
  batches); acceptable for a token-only slice.

VERDICT: CHANGES REQUESTED
STATUS: DONE
