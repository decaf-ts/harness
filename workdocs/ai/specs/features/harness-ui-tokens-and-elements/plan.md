# Harness UI token layer, for-angular element fixes, decaf component standards and agent shell rename

**Approved**: 2026-12-18 - user: "Hoje, o front-end importa do for Angular os tokens de CSS de lá. Com a nossa modificação, ele vai começar a importar dos tokens de harness UI. Em harness UI, a gente vai importar os tokens do for Angular e sobrescrever. Porque sobrescrevendo de harness UI, a gente tanto altera a aparência dos componentes do for Angular, quanto dos próprios componentes de harness UI. Uma das partes dessa tarefa que você vai executar agora, além de fazer essa modificação dos tokens baseado no user suggestion, vai ser consertar todos os componentes de harness UI que utilizam elementos HTML que existam dentro do for Angular. E ainda tem uma lib lá no source do for Angular, chamada primitives, que eu acho que também foi projetada para estar aqui," (team mode: plan review waived; verification is the team reviewer's)

**Approved** (override, verbatim): 2026-12-18 - user: "Então, na verdade, o que você tem que fazer é fazer o levantamento dos tokens do user suggestion, mapear para os tokens do for Angular e sobrescrever no variables.css do harness UI." (team mode: plan review waived; verification is the team reviewer's) — the override fixes the override file as `src/ui/harness/styles/variables.css` and keeps `tokens.css` as the user-suggestion catalogue.

**Approved** (amend — owner correction on Part 1 layering, verbatim): 2026-12-18 - user: "posso apenas importar em harness e importar de harness em frontend" (team mode: plan review waived; verification is the team reviewer's) — `src/ui/harness/styles/variables.css` is the ONE harness entry: it imports the for-angular token/style CSS first, then `./tokens.css`, then overrides the for-angular variables by name; `src/frontend/angular.json` stops registering the for-angular entries directly and registers only the harness entry in their place (keep `src/tailwind.css`, `src/global.scss`, `src/theme/variables.scss`).

**Approved** (amend — owner token naming decision, verbatim): 2026-12-18 - user: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular)" (team mode: plan review waived; verification is the team reviewer's) — `tokens.css` holds the user-suggestion VALUES under `--dcf-harness-<role-name>` names derived from the for-angular variable vocabulary (TOKEN-MAP Rules N1–N3), `variables.css` overrides each mapped for-angular variable by name with `var(--dcf-harness-<slug>)` (Rule N4), and the rename of `tokens.css` content from the current `--dcf-*` names to the `--dcf-harness-*` names is part of slice S1 (Rule N5; owner answer "3 entra logo" keeps it in S1).

**Approved** (amend — owner addition, verbatim): 2026-12-18 - user: "ngx-decaf-dsw- vira ngx-decaf-agent-" (team mode: plan review waived; verification is the team reviewer's) — batch B11 renames the four `dsw-*` agent shells to `ngx-decaf-agent-*` (selector, class, folder, files, theme symbols, slot markers, i18n keys, scss hooks, specs, READMEs; `evidence/DSW-RENAME.md`) and also applies the S3 standards conversion and element swaps for the four folders in the same pass.

**Approved** (amend — owner answers, verbatim): 2026-12-18 - user: "2 - vou portar para text em for angular, o resto dos primities sao desnecessarios, ja temos em for angular, nao vamos usar nada de la." / "5 sim, scss é o padrao" / "4 - tem que atender aos requisitos de acessibilidade, use as skills globais e em boosters para isso" (team mode: plan review waived; verification is the team reviewer's) — nothing from for-angular primitives is copied or imported (`evidence/PRIMITIVES.md`), the conditional S-PRIM slice is removed; `@import url()` for the two SCSS sheets is the accepted standard form ("sim, scss é o padrao"); every component and screen must satisfy WCAG 2.2 AA verified with the global `accessibility-audit` skill and the boosters `fixing-accessibility`, `baseline-ui` (plus `fixing-motion-performance`/`improve-ui` where relevant).

**Approved** (amend — owner standards requirement, verbatim): 2026-12-18 - user: "outro ponto que esquecemos de validar faltou avisar que os componentes todos, tem que estar nos padroes do decaf e usar as regras de styling para evitar classes BEM" (team mode: plan review waived; verification is the team reviewer's) — slice S3 brings every component folder under `src/ui/{harness,agent,gen-ui,slots}` to the decaf component/styling contract and removes BEM/semantic class hooks (inventory, conversion rules and folder-disjoint batches B1–B18 in `evidence/STANDARDS.md`).

## Problem

The frontend loads the `@decaf-ts/for-angular` token layer (`src/frontend/angular.json:23-29`,
`src/frontend/src/tailwind.css:1`, the library `main.no-core.scss` -> `theme/variables.scss`),
and nothing else: the user-suggestion design-token catalogue
(`src/ui/harness/styles/tokens.css`, 491 tokens, committed since `f8b6c20`) and the harness-owned
for-angular variable sheet (`src/ui/harness/styles/variables.css`, 329 unique declarations) are not
imported by any stylesheet (`evidence/TOKENS-TODAY.md`). The owner's prefix rename of `tokens.css`
from `--dcfh-` to `--dcf-` is committed at HEAD `11ac144` together with `variables.css`; the files
now use `--dcf-*` on `:root` (491 declarations) and `.dcf-palette-dark` (81 overrides), with zero
`--dcf-harness-*` names yet. The app therefore paints the for-angular purple brand (`#5b2ecc`), its
for-angular radius, shadow and spacing scales and the Inter/Montserrat font stack; neither the
for-angular components nor the harness UI components render the user-suggestion look the owner
asked for. In addition, `variables.css` references 16 undeclared host tokens (`--dcf-alias-*`,
`--dcf-specific-sidebar-fill`) whose fallbacks are system colours, and its values no longer match
the library source (43 values renamed to `--dcf-*`).

Separately, 82 production templates under `src/ui/**` still use native HTML elements that
`@decaf-ts/for-angular` already provides as components: 70 files carry at least one target
element — in `src/ui/harness/**` alone 209 `<button>`, 79 `<input>`, 28 `<select>`, 11
`<textarea>`, 100 `<label>`, 16 `<table>`; in `src/ui/agent/**` 22 `<button>`, 1 `<input>`, 6
`<img>`; in `src/ui/gen-ui/**` 21 `<button>`, 8 `<input>`, 8 `<label>`, 4 `<img>`, 1 `<table>`
(`evidence/ELEMENTS.md`). These bypass the library's theming, accessible names, keyboard
behaviour and form-field error wiring: whoever uses those screens gets native controls that do
not adapt to the palette or the library's states.

Separately, the components themselves do not follow the decaf component and styling contract
(`decaf-angular-component`, `decaf-angular-styling`, AGENTS.md Frontend): 103 of the 110 component
folders under `src/ui/{harness,agent,gen-ui,slots}` carry BEM or semantic class hooks —
2,055 distinct `__` element hooks, 90 `--` modifier hooks, 21 `is-`/`has-` state classes, 36
`ct-` and 35 `pe-` hooks, 2 `dcfh-` hooks, 913 non-`dcf-` CSS class selectors, 932 spec
class-selector queries. Twelve harness pages hold 4,743 CSS lines in inline `styles:` metadata and
inline `template:` strings, lack `theme.ts` and `@Dynamic()`; 15 scss files (2,187 lines, 12 in
gen-ui, 3 in agent) exist only to hold BEM rules; 101 `[style.*]` bindings remain in templates
(`evidence/STANDARDS.md`). The current code therefore violates the utility-first rule, breaks
tests on class names, and leaves accessibility to chance instead of WCAG 2.2 AA.

When this ships: the frontend imports the harness token entry as its only token import point (the
harness file itself imports the for-angular sheets first, then `tokens.css`, then the overrides),
every for-angular variable used by the harness resolves to the mapped user-suggestion value in
light and dark themes (`evidence/TOKEN-MAP.md`), both for-angular and harness UI components
render the user-suggestion palette, radius, shadows, fonts and motion with the main text/surface
pairs verified at WCAG AA, the harness UI templates use for-angular components with behaviour,
`data-testid` hooks and translation preserved, every component follows the decaf component and
utility-first styling contract with zero BEM/semantic class hooks, and every changed screen
satisfies WCAG 2.2 AA with the global and booster accessibility skills recorded.

## Shape

The change reuses the existing `src/ui/harness/styles/tokens.css` value catalogue and the
existing `src/ui/harness/styles/variables.css` file (no new CSS file, no Tailwind theme change,
no for-angular edit); the rules that decide the outcome are the CSS cascade order plus
unit-tested CSS invariants and the Angular build, reachable from `tests/unit/frontend/**` and
`cd src/frontend && ng build`.

1. `src/frontend/angular.json` (exists) — its `styles` array drops the two direct for-angular
   entries (`node_modules/@decaf-ts/for-angular/assets/main.no-core.scss` and
   `node_modules/@decaf-ts/for-angular/assets/theme/overrides/ionic.scss`) and registers the
   single harness entry `"../ui/harness/styles/variables.css"` in their place, keeping
   `src/tailwind.css` first and the app files `src/global.scss` and `src/theme/variables.scss`
   after it (Landing door 1).
2. `src/ui/harness/styles/variables.css` (exists) — the ONE harness entry: starts with the three
   imports `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`,
   `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`,
   `@import "./tokens.css";` (for-angular layer first, then the catalogue; `url()` for the SCSS
   sheets because `@tailwindcss/postcss` resolves plain `@import` itself and cannot parse SCSS,
   verified in `evidence/TOKENS-TODAY.md` §2.1 and confirmed by the owner answer "sim, scss é o
   padrao"), then overrides each mapped for-angular variable by its for-angular name with
   `var(--dcf-harness-<slug>)` per `evidence/TOKEN-MAP.md` Rules N1/N4 (Table A, 125 mapped
   for-angular names); the 204 unchanged for-angular names (Table C) stay as-is; the 16 undeclared
   `--dcf-alias-*` / `--dcf-specific-sidebar-fill` host references are replaced.
3. `src/ui/harness/styles/tokens.css` (exists; owner prefix rename `--dcfh-` -> `--dcf-` committed
   at `11ac144`) — slice S1 renames every current `--dcf-<role-name>` declaration (491) to its
   `--dcf-harness-*` name from `evidence/TOKEN-MAP.md` Tables A (125 rows -> 118 distinct harness
   names, 11 of them formula tokens) and B (431 new harness tokens; `--dcf-harness-font-mono`
   appears in both tables), giving 548 distinct `--dcf-harness-*` declarations, resolved light
   values on `:root` and dark values on `.dcf-palette-dark` (Rule N3), formula tokens kept as
   `color-mix`/`var()` over harness names; `tokens.css` declares only `--dcf-harness-*` names and
   stays the only value catalogue (door 2, door 3).
4. out: the Angular esbuild pipeline compiles the single entry into
   `dist/client2/browser/styles.css` (exists build artifact) in styles-array order; every harness
   UI component (`--dcf-alias-*` chain and Tailwind utilities) and every for-angular component
   (`--dcf-color-*`, `--color-*`, `--text-theme-sm`) reads its for-angular name, overridden to
   `var(--dcf-harness-*)`; the owner edits the look by editing `--dcf-harness-*` values; the
   app's `src/theme/variables.scss` still loads after the harness entry, so its Montserrat
   `--dcf-default-dynamic-font` shadows the harness mapping of that name in the app (flagged).
5. `src/ui/**` templates (exists) — batches B1–B10 replace native elements with
   `@decaf-ts/for-angular` components per `evidence/ELEMENTS.md`, and in the same pass apply the
   S3 standards conversion for every component folder they touch; batch B11 renames the four
   `dsw-*` agent shells to `ngx-decaf-agent-*` per `evidence/DSW-RENAME.md` (`git mv` for
   folders/files; selector, class, theme symbols, slot markers, i18n keys, scss hooks, specs,
   READMEs) and in the same pass applies the S3 standards conversion and element swaps for those
   four folders, after S1.
6. `src/ui/**` component folders (exists; S3 standards workstream, door 4) — every component
   folder in `src/ui/{harness,agent,gen-ui,slots}` follows the decaf component and utility-first
   styling contract: a sibling `theme.ts`, `@Dynamic()`, `ngx-decaf-*` selector, `templateUrl` +
   `styleUrl` only, Tailwind utilities with `dark:` pairs from palette tokens, state via
   `data-*`/`aria-*` attributes, minimal scss only under a documented non-BEM `dcf-*` hook for
   irreducible rules; zero BEM (`__`/`--`) hooks, zero `is-`/`has-` state classes, zero
   `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` hooks; specs select by role/`data-testid`/data attribute.
   Standards-only batches B12–B18 cover the 46 folders not in B1–B10; the 7 clean folders need
   no batch and pass the final grep (`evidence/STANDARDS.md`).
7. out: accessibility verification (S4) runs over every changed batch with the global skill
   `accessibility-audit` (`a11y_scanner.py` + `contrast_checker.py`) and the boosters
   `fixing-accessibility` and `baseline-ui` (plus `fixing-motion-performance` for motion
   changes and read-only `improve-ui` audit reference); every changed screen meets WCAG 2.2 AA
   and `REPORT.md` `## Accessibility audit` records zero unresolved real Critical/Serious
   violations. Primitives: none - owner decision keeps `@decaf-ts/for-angular/primitives` out of
   `src/ui` and the owner ports `primitive-text` into for-angular himself (`evidence/PRIMITIVES.md`).

```mermaid
flowchart LR
    AJ["src/frontend/angular.json styles (exists)"] -->|"single harness entry in place of the for-angular entries (door 1)"| VAR["src/ui/harness/styles/variables.css (exists)"]
    VAR -->|"@import url() for-angular sheets first"| FAL["for-angular main.no-core.scss + theme/overrides/ionic.scss (exists)"]
    VAR -->|"@import ./tokens.css"| TOK["src/ui/harness/styles/tokens.css (exists; S1 renames to --dcf-harness-*, doors 2-3)"]
    TW["src/tailwind.css Tailwind 4 compile (exists)"] --> BUILD["Angular esbuild compiled styles.css (exists)"]
    FAL --> BUILD
    TOK --> BUILD
    VAR --> BUILD
    APP["src/global.scss + src/theme/variables.scss (exists, loaded after)"] --> BUILD
    BUILD -->|"for-angular names -> var(--dcf-harness-*) (door 2)"| HUI["src/ui/** templates and harness UI (exists)"]
    BUILD -->|"for-angular names -> var(--dcf-harness-*) (door 2)"| FANG["for-angular components (exists)"]
    HUI -->|"batches B1-B10 replace native elements + S3 standards"| HUI
    HUI -->|"batch B11 renames dsw-* + S3 standards"| HUI
    HUI -->|"batches B12-B18 S3 standards-only"| HUI
    HUI -->|"S3 component styling contract (door 4)"| STD["component folders: theme.ts + utilities, zero BEM (exists)"]
    STD -->|"S4 skill audit"| A11Y["WCAG 2.2 AA verified screens (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `src/ui/harness/styles/variables.css` becomes the single harness stylesheet entry registered in `src/frontend/angular.json` in place of the two for-angular entries; it imports the for-angular token/style sheets first, then `./tokens.css`, then overrides the for-angular variables by name with `var(--dcf-harness-<slug>)`; the for-angular name stays the consumer-facing name |
| domain | `tokens.css` moves all 491 current `--dcf-*` declarations onto 548 distinct `--dcf-harness-*` names by role: Table A (125 rows -> 118 distinct harness names, 11 formula) + Table B (431 new harness tokens; `--dcf-harness-font-mono` shared); Table C keeps 204 for-angular names unchanged; 16 host references resolved; no bare `--dcf-*` or `--dcfh-*` declaration remains (`evidence/TOKEN-MAP.md`) |
| stored data | nothing to migrate; CSS custom properties only |
| readers | `src/frontend/angular.json` styles cascade (`src/tailwind.css` first, then the harness entry, then `src/global.scss` and `src/theme/variables.scss`), every `src/ui/**` component and every `@decaf-ts/for-angular` component compiled into the app; `src/ui/harness/styles/README.md` updated in S1 |
| templates | 69 `src/ui/**` files in element batches B1–B10 swap native elements for library components and apply S3 standards for their folders; all 110 component folders are covered by the standards contract, batches B1–B18 (`evidence/ELEMENTS.md`, `evidence/STANDARDS.md`) |
| agent shells | batch B11 renames the four `dsw-*` agent shells (`ngx-decaf-dsw-*`/`DcfDsw*`/folders/theme types/markers/i18n keys/`dcf-dsw-*` scss hooks) to `ngx-decaf-agent-*`/`DcfAgent*`/`agent-*` (`evidence/DSW-RENAME.md`) and applies S3 standards and element swaps in the same pass |
| standards | 103 of 110 component folders convert to decaf component contract + Tailwind utilities in `theme.ts`, removing 2,055 `__` hooks, 90 `--` hooks, 21 state classes, 713 prefix hooks, 913 non-dcf CSS selectors; 12 inline-style pages split into `.html` + `theme.ts` + minimal `.scss`; 15 BEM-only scss files drain; 932 spec class queries move to role/`data-testid`/data attributes (`evidence/STANDARDS.md`) |
| accessibility | S4 runs global `accessibility-audit` skill + booster `fixing-accessibility`/`baseline-ui` audits per batch and records zero unresolved real Critical/Serious violations in `REPORT.md` `## Accessibility audit` |
| primitives | none - owner decision: no copy into `src/ui`, no `@harness/primitives` alias, no primitives import; owner ports `primitive-text` in for-angular (`evidence/PRIMITIVES.md`) |

**The data.**

Data: none - CSS custom properties and templates only; nothing is persisted, migrated or re-shaped.

## Surface

None - nothing consumed outside. No route, HTTP contract or public package API changes; the
only new consumed shape is the internal stylesheet entry recorded in `Landing` door 1.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| App stylesheet single entry and order | `src/frontend/angular.json` `styles` = `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` (the two `node_modules/@decaf-ts/for-angular/assets/*` entries removed); `variables.css` starts with `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";`, then its mapped overrides | Keeping the two for-angular entries in `angular.json` beside a separate harness entry, or `@import` inside `src/global.scss` / `src/tailwind.css` — two frontend import points for the token layer; the owner correction ("posso apenas importar em harness e importar de harness em frontend") puts the for-angular layer inside the harness entry. Plain `@import "…scss"` is also rejected: verified `@tailwindcss/postcss` cannot parse SCSS direct imports; `@import url()` is required for the two SCSS sheets (owner confirmed SCSS is the standard: "sim, scss é o padrao") |
| Harness token namespace and naming rule | `tokens.css` declares only `--dcf-harness-<slug>` names: for a mapped for-angular variable `--X` (leading `--` and a leading `dcf-` stripped) the harness name is `--dcf-harness-<slug>` (e.g. `--dcf-content-background` -> `--dcf-harness-content-background`); user-suggestion tokens with no for-angular role are `--dcf-harness-<role-name>` (Table B); `variables.css` overrides each mapped for-angular variable as `--<for-angular-name>: var(--dcf-harness-<slug>);` (owner: `var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular`) | Keeping user-suggestion names / `--dcf-*` as the owner-editable tokens (owner rejected: the name must follow the for-angular vocabulary); overriding for-angular names directly in the same namespace (rejected earlier by the owner; two vocabularies collide and the cascade becomes fragile) |
| `tokens.css` content rename to `--dcf-harness-*` in S1 | Literal shape: every current `--dcf-<role-name>` declaration (491) is replaced by the `--dcf-harness-<slug>` from `evidence/TOKEN-MAP.md` Tables A/B, giving 548 distinct declarations, values resolved (no `var(--dcf-*)` chains), light on `:root`, dark on `.dcf-palette-dark`; formula tokens stay `color-mix`/`var()` over harness names | Keeping the `--dcf-*` names until later (leaves the old vocabulary in `tokens.css`, so `variables.css` cannot reference `var(--dcf-harness-*)` by the rule; the owner answer "3 entra logo" keeps the mechanical rename in S1) |
| Component styling contract (S3) | Every component folder under `src/ui/{harness,agent,gen-ui,slots}` has `theme.ts`, `@Dynamic()`, `ngx-decaf-*` selector, `templateUrl` + `styleUrl`; visual rules are Tailwind utilities in `theme.ts`/template with `dark:` pairs from palette tokens; state binds via `data-*`/`aria-*`; scss stays only under a documented non-BEM `dcf-*` hook for irreducible rules; zero `__`/`--`, `is-`/`has-`, `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` class hooks; specs select by role/`data-testid`/data attribute; final grep and build/screenshots per batch (`evidence/STANDARDS.md`) | Keeping the existing BEM/semantic hooks and dcf-prefixed BEM class names as styling/test selectors — rejected by the owner standards requirement ("os componentes todos, tem que estar nos padroes do decaf e usar as regras de styling para evitar classes BEM") and the project styling rule; renaming `block__element` to `dcf-block__element` is also rejected (still BEM); rewriting existing rules globally in one stylesheet is rejected (touches all folders at once and breaks the disjoint-folder batch model) |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Harness token layer wired and overriding for-angular (P1)

The app loads the harness sheet last; for-angular and harness UI components read the
user-suggestion values in light and dark, with one value source and AA text pairs.

**Acceptance Criteria**

1. WHEN `src/frontend/angular.json` is read THEN its `styles` array SHALL be exactly `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` in that order, with no direct `node_modules/@decaf-ts/for-angular/assets/...` entry.
2. The harness entry `src/ui/harness/styles/variables.css` SHALL start with the three imports `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";` in that order as its first non-comment statements.
3. The harness entry SHALL declare every Table A for-angular variable name from `evidence/TOKEN-MAP.md` as `--<for-angular-name>: var(--dcf-harness-<slug>);` in every block where that name appears, and SHALL NOT use a user-suggestion literal value for a mapped variable (single source of truth in `tokens.css`).
4. WHEN the two harness stylesheets are parsed THEN `tokens.css` SHALL declare only `--dcf-harness-*` custom properties (zero bare `--dcf-*` or `--dcfh-*` declarations), and `variables.css` SHALL contain zero `var(--dcf-alias-*)`, `var(--dcf-specific-sidebar-fill)`, `var(--dsw-*)` or `var(--dsl-g-*)` host references in its mapped Table A declarations (each mapped value is `var(--dcf-harness-<slug>)`).
5. WHEN light theme is active THEN `--dcf-alias-surface-canvas` SHALL resolve to `oklch(0.985 0 0)`, `--dcf-card-background` to `oklch(1 0 0)`, `--dcf-content-background` to `oklch(0.985 0 0)`, `--dcf-color-primary` to `oklch(0.24 0 0)` and `--dcf-alias-text-primary` to `oklch(0.18 0 0)`.
6. WHILE `.dcf-palette-dark` is set THEN the same variables SHALL resolve to `oklch(0.210 0.002 250)`, `oklch(0.250 0.002 250)`, `oklch(0.210 0.002 250)`, `oklch(0.900 0.002 250)` and `oklch(0.970 0.002 250)` respectively, with zero `prefers-color-scheme` rules in either harness stylesheet.
7. The mapped text/surface pairs `--dcf-alias-text-primary` on background/card/popover/sidebar, `--dcf-alias-text-secondary` and `--dcf-alias-text-tertiary` on background/card, `--dcf-alias-text-on-accent` on `--dcf-primary`, `--dcf-alias-text-on-danger` on `--dcf-color-danger`, and `--dcf-alias-state-{success,warning,danger,info}-strong` on background SHALL have WCAG 2.2 contrast at least 4.5:1 in light and dark computed from the `tokens.css` values.
8. WHEN the harness text aliases resolve THEN `--dcf-alias-text-tertiary` SHALL be `var(--dcf-harness-alias-text-tertiary)` (resolved muted-foreground value) and `--dcf-alias-text-disabled` SHALL be `var(--dcf-harness-alias-text-disabled)` (resolved text-passive value).
9. The harness entry SHALL NOT introduce `--dcf-color-success` or `--dcf-color-status-in-review` as a normal-text token on light surfaces (both measure below 4.5:1 in light: 3.16:1 and 3.05:1).
10. The harness entry SHALL NOT add or modify any Tailwind `@theme` or `@theme inline` block; the compiled `.bg-primary-500` utility SHALL continue to read `var(--dcf-color-primary, #5b2ecc)`.
11. The harness entry SHALL declare `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)`; the app's `src/frontend/src/theme/variables.scss` loaded after the harness entry still declares Montserrat for that name in the app (flagged).
12. WHEN the task diff against base `11ac144` is read THEN `src/frontend/src/global.scss`, `src/frontend/src/tailwind.css` and `src/frontend/src/theme/variables.scss` SHALL show zero changed lines.
13. WHEN `src/ui/harness/styles/README.md` is read after S1 THEN it SHALL state that `variables.css` is the single app stylesheet entry registered in place of the for-angular entries, that it imports `main.no-core.scss` and `theme/overrides/ionic.scss` first, then `tokens.css`, then the overrides, that `tokens.css` holds the values under `--dcf-harness-*` names, and that the mapping lives in `TOKEN-MAP.md` at the spec evidence (the "not wired anywhere yet" wording is removed).
14. WHERE the owner's rename/commit precondition is not in place WHEN S1 starts (verify at the start of implementation: `git log` contains `11ac144`, `git status --porcelain src/ui/harness/styles src/ui/agent/components/dsw-*` is empty, `git ls-files --error-unmatch src/ui/harness/styles/variables.css` succeeds, `grep -c -- '--dcfh-' src/ui/harness/styles/tokens.css` is 0, `grep -c -- '--dcf-harness-' src/ui/harness/styles/tokens.css` is 0, and `tokens.css` declares 491 `--dcf-*` names) THEN the implementer SHALL stop S1 and record the missing precondition in `REPORT.md` instead of editing the owner's files.
26. WHEN the declared and referenced harness names are joined THEN every `--dcf-harness-*` declared in `tokens.css` SHALL be referenced by a `var(--dcf-harness-*)` in `variables.css` or listed as a new harness token in `evidence/TOKEN-MAP.md` Table B, and every `var(--dcf-harness-*)` in `variables.css` SHALL resolve to a declaration in `tokens.css`.
27. WHEN `tokens.css` is parsed THEN it SHALL contain zero bare `--dcf-*` or `--dcfh-*` declarations and SHALL declare the 548 distinct `--dcf-harness-*` names derived from `evidence/TOKEN-MAP.md` Tables A and B (125 Table A rows covering 118 distinct harness names + 431 Table B names, sharing `--dcf-harness-font-mono`) with their light values on `:root`.
28. Every mapped `--dcf-harness-*` token referenced by `variables.css` SHALL declare a light value on `:root` and resolve to a dark value under `.dcf-palette-dark` (an explicit dark declaration where the light and dark values differ).
29. The mapped WCAG text/surface pairs from AC 7 SHALL measure at least 4.5:1 in both themes when computed from the resolved `--dcf-harness-*` light/dark values.
30. WHEN `variables.css` is compared with `evidence/TOKEN-MAP.md` THEN Table C for-angular variable names SHALL remain unchanged (no `var(--dcf-harness-*)` override), and Table A names SHALL carry only `var(--dcf-harness-<slug>)` overrides with the slug derived by Rule N1.

### S2: Native elements replaced by for-angular components and `dsw-*` shell rename (P2)

Batches B1–B10 (disjoint component folders, `evidence/ELEMENTS.md` §4 merged with
`evidence/STANDARDS.md` §6) replace native elements that `@decaf-ts/for-angular` provides and
apply the S3 standards conversion for every folder they touch, preserving behaviour, hooks and
translations; batch B11 (`evidence/DSW-RENAME.md`) renames the four `dsw-*` agent shells to
`ngx-decaf-agent-*` and carries every related identifier, the S3 standards conversion and the
element swaps with them.

**Acceptance Criteria**

15. WHEN any batch file is grepped for `<button` after its batch THEN zero matches SHALL remain; each replaced control SHALL use `ngx-decaf-button` with its click routed through `(clickEvent)` and the previous accessible name and `data-testid` preserved.
16. WHEN any batch file is grepped for `<input` after its batch THEN only `type="hidden"` matches SHALL remain; text/search/email/number/url/default inputs SHALL use `ngx-decaf-input`, password `ngx-decaf-password-field`, date `ngx-decaf-date-picker`, checkbox `ngx-decaf-checkbox`, radio `ngx-decaf-radio`, range `ngx-decaf-range`.
17. WHEN any batch file is grepped for `<textarea`, `<select`, `<label`, `<img` or `<fieldset` after its batch THEN zero matches SHALL remain and those elements SHALL use `ngx-decaf-text-area`, `ngx-decaf-select` with its `[options]` input, `ngx-decaf-label`, `ngx-decaf-image` and `ngx-decaf-fieldset`.
18. WHEN a `<table>` appears in a batch file THEN it SHALL be replaced by `ngx-decaf-table` where the tabular data shape fits, or the file SHALL be named in `REPORT.md` with the reason it stays native; no unrecorded `<table` match SHALL remain.
19. IF a native element is left in a batch file THEN it SHALL be one of `<a href>`, `<svg>`, `<canvas>`, `<div>`, `<span>`, `<form>`, `<details>`, `<summary>`, `<h1>`–`<h6>`, `<audio>`, `<video>`, `<iframe>` or a hidden input.
20. WHEN a batch completes THEN `cd src/frontend && ../../node_modules/.bin/ng build --configuration development` SHALL exit 0 with 0 errors, every batch file with a sibling `*.component.spec.ts` SHALL have that spec updated in the same batch commit, and BEFORE and AFTER screenshots of each changed screen (at least one before and one after image pair per screen) SHALL exist under `evidence/screens/<batch-id>/` and be listed in `REPORT.md`.
21. WHEN a template is edited THEN visual classes SHALL live in the component `theme.ts` with `dcf-` class names, existing i18n keys SHALL remain in use for every label/placeholder, and no `dsw-`, `dcfh-` or BEM class SHALL be introduced.
31. WHEN batch B11 runs THEN the four agent shells SHALL use the selectors `ngx-decaf-agent-composer-shell`, `ngx-decaf-agent-session-header`, `ngx-decaf-agent-settings-drawer` and `ngx-decaf-agent-sidebar`, classes `DcfAgentComposerShellComponent`, `DcfAgentSessionHeaderComponent`, `DcfAgentSettingsDrawerComponent` and `DcfAgentSidebarComponent`, and folders/files named `agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar` renamed with `git mv`.
32. WHEN B11 changes the slot markers THEN they SHALL be `agentComposerAccessory`/`Dock`/`Tools`/`Footer`, `agentSessionHeaderLeading`/`Actions`, `agentSidebarBrand`/`Sessions`/`Footer` in the directive selector, templates, specs and READMEs.
33. WHEN B11 changes the harness-owned identifiers THEN no `ngx-decaf-dsw-`, `DcfDsw`, `dswComposer`, `dswSessionHeader`, `dswSidebar`, `dcf-dsw-`, `dsw-settings-drawer-in` or `agent.dsw` identifier SHALL remain under `src/`, `plugins/` or `tests/`.
34. WHEN B11 renames the i18n keys THEN `en.json` and `pt.json` SHALL carry `agent.sidebar.*`, `agent.session.*`, `agent.composer.*` and `agent.settings.*` with the same values, and the four components and their specs SHALL reference the new keys with zero `agent.dsw` references left.
35. WHEN B11 renames the registry THEN `@Dynamic()` SHALL register the four new selectors (the selector is the registry key) and no `ngx-decaf-dsw-*` registration SHALL remain; the Angular build SHALL exit 0 with 0 errors, and the four updated component specs SHALL be recorded as run or as blocked by the existing `NG0203` checkout failure (`BUG-17-12-2026-05`).
36. WHEN B11 edits the shared token sheet THEN `src/ui/harness/styles/variables.css` SHALL select `ngx-decaf-agent-sidebar` (not `ngx-decaf-dsw-sidebar`), B11 SHALL run after S1, and the precondition check (`git status --porcelain src/ui/agent/components/dsw-*` empty and commit `11ac144` in history) SHALL be verified at the start of B11.

### S3: Decaf component standards, utility-first styling and BEM removal (P2)

Every component folder under `src/ui/{harness,agent,gen-ui,slots}` follows the decaf component
and styling contract (`decaf-angular-component`, `decaf-angular-styling`, AGENTS.md Frontend),
with BEM/semantic hooks converted to Tailwind utilities, semantic attributes and non-BEM `dcf-*`
hooks only where irreducible; the folder-disjoint batch map and rules live in
`evidence/STANDARDS.md`.

**Acceptance Criteria**

37. WHEN any component folder under `src/ui/{harness,agent,gen-ui,slots}` (110 folders) is inspected THEN it SHALL contain a `theme.ts`; every component/page class SHALL carry `@Dynamic()` and an `ngx-decaf-*` element selector; every component/page SHALL use `templateUrl` (`.html`) and `styleUrl` (`.scss`) with zero inline `template:` and zero inline `styles:` metadata in component/page `.ts` files; and component templates SHALL contain zero static `style=` attributes and zero static `[style.*]` bindings.
38. WHEN a batch completes THEN every touched component folder SHALL have zero BEM class hooks (`__` element or `--` modifier) in templates, `theme.ts`, component scss, inline CSS and specs; zero `is-*`/`has-*` state classes; and zero class hooks starting `ct-`, `pe-`, `dsw-`, `dsl-` or `dcfh-`; remaining class tokens SHALL be Tailwind utilities plus non-BEM `dcf-*` stable selectors only.
39. WHEN styling is converted THEN visual rules SHALL be Tailwind utilities in the component `theme.ts` class map or template; state variants SHALL bind from `data-*`/`aria-*` attributes or theme-map class bindings; rules that cannot be utilities (keyframes, pseudo-elements, third-party inner DOM/`::ng-deep`, SVG/canvas internals, `:host-context(.dcf-palette-dark)` custom properties) SHALL live in the component `.scss` under a non-BEM `dcf-*` hook or `:host` selector with a comment directly above stating why utilities cannot express it; specs SHALL select by role, `data-testid` or a data/aria attribute and SHALL contain zero CSS class queries on BEM/legacy hooks.
40. The 12 page components in the seven folders without `theme.ts` SHALL be converted in batches B1, B3, B4 and B5: inline `template` moves to a sibling `.html`, inline `styles:` CSS converts to utilities in the folder `theme.ts` (plus a minimal sibling `.scss` only for irreducible rules), each page gains `@Dynamic()`, its selector stays `ngx-decaf-*`, and its inputs/outputs/behaviour/i18n keys/`data-testid` counts are preserved.
41. The final batch map SHALL assign every component folder with a finding to exactly one batch: B1–B10 absorb the standards conversion for the folders they touch (B7 excludes the four `dsw-*` folders), B11 performs the rename plus standards conversion and element swaps for the four `dsw-*` shells, and B12–B18 cover the 46 standards-only folders; batches SHALL be folder-disjoint with zero duplicated or unassigned folders, and the 7 clean folders SHALL not be edited.
42. WHEN a batch completes THEN it SHALL close on the Angular build exiting 0 with 0 errors, its updated sibling specs, BEFORE/AFTER screenshots per changed screen under `evidence/screens/<batch-id>/`, and at the final head a repo-wide grep over `src/ui/{harness,agent,gen-ui,slots}` component folders SHALL report zero `__`/`--` class hooks, zero `is-`/`has-` state hooks, zero `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` class hooks, zero `styles:` metadata, zero inline `template:` in component/page decorators (test-only stubs in `harness/testing/harness-ui-testing.ts` excluded), and every component folder containing `theme.ts`.
43. WHEN a component template or theme is edited THEN styling SHALL follow `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-consumer` and AGENTS.md Frontend: colour utilities from palette tokens with the `dark:` counterpart in the same class string, dark mode via `.dcf-palette-dark` only (zero `prefers-color-scheme`), zero hex/rgb/oklch literals in changed `theme.ts`/scss class rules, no host class/attribute bindings, no Tailwind `@theme` edit, and zero changed lines in `src/frontend/src/global.scss`, `tailwind.css`, `theme/variables.scss`.

### S4: Accessibility WCAG 2.2 AA verified with global and booster skills (P1)

Every changed component and screen meets WCAG 2.2 Level A and AA, verified and recorded with the
global `accessibility-audit` skill and the boosters `fixing-accessibility` and `baseline-ui`.

**Acceptance Criteria**

44. Every component and screen changed by S1, S2 or S3 SHALL meet WCAG 2.2 Level A and AA: accessible name on every interactive control (icon-only control has a translated `aria-label` and visible tooltip; decorative icon `aria-hidden="true"`), labelled inputs/selects/textareas with errors tied by `aria-describedby` and `aria-invalid="true"`, native semantics first or complete ARIA role pattern, `tabindex` never greater than 0, Escape closes dialogs/overlays and focus returns or is trapped per the widget, focus always visible (never removed without a visible replacement), image `alt` meaningful or empty, heading order and table `<th>`, `prefers-reduced-motion` respected, no hover-only action, target at least 24x24 CSS px (`.dcf-touch-target`/`.dcf-touch-target-hit` where smaller), and text/icon contrast at least 4.5:1 in light and dark.
45. The implementer SHALL run the global skill `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md` (including `scripts/a11y_scanner.py` and `scripts/contrast_checker.py`), the booster `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/fixing-accessibility/SKILL.md` and the booster `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/baseline-ui/SKILL.md` over every changed batch, plus `fixing-motion-performance/SKILL.md` where motion/transition classes change and read-only `improve-ui/SKILL.md` as audit reference, and SHALL record commands, results and resolved violations in `REPORT.md` `## Accessibility audit`.
46. WHEN the accessibility audit finds a real WCAG 2.2 A/AA violation in touched files THEN the batch SHALL fix it and rerun the audit before closing; scanner false positives on Angular property bindings (`[alt]`, `[attr.aria-label]`, ...) SHALL be recorded with file:line and reason; the batch and final reports SHALL show zero unresolved real Critical/Serious violations, and the reviewer SHALL rerun the same skills/scans at head and record the results in `evidence/review-head-*`.

### Cross-cutting

25. The implementation SHALL NOT add any reference to `/home/demerson/development/pdm/decaf/for-angular` or `upstream/deepseek` under `src/**` and SHALL write only inside the repository working tree.

## Out of scope

| Excluded | Why |
| --- | --- |
| Screen layout, navigation or copy redesign | this feature changes tokens, element implementation and styling mechanics, not the product UI content of the screens |
| Editing or rebuilding `@decaf-ts/for-angular` (source, dist, stories) and copying/importing `@decaf-ts/for-angular/primitives` into `src/ui` | read-only library; owner decision: no `src/ui/primitives`, no `@harness/primitives`, no primitives import; owner ports `primitive-text` in for-angular himself (`evidence/PRIMITIVES.md`) |
| Reconciling `src/ui/harness/theme/_tokens.scss` with `variables.css` and its legacy scope selectors | pre-existing debt tracked in `TICKET-18-12-2026-03`; shared stylesheet audited in `evidence/STANDARDS.md` with no BEM hooks to convert; out of the component-folder batches |
| The 12 dangling `--dcf-alias-*` tokens in TS page themes, `INVENTORY.md`/`TOKENS.md` drift and legacy `dsw-` debt outside B11 | pre-existing naming/cleanup debt tracked in `TICKET-18-12-2026-03` |
| Regenerating the full `INVENTORY.md` / `TOKENS.md` tables | owner-authored reference docs; only `README.md` is updated by S1, doc drift is in `TICKET-18-12-2026-03` |
| Rewriting or re-committing the owner's already-landed rename (`11ac144`) or the owner's uncommitted `AGENTS.md` edit | owner commit `11ac144` landed the `--dcfh-` -> `--dcf-` rename, tracked `variables.css` and committed the four dsw folders' edits; the implementer only verifies the precondition greps at start (AC 14) and never stages `AGENTS.md` |
| Changing `src/frontend/src/theme/variables.scss` (Montserrat) to let the user-suggestion font win on `html, body, *` | app style file kept after the harness entry per the owner correction; recorded as a flagged decision in `REPORT.md` |
| Native `<form>`, `<details>/<summary>`, headings, links, media and layout wrappers; test-only stubs in `src/ui/harness/testing/harness-ui-testing.ts` (Kanban, code-editor, terminal buttons/stubs) | no for-angular component equivalent or semantic HTML required (AC 19); the stubs are test-only fixtures, not product screens, tracked in `TICKET-18-12-2026-03` |
| Other `dsw` debt outside the four agent shells (plugin `--dsw-alias-*` themes/skills, `INVENTORY.md`/`README.md` stale paths, e2e prose comments) | tracked in `TICKET-18-12-2026-03` (`evidence/DSW-RENAME.md` §3.2–3.3); B11 renames the four shells, converts their standards and swaps their controls only |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Override value form | `var(--dcf-harness-<slug>)` references in `variables.css` into `tokens.css` | owner decision verbatim "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular" closes it; single value source in `tokens.css` | y |
| Harness naming rule | Rule N1/N2 in `evidence/TOKEN-MAP.md`: `--dcf-harness-` + for-angular name with leading `--` and leading `dcf-` stripped; user-suggestion-only tokens keep their role name under `--dcf-harness-` | one deterministic written rule over the for-angular vocabulary; 548 distinct harness declarations from Tables A/B; flagged for review | n |
| `tokens.css` rename | slice S1 rewrites every current `--dcf-<role-name>` (491) to its `--dcf-harness-*` name from TOKEN-MAP Tables A/B (548 distinct) | owner answer "3 entra logo"; deterministic table, values resolved; owner rename `--dcfh-` -> `--dcf-` already committed at `11ac144` | y |
| App import point | reuse `variables.css` as the single harness entry registered in `angular.json` in place of the two for-angular entries; it imports the for-angular sheets first, then `tokens.css`; no new `index.css` | owner correction "posso apenas importar em harness e importar de harness em frontend"; one import point and zero new files | y |
| SCSS import form | `@import url("@decaf-ts/for-angular/assets/...scss")` for the two SCSS sheets, `@import "./tokens.css";` for the catalogue; SCSS is the standard stylesheet format | owner answer "5 sim, scss é o padrao"; verified `@tailwindcss/postcss` cannot parse plain SCSS imports | y |
| Default font | `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)` in `variables.css`; the app's later `src/theme/variables.scss` keeps Montserrat in the app | harness entry loads before the app files; app brand font file untouched (flagged) | n |
| Primitives | none copied or imported: no `src/ui/primitives`, no `@harness/primitives` alias; owner ports `primitive-text` into for-angular text component | owner answer "vou portar para text em for angular, o resto dos primities sao desnecessarios, ja temos em for angular, nao vamos usar nada de la." | y |
| Precondition | verify at the start of implementation that the owner's rename/commits are in place: commit `11ac144` in history; `git status --porcelain src/ui/harness/styles src/ui/agent/components/dsw-*` empty; `git ls-files --error-unmatch src/ui/harness/styles/variables.css` succeeds; `grep -c -- '--dcfh-' src/ui/harness/styles/tokens.css` is 0; `grep -c -- '--dcf-harness-' src/ui/harness/styles/tokens.css` is 0 before S1; 491 `--dcf-*` declarations in `tokens.css` | owner answer "ja fiz, verifique"; owner commit `11ac144` landed the prefix rename, tracked `variables.css` and the four dsw folders' edits; verification only, no waiting on future owner work | y |
| Standards scope | every component folder in `src/ui/{harness,agent,gen-ui,slots}` converted to the decaf component/styling contract; B1–B18 folder-disjoint batches per `evidence/STANDARDS.md` §6; remove all BEM hooks including `dcf-*__*`; state via `data-*`/`aria-*`; minimal scss only under a documented non-BEM `dcf-*` hook | owner requirement verbatim "os componentes todos, tem que estar nos padroes do decaf e usar as regras de styling para evitar classes BEM"; decaf-angular-component theme.ts contract; conversion details flagged in `REPORT.md` | y |
| Accessibility verification | WCAG 2.2 AA on every changed screen; global `accessibility-audit` skill + boosters `fixing-accessibility`, `baseline-ui` recorded per batch in `REPORT.md`; `fixing-motion-performance`/`improve-ui` where relevant; false positives triaged with line evidence | owner answer "tem que atender aos requisitos de acessibilidade, use as skills globais e em boosters para isso"; skills exist at `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/` | y |
| B11 rename scope | rename class/folder/theme/markers/i18n/scss hooks together with the selector and convert the four shells to S3 standards in the same batch | one consistent rename and one edit pass; flagged decision in `REPORT.md` | n |
| Execution order of batches | S1 first; S3 shared-styles audit (no edits) then batches B1–B18 folder-disjoint after S1; B1 shell first; B11 after S1; accessibility audit per batch and at final head | owner requirement + playbook throughput checkpoint; folder map in `evidence/STANDARDS.md` §6 | n |

**Open questions:** none - the owner answers closed primitives (no move, S-PRIM removed), tokens.css rename timing (S1), SCSS `@import url()` form and the boosters location (`/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/` contains `fixing-accessibility`, `baseline-ui`, `improve-ui`, `fixing-motion-performance`); the remaining design details are flagged decisions in `REPORT.md` `## Decision`.

## Sources

- Owner task request, override, correction, naming decision, answers and standards requirement (quoted verbatim under the title) — non-binding - user: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular)", "3 entra logo", "5 sim, scss é o padrao", "2 - vou portar para text em for angular, o resto dos primities sao desnecessarios, ja temos em for angular, nao vamos usar nada de la.", "4 - tem que atender aos requisitos de acessibilidade, use as skills globais e em boosters para isso", "outro ponto que esquecemos de validar faltou avisar que os componentes todos, tem que estar nos padroes do decaf e usar as regras de styling para evitar classes BEM".
- User suggestion (palette source) — non-binding - user: "essa modificação dos tokens baseado no user suggestion" — values already copied into `src/ui/harness/styles/tokens.css`.
- `evidence/TOKENS-TODAY.md`, `evidence/TOKEN-MAP.md`, `evidence/ELEMENTS.md`, `evidence/STANDARDS.md`, `evidence/DSW-RENAME.md`, `evidence/PRIMITIVES.md`, `evidence/PROPOSALS.md` — planner evidence produced this run (no capture images).
- `src/ui/harness/styles/README.md`, `TOKENS.md`, `INVENTORY.md`, `src/ui/harness/styles/tokens.css` and `variables.css` at `11ac144`, and `workdocs/ai/analisys/ANALYSIS-18-12-2026-css-variables-after-dcfh-rename.md` — current facts.
- Project skills `workdocs/ai/skills/decaf-angular-component/SKILL.md`, `decaf-angular-styling/SKILL.md`, `decaf-angular-consumer/SKILL.md`, `decaf-angular-pages/SKILL.md`, `decaf-angular-testing/SKILL.md`; global `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md` and boosters `/home/demerson/development/saaskit/utils/ai/boosters/ui-skills/skills/{fixing-accessibility,baseline-ui,improve-ui,fixing-motion-performance}/SKILL.md`.
