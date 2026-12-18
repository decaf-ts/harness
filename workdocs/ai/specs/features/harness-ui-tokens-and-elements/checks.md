# Harness UI token layer, for-angular element fixes and primitives - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)`; `npx eslint tests/unit/frontend/harness-ui --no-error-on-unmatched-pattern`
Run ui: `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
Run primitives: `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/primitives" --runInBand --verbose`
Plan: `workdocs/ai/specs/features/harness-ui-tokens-and-elements/plan.md`

36 checks in 3 slices · 4 one-way doors · 0 open, of which 0 block

`tests/unit/frontend/harness-ui/` (created by the implementer from these claims) holds
`tokens-css.test.ts` (`[C1]`-`[C14]`, `[C25]`-`[C30]`) — `[C31]`-`[C36]` live in `tests/unit/frontend/harness-ui/dsw-rename.test.ts` (static file/grep checks; B11), `native-elements.test.ts` (`[C15]`-`[C21]`) and
`primitives-state.test.ts` (`[C22]`-`[C24]`). The `Build:` line runs before the proofs; the
Angular build output `dist/client2/browser/styles.css` is read by `[C1]`, `[C10]` and `[C20]`.
`npx tsc -p tsconfig.json --noEmit` is green at the base; the Angular build is green at the base
(0 errors, `evidence/baseline-ng-build.log`); `npx eslint src/ui/**` and
`npx tsc -p src/frontend/tsconfig.app.json --noEmit` are red at the base (see `REPORT.md`), so
the scoped lint command covers the new test files only.

## Checks

### S1 - Harness token layer wired and overriding for-angular

**C1** - `angular.json` `styles` is exactly `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` with no direct `node_modules/@decaf-ts/for-angular/assets/...` entry, and the compiled `dist/client2/browser/styles.css` has the for-angular `--dcf-color-primary: #5b2ecc` before tokens.css `--dcf-harness-color-primary` and the `variables.css` mapped overrides after both (AC 1)(door 1)
Proof: run ui | ✓ [C1]

**C2** - `variables.css` begins with the three imports `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";` in that order as its first non-comment statements (AC 2)(door 1)
Proof: run ui | ✓ [C2]

**C3** - Every Table A for-angular variable name of `evidence/TOKEN-MAP.md` is declared in `variables.css` as `--<for-angular-name>: var(--dcf-harness-<slug>);` (Rule N1) with zero user-suggestion literal values for mapped variables (AC 3)(door 2)
Proof: run ui | ✓ [C3]

**C4** - `tokens.css` declares only `--dcf-harness-*` custom properties and `tokens.css`/`variables.css` contain zero `--dcf-` names and zero `--dcf-alias-`, `--dcf-specific-sidebar-fill`, `--dsw-` or `--dsl-g-` references (AC 4)(doors 2-3)
Proof: run ui | ✓ [C4]

**C5** - Light theme resolution: `--dcf-alias-surface-canvas` = `oklch(0.985 0 0)`, `--dcf-card-background` = `oklch(1 0 0)`, `--dcf-content-background` = `oklch(0.985 0 0)`, `--dcf-color-primary` = `oklch(0.24 0 0)`, `--dcf-alias-text-primary` = `oklch(0.18 0 0)` (AC 5)
Proof: run ui | ✓ [C5]

**C6** - Dark theme (`.dcf-palette-dark`) resolution: surface-canvas `oklch(0.210 0.002 250)`, card-background `oklch(0.250 0.002 250)`, content-background `oklch(0.210 0.002 250)`, color-primary `oklch(0.900 0.002 250)`, text-primary `oklch(0.970 0.002 250)`; zero `prefers-color-scheme` rules in `tokens.css` and `variables.css` (AC 6)
Proof: run ui | ✓ [C6]

**C7** - Every named text/surface pair in AC 7 computes to WCAG contrast at least 4.5:1 in both light and dark from the `tokens.css` literals (AC 7)
Proof: run ui | ✓ [C7]

**C8** - `--dcf-alias-text-tertiary` is `var(--dcf-harness-alias-text-tertiary)` (resolved muted-foreground value) and `--dcf-alias-text-disabled` is `var(--dcf-harness-alias-text-disabled)` (resolved text-passive value) (AC 8)
Proof: run ui | ✓ [C8]

**C9** - No `--dcf-alias-text-*` declaration resolves to `--dcf-color-success` or `--dcf-color-status-in-review` on the light theme (AC 9)
Proof: run ui | ✓ [C9]

**C10** - `tokens.css` and `variables.css` contain zero `@theme`/`@theme inline` blocks, and the compiled `.bg-primary-500` rule still reads `var(--dcf-color-primary` (AC 10)
Proof: run ui | ✓ [C10]

