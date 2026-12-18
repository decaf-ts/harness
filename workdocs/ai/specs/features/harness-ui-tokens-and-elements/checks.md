# Harness UI token layer, for-angular element fixes, decaf component standards and agent shell rename - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)`; `npx eslint tests/unit/frontend/harness-ui --no-error-on-unmatched-pattern`
Run ui: `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
Plan: `workdocs/ai/specs/features/harness-ui-tokens-and-elements/plan.md`

43 checks in 4 slices · 4 one-way doors · 0 open, of which 0 block

`tests/unit/frontend/harness-ui/` (created by the implementer from these claims) holds
`tokens-css.test.ts` (`[C1]`-`[C14]`, `[C25]`-`[C30]`), `native-elements.test.ts`
(`[C15]`-`[C21]`), `dsw-rename.test.ts` (`[C31]`-`[C36]`), `standards.test.ts`
(`[C37]`-`[C43]`) and `accessibility.test.ts` (`[C44]`-`[C46]`). The former primitives-state
checks `[C22]`-`[C24]` are retired with the owner's primitives decision. The `Build:` line runs
before the proofs; the Angular build output `dist/client2/browser/styles.css` is read by `[C1]`,
`[C10]` and `[C20]`. `npx tsc -p tsconfig.json --noEmit` is green at base `11ac144`; the Angular
build is green at base (0 errors, `evidence/baseline-ng-build.log`); `npx eslint src/ui/**` and
`npx tsc -p src/frontend/tsconfig.app.json --noEmit` are red at the base (see `REPORT.md`), so the
scoped lint command covers the new test files only.

## Checks

### S1 - Harness token layer wired and overriding for-angular

**C1** - `angular.json` `styles` is exactly `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` with no direct `node_modules/@decaf-ts/for-angular/assets/...` entry, and the compiled `dist/client2/browser/styles.css` has the for-angular `--dcf-color-primary: #5b2ecc` before tokens.css `--dcf-harness-color-primary` and the `variables.css` mapped overrides after both (AC 1)(door 1)
Proof: run ui | ✓ [C1]

**C2** - `variables.css` begins with the three imports `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";` in that order as its first non-comment statements (AC 2)(door 1)
Proof: run ui | ✓ [C2]

**C3** - Every Table A for-angular variable name of `evidence/TOKEN-MAP.md` is declared in `variables.css` as `--<for-angular-name>: var(--dcf-harness-<slug>);` (Rule N1) with zero user-suggestion literal values for mapped variables (AC 3)(door 2)
Proof: run ui | ✓ [C3]

**C4** - `tokens.css` declares only `--dcf-harness-*` custom properties with zero bare `--dcf-*` or `--dcfh-*` declarations, and `variables.css` has zero `var(--dcf-alias-*)`, `var(--dcf-specific-sidebar-fill)`, `var(--dsw-*)` or `var(--dsl-g-*)` host references in its mapped Table A declarations (AC 4)(doors 2-3)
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

**C12** - `src/frontend/src/global.scss`, `src/frontend/src/tailwind.css` and `src/frontend/src/theme/variables.scss` show zero changed lines against base `11ac144` (AC 12)
Proof: run ui | ✓ [C12]

**C13** - `src/ui/harness/styles/README.md` states `variables.css` is the single entry registered in place of the for-angular entries, imports `main.no-core.scss` and `theme/overrides/ionic.scss` first then `tokens.css`, that `tokens.css` holds the values under `--dcf-harness-*` names, and points at `TOKEN-MAP.md`; the "not wired anywhere yet" wording is absent (AC 13)
Proof: run ui | ✓ [C13]

**C14** - Precondition check at S1 start: `git log` contains commit `11ac144`, `git status --porcelain src/ui/harness/styles src/ui/agent/components/dsw-*` is empty, `git ls-files --error-unmatch src/ui/harness/styles/variables.css` succeeds, `tokens.css` has zero `--dcfh-` and zero `--dcf-harness-` before the rename and declares 491 `--dcf-*` names; after S1 it declares zero bare `--dcf-*` names and 548 `--dcf-harness-*` declarations (AC 14)(door 3)
Proof: run ui | ✓ [C14]

### S2 - Native elements replaced by for-angular components and B11 rename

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

**C21** - No B1-B10 template or `theme.ts` contains a class name starting with `dsw-` or `dcfh-` or a BEM `__`/`--` class token, and no per-file `data-testid` count decreased versus base `11ac144` (AC 21)
Proof: run ui | ✓ [C21]

**C25** - Zero files under `src/ui/**` or `src/frontend/src/**` reference `/home/demerson/development/pdm/decaf/for-angular` or `upstream/deepseek` (AC 25)
Proof: run ui | ✓ [C25]

**C26** - Every `--dcf-harness-*` declared in `tokens.css` is referenced by a `var(--dcf-harness-*)` in `variables.css` or listed as a new harness token in `evidence/TOKEN-MAP.md` Table B, and every `var(--dcf-harness-*)` in `variables.css` resolves to a declaration in `tokens.css` (AC 26)
Proof: run ui | ✓ [C26]

**C27** - `tokens.css` contains zero bare `--dcf-*` or `--dcfh-*` declarations and declares the 548 distinct `--dcf-harness-*` names derived from `evidence/TOKEN-MAP.md` Tables A and B (125 Table A rows covering 118 distinct harness names + 431 Table B names, sharing `--dcf-harness-font-mono`) with their light values on `:root` (AC 27)(doors 2-3)
Proof: run ui | ✓ [C27]

**C28** - Every mapped `--dcf-harness-*` token referenced by `variables.css` has a light value on `:root` and resolves to a dark value under `.dcf-palette-dark` (explicit dark declaration where light and dark differ) (AC 28)
Proof: run ui | ✓ [C28]

**C29** - Every mapped WCAG pair from C7 measures at least 4.5:1 in both themes when computed from the resolved `--dcf-harness-*` light/dark values (AC 29)
Proof: run ui | ✓ [C29]

**C30** - Table C for-angular variable names in `variables.css` remain unchanged (no `var(--dcf-harness-*)` override), and Table A names carry only `var(--dcf-harness-<slug>)` overrides with the Rule N1 slug (AC 30)
Proof: run ui | ✓ [C30]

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

**C36** - `src/ui/harness/styles/variables.css` selects `ngx-decaf-agent-sidebar` (zero `ngx-decaf-dsw-sidebar`), B11 ran after S1, and `REPORT.md` records the precondition greps at B11 start (`git status --porcelain src/ui/agent/components/dsw-*` empty and commit `11ac144` in history) (AC 36)
Proof: run ui | ✓ [C36]

### S3 - Decaf component standards, utility-first styling and BEM removal

**C37** - Structure conformance over all 110 component folders under `src/ui/{harness,agent,gen-ui,slots}`: every folder contains `theme.ts`; every component/page class has `@Dynamic()` and an `ngx-decaf-*` element selector; zero inline `template:` and zero inline `styles:` metadata remain in component/page `.ts` files; component templates contain zero static `style=` attributes and zero static `[style.*]` bindings; the test-only stubs in `harness/testing/harness-ui-testing.ts` are the only listed exceptions (AC 37)
Proof: run ui | ✓ [C37]

**C38** - For every touched folder of the 18 batches, templates, `theme.ts`, component scss, inline CSS and specs contain zero class tokens with `__` or `--` (BEM), zero `is-*`/`has-*` state classes and zero class tokens starting `ct-`, `pe-`, `dsw-`, `dsl-` or `dcfh-`; specs contain zero class-selector queries on BEM/legacy hooks (AC 38)
Proof: run ui | ✓ [C38]

**C39** - Converted styling uses Tailwind utilities in `theme.ts`/templates; every remaining class selector in component scss is a non-BEM `dcf-*` hook or `:host` selector and each kept rule has a comment directly above it stating why utilities cannot express it; state styling binds from `data-*`/`aria-*` attributes or theme-map class strings; zero new BEM/semantic hooks were introduced (AC 39)(door 4)
Proof: run ui | ✓ [C39]

**C40** - The 12 page components (evals 4, integrations 1, providers 1, runners 1, studio 2, usage 2, workspaces 1) each have a sibling `.html`, a `theme.ts`, `@Dynamic()`, an unchanged `ngx-decaf-*` selector, zero inline `template:`/`styles:` metadata; their `data-testid` counts are not below base `11ac144` and their i18n keys are unchanged (AC 40)
Proof: run ui | ✓ [C40]

**C41** - `evidence/STANDARDS.md` batch map assigns every one of the 103 folders with findings to exactly one batch (18 batches, B1-B10 merged, B7 excludes the four dsw units, B11 covers those four, B12-B18 cover 46 folders, 7 clean folders unassigned); the union is 103 folders with zero duplicates and zero unassigned folders, and `REPORT.md` records the batch commits (AC 41)
Proof: run ui | ✓ [C41]

**C42** - Final repo-wide grep over `src/ui/{harness,agent,gen-ui,slots}` component folders (excluding `harness/testing/harness-ui-testing.ts`): zero `__`/`--` class hooks, zero `is-*`/`has-*` state hooks, zero `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` class hooks, zero `styles:` metadata, zero inline `template:` in component/page decorators, every component folder has `theme.ts`; every batch B1-B18 has BEFORE/AFTER screenshots under `evidence/screens/<batch-id>/` and the `Build:` Angular build is 0 errors (AC 42)
Proof: run ui | ✓ [C42]

**C43** - Styling conformance: changed `theme.ts`/scss files use palette-token colour utilities with a `dark:` counterpart in the same class string, zero `prefers-color-scheme`, zero hex/rgb/oklch literals in class rules, zero host class/attribute bindings, zero Tailwind `@theme` edits, and zero changed lines in `src/frontend/src/global.scss`, `tailwind.css`, `theme/variables.scss` against base `11ac144` (AC 43)
Proof: run ui | ✓ [C43]

### S4 - Accessibility WCAG 2.2 AA verified with global and booster skills

**C44** - `REPORT.md` `## Accessibility audit` contains a row for every batch B1-B18 with the global `accessibility-audit` skill commands (`a11y_scanner.py` on the changed batch folders after template extraction, `contrast_checker.py` on changed colour pairs), the booster `fixing-accessibility` and booster `baseline-ui` passes (plus `fixing-motion-performance` where motion changed, `improve-ui` read-only if used), and zero unresolved real Critical/Serious WCAG 2.2 AA violations; static WCAG checks over changed templates confirm `aria-label` on icon-only controls, labels for form controls, zero `tabindex` > 0, image `alt`, focus-visible styles where outline is removed, and reduced-motion handling (AC 44)
Proof: run ui | ✓ [C44]

**C45** - The implementer ran the exact skills `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md`, `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/fixing-accessibility/SKILL.md` and `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/baseline-ui/SKILL.md` per batch and recorded commands, results and resolved violations in `REPORT.md` `## Accessibility audit`; every batch row names the three skills and the contrast/scan outputs, and the scanner false positives on Angular property bindings are listed with file:line and reason (AC 45)
Proof: run ui | ✓ [C45]

**C46** - When a real Critical/Serious WCAG 2.2 AA violation was found, `REPORT.md` `## Accessibility audit` lists the fix commit and the rerun result; the final head report shows zero open real Critical/Serious violations, and `evidence/review-head-*` records the reviewer rerunning the same skills/scans at head with zero open real Critical/Serious violations (AC 46)
Proof: run ui | ✓ [C46]

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| Landing doors (4) | door 1 single entry+order C1 · door 2 harness namespace+naming rule C3 · door 3 tokens.css rename C27 · door 4 component styling contract C39 | - |
| Table A mapped for-angular variables (125) | C3, table-driven over all 125 (125) | - |
| Table B new harness tokens (431) | C26, table-driven over all 431 (431) | - |
| harness token declarations (548) | C27, table-driven over all 548 (548) | - |
| mapped override targets (125) | C28, table-driven over all 125 (125) | - |
| wired contract files (6) | angular.json C1 · variables.css C2 · tokens.css C14 · README.md C13 · app CSS untouched C12 · compiled styles.css C1, C10 | - |
| light/dark resolved variables (10) | surface-canvas light C5 · card-background light C5 · content-background light C5 · color-primary light C5 · text-primary light C5 · surface-canvas dark C6 · card-background dark C6 · content-background dark C6 · color-primary dark C6 · text-primary dark C6 | - |
| WCAG text/surface pairs (14) | foreground/bg C7 · foreground/card C7 · foreground/popover C7 · foreground/sidebar C7 · secondary/bg C7 · secondary/card C7 · tertiary/bg C7 · tertiary/card C7 · on-accent/primary C7 · on-danger/danger C7 · state-success-strong/bg C7 · state-warning-strong/bg C7 · state-danger-strong/bg C7 · state-info-strong/bg C7 | - |
| target native tags (8) | button C15 · input C16 · textarea C17 · select C17 · label C17 · img C17 · fieldset C17 · table C18 | - |
| allowed native exceptions (13) | a href C19 · svg C19 · canvas C19 · div C19 · span C19 · form C19 · details C19 · summary C19 · h1-h6 C19 · audio C19 · video C19 · iframe C19 · hidden input C19 | - |
| element batches B1-B10 (10) | B1 C20 · B2 C20 · B3 C20 · B4 C20 · B5 C20 · B6 C20 · B7 C20 · B8 C20 · B9 C20 · B10 C20 | - |
| B11 renames (6) | selectors/folders/classes C31 · markers C32 · residual grep C33 · i18n C34 · Dynamic/build/specs C35 · variables.css selector+order C36 | - |
| standards-only batches B12-B18 (7) | B12 C42 · B13 C42 · B14 C42 · B15 C42 · B16 C42 · B17 C42 · B18 C42 | - |
| component folders (110) | C37, table-driven over all 110 (110) | - |
| standards findings folders (103) | C41, table-driven over all 103 (103) | - |
| clean component folders (7) | harness-at-file-picker C42 · harness-workspace-approval-selector C42 · harness-workspace-chat C42 · harness-workspace-inspector C42 · harness-workspace-sidebar C42 · harness-workspace-topbar C42 · slot-outlet C42 | - |
| folder-disjoint batches (18) | C41, table-driven over all 18 (18) | - |
| contribution areas (4) | harness B1-B6+B12 C20, C42 · agent B7-B8+B11+B13-B16 C20, C42 · gen-ui B9-B10+B17-B18 C20, C42 · slots clean C37 | - |
| accessibility skills (3) | global accessibility-audit C44 · booster fixing-accessibility C44 · booster baseline-ui C44 | - |
| audited batches (18) | C44, table-driven over all 18 (18) | - |
| acceptance criteria (43) | AC 1 C1 · AC 2 C2 · AC 3 C3 · AC 4 C4 · AC 5 C5 · AC 6 C6 · AC 7 C7 · AC 8 C8 · AC 9 C9 · AC 10 C10 · AC 11 C11 · AC 12 C12 · AC 13 C13 · AC 14 C14 · AC 15 C15 · AC 16 C16 · AC 17 C17 · AC 18 C18 · AC 19 C19 · AC 20 C20 · AC 21 C21 · AC 25 C25 · AC 26 C26 · AC 27 C27 · AC 28 C28 · AC 29 C29 · AC 30 C30 · AC 31 C31 · AC 32 C32 · AC 33 C33 · AC 34 C34 · AC 35 C35 · AC 36 C36 · AC 37 C37 · AC 38 C38 · AC 39 C39 · AC 40 C40 · AC 41 C41 · AC 42 C42 · AC 43 C43 · AC 44 C44 · AC 45 C45 · AC 46 C46 | - |

- No Surface routes exist in the plan (`Surface` states `None - nothing consumed outside`); no
  route-status coverage row.
- Claims naming a concrete tag, token or value: every check above; each proof is a Jest test that
  reads the real files (or the compiled CSS) and asserts the value.

## Swept

- validation: C4, C7, C9, C14, C16, C19, C26, C27, C30, C33, C37, C38, C42
- failure modes: C14, C18, C20, C28, C36, C41, C46
- idempotency: n/a - static CSS and template edits; no retries or write endpoints
- authorization: n/a - no route, permission or credential surface changes
- concurrency: n/a - one CSS cascade; parallel batches touch disjoint folders (C20, C41)
- data lifecycle: n/a - nothing persisted or migrated (`Data: none`)
- dependency failure: C14, C10, C26 - stops before touching owner files; compiled utility keeps its fallback; a missing harness target is caught by the join
- state transitions: C5, C6, C28, C29, C31, C38, C39
- observability: C13, C20, C35, C44, C45

## Handoff

- **Settled mid-build:** none yet (planner amended 2026-12-18 after the owner corrections and answers: single harness entry in `angular.json` replacing the for-angular entries; `@import url()` for the two SCSS sheets verified in the Angular pipeline and confirmed by the owner "sim, scss é o padrao"; owner naming decision: `tokens.css` values renamed from the current `--dcf-*` (491 declarations, owner rename `--dcfh-` -> `--dcf-` committed at `11ac144`) to `--dcf-harness-<slug>` by Rules N1/N2, referenced by `variables.css` as `var(--dcf-harness-<slug>)`, rename in S1 per owner answer "3 entra logo"; batch B11 `ngx-decaf-dsw-*` -> `ngx-decaf-agent-*` added from the owner addition; primitives S-PRIM removed per owner answer "2 - vou portar para text em for angular..."; S3 component standards/BEM removal added from the owner standards requirement with `evidence/STANDARDS.md`; S4 accessibility skills added from owner answer "4 - tem que atender aos requisitos de acessibilidade, use as skills globais e em boosters para isso" with global `accessibility-audit` and boosters `fixing-accessibility`/`baseline-ui`; precondition verified at owner commit `11ac144`)
- **Dispatched:** fix-proposal subagent (one) wrote `evidence/PROPOSALS.md` in the planner run; returned
- **Boundary:** plan and checks frozen at base `11ac144`; no source file edited
- **Abandoned:** none
- **Walked:** no binding captures; S2/S3 screenshots are batch evidence under `evidence/screens/<batch-id>/`; S4 skill outputs are recorded in `REPORT.md` `## Accessibility audit` and `evidence/review-head-*`
- **S1 implemented:** `variables.css` single entry (3 imports + Table A `var(--dcf-harness-*)` overrides, Table C untouched), `tokens.css` renamed to 548 `--dcf-harness-*` declarations, `angular.json` styles entry, `README.md`, `tests/unit/frontend/harness-ui/tokens-css.test.ts` (`[C1]`-`[C14]`, `[C25]`-`[C30]`) — build 0 errors, tsc 0, eslint 0, Jest 39/39; S2/S3/S4 batches not started in this S1-only run.
