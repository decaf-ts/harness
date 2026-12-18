# Harness UI token layer, for-angular element fixes and primitives — flow report

**Base commit:** f8b6c20574f461d2c20188bf0e6e72fdfb2e1f69

## Playbook

feature

## Route

spec — a feature touching more than 10 files (the token layer, 69 `src/ui/**` template files,
the conditional `src/ui/primitives` move, docs and tests): spec-lean schema, `plan.md` +
`checks.md`, both validators exit 0. The base working tree carries 77 owner-modified/untracked
files (the `--dsw-` -> `--dcf-` rename in `src/ui/**`, `variables.css` renamed from
`harness-variables.css`, styles docs, the analysis note); they were read as-is and never staged,
reverted or committed by this planner run.

## Decision

Chosen shape: **the owner's single-entry layering plus the owner's harness token naming** —

1. `src/ui/harness/styles/variables.css` is the ONE harness stylesheet entry: it imports the
   for-angular token/style CSS first (`main.no-core.scss`, `theme/overrides/ionic.scss`),
   then `tokens.css`, then overrides every mapped for-angular variable **by its for-angular name**
   with `var(--dcf-harness-<slug>)`; `src/frontend/angular.json` removes the two direct
   for-angular entries and registers only `"../ui/harness/styles/variables.css"` in their place
   (`src/tailwind.css` stays first; `src/global.scss` and `src/theme/variables.scss` stay after).
2. `tokens.css` holds the user-suggestion VALUES under harness-scoped names
   `--dcf-harness-<role-name>`, where `<role-name>` follows the for-angular variable vocabulary
   (owner, verbatim: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for
   angular)"): `--dcf-content-background` -> `--dcf-harness-content-background`,
   `--dcf-card-background` -> `--dcf-harness-card-background`, `--color-gray-900` (if mapped) ->
   `--dcf-harness-color-gray-900`; user-suggestion tokens with no for-angular role become new
   `--dcf-harness-*` tokens named by the same rule. The rename of `tokens.css` content from
   `--dcf-<role-name>` to `--dcf-harness-<slug>` is part of slice S1 through the deterministic
   `evidence/TOKEN-MAP.md` Tables A (125 mapped for-angular-derived harness names) and B (431 new
   harness tokens); 204 for-angular names (Table C) stay unchanged. The owner edits the look by
   editing `--dcf-harness-*` values.

This supersedes the first planner design (a harness entry registered LAST beside the for-angular
entries with `tokens.css` imported first, and `tokens.css` overriding for-angular names directly)
and closes the previous open question on references vs literals. The owner corrected the entry
verbatim — "posso apenas importar em harness e importar de harness em frontend" — and then
decided the naming: `var(--dcf-harness-<role-name>)`. `evidence/PROPOSALS.md` is kept as the
historical proposal set; its entry/registration fork and the P2-vs-P1 argument that rested on two
import points are withdrawn.

Judged against the rubric (right boundary, blast radius, testability, smallest diff):

- **Right boundary**: the frontend has one import point for tokens (`variables.css`); inside it
  the for-angular layer loads first, then the catalogue, then the overrides. The for-angular
  name is always the consumer-facing name; `--dcf-harness-*` is the single owner-editable value
  namespace in `tokens.css`.
- **Naming rule (written in `evidence/TOKEN-MAP.md` Rule N1/N2)**: for a mapped for-angular
  variable `--X`, harness name = `--dcf-harness-` + `X` with leading `--` and a leading `dcf-`
  removed. Applies to palette/scales, semantic tokens, aliases, radius, spacing, typography,
  shadow, motion and gen-ui names; user-suggestion-only tokens keep their role name under
  `--dcf-harness-`. One harness token per mapped for-angular variable; values resolved literally
  in `tokens.css` (light on `:root`, dark on `.dcf-palette-dark`; formulas stay `color-mix` over
  harness names).
- **No same-name collision anymore**: `tokens.css` declares only `--dcf-harness-*`, so
  `variables.css` explicitly overrides each mapped for-angular variable and no for-angular
  declaration is clobbered by a shared namespace.
