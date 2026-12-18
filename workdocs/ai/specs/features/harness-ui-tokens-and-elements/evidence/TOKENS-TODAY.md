# How the frontend loads its tokens today (base `11ac144`; the original scan was taken at `f8b6c20` + owner working tree and re-checked at `11ac144`)

All paths relative to `/home/demerson/development/pdm/harness` unless stated. The for-angular
library source is read-only at `/home/demerson/development/pdm/decaf/for-angular`; the built copy
the app resolves is `node_modules/@decaf-ts/for-angular` -> `angular-lib` (v1.7.2).

## 1. Stylesheets the Angular app registers, in cascade order

`src/frontend/angular.json:23-29`:

| #   | Entry                                                                  | What it contributes                                                                                                                                                                                                                                                                                                               |
| --- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `src/tailwind.css`                                                     | Tailwind 4 compile entry. Line 1: `@import "@decaf-ts/for-angular/assets/tailwind.consumer.css"`; lines 2-4: `@source` our app, `src/ui/harness/**` and the browser plugin UI.                                                                                                                                                    |
| 2   | `node_modules/@decaf-ts/for-angular/assets/main.no-core.scss`          | Library globals. Line 22 `@use "./theme/variables.scss"` emits the library CSS custom properties (`:root` at `src/assets/theme/variables.scss:115`, dark `.dcf-palette-dark, .dark, body.dark` at `:317`). Also `html, body, * { font-family: var(--dcf-default-dynamic-font) }` (`main.no-core.scss:50-55`) and scrollbar rules. |
| 3   | `src/global.scss`                                                      | App-wide rules. Line 8-14 `body { background: var(--dcf-content-background); ... }`; lines 66-78 dark scrollbar rules keyed on `.dcf-palette-dark`; keyframes `dcfh-fade-*` around lines 191-211.                                                                                                                                 |
| 4   | `node_modules/@decaf-ts/for-angular/assets/theme/overrides/ionic.scss` | Ionic overrides.                                                                                                                                                                                                                                                                                                                  |
| 5   | `src/theme/variables.scss`                                             | 7 lines: `@use "brand-font"` and `:root { --dcf-default-dynamic-font: "Montserrat", ... }`. Last in cascade, so it wins over the library's `Inter` font.                                                                                                                                                                          |

The compiled development output (`dist/client2/browser/styles.css`) confirms the order: Tailwind's
`:root, :host` theme block first (~byte 5.6k), then for-angular `variables.scss` declarations
(~byte 283k and duplicated for the Ionic scoped copy ~325k), then `src/theme/variables.scss`
(~358k, end of file).

## 2. The Tailwind theme contract (library, read-only)

- `src/assets/tailwind.consumer.css` (library): line 8 `@import "tailwindcss"`, line 9
  `@import "./tailwind.theme.css"`, line 14
  `@custom-variant dark (&:where(.dcf-palette-dark, .dcf-palette-dark *));`, line 16
  `@source "../fesm2022/**/*.mjs"` (scans the compiled library templates for utilities).
- `src/assets/tailwind.theme.css`:
  - `@theme` (line 27): literal colours `--color-primary/-shade/-tint`,
    `--color-secondary*`, `--color-tertiary*`, `--color-success*`, `--color-warning*`,
    `--color-danger*`, `--color-info*`, `--color-light*`, `--color-medium*`, `--color-dark*`, and
    text sizes `--text-theme-xs: 12px`, `--text-theme-sm: 14px`. Tailwind emits these as `:root,
:host` custom properties; utilities reference them through `var(...)`.
  - `@theme inline` (line 79): the step scales `--color-primary-25..950`,
    `--color-secondary-light-25..950`, `--color-success-25..950`, `--color-error-25..950`,
    `--color-warning-25..950` as `color-mix(in oklch, var(--dcf-color-<base>, <fallback>) N%, white|black)`,
    plus `--shadow-focus-ring` and `--animate-slide-top`.
  - `@utility menu-item*` (lines 165-186).
- Library base CSS variables (`src/assets/theme/variables.scss`): light `:root` at line 115
  (`--dcf-color-primary: #5b2ecc`, semantic surfaces/text/borders, radius/spacing/typography),
  dark `.dcf-palette-dark, .dark, body.dark` at line 317. Library **does not** declare a harness
  token namespace of its own — the harness UI stylesheets already carry copies of the variables.
- Library dark mode is class-based (`.dcf-palette-dark`), never `prefers-color-scheme`
  (`src/tailwind.theme.css:6`, `tailwind.consumer.css:14`).

