# Harness CSS variables

`variables.css` is the harness-owned starting stylesheet: one plain CSS
file holding the `@decaf-ts/for-angular` CSS variables (and the Tailwind design
tokens behind the utilities) that the harness UI, gen-ui, agent, slots and app
frontend actually use. It is not wired anywhere yet; a later step imports it.

## How it was derived

1. Grepped `src/ui/harness/**`, `src/ui/agent/**`, `src/ui/slots/**`,
   `src/ui/gen-ui/**` and `src/frontend/src/**` (`.ts`, `.html`, `.scss`, `.css`,
   production files only) for `var(--x)` references and `--x:` declarations /
   Tailwind arbitrary property syntax.
2. Resolved every `--dcf-*`, `--decaf-*`, `--dsh-*`, `--dcf-*`, `--dcf-g-*`,
   `--dcf-*`, `--ds-*` and `--ds-plugin-*` name against the library source
   first (`/home/demerson/development/pdm/decaf/for-angular/src`), then the
   built `node_modules/@decaf-ts/for-angular` copy. Component-local variables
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

| Group in `variables.css`                                             | Source file in for-angular                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Palette base (`--dcf-color-*`, contrast)                             | `src/assets/theme/variables.scss`                                                              |
| Semantic surface/text/background tokens                              | `src/assets/theme/variables.scss`                                                              |
| Radius/spacing/typography/effects                                    | `src/assets/theme/variables.scss`                                                              |
| Tailwind theme colours, scales, text, shadows, animation             | `src/tailwind.theme.css` (`@theme` and `@theme inline`)                                        |
| Tailwind default palette/scale/spacing/font tokens                   | `tailwindcss/theme.css`, imported by `src/assets/tailwind.consumer.css`                        |
| Harness-scoped aliases (`--dcf-alias-*`, `--dsh-*`, `--ds-plugin-*`) | `src/harness-ui/theme/_tokens.scss` (selector kept)                                            |
| Gen-UI dark palette (`--decaf-*`)                                    | `src/gen-ui/components/_genui-palette.scss` (dark values only; light uses per-chain fallbacks) |
| dsw sidebar component tokens                                         | `src/agent/components/dsw-sidebar/dsw-sidebar.component.scss`                                  |

Dark mode is class-based (`.dcf-palette-dark`), never `prefers-color-scheme`.
Tailwind `@theme inline` tokens are emitted as plain custom properties here
because the task asks for the tokens behind used utilities; a Tailwind build
still reads them from `src/tailwind.theme.css`, not from this file.

## Adding a variable later

Only add a variable when one of our files references or sets it and for-angular
defines it. Copy its exact name, value and selector/dark rule from the library
source (never rename or invent a value), append a row to `INVENTORY.md` naming
the consuming file, and make sure every `var(--…)` inside the file resolves to a
declaration in the file or appears in the Unresolved table.

## Export options (later step)

The file can be shipped by referencing it as a plain global stylesheet from the
harness UI entry point (for example adding it to `src/ui/harness/ng-package.json`
`assets` and exposing it through an entry-point subpath such as
`@harness/ui/styles/variables.css`), or imported from a harness shell
stylesheet with `@import` once the app's CSS pipeline is ready to load it after
the for-angular theme; it can also be published as a standalone CSS asset for
other carriers. None of these are wired in this step.