**C11** - `variables.css` declares `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)`; `src/frontend/src/theme/variables.scss` loaded after keeps Montserrat in the app (flagged) (AC 11)
Proof: run ui | ✓ [C11]

**C12** - `src/frontend/src/global.scss`, `src/frontend/src/tailwind.css` and `src/frontend/src/theme/variables.scss` show zero changed lines against base `f8b6c20` (AC 12)
Proof: run ui | ✓ [C12]

**C13** - `src/ui/harness/styles/README.md` states `variables.css` is the single entry registered in place of the for-angular entries, imports `main.no-core.scss` and `theme/overrides/ionic.scss` first then `tokens.css`, that `tokens.css` holds the values under `--dcf-harness-*` names, and points at `TOKEN-MAP.md`; the "not wired anywhere yet" wording is absent (AC 13)
Proof: run ui | ✓ [C13]

**C14** - Precondition check: `variables.css` is tracked by git and `tokens.css` has zero `--dcf-` declarations (owner prefix rename committed and S1 rename done) (AC 14)
Proof: run ui | ✓ [C14]

### S2 - Native elements replaced by for-angular components

**C15** - In all B1-B10 files, zero `<button` matches remain; each replaced control uses `ngx-decaf-button` with no native `(click)` left on it and the per-file `data-testid` count is not below the base count (AC 15)
Proof: run ui | ✓ [C15]

**C16** - In all B1-B10 files, only `type="hidden"` `<input` matches remain; no text/search/email/number/url/default/password/date/checkbox/radio/range native input remains, and the mapped library field selectors are used (AC 16)
Proof: run ui | ✓ [C16]

**C17** - In all B1-B10 files, zero `<textarea`, `<select`, `<label`, `<img` and `<fieldset` matches remain and `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-label`, `ngx-decaf-image`, `ngx-decaf-fieldset` appear in the files that had them (AC 17)
Proof: run ui | ✓ [C17]

**C18** - Every `<table` match left in a B1-B10 file is either absent or its file path is recorded in `REPORT.md` under `## Native leftovers` with a reason; zero unrecorded matches remain (AC 18)
Proof: run ui | ✓ [C18]

**C19** - Every remaining native tag in the B1-B10 files is within the allowed exception set (`a href`, `svg`, `canvas`, `div`, `span`, `form`, `details`, `summary`, `h1-h6`, `audio`, `video`, `iframe`, hidden input) and `src/ui/slots/**` has zero target elements (AC 19)
Proof: run ui | ✓ [C19]

**C20** - For every batch B1-B10: `evidence/screens/<batch-id>/` contains at least one `before-*.png` and one `after-*.png` per changed screen listed in `REPORT.md`, every batch `.html`/`.ts` file that has a sibling `*.component.spec.ts` at the base shows changes in that spec in the batch commit range, and the `Build:` Angular build is 0 errors (AC 20)
Proof: run ui | ✓ [C20]

**C21** - No B1-B10 template or `theme.ts` contains a class name starting with `dsw-` or `dcfh-` or a BEM `__`/`--` class token, and no per-file `data-testid` count decreased versus base `f8b6c20` (AC 21)
Proof: run ui | ✓ [C21]

**C31** - Batch B11 state: the four folders are `agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar` with `agent-*.component.{ts,html,scss,spec.ts}` (plus `agent-composer-slot.directive.ts`), selectors `ngx-decaf-agent-composer-shell`, `ngx-decaf-agent-session-header`, `ngx-decaf-agent-settings-drawer`, `ngx-decaf-agent-sidebar`, classes `DcfAgentComposerShellComponent`, `DcfAgentSessionHeaderComponent`, `DcfAgentSettingsDrawerComponent`, `DcfAgentSidebarComponent`, and zero `dsw-*` folders/files remain (AC 31)
Proof: run ui | ✓ [C31]

**C32** - Slot markers are `agentComposerAccessory`/`Dock`/`Tools`/`Footer`, `agentSessionHeaderLeading`/`Actions` and `agentSidebarBrand`/`Sessions`/`Footer` in the directive selector, templates, specs and READMEs; zero `dswComposer`, `dswSessionHeader` or `dswSidebar` remains (AC 32)
Proof: run ui | ✓ [C32]

**C33** - Zero `ngx-decaf-dsw-`, `DcfDsw`, `dswComposer`, `dswSessionHeader`, `dswSidebar`, `dcf-dsw-`, `dsw-settings-drawer-in` or `agent.dsw` identifiers remain under `src/`, `plugins/` or `tests/` (AC 33)
Proof: run ui | ✓ [C33]

**C34** - `en.json` and `pt.json` carry `agent.sidebar.*`, `agent.session.*`, `agent.composer.*` and `agent.settings.*` with the same values as the former `agent.dsw.*` keys; the four components and their specs reference the new keys with zero `agent.dsw` references left (AC 34)
Proof: run ui | ✓ [C34]

