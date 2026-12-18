# Harness stylesheets

`variables.css` is the single app stylesheet entry for the harness token layer.
`src/frontend/angular.json` registers it (`../ui/harness/styles/variables.css`)
in place of the two direct `@decaf-ts/for-angular` entries
(`assets/main.no-core.scss` and `assets/theme/overrides/ionic.scss`).

## Layering

`variables.css` starts with three imports, in order:

1. `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");` — the
   for-angular base tokens and globals load first.
2. `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");` —
   the Ionic overrides load next. (`url()` passes both SCSS sheets through the
   Angular Sass pipeline; plain `@import "…scss"` fails in
   `@tailwindcss/postcss`.)
3. `@import "./tokens.css";` — the harness value catalogue loads after the
   for-angular sheets.

After the imports, `variables.css` overrides each mapped for-angular variable
by its for-angular name with `var(--dcf-harness-<slug>)` (in every block where
that name appears); for-angular names with no harness token stay unchanged.

`tokens.css` holds the values copied from the user suggestion under
`--dcf-harness-*` names: the light value on `:root`, the dark value on
`.dcf-palette-dark` when it differs (dark mode is class-based, never
`prefers-color-scheme`). It is the single value source; edit the look by
editing `--dcf-harness-*` values there.

The mapping between for-angular variable names and harness tokens (and the
naming rules N1–N5) lives in
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md`
at the spec evidence.

## How the for-angular names were derived

1. Grepped `src/ui/harness/**`, `src/ui/agent/**`, `src/ui/slots/**`,
   `src/ui/gen-ui/**` and `src/frontend/src/**` (`.ts`, `.html`, `.scss`, `.css`,
   production files only) for `var(--x)` references and `--x:` declarations /
   Tailwind arbitrary property syntax.
2. Resolved every `--dcf-*`, `--decaf-*`, `--dsh-*`, `--dcf-g-*`, `--ds-*` and
   `--ds-plugin-*` name against the library source first, then the built
   `node_modules/@decaf-ts/for-angular` copy. Component-local variables
   (e.g. `--dcf-harness-shell-*`, `--gantt-*`, `--genui-*`, `--social-*`) are
   not from the for-angular layer and are excluded.
3. Scanned the files' Tailwind utility classes (colour, radius, spacing,
   font/weight, text, tracking, leading, shadow, ease, animate) and mapped each
   to the `--color-*`, `--radius-*`, `--spacing`, `--font-*`, `--text-*`,
   `--tracking-*`, `--leading-*`, `--shadow-*`, `--ease-*` or `--animate-*`
   token it resolves to, keeping only tokens actually used.
4. Parsed every value from the library files; `INVENTORY.md` has the per-name
   provenance, light/dark values and one consuming file for each resolved
   variable, and the final Unresolved table for names with no library definition.

## Sources in for-angular

| Group in `variables.css`                                             | Source file in for-angular                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Palette base (`--dcf-color-*`, contrast)                             | `src/assets/theme/variables.scss`                                       |
| Semantic surface/text/background tokens                              | `src/assets/theme/variables.scss`                                       |
| Radius/spacing/typography/effects                                    | `src/assets/theme/variables.scss`                                       |
| Tailwind theme colours, scales, text, shadows, animation             | `src/tailwind.theme.css` (`@theme` and `@theme inline`)                 |
| Tailwind default palette/scale/spacing/font tokens                   | `tailwindcss/theme.css`, imported by `src/assets/tailwind.consumer.css` |
| Harness-scoped aliases (`--dcf-alias-*`, `--dsh-*`, `--ds-plugin-*`) | `src/harness-ui/theme/_tokens.scss` (selector kept)                     |
| Gen-UI palette tokens (`--decaf-*`)                                  | `src/gen-ui/components/_genui-palette.scss`                             |
| dsw sidebar component tokens                                         | `src/agent/components/dsw-sidebar/dsw-sidebar.component.scss`           |

Dark mode is class-based (`.dcf-palette-dark`), never `prefers-color-scheme`.
Tailwind `@theme inline` tokens are emitted as plain custom properties here
because the harness references the tokens behind the utilities it uses; a
Tailwind build still reads them from `src/tailwind.theme.css`, not from these
files.

## Adding a variable later

Add a user-suggestion value as `--dcf-harness-<slug>` in `tokens.css` (light on
`:root`, dark on `.dcf-palette-dark` only when it differs), and, when it maps a
for-angular variable, add `--<for-angular-name>: var(--dcf-harness-<slug>);` in
`variables.css` and a row to `TOKEN-MAP.md` and `INVENTORY.md` naming the
consuming file. Never declare bare `--dcf-*` or `--dcfh-*` names in
`tokens.css`, and never inline a user-suggestion literal in `variables.css`.