- **Blast radius**: `variables.css` (imports header + 125 mapped override names), `tokens.css`
  (rename 491 `--dcf-*` to 556 `--dcf-harness-*` names from Tables A/B in S1), one
  `angular.json` `styles` edit (two for-angular entries -> one harness entry), one README update,
  the Jest test file; no app CSS (`global.scss`, `tailwind.css`, `theme/variables.scss`) touched,
  no Tailwind `@theme` edit, no for-angular edit.
- **Testability**: plain CSS/JSON reads in Jest (imports, cascade order in the compiled CSS,
  resolved light/dark values, harness-name join, WCAG ratios) plus the Angular build output.
- **Import mechanics verified** (`evidence/TOKENS-TODAY.md` §2.1): Angular's global-styles bundler
  runs every entry through `@tailwindcss/postcss` (`.postcssrc.json`) and Sass for `.scss`
  targets. Plain `@import "@decaf-ts/for-angular/assets/main.no-core.scss";` fails in Tailwind's
  PostCSS plugin (`CssSyntaxError ... main.no-core.scss:24:1: Invalid declaration: // @use ...`);
  `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");` and
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");` pass through
  Tailwind untouched, resolve through `node_modules/@decaf-ts/for-angular` (exports
  `"./assets/*"`) and are compiled by Angular's Sass plugin; `@import "./tokens.css";` is inlined
  by Tailwind at its position. Probe output order: main.no-core -> ionic -> tokens.css ->
  overrides.
- **Order consequence**: the harness entry sits where `main.no-core.scss` was (index 1 after
  `src/tailwind.css`), so `ionic.scss` now loads before `src/global.scss` (previously after; no
  conflicting property — `global.scss` still overrides main.no-core's scrollbar `*` rules and
  sets `body` background, which `ionic.scss` does not declare), and `src/theme/variables.scss`
  still loads after the harness entry, so its Montserrat `--dcf-default-dynamic-font` shadows the
  harness mapping of that name in the app (flagged).
- **Owner addition — batch B11**: "ngx-decaf-dsw- vira ngx-decaf-agent-". The four `dsw-*` agent
  shells (`dsw-composer-shell`, `dsw-session-header`, `dsw-settings-drawer`, `dsw-sidebar`) are
  renamed to `ngx-decaf-agent-*` selectors, `DcfAgent*` classes, `agent-*` folders/files
  (`git mv`), `Agent*` theme types/markers, `dcf-agent-*` scss hooks, `agent.<suffix>.*` i18n
  keys and updated READMEs/specs (`evidence/DSW-RENAME.md`; collision check: only
  `ngx-decaf-agent-chat` exists, all four names are free). B11 runs after S1 (shared
  `variables.css` `ngx-decaf-agent-sidebar` block) and after the owner commits the 7 uncommitted
  files in the four folders. Other `dsw` debt (plugin `--dsw-alias-*`, stale INVENTORY/README
  paths, e2e prose) stays in `TICKET-18-12-2026-03`.
- **Tailwind 4 constraint**: verified in `dist/client2/browser/styles.css` that `@theme inline`
  scales compile to `var(--dcf-color-primary, #5b2ecc)` expressions (runtime-overridable) and
  `@theme` literals compile to `:root` vars referenced by utilities; only inline literals
  without `var()` (`.animate-slide-top`) are baked and stay as compiled. No `@theme` rebuild.

`DECISION FLAGGED FOR REVIEW: single harness entry registered in angular.json in place of the two for-angular entries (styles = src/tailwind.css, ../ui/harness/styles/variables.css, src/global.scss, src/theme/variables.scss) vs keeping the for-angular entries and adding the harness entry separately — owner correction "posso apenas importar em harness e importar de harness em frontend" fixes the single-entry design; consequence: ionic.scss moves before src/global.scss and src/theme/variables.scss still wins on --dcf-default-dynamic-font (Montserrat remains the app font).`

`DECISION FLAGGED FOR REVIEW: @import url("...") for the two SCSS sheets in variables.css vs plain @import "..." — verified plain @import fails in @tailwindcss/postcss (SCSS syntax error); url() is left to esbuild + Angular Sass. The imported targets remain the for-angular assets angular.json registered today.`