**C35** - The four renamed components declare the new `ngx-decaf-agent-*` selectors (the `@Dynamic()` registry key), the compiled app has 0 build errors, and `REPORT.md` records the four updated spec files as run or as blocked by `NG0203` (`BUG-17-12-2026-05`) (AC 35)
Proof: run ui | ✓ [C35]

**C36** - `src/ui/harness/styles/variables.css` selects `ngx-decaf-agent-sidebar` (zero `ngx-decaf-dsw-sidebar`), and `REPORT.md` records that the owner's uncommitted edits in the four folders were committed before B11 and that B11 ran after S1 (AC 36)
Proof: run ui | ✓ [C36]

### S3 - Conditional primitives move

**C22** - Primitives state is consistent: either `src/ui/primitives/{public-api.ts,ng-package.json,field-projection.ts,types.ts}` plus all five `primitive-{text,badge,stack,surface,model}/` folders exist and `src/frontend/tsconfig.json` maps `@harness/primitives`, or none of those paths exists and no alias is mapped (AC 22)(door 4)
Proof: run ui | ✓ [C22]

**C23** - When the move ran, `tests/unit/frontend/primitives/field-projection.test.ts` imports `src/ui/primitives/field-projection`, the projection suite passes, and the compiled app has 0 build errors (AC 23)(door 4)
Proof: run ui | ✓ [C23]
Proof: run primitives | ✓ projects exactly the visible decorated fields in decoration order

**C24** - When the move was rejected, zero files under `src/ui/primitives/` exist and no `@harness/primitives` alias is present (AC 24)(door 4)
Proof: run ui | ✓ [C24]

**C25** - Zero files under `src/ui/**` or `src/frontend/src/**` reference `/home/demerson/development/pdm/decaf/for-angular` or `upstream/deepseek` (AC 25)
Proof: run ui | ✓ [C25]

**C26** - Every `--dcf-harness-*` declared in `tokens.css` is referenced by a `var(--dcf-harness-*)` in `variables.css` or listed as a new harness token in `evidence/TOKEN-MAP.md` Table B, and every `var(--dcf-harness-*)` in `variables.css` resolves to a declaration in `tokens.css` (AC 26)
Proof: run ui | ✓ [C26]

**C27** - `tokens.css` contains zero `--dcf-` names and declares the 556 `--dcf-harness-*` names of `evidence/TOKEN-MAP.md` Tables A and B (125 + 431) with their light values on `:root` (AC 27)(doors 2-3)
Proof: run ui | ✓ [C27]

**C28** - Every mapped `--dcf-harness-*` token referenced by `variables.css` has a light value on `:root` and resolves to a dark value under `.dcf-palette-dark` (explicit dark declaration where light and dark differ) (AC 28)
Proof: run ui | ✓ [C28]

**C29** - Every mapped WCAG pair from C7 measures at least 4.5:1 in both themes when computed from the resolved `--dcf-harness-*` light/dark values (AC 29)
Proof: run ui | ✓ [C29]

**C30** - Table C for-angular variable names in `variables.css` remain unchanged (no `var(--dcf-harness-*)` override), and Table A names carry only `var(--dcf-harness-<slug>)` overrides with the Rule N1 slug (AC 30)
Proof: run ui | ✓ [C30]

## Coverage

