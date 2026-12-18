# Harness UI token layer, for-angular element fixes and primitives

**Approved**: 2026-12-18 - user: "Hoje, o front-end importa do for Angular os tokens de CSS de lá. Com a nossa modificação, ele vai começar a importar dos tokens de harness UI. Em harness UI, a gente vai importar os tokens do for Angular e sobrescrever. Porque sobrescrevendo de harness UI, a gente tanto altera a aparência dos componentes do for Angular, quanto dos próprios componentes de harness UI. Uma das partes dessa tarefa que você vai executar agora, além de fazer essa modificação dos tokens baseado no user suggestion, vai ser consertar todos os componentes de harness UI que utilizam elementos HTML que existam dentro do for Angular. E ainda tem uma lib lá no source do for Angular, chamada primitives, que eu acho que também foi projetada para estar aqui," (team mode: plan review waived; verification is the team reviewer's)

**Approved** (override, verbatim): 2026-12-18 - user: "Então, na verdade, o que você tem que fazer é fazer o levantamento dos tokens do user suggestion, mapear para os tokens do for Angular e sobrescrever no variables.css do harness UI." (team mode: plan review waived; verification is the team reviewer's) — the override fixes the override file as `src/ui/harness/styles/variables.css` and keeps `tokens.css` as the user-suggestion catalogue.

**Approved** (amend — owner correction on Part 1 layering, verbatim): 2026-12-18 - user: "posso apenas importar em harness e importar de harness em frontend" (team mode: plan review waived; verification is the team reviewer's) — `src/ui/harness/styles/variables.css` is the ONE harness entry: it imports the for-angular token/style CSS first, then `./tokens.css`, then overrides the for-angular variables by name; `src/frontend/angular.json` stops registering the for-angular entries directly and registers only the harness entry in their place (keep `src/tailwind.css`, `src/global.scss`, `src/theme/variables.scss`).

**Approved** (amend — owner token naming decision, verbatim): 2026-12-18 - user: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular)" (team mode: plan review waived; verification is the team reviewer's) — `tokens.css` holds the user-suggestion VALUES under `--dcf-harness-<role-name>` names derived from the for-angular variable vocabulary (TOKEN-MAP Rules N1–N3), `variables.css` overrides each mapped for-angular variable by name with `var(--dcf-harness-<slug>)` (Rule N4), and the rename of `tokens.css` content from `--dcf-*` to the `--dcf-harness-*` names is part of slice S1 (Rule N5).

**Approved** (amend — owner addition, verbatim): 2026-12-18 - user: "ngx-decaf-dsw- vira ngx-decaf-agent-" (team mode: plan review waived; verification is the team reviewer's) — batch B11 renames the four `dsw-*` agent shells to `ngx-decaf-agent-*` (selector, class, folder, files, theme symbols, slot markers, i18n keys, scss hooks, specs, READMEs; `evidence/DSW-RENAME.md`).

## Problem

The frontend loads the `@decaf-ts/for-angular` token layer (`src/frontend/angular.json:23-29`,
`src/frontend/src/tailwind.css:1`, the library `main.no-core.scss` -> `theme/variables.scss`),
and nothing else: the user-suggestion design-token catalogue
(`src/ui/harness/styles/tokens.css`, 491 tokens, committed in `f8b6c20`) and the harness-owned
for-angular variable sheet (`src/ui/harness/styles/variables.css`, 329 unique declarations,
owner's uncommitted file) are not imported by any stylesheet (`evidence/TOKENS-TODAY.md`). The
app therefore paints the for-angular purple brand (`#5b2ecc`), its for-angular radius, shadow
and spacing scales and the Inter/Montserrat font stack; neither the for-angular components nor
the harness UI components render the user-suggestion look the owner asked for. In addition,
`variables.css` references 16 undeclared host tokens (`--dcf-alias-*`,
`--dcf-specific-sidebar-fill`) whose fallbacks are system colours, and its values no longer
match the library source (43 values renamed to `--dcf-*`).

Separately, 82 production templates under `src/ui/**` still use native HTML elements that
`@decaf-ts/for-angular` already provides as components: 70 files carry at least one target
element — in `src/ui/harness/**` alone 209 `<button>`, 79 `<input>`, 28 `<select>`, 11
`<textarea>`, 100 `<label>`, 16 `<table>`; in `src/ui/agent/**` 22 `<button>`, 1 `<input>`, 6
`<img>`; in `src/ui/gen-ui/**` 21 `<button>`, 8 `<input>`, 8 `<label>`, 4 `<img>`, 1 `<table>`
(`evidence/ELEMENTS.md`). These bypass the library's theming, accessible names, keyboard
behaviour and form-field error wiring: whoever uses those screens gets native controls that do
not adapt to the palette or the library's states.

Finally, `@decaf-ts/for-angular/primitives` (five decorated-model primitives plus projection
helpers) was created in the same for-angular release as `slots` (commit `703e52f4`,
DECAF-895); `src/ui/slots` is already a copy of `for-angular/src/slots` inside the harness while
`primitives` stayed in for-angular and is only mirrored as a test fixture
(`tests/fixtures/for-angular/primitives/**`, `tests/unit/frontend/primitives/field-projection.test.ts`);
its ownership is split and its only harness caller works around the ESM/CJS bundling mismatch
(`evidence/PRIMITIVES.md`).

When this ships: the frontend imports the harness token entry as its only token import point (the harness file itself imports the for-angular sheets first, then `tokens.css`, then the overrides), every for-angular variable
used by the harness resolves to the mapped user-suggestion value in light and dark themes
(`evidence/TOKEN-MAP.md`), both for-angular and harness UI components render the
user-suggestion palette, radius, shadows, fonts and motion with the main text/surface pairs
verified at WCAG AA, the harness UI templates use for-angular components with behaviour,
`data-testid` hooks and translation preserved, and the primitives ownership question is settled.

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
   verified in `evidence/TOKENS-TODAY.md` §2.1), then overrides each mapped for-angular variable
   by its for-angular name with `var(--dcf-harness-<slug>)` per `evidence/TOKEN-MAP.md` Rules
   N1/N4 (Table A, 125 names); the 204 unchanged for-angular names (Table C) stay as-is; the 16
   undeclared `--dcf-*` host references are replaced.
3. `src/ui/harness/styles/tokens.css` (exists; owner commits the prefix rename first) — slice S1
   renames every current `--dcf-<role-name>` to its `--dcf-harness-*` name from `evidence/TOKEN-MAP.md`
   Tables A (125 for-angular-derived names) and B (431 new harness tokens), resolved light values
   on `:root` and dark values on `.dcf-palette-dark` (Rule N3), formula tokens kept as
   `color-mix` over harness names; `tokens.css` declares only `--dcf-harness-*` names and stays
   the only value catalogue (door 2, door 3).
4. out: the Angular esbuild pipeline compiles the single entry into
   `dist/client2/browser/styles.css` (exists build artifact) in styles-array order; every harness
   UI component (`--dcf-alias-*` chain and Tailwind utilities) and every for-angular component
   (`--dcf-color-*`, `--color-*`, `--text-theme-sm`) reads its for-angular name, overridden to
   `var(--dcf-harness-*)`; the owner edits the look by editing `--dcf-harness-*` values; the
   app's `src/theme/variables.scss` still loads after the harness entry, so its Montserrat
   `--dcf-default-dynamic-font` shadows the harness mapping of that name in the app (flagged).
5. `src/ui/**` templates (exists) — batches B1–B10 replace native elements with
   `@decaf-ts/for-angular` components per `evidence/ELEMENTS.md`, each batch closing on
   `ng build`, its specs and BEFORE/AFTER screenshots; batch B11 renames the four `dsw-*` agent
   shells to `ngx-decaf-agent-*` per `evidence/DSW-RENAME.md` (`git mv` for folders/files;
   selector, class, theme symbols, slot markers, i18n keys, scss hooks, specs, READMEs), after
   the owner commits the uncommitted edits in those folders and after S1 (shared
   `variables.css`).
6. `src/ui/primitives` (new, door 4, conditional S-PRIM) — copy of for-angular `src/primitives/**`
   with the `@harness/primitives` alias, only when the owner accepts the move.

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
    HUI -->|"batches B1-B10 replace native elements"| HUI
    HUI -->|"batch B11 renames dsw-* to ngx-decaf-agent-*"| HUI
    HUI -.->|"conditional S-PRIM (door 4)"| PRIM["src/ui/primitives (new)"]
```

**Changes underneath**

| Front        | What changes                                                                                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| domain       | `src/ui/harness/styles/variables.css` becomes the single harness stylesheet entry registered in `src/frontend/angular.json` in place of the two for-angular entries; it imports the for-angular token/style sheets first, then `./tokens.css`, then overrides the for-angular variables by name with `var(--dcf-harness-<slug>)`; the for-angular name stays the consumer-facing name |
| domain       | `tokens.css` moves all 491 user-suggestion values onto `--dcf-harness-*` names by role: Table A (125 for-angular-derived harness tokens) + Table B (431 new harness tokens); Table C keeps 204 for-angular names unchanged; 16 host references resolved; no `--dcf-` name remains (`evidence/TOKEN-MAP.md`)                                                                           |
| stored data  | nothing to migrate; CSS custom properties only                                                                                                                                                                                                                                                                                                                                        |
| readers      | `src/frontend/angular.json` styles cascade (`src/tailwind.css` first, then the harness entry, then `src/global.scss` and `src/theme/variables.scss`), every `src/ui/**` component and every `@decaf-ts/for-angular` component compiled into the app; `src/ui/harness/styles/README.md` updated in S1                                                                                  |
| templates    | 69 `src/ui/**` files across batches B1–B10 swap native elements for library components; `src/ui/agent/**`, `src/ui/gen-ui/**`, `src/ui/slots/**` reported separately in `evidence/ELEMENTS.md`                                                                                                                                                                                        |
| agent shells | batch B11 renames the four `dsw-*` agent shells (`ngx-decaf-dsw-*`/`DcfDsw*`/folders/theme types/markers/i18n keys/`dcf-dsw-*` scss hooks) to `ngx-decaf-agent-*`/`DcfAgent*`/`agent-*` (`evidence/DSW-RENAME.md`)                                                                                                                                                                    |
| primitives   | conditional copy into `src/ui/primitives` with `@harness/primitives` (S-PRIM)                                                                                                                                                                                                                                                                                                         |

**The data.**

Data: none - CSS custom properties and templates only; nothing is persisted, migrated or re-shaped.

## Surface

None - nothing consumed outside. No route, HTTP contract or public package API changes; the
only new consumed shape is the internal stylesheet entry recorded in `Landing` door 1.

## Landing

| One-way door                                           | Literal shape                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Alternative rejected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App stylesheet single entry and order                  | `src/frontend/angular.json` `styles` = `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` (the two `node_modules/@decaf-ts/for-angular/assets/*` entries removed); `variables.css` starts with `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";`, then its mapped overrides                                                                                                            | Keeping the two for-angular entries in `angular.json` beside a separate harness entry, or `@import` inside `src/global.scss` / `src/tailwind.css` — two frontend import points for the token layer; the owner correction ("posso apenas importar em harness e importar de harness em frontend") puts the for-angular layer inside the harness entry. Plain `@import "…scss"` is also rejected: verified `@tailwindcss/postcss` cannot parse SCSS direct imports; `@import url()` is required for the two SCSS sheets |
| Harness token namespace and naming rule                | `tokens.css` declares only `--dcf-harness-<slug>` names: for a mapped for-angular variable `--X` (leading `--` and a leading `dcf-` stripped) the harness name is `--dcf-harness-<slug>` (e.g. `--dcf-content-background` -> `--dcf-harness-content-background`); user-suggestion tokens with no for-angular role are `--dcf-harness-<role-name>` (Table B); `variables.css` overrides each mapped for-angular variable as `--<for-angular-name>: var(--dcf-harness-<slug>);` (owner: `var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular`) | Keeping user-suggestion names / `--dcf-*` as the owner-editable tokens (owner rejected: the name must follow the for-angular vocabulary); overriding for-angular names directly in the same namespace (rejected earlier by the owner; two vocabularies collide and the cascade becomes fragile)                                                                                                                                                                                                                      |
| `tokens.css` content rename to `--dcf-harness-*` in S1 | Literal shape: every current `--dcf-<role-name>` is replaced by the `--dcf-harness-<slug>` from `evidence/TOKEN-MAP.md` Tables A/B, values resolved (no `var(--dcf-*)` chains), light on `:root`, dark on `.dcf-palette-dark`; formula tokens stay `color-mix` over harness names                                                                                                                                                                                                                                                                                    | Keeping the `--dcf-*` names until later (leaves the old vocabulary in `tokens.css`, so `variables.css` cannot reference `var(--dcf-harness-*)` by the rule; the rename is mechanical through the table and belongs to the same slice)                                                                                                                                                                                                                                                                                |
| `@harness/primitives` alias (conditional S-PRIM)       | `src/ui/primitives/public-api.ts` + `ng-package.json` + five `primitive-*/` folders copied from for-angular; `src/frontend/tsconfig.json` path `"@harness/primitives": ["../ui/primitives/public-api.ts"]`                                                                                                                                                                                                                                                                                                                                                           | Keeping the entry in for-angular (`@decaf-ts/for-angular/primitives`) — split ownership with `src/ui/slots` and the ESM/CJS test-fixture workaround                                                                                                                                                                                                                                                                                                                                                                  |

- Nothing else in this change is hard to reverse.

## Criteria

### S1: Harness token layer wired and overriding for-angular (P1)

The app loads the harness sheet last; for-angular and harness UI components read the
user-suggestion values in light and dark, with one value source and AA text pairs.

**Acceptance Criteria**

1. WHEN `src/frontend/angular.json` is read THEN its `styles` array SHALL be exactly `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]` in that order, with no direct `node_modules/@decaf-ts/for-angular/assets/...` entry.
2. The harness entry `src/ui/harness/styles/variables.css` SHALL start with the three imports `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`, `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`, `@import "./tokens.css";` in that order as its first non-comment statements.
3. The harness entry SHALL declare every Table A for-angular variable name from `evidence/TOKEN-MAP.md` as `--<for-angular-name>: var(--dcf-harness-<slug>);` in every block where that name appears, and SHALL NOT use a user-suggestion literal value for a mapped variable (single source of truth in `tokens.css`).
4. WHEN the two harness stylesheets are parsed THEN `tokens.css` SHALL declare only `--dcf-harness-*` custom properties and `tokens.css` and `variables.css` SHALL contain zero `--dcf-` names and zero `--dcf-alias-`, `--dcf-specific-sidebar-fill`, `--dsw-` or `--dsl-g-` references in the mapped declarations.
5. WHEN light theme is active THEN `--dcf-alias-surface-canvas` SHALL resolve to `oklch(0.985 0 0)`, `--dcf-card-background` to `oklch(1 0 0)`, `--dcf-content-background` to `oklch(0.985 0 0)`, `--dcf-color-primary` to `oklch(0.24 0 0)` and `--dcf-alias-text-primary` to `oklch(0.18 0 0)`.
6. WHILE `.dcf-palette-dark` is set THEN the same variables SHALL resolve to `oklch(0.210 0.002 250)`, `oklch(0.250 0.002 250)`, `oklch(0.210 0.002 250)`, `oklch(0.900 0.002 250)` and `oklch(0.970 0.002 250)` respectively, with zero `prefers-color-scheme` rules in either harness stylesheet.
7. The mapped text/surface pairs `--dcf-alias-text-primary` on background/card/popover/sidebar, `--dcf-alias-text-secondary` and `--dcf-alias-text-tertiary` on background/card, `--dcf-alias-text-on-accent` on `--dcf-primary`, `--dcf-alias-text-on-danger` on `--dcf-color-danger`, and `--dcf-alias-state-{success,warning,danger,info}-strong` on background SHALL have WCAG contrast at least 4.5:1 in light and dark computed from the `tokens.css` values.
8. WHEN the harness text aliases resolve THEN `--dcf-alias-text-tertiary` SHALL be `var(--dcf-harness-alias-text-tertiary)` (resolved muted-foreground value) and `--dcf-alias-text-disabled` SHALL be `var(--dcf-harness-alias-text-disabled)` (resolved text-passive value).
9. The harness entry SHALL NOT introduce `--dcf-color-success` or `--dcf-color-status-in-review` as a normal-text token on light surfaces (both measure below 4.5:1 in light: 3.16:1 and 3.05:1).
10. The harness entry SHALL NOT add or modify any Tailwind `@theme` or `@theme inline` block; the compiled `.bg-primary-500` utility SHALL continue to read `var(--dcf-color-primary, #5b2ecc)`.
11. The harness entry SHALL declare `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)`; the app's `src/frontend/src/theme/variables.scss` loaded after the harness entry still declares Montserrat for that name in the app (flagged).
12. WHEN the task diff against the base is read THEN `src/frontend/src/global.scss`, `src/frontend/src/tailwind.css` and `src/frontend/src/theme/variables.scss` SHALL show zero changed lines.
13. WHEN `src/ui/harness/styles/README.md` is read after S1 THEN it SHALL state that `variables.css` is the single app stylesheet entry registered in place of the for-angular entries, that it imports `main.no-core.scss` and `theme/overrides/ionic.scss` first, then `tokens.css`, then the overrides, that `tokens.css` holds the values under `--dcf-harness-*` names, and that the mapping lives in `TOKEN-MAP.md` at the spec evidence (the "not wired anywhere yet" wording is removed).
14. WHERE the owner's rename of `tokens.css` (`--dcf-` -> `--dcf-`) and commit of `variables.css` are not yet committed WHEN S1 starts THEN the implementer SHALL stop S1 and record the precondition in `REPORT.md` instead of editing the owner's uncommitted files.

15. WHEN the declared and referenced harness names are joined THEN every `--dcf-harness-*` declared in `tokens.css` SHALL be referenced by a `var(--dcf-harness-*)` in `variables.css` or listed as a new harness token in `evidence/TOKEN-MAP.md` Table B, and every `var(--dcf-harness-*)` in `variables.css` SHALL resolve to a declaration in `tokens.css`.
16. WHEN `tokens.css` is parsed THEN it SHALL contain zero `--dcf-` names and SHALL declare the 556 `--dcf-harness-*` names of `evidence/TOKEN-MAP.md` Tables A and B (125 + 431) with their light values on `:root`.
17. Every mapped `--dcf-harness-*` token referenced by `variables.css` SHALL declare a light value on `:root` and resolve to a dark value under `.dcf-palette-dark` (an explicit dark declaration where the light and dark values differ).
18. The mapped WCAG text/surface pairs from AC 7 SHALL measure at least 4.5:1 in both themes when computed from the resolved `--dcf-harness-*` light/dark values.
19. WHEN `variables.css` is compared with `evidence/TOKEN-MAP.md` THEN Table C for-angular variable names SHALL remain unchanged (no `var(--dcf-harness-*)` override), and Table A names SHALL carry only `var(--dcf-harness-<slug>)` overrides with the slug derived by Rule N1.

### S2: Native elements replaced by for-angular components and `dsw-*` shell rename (P2)

Batches B1–B10 (disjoint files, `evidence/ELEMENTS.md` §4) replace native elements that
`@decaf-ts/for-angular` provides, preserving behaviour, hooks and translations; batch B11
(`evidence/DSW-RENAME.md`) renames the four `dsw-*` agent shells to `ngx-decaf-agent-*` and
carries every related identifier with them.

**Acceptance Criteria**

15. WHEN any batch file is grepped for `<button` after its batch THEN zero matches SHALL remain; each replaced control SHALL use `ngx-decaf-button` with its click routed through `(clickEvent)` and the previous accessible name and `data-testid` preserved.
16. WHEN any batch file is grepped for `<input` after its batch THEN only `type="hidden"` matches SHALL remain; text/search/email/number/url/default inputs SHALL use `ngx-decaf-input`, password `ngx-decaf-password-field`, date `ngx-decaf-date-picker`, checkbox `ngx-decaf-checkbox`, radio `ngx-decaf-radio`, range `ngx-decaf-range`.
17. WHEN any batch file is grepped for `<textarea`, `<select`, `<label`, `<img` or `<fieldset` after its batch THEN zero matches SHALL remain and those elements SHALL use `ngx-decaf-text-area`, `ngx-decaf-select` with its `[options]` input, `ngx-decaf-label`, `ngx-decaf-image` and `ngx-decaf-fieldset`.
18. WHEN a `<table>` appears in a batch file THEN it SHALL be replaced by `ngx-decaf-table` where the tabular data shape fits, or the file SHALL be named in `REPORT.md` with the reason it stays native; no unrecorded `<table` match SHALL remain.
19. IF a native element is left in a batch file THEN it SHALL be one of `<a href>`, `<svg>`, `<canvas>`, `<div>`, `<span>`, `<form>`, `<details>`, `<summary>`, `<h1>`–`<h6>`, `<audio>`, `<video>`, `<iframe>` or a hidden input.
20. WHEN a batch completes THEN `cd src/frontend && ../../node_modules/.bin/ng build --configuration development` SHALL exit 0 with 0 errors, every batch file with a sibling `*.component.spec.ts` SHALL have that spec updated in the same batch commit, and BEFORE and AFTER screenshots of each changed screen (at least one before-_.png and one after-_.png pair per screen) SHALL exist under `evidence/screens/<batch-id>/` and be listed in `REPORT.md`.
21. WHEN a template is edited THEN visual classes SHALL live in the component `theme.ts` with `dcf-` class names, existing i18n keys SHALL remain in use for every label/placeholder, and no `dsw-`, `dcfh-` or BEM class SHALL be introduced.

22. WHEN batch B11 runs THEN the four agent shells SHALL use the selectors `ngx-decaf-agent-composer-shell`, `ngx-decaf-agent-session-header`, `ngx-decaf-agent-settings-drawer` and `ngx-decaf-agent-sidebar`, classes `DcfAgentComposerShellComponent`, `DcfAgentSessionHeaderComponent`, `DcfAgentSettingsDrawerComponent` and `DcfAgentSidebarComponent`, and folders/files named `agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar` renamed with `git mv`.
23. WHEN B11 changes the slot markers THEN they SHALL be `agentComposerAccessory`/`Dock`/`Tools`/`Footer`, `agentSessionHeaderLeading`/`Actions`, `agentSidebarBrand`/`Sessions`/`Footer` in the directive selector, templates, specs and READMEs.
24. WHEN B11 changes the harness-owned identifiers THEN no `ngx-decaf-dsw-`, `DcfDsw`, `dswComposer`, `dswSessionHeader`, `dswSidebar`, `dcf-dsw-`, `dsw-settings-drawer-in` or `agent.dsw` identifier SHALL remain under `src/`, `plugins/` or `tests/`.
25. WHEN B11 renames the i18n keys THEN `en.json` and `pt.json` SHALL carry `agent.sidebar.*`, `agent.session.*`, `agent.composer.*` and `agent.settings.*` with the same values, and the four components and their specs SHALL reference the new keys with zero `agent.dsw` references left.
26. WHEN B11 renames the registry THEN `@Dynamic()` SHALL register the four new selectors (the selector is the registry key) and no `ngx-decaf-dsw-*` registration SHALL remain; the Angular build SHALL exit 0 with 0 errors, and the four updated component specs SHALL be recorded as run or as blocked by the existing `NG0203` checkout failure (`BUG-17-12-2026-05`).
27. WHEN B11 edits the shared token sheet THEN `src/ui/harness/styles/variables.css` SHALL select `ngx-decaf-agent-sidebar` (not `ngx-decaf-dsw-sidebar`), B11 SHALL run after S1, and the owner's uncommitted edits in the four folders SHALL be committed before B11 starts.

### S3: Conditional primitives move (S-PRIM, only if the owner accepts)

The primitives decision (recommend move, `evidence/PRIMITIVES.md`) is applied without a new
planning round.

**Acceptance Criteria**

22. WHERE the owner accepts the move WHEN S-PRIM runs THEN `src/ui/primitives/` SHALL contain `public-api.ts`, `ng-package.json`, `field-projection.ts`, `types.ts`, `README.md` and the five `primitive-{text,badge,stack,surface,model}/` folders copied from for-angular, and `src/frontend/tsconfig.json` SHALL map `"@harness/primitives"` to `"../ui/primitives/public-api.ts"`.
23. WHERE the owner accepts the move THEN `tests/unit/frontend/primitives/field-projection.test.ts` SHALL import `src/ui/primitives/field-projection` and pass under Jest, and the Angular build SHALL exit 0 with 0 errors.
24. WHERE the owner rejects the move THEN zero files under `src/ui/primitives/` SHALL be created and no `@harness/primitives` alias SHALL be added.
25. The implementation SHALL NOT add any reference to `/home/demerson/development/pdm/decaf/for-angular` or `upstream/deepseek` under `src/**` and SHALL write only inside the repository working tree.

## Out of scope

| Excluded                                                                                                                                                       | Why                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Screen layout, navigation or copy redesign                                                                                                                     | this feature changes tokens and element implementation, not the product UI of the screens                                     |
| Editing or rebuilding `@decaf-ts/for-angular` (source, dist, stories)                                                                                          | read-only library; the harness consumes the published entry points                                                            |
| Reconciling `src/ui/harness/theme/_tokens.scss` with `variables.css` and the 109 undeclared component-scoped `--dcf-*` refs                                    | pre-existing debt tracked in `TICKET-18-12-2026-03`; the spec maps `variables.css` only                                       |
| The 12 dangling `--dcf-alias-*` tokens in TS page themes, 29 `dcfh-*` class names and legacy `dsw-`/`--ds-*` renames                                           | pre-existing naming/cleanup debt tracked in `TICKET-18-12-2026-03`                                                            |
| Regenerating the full `INVENTORY.md` / `TOKENS.md` tables                                                                                                      | owner-authored reference docs; only `README.md` is updated by S1, doc drift is in `TICKET-18-12-2026-03`                      |
| The owner's prefix rename in `tokens.css` and commit of `variables.css`                                                                                        | owner working-tree edits; S1 runs only after they are committed (AC 14)                                                       |
| Changing `src/frontend/src/theme/variables.scss` (Montserrat) to let the user-suggestion font win on `html, body, *`                                           | app style file kept after the harness entry per the owner correction; recorded as a flagged decision in `REPORT.md`           |
| Native `<form>`, `<details>/<summary>`, headings, links, media and layout wrappers; the Kanban test stub in `src/ui/harness/testing/harness-ui-testing.ts:339` | no for-angular component equivalent or semantic HTML required (AC 19); the stub is test-only, not a product screen            |
| Other `dsw` debt outside the four agent shells (plugin `--dsw-alias-*` themes/skills, `INVENTORY.md`/`README.md` stale paths, e2e prose comments)              | tracked in `TICKET-18-12-2026-03` (`evidence/DSW-RENAME.md` §3.2–3.3); B11 renames the four shells and their identifiers only |

## Assumptions

| Assumption                 | Chosen default                                                                                                                                                                                         | Rationale                                                                                                                                            | Confirmed? |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Override value form        | `var(--dcf-harness-<slug>)` references in `variables.css` into `tokens.css`                                                                                                                            | owner decision verbatim "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular" closes it; single value source in `tokens.css` | y          |
| Harness naming rule        | Rule N1/N2 in `evidence/TOKEN-MAP.md`: `--dcf-harness-` + for-angular name with leading `--` and leading `dcf-` stripped; user-suggestion-only tokens keep their role name under `--dcf-harness-`      | one deterministic written rule over the for-angular vocabulary; flagged for review                                                                   | n          |
| `tokens.css` rename        | slice S1 rewrites every `--dcf-<role-name>` to its `--dcf-harness-*` name from TOKEN-MAP Tables A/B                                                                                                    | owner decision; deterministic table, values resolved                                                                                                 | y          |
| App import point           | reuse `variables.css` as the single harness entry registered in `angular.json` in place of the two for-angular entries; it imports the for-angular sheets first, then `tokens.css`; no new `index.css` | owner correction "posso apenas importar em harness e importar de harness em frontend"; one import point and zero new files                           | y          |
| Default font               | `--dcf-default-dynamic-font: var(--dcf-harness-default-dynamic-font)` in `variables.css`; the app's later `src/theme/variables.scss` keeps Montserrat in the app                                       | harness entry loads before the app files; app brand font file untouched (flagged)                                                                    | n          |
| Primitives owner choice    | move copy to `src/ui/primitives` with `@harness/primitives` (S-PRIM), flagged for the owner                                                                                                            | same-commit creation with `slots` and the `src/ui/slots` copy precedent; `evidence/PRIMITIVES.md`                                                    | n          |
| Precondition               | owner commits the `tokens.css` rename and `variables.css` before S1 edits them, and commits the 7 uncommitted files in the four `dsw-*` folders before B11 runs                                        | stated in the task page and owner addition; avoids staging owner's work                                                                              | y          |
| B11 rename scope           | rename class/folder/theme/markers/i18n/scss hooks together with the selector (recommended)                                                                                                             | one consistent rename; flagged decision in `REPORT.md`                                                                                               | n          |
| Execution order of batches | S1 first; B1–B10 in parallel because files are disjoint                                                                                                                                                | playbook throughput checkpoint                                                                                                                       | n          |

**Open questions:** none - the owner decision closed the value-form question; the primitives move is a flagged decision with a conditional slice (S3), and the remaining flagged design decisions are recorded in `REPORT.md` `## Decision`.

## Sources

- Owner task request, override, correction and naming decision (quoted verbatim under the title) — non-binding - user: "var(--dcf-harness - nome que tenha logica, baseado nos nomes do for angular)" — fixes the override file, the catalogue, the single-entry layering and the `--dcf-harness-*` naming rule.
- User suggestion (palette source) — non-binding - user: "essa modificação dos tokens baseado no user suggestion" — values already copied into `src/ui/harness/styles/tokens.css`.
- `evidence/TOKENS-TODAY.md`, `evidence/TOKEN-MAP.md`, `evidence/ELEMENTS.md`, `evidence/PRIMITIVES.md`, `evidence/PROPOSALS.md` — planner evidence produced this run (no capture images).
- `src/ui/harness/styles/README.md`, `TOKENS.md`, `INVENTORY.md` and `workdocs/ai/analisys/ANALYSIS-18-12-2026-css-variables-after-dcfh-rename.md` — current working-tree facts.