`DECISION FLAGGED FOR REVIEW: naming rule for the harness tokens — Rule N1 (for a mapped for-angular variable --X, harness name --dcf-harness-<slug> with leading -- and a leading dcf- stripped, one harness token per mapped variable) + Rule N2 (user-suggestion tokens with no for-angular role keep their role name under --dcf-harness-) vs collapsing several for-angular names that share a US value onto one harness token — the one-per-variable rule matches the owner's examples (--dcf-content-background -> --dcf-harness-content-background, --dcf-card-background -> --dcf-harness-card-background) and keeps every consumer-facing name directly editable; the cost is duplicated values across harness tokens that share a US source (accepted; values resolved literally in tokens.css).`

`DECISION FLAGGED FOR REVIEW: the tokens.css content rename from --dcf-<role-name> to --dcf-harness-<slug> is part of slice S1 (Tables A/B: 125 mapped derived names + 431 new harness tokens; 204 for-angular names unchanged) vs renaming in a later slice — the owner decision fixes the names and the single S1 slice keeps tokens.css, variables.css and their checks green together; precondition: the owner's uncommitted prefix rename/commit of tokens.css and variables.css lands first.`

`DECISION FLAGGED FOR REVIEW: --dcf-alias-text-tertiary -> var(--dcf-harness-alias-text-tertiary) (US muted-foreground, 6.26:1 light / 7.14:1 dark) vs US --dcf-color-text-passive (3.49:1 / 2.71:1, below AA) — AA-safe text roles win; --dcf-alias-text-disabled keeps the text-passive value for inactive controls only.`

`DECISION FLAGGED FOR REVIEW: --dcf-default-dynamic-font -> var(--dcf-harness-default-dynamic-font) (user-suggestion stack) vs keeping Montserrat as the app font — the harness mapping is written, but src/frontend/src/theme/variables.scss loads after the harness entry and still declares Montserrat in the app; the owner's app file is untouched, so approve keeping Montserrat or allow a follow-up edit to that app file.`

`DECISION FLAGGED FOR REVIEW: primitives move — copy for-angular src/primitives into src/ui/primitives with @harness/primitives alias (conditional slice S-PRIM) vs keep consuming @decaf-ts/for-angular/primitives / leave it — same-commit creation with slots and the src/ui/slots copy precedent support the move (evidence/PRIMITIVES.md); the owner must confirm and S-PRIM runs only if accepted.`

`DECISION FLAGGED FOR REVIEW: batch B11 renames selector + class + folder/file + theme types + slot markers + i18n keys + dcf-dsw-* scss hooks together (recommended, consistent rename) vs renaming only the selector — renaming everything avoids two vocabularies (ngx-decaf-agent-* selectors still carrying DcfDsw/folders/dsw classes) and satisfies the AGENTS.md dsw- rule; the cost is a larger mechanical diff (315 occurrences in the four folders, git mv for 4 folders/files) and an i18n key move (agent.dsw.* -> agent.sidebar/session/composer/settings.*, no collision with agent.chat/agent.terminal).`

`DECISION FLAGGED FOR REVIEW: raw US status colours --dcf-color-success (3.16:1) and --dcf-color-status-in-review (3.05:1) stay reference-faithful and are not used as normal text on light surfaces; status text uses the --dcf-alias-state-*-strong mixes (>= 7.18:1 light / 8.23:1 dark) — changing the reference values would break the "values copied verbatim from the reference" rule of tokens.css.`

## Throughput

- Blocking first steps: owner commits the `--dcf-` -> `--dcf-` rename of `tokens.css` and the
  renamed `variables.css`; then slice S1 (token layer: `variables.css` importing the for-angular
  sheets then `tokens.css` then the `var(--dcf-harness-*)` overrides, `tokens.css` renamed per
  TOKEN-MAP Tables A/B, `angular.json` single entry, README, the Jest checks) must land before
  any element batch and before B11 (shared `variables.css`), so screenshots capture the new look.
  The owner must also commit the 7 uncommitted files in the four `dsw-*` folders before B11 runs.
- Independent workstreams: batches B1–B10 touch disjoint files (`evidence/ELEMENTS.md` §4) and
  run in parallel in the same worktree with per-batch commits; B11 (`evidence/DSW-RENAME.md`) is
  sequential after S1; S-PRIM is independent and conditional.