| Set (size)                                 | Member -> proof                                                                                                                                                                                                                                                                                                                                                                                                             | Unproven |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Landing doors (4)                          | door 1 single entry+order C1 · door 2 harness namespace+naming rule C3 · door 3 tokens.css rename C27 · door 4 primitives alias C22                                                                                                                                                                                                                                                                                         | -        |
| Table A mapped for-angular variables (125) | C3, table-driven over all 125 (125)                                                                                                                                                                                                                                                                                                                                                                                         | -        |
| Table B new harness tokens (431)           | C26, table-driven over all 431 (431)                                                                                                                                                                                                                                                                                                                                                                                        | -        |
| harness token declarations (556)           | C27, table-driven over all 556 (556)                                                                                                                                                                                                                                                                                                                                                                                        | -        |
| mapped override targets (125)              | C28, table-driven over all 125 (125)                                                                                                                                                                                                                                                                                                                                                                                        | -        |
| wired contract files (6)                   | angular.json C1 · variables.css C2 · tokens.css C14 · README.md C13 · app CSS untouched C12 · compiled styles.css C1, C10                                                                                                                                                                                                                                                                                                   | -        |
| light/dark resolved variables (10)         | surface-canvas light C5 · card-background light C5 · content-background light C5 · color-primary light C5 · text-primary light C5 · surface-canvas dark C6 · card-background dark C6 · content-background dark C6 · color-primary dark C6 · text-primary dark C6                                                                                                                                                            | -        |
| WCAG text/surface pairs (14)               | foreground/bg C7 · foreground/card C7 · foreground/popover C7 · foreground/sidebar C7 · secondary/bg C7 · secondary/card C7 · tertiary/bg C7 · tertiary/card C7 · on-accent/primary C7 · on-danger/danger C7 · state-success-strong/bg C7 · state-warning-strong/bg C7 · state-danger-strong/bg C7 · state-info-strong/bg C7                                                                                                | -        |
| target native tags (8)                     | button C15 · input C16 · textarea C17 · select C17 · label C17 · img C17 · fieldset C17 · table C18                                                                                                                                                                                                                                                                                                                         | -        |
| allowed native exceptions (13)             | a href C19 · svg C19 · canvas C19 · div C19 · span C19 · form C19 · details C19 · summary C19 · h1-h6 C19 · audio C19 · video C19 · iframe C19 · hidden input C19                                                                                                                                                                                                                                                           | -        |
| batches B1-B11 (11)                        | B1 C20 · B2 C20 · B3 C20 · B4 C20 · B5 C20 · B6 C20 · B7 C20 · B8 C20 · B9 C20 · B10 C20 · B11 C31                                                                                                                                                                                                                                                                                                                          | -        |
| B11 renames (6)                            | selectors/folders/classes C31 · markers C32 · residual grep C33 · i18n C34 · Dynamic/build/specs C35 · variables.css selector+order C36                                                                                                                                                                                                                                                                                     | -        |
| contribution areas (4)                     | harness B1-B6 C20 · agent B7-B8 + B11 C20 · gen-ui B9-B10 C20 · slots no targets C19                                                                                                                                                                                                                                                                                                                                        | -        |
| primitives outcomes (2)                    | move C22 · keep C24                                                                                                                                                                                                                                                                                                                                                                                                         | -        |
| acceptance criteria AC 1-36 (36)           | AC 1 C1 · AC 2 C2 · AC 3 C3 · AC 4 C4 · AC 5 C5 · AC 6 C6 · AC 7 C7 · AC 8 C8 · AC 9 C9 · AC 10 C10 · AC 11 C11 · AC 12 C12 · AC 13 C13 · AC 14 C14 · AC 15 C15 · AC 16 C16 · AC 17 C17 · AC 18 C18 · AC 19 C19 · AC 20 C20 · AC 21 C21 · AC 22 C22 · AC 23 C23 · AC 24 C24 · AC 25 C25 · AC 26 C26 · AC 27 C27 · AC 28 C28 · AC 29 C29 · AC 30 C30 · AC 31 C31 · AC 32 C32 · AC 33 C33 · AC 34 C34 · AC 35 C35 · AC 36 C36 | -        |

- No Surface routes exist in the plan (`Surface` states `None - nothing consumed outside`); no
  route-status coverage row.
- Claims naming a concrete tag, token or value: every check above; each proof is a Jest test that
  reads the real files (or the compiled CSS) and asserts the value.

## Swept

- validation: C4, C7, C9, C14, C16, C19, C26, C27, C30, C33
- failure modes: C14, C18, C20, C28, C36
- idempotency: n/a - static CSS and template edits; no retries or write endpoints
- authorization: n/a - no route, permission or credential surface changes
- concurrency: n/a - one CSS cascade; parallel batches touch disjoint files (C20, ELEMENTS.md §4)
- data lifecycle: n/a - nothing persisted or migrated (`Data: none`)
- dependency failure: C14, C10, C26 - stops before touching owner's files; compiled utility keeps its fallback; a missing harness target is caught by the join
- state transitions: C5, C6, C22, C28, C29, C31
- observability: C13, C20, C35

## Handoff

- **Settled mid-build:** none yet (planner amended 2026-12-18 after the owner corrections: batch B11 `ngx-decaf-dsw-*` -> `ngx-decaf-agent-*` added from the owner addition, after S1 and after the owner commits the uncommitted edits in the four folders; single harness entry in `angular.json` replacing the for-angular entries; `@import url()` for the two SCSS sheets verified in the Angular pipeline; owner naming decision: `tokens.css` values renamed to `--dcf-harness-<slug>` by rule N1/N2 and referenced by `variables.css` as `var(--dcf-harness-<slug>)`, rename in S1)
- **Dispatched:** fix-proposal subagent (one) wrote `evidence/PROPOSALS.md` in the planner run; returned
- **Boundary:** plan and checks frozen at base `f8b6c20`; no source file edited
- **Abandoned:** none
- **Walked:** no binding captures; S2 screenshots are batch evidence under `evidence/screens/<batch-id>/`