### What the compiled CSS actually does with each theme kind (verified in `dist/client2/browser/styles.css`)

| Theme kind                                                  | Example output                                                                                                                                                              | Runtime override on `:root` / `.dcf-palette-dark` works?                                                                                         |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@theme inline` scale                                       | `.bg-primary-500 { background-color: var(--dcf-color-primary, #5b2ecc); }`, `--color-primary-500: var(--dcf-color-primary, #5b2ecc)` (plus `color-mix` inside `@supports`)  | **Yes** by overriding `--dcf-color-primary` (and `--dcf-color-danger/success/warning/secondary`) — the inlined expression reads the runtime var. |
| `@theme` literal colour                                     | `:root, :host { --color-primary: #5b2ecc }`; utilities use `var(--color-primary)` (e.g. Tailwind default palette `.bg-gray-50 { background-color: var(--color-gray-50); }`) | **Yes** by overriding `--color-primary` / `--color-gray-50` later in the cascade (same specificity `:root`, later rule wins).                    |
| `@theme` text token                                         | `--text-theme-sm: 14px; .text-theme-sm { font-size: var(--text-theme-sm); line-height: var(--tw-leading, var(--text-theme-sm--line-height)); }`                             | **Yes** by overriding `--text-theme-sm`.                                                                                                         |
| `@theme inline` literal without a `var()`                   | `.animate-slide-top { animation: slide-top 0.25s ease-out both; }` (no custom property read)                                                                                | **No** — the value is baked into the utility; changing `--animate-slide-top` afterwards has no effect on the utility.                            |
| Sass `:root` custom properties (`variables.scss`)           | `--dcf-color-primary`, `--dcf-text-color`, `--dcf-border-color`, `--dcf-card-background`, ...                                                                               | **Yes** — they are ordinary runtime custom properties; a later `:root` / `.dcf-palette-dark` rule wins.                                          |
| Sass literal used directly in a component SCSS (no `var()`) | n/a — library component theme maps use Tailwind classes, not Sass variables                                                                                                 | **No** (must be edited at source; out of scope here).                                                                                            |

Conclusion for the override design: plain CSS custom-property overrides loaded **after**
`src/tailwind.css` and the for-angular CSS win for BOTH the harness UI (its `var(--dcf-alias-*)`
chain and Tailwind utilities) and the for-angular components (via `--dcf-color-*`, `--color-*`,
`--text-theme-sm`). No Tailwind `@theme` rebuild is needed for every token the app uses, except
the inline literal `--animate-slide-top` (not overrifiable at runtime; leave it).

### 2.1 The owner's corrected single-entry design and the verified import mechanics

Owner (verbatim correction): "posso apenas importar em harness e importar de harness em
frontend" — `src/ui/harness/styles/variables.css` is the ONE harness entry registered in
`src/frontend/angular.json`; it imports the for-angular token/style CSS first, then
`./tokens.css`, then overrides the for-angular variables by name. The frontend has no second
import point for tokens.

**Exact before/after of `src/frontend/angular.json` `styles` (lines 23-29):**

Before:

```json
"src/tailwind.css",
"node_modules/@decaf-ts/for-angular/assets/main.no-core.scss",
"src/global.scss",
"node_modules/@decaf-ts/for-angular/assets/theme/overrides/ionic.scss",
"src/theme/variables.scss"
```

After:

```json
"src/tailwind.css",
"../ui/harness/styles/variables.css",
"src/global.scss",
"src/theme/variables.scss"
```

Why: the two direct for-angular entries (`main.no-core.scss` = `@use "./theme/variables.scss"`
tokens + base globals, and `theme/overrides/ionic.scss` = Ionic token overrides + layout) are
replaced in place by the harness entry at index 1; the harness file imports those two first,
then `tokens.css`, then its mapped overrides (for-angular layer first inside the harness file).
`src/tailwind.css` (the app's Tailwind 4 compile entry, importing the for-angular
`tailwind.consumer.css` `@theme` contract plus the app/harness/plugin `@source` lines) stays
first; the app files `src/global.scss` and `src/theme/variables.scss` stay after the harness
entry, as today (for-angular before app files). Two order details to know:

- `ionic.scss` previously loaded after `src/global.scss`; after the collapse it loads before it
  (inside the harness entry). No shared property conflicts: `global.scss` overrides
  `main.no-core.scss`'s scrollbar rules with the same `*` selectors and sets `body` background
  (which `ionic.scss` does not declare); the `html`/`body` width/height/position rules are
  identical in both.
- `src/theme/variables.scss` loads after the harness entry, so its
  `--dcf-default-dynamic-font: "Montserrat"` still wins over the harness mapping of
  `--dcf-default-dynamic-font` in the app (Montserrat remains the app font until that app file
  changes; flagged in `REPORT.md`).

**Verified import path (probe run at base `f8b6c20`):** Angular's global-styles bundler
(`@angular/build/src/tools/esbuild/global-styles.js`,
`stylesheets/stylesheet-plugin-factory.js`) processes every `.css`/`.scss` entry through
PostCSS (`.postcssrc.json` -> `@tailwindcss/postcss`) and Sass for `.scss` targets
(`stylesheets/css-language.js`, `sass-language.js`). Empirically, with the app's real
`.postcssrc.json` and twice the same `createStylesheetBundleOptions` path:

- plain `@import "@decaf-ts/for-angular/assets/main.no-core.scss";` in `variables.css` **fails**:
  `@tailwindcss/postcss` tries to parse the SCSS as CSS
  (`CssSyntaxError ... main.no-core.scss:24:1: Invalid declaration: // @use ...`);
- `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");` **works**: Tailwind leaves
  the `url()` import untouched, esbuild resolves the package specifier through
  `node_modules/@decaf-ts/for-angular` (symlink -> `angular-lib`, package exports
  `"./assets/*": "./assets/*"`) and Angular's Sass plugin compiles the `.scss` target
  (probe output: 38,609 chars, contains `--dcf-color-primary:` and the main.no-core globals);
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");` also compiles
  (32,346 chars, contains `.ion-page`; its `@use "../variables" as vars;` resolves);
- `@import "./tokens.css";` **works**: `@tailwindcss/postcss` inlines the sibling plain CSS at
  that position;
- combined order in the output is preserved: main.no-core (`--dcf-color-primary:` first at byte 429) -> ionic (`.ion-page` at byte 47,089) -> `tokens.css` -> overrides after. The probe temp
  files were removed; no source was edited.

So `variables.css` starts with these three imports (plain `@import "./tokens.css";` and `url()`
for the two SCSS sheets), then the mapped overrides:

```css
@import url("@decaf-ts/for-angular/assets/main.no-core.scss");
@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");
@import "./tokens.css";
```

`src/ui/harness/styles/variables.css` will be the only frontend import point for the token
layer; the two for-angular entries disappear from `angular.json`.

## 3. The harness UI stylesheets as the working tree stands

- `src/ui/harness/styles/variables.css` (tracked in git since commit `11ac144`, renamed from the
  committed `harness-variables.css` in `9615a9c`): 329 unique declarations in 8 blocks
  — copied for-angular variables plus the Tailwind `@theme`/default tokens our code uses
  (`:root` palette at lines 14-291, library base tokens at 296, semantic surfaces at 336, dark
  overrides at 342-347, gen-ui dark palette at 354-375, radius/spacing/font at 381-389, Tailwind
  utilities tokens at 393-438, harness-scoped alias chain at 447-728, dsw sidebar widths at 734).
  Not imported anywhere yet at the base (the target is: registered in
  `src/frontend/angular.json` in place of the two for-angular entries, importing the for-angular
  sheets then `tokens.css`; see §2.1).
- `src/ui/harness/styles/tokens.css` (committed since `f8b6c20`; owner prefix rename `--dcfh-` ->
  `--dcf-` committed at `11ac144`): 491 user-suggestion design-token declarations, all `--dcf-*`
  on `:root` (light) and 81 overrides on `.dcf-palette-dark` (dark); zero `--dcfh-` and zero
  `--dcf-harness-` names at `11ac144`. `TOKENS.md` records provenance. Not imported anywhere
  yet.
- `src/ui/harness/styles/INVENTORY.md`, `README.md`, `TOKENS.md`: the provenance/inventory docs;
  `ANALYSIS-18-12-2026-css-variables-after-dcfh-rename.md` (untracked, owner's) documents the
  post-rename inconsistencies: 109 undeclared `--dcf-*` host references (58 `--dcf-alias-*`,
  35 `--dcf-g-*`, 11 `--dcf-static-*`, ...), 12 dangling `--dcf-alias-*`, 29 `dcfh-*` class
  names, legacy `dsw-` selectors.
- `src/ui/harness/theme/_tokens.scss` (committed at `11ac144`): the same alias chain as
  variables.css lines 447-728, pulled in by the harness scope selectors `.harness-ui`,
  `[data-harness-ui]`, `.harness-board`, `.harness-projects`, `.harness-project-settings`,
  `.harness-workspaces`, `.harness-graph`; still references undeclared `--dcf-alias-*` host
  tokens. Pre-existing debt kept in `TICKET-18-12-2026-03`; shared-styles audit in
  `evidence/STANDARDS.md` records no BEM hooks to convert.
- `src/ui/harness/ng-package.json`: only `lib.entryFile` (no `assets`, no build step); `src/ui`
  is consumed in place by the Angular app through the `tsconfig` aliases `@harness/ui`,
  `@harness/slots`, `@harness/gen-ui`, `@harness/agent` (`src/frontend/tsconfig.json` paths), not
  through a published package.

## 4. The owner's two token files and the completed precondition

- `tokens.css` is now `--dcf-*` at HEAD `11ac144`: the owner committed the prefix rename
  `--dcfh-` -> `--dcf-` (491 `--dcf-*` declarations on `:root`, 81 `.dcf-palette-dark`
  overrides, zero `--dcfh-`, zero `--dcf-harness-`). It shares the `--dcf-*` namespace with the
  for-angular names until S1 renames it; overlap computed from tokens.css vs variables.css and
  the library source:
  - names declared in `variables.css`: `--dcf-color-danger`, `--dcf-color-success`,
    `--dcf-color-warning`, `--dcf-radius-sm`, `--dcf-radius-md`, `--dcf-z-overlay`;
  - library `variables.scss` names (`--dcf-color-text-primary`, `--dcf-font-family-base`,
    `--dcf-font-weight-medium`) stay for-angular names; they resolve through the mapped
    for-angular variables/aliases.
- `variables.css` is tracked in git since `11ac144`; it references 16 distinct undeclared
  `--dcf-alias-*` / `--dcf-specific-sidebar-fill` host tokens that no local stylesheet declares
  (the analysis's 109 undeclared `--dcf-*` includes the component SCSS references).
- **Owner naming decision (final)**: "var(--dcf-harness - nome que tenha logica, baseado nos
  nomes do for angular)". `tokens.css` holds the user-suggestion values under
  `--dcf-harness-<role-name>` names derived from the for-angular variable vocabulary (TOKEN-MAP
  Rule N1: `--dcf-content-background` -> `--dcf-harness-content-background`,
  `--dcf-card-background` -> `--dcf-harness-card-background`, `--color-primary` ->
  `--dcf-harness-color-primary`; Rule N2: US-only tokens keep their role name under
  `--dcf-harness-`); `variables.css` overrides every mapped for-angular variable by its
  for-angular name with `var(--dcf-harness-<slug>)`. Slice S1 renames all 491 current
  `--dcf-<role-name>` declarations to the 548 distinct `--dcf-harness-*` declarations derived
  from TOKEN-MAP Tables A and B (125 Table A rows -> 118 distinct harness names, 11 formula; 431
  Table B names, `--dcf-harness-font-mono` shared) with resolved light/dark values; Table C
  (204 for-angular names) stays unchanged. Owner answer "3 entra logo" keeps the rename in S1.
  The references-vs-literals open question is closed (references by the harness names).
- **Precondition verified at planner cutoff (`11ac144`)**: `git status --porcelain
  src/ui/harness/styles src/ui/agent/components/dsw-*` is empty; `git ls-files --error-unmatch
  src/ui/harness/styles/variables.css` succeeds; `grep -c -- '--dcfh-' tokens.css` = 0;
  `grep -c -- '--dcf-harness-' tokens.css` = 0; 491 `--dcf-*` declarations; the four dsw folders'
  README/scss edits are committed; the only dirty path is the owner's `AGENTS.md` edit (untouched).
  The implementer re-runs these exact greps at implementation start (AC 14).

## 5. Verification surface / gates at the base

- Build: `cd src/frontend && ../../node_modules/.bin/ng build --configuration development` ->
  exit 0, `Application bundle generation complete. [8.449 seconds]` (warnings only, NG8107 in
  harness-prompt-eval.page.ts:143-144). Log: `evidence/baseline-ng-build.log`.
- `npx tsc -p tsconfig.json --noEmit` -> exit 0.
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> 249 errors at the base, all
  TS6059 `rootDir` (files under `../ui/**` and `../shared/**` are outside `src/frontend`); a base
  condition, not caused by this task.
- `npx eslint src/ui/harness` -> 16 errors / 15 files (base); `src/ui/agent` -> 17 errors;
  `src/ui/gen-ui` -> 2 errors + 1 warning; `src/ui/slots` -> 0; `src/frontend/src` -> config load
  fails (angular-eslint not installed). A base problem blocks only when the change copies it or
  newly reaches it.