- Shared mutable state: `src/ui/harness/styles/variables.css`, `src/frontend/angular.json`,
  `src/ui/harness/styles/README.md` and `tests/unit/frontend/harness-ui/**` are owned by S1;
  B11 edits one block of `variables.css` (`ngx-decaf-dsw-sidebar` -> `ngx-decaf-agent-sidebar`)
  and the i18n catalogues, so it runs after S1 and touches no batch file. `tokens.css` is
  edited only in S1 (owner rename per TOKEN-MAP).
- Smallest safe decomposition: one implementer does S1 then B1–B10 then B11 sequentially
  (acceptable); several implementers can take B1–B10 in parallel because the file sets are
  disjoint; B6 (workflow/board/graph editors), B9 (`genui-node`, 24 controls + table) and B11
  (four-component rename) are the highest-risk batches; S-PRIM is one small slice.

## Baseline gates

Measured at base `f8b6c20` + owner's working tree (`evidence/baseline-ng-build.log`):

| Gate                       | Command                                                                                                             | Result at base                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| typecheck (library/server) | `npx tsc -p tsconfig.json --noEmit`                                                                                 | exit 0                                                                                                                                                 |
| Angular build              | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)`                                 | exit 0, 0 errors, warnings only (NG8107 in `harness-prompt-eval.page.ts:143-144`), 8.449 s                                                             |
| typecheck (Angular app)    | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`                                                          | **red at base**: 249 errors, all TS6059 `rootDir` (files under `../ui/**` and `../shared/**` outside `src/frontend`); pre-existing, not a feature gate |
| lint scoped                | `npx eslint src/ui/harness`                                                                                         | **red at base**: 16 errors / 15 files (`@angular-eslint/component-class-suffix` 10, unused vars 5, no-output-native 1)                                 |
| lint scoped                | `npx eslint src/ui/agent` / `src/ui/gen-ui` / `src/ui/slots`                                                        | 17 errors / 2 errors + 1 warning / 0                                                                                                                   |
| lint app                   | `npx eslint src/frontend/src`                                                                                       | **red at base**: config fails to load (angular-eslint not installed)                                                                                   |
| lint new tests             | `npx eslint tests/unit/frontend/harness-ui --no-error-on-unmatched-pattern`                                         | exit 0 at base (no files yet)                                                                                                                          |
| scoped tests               | `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/primitives" --runInBand` | 8 tests pass (`field-projection.test.ts`)                                                                                                              |
| full suite                 | `npm run test:unit`                                                                                                 | not run (long suite; not required for the scoped baseline)                                                                                             |

Base problem: repurposed as `TICKET-18-12-2026-03-harness-ui-pre-existing-token-and-class.md`
(pre-existing undeclared `--dcf-*` refs outside `variables.css`, 12 dangling `--dcf-alias-*`,
class-prefix debt, doc drift).

## Files

Spec, prompts and evidence written by the planner (all under
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/`):

- `plan.md`, `checks.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`, `REPORT.md`
- `evidence/TOKENS-TODAY.md`, `evidence/TOKEN-MAP.md`, `evidence/ELEMENTS.md`,
  `evidence/ELEMENTS-scan.json`, `evidence/DSW-RENAME.md`, `evidence/PRIMITIVES.md`,
  `evidence/PROPOSALS.md`, `evidence/baseline-ng-build.log`

Out-of-scope artifact: `workdocs/ai/artifacts/TICKET-18-12-2026-03-harness-ui-pre-existing-token-and-class.md`.

Expected implementation files (guides, never restricts — see `IMPLEMENTER-PROMPT.md`
`## Files to change`): `src/ui/harness/styles/variables.css`,
`src/ui/harness/styles/README.md`, `src/frontend/angular.json`,
`tests/unit/frontend/harness-ui/*.test.ts`, the 69 `src/ui/**` files in `evidence/ELEMENTS.md`
§4, their sibling specs/theme files, `evidence/screens/<batch-id>/*`, and conditionally
`src/ui/primitives/**`, `src/frontend/tsconfig.json`,
`tests/unit/frontend/primitives/field-projection.test.ts`.

## Complexity

8 — a 69-template UI refactor plus a CSS token layer that must override for-angular for both
component families in light/dark, a four-component `dsw-*` -> `ngx-decaf-agent-*` rename with
its i18n keys and shared token-sheet selector, WCAG/cascade risk and owner-blocked
preconditions; parallel disjoint batches reduce wall time but verification (build, screenshots,
grep, AA) is broad.

## Tokens

- planner: not available
