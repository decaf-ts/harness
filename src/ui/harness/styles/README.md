# Harness stylesheets

`variables.css` is the single app stylesheet entry for the harness token layer.
`src/frontend/angular.json` registers it (`../ui/harness/styles/variables.css`)
in place of the two direct `@decaf-ts/for-angular` entries
(`assets/main.no-core.scss` and `assets/theme/overrides/ionic.scss`).

## Layering

`variables.css` starts with four imports, in order:

1. `@import url("@decaf-ts/for-angular/assets/main.no-core.scss");` — the
   for-angular base tokens and globals load first.
2. `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");` —
   the Ionic overrides load next. (`url()` passes both SCSS sheets through the
   Angular Sass pipeline; plain `@import "…scss"` fails in
   `@tailwindcss/postcss`.)
3. `@import "./tokens.css";` — the harness value catalogue loads after the
   for-angular sheets.
4. `@import "./menu.css";` — the sidebar/menu overrides load last so they win
   by source order.

After the imports, `variables.css` holds only the wanted differences: the
library name overridden by a `--dcf-harness-*` token (for example
`--color-success: var(--dcf-harness-color-success)`), the text scale pointer
(`--text-theme-sm: var(--dcf-font-size)`), the base text size (`--dcf-font-size`, from
the setting of the narrow or, from 2400px, of the wide windows), the theme primary channels for the
library's dark icons and diagram rings (`--dcf-color-primary-rgb`,
`--dcf-focus-ring`), and the sidebar geometry. Everything the library already
declares with the same value is not repeated; the Tailwind utilities inline
their theme values, so a token only a utility uses needs no override.

`tokens.css` holds the default theme under `--dcf-harness-*` names: the light
value on `:root`, the dark value on `.dcf-palette-dark` when it differs (dark
mode is class-based, never `prefers-color-scheme`). It is the single value
source for the default look; the shell, workspace and chat take every colour
from these tokens, input and card borders included.

The palettes beyond the default are generated, not stored: `theme-palette
.service.ts` derives each preset's `--dcf-harness-*` values (and its Tailwind
gray scale and primary channels) from its palette colours and injects one
stylesheet keyed by `data-dcf-palette` on `<html>`. The default preset applies
no overrides — its tokens are the ones of `tokens.css`.

The mapping between for-angular variable names and harness tokens (and the
naming rule N1) lives in `TOKEN-MAP.md` next to this file.

## Menu overrides

`menu.css` makes the library `ngx-decaf-imenu` sidebar take the user
suggestion's look: panel surface, divider and widths (240px expanded, 48px
rail, 288px mobile drawer); header brand typography, actions, pin and collapse
control; nav scroll area and list rhythm; 32px menu items with 10px inline
padding, 8px gap and 14px medium text; 14px item/chevron icons at 1.5 stroke;
active, hover and keyboard-focus states; section rows; nested-list divider;
footer rows and controls with 36px icon targets; and the collapsed rail
geometry (36px square buttons, 16px icons, 4px gaps).

Every selector is scoped under `ngx-decaf-imenu` or its `ion-menu.dcf-imenu`
child. Rules are plain CSS: no new class hooks, no raw colours (only
`--dcf-harness-*` tokens and the library text tokens, which already carry the
light/dark values and the `.dcf-palette-dark` switch), and no
`prefers-color-scheme`. Add a rule by targeting an existing library class or
attribute under `ngx-decaf-imenu`, prefer the lowest specificity that wins, and
use a `--dcf-harness-*` token (add one in `tokens.css` only when no existing
token carries the value). The only `!important` declarations are the SVG
width/height overrides required by the library icon's inline styles and the
language toggle's `!w-10`/`!h-10` icon-mode utilities; the file header
documents them.

The app-level menu rules in `src/frontend/src/global.scss` stay in place and
are referenced, not duplicated, here: `.dcf-menu-nav` scrollbar gutter, the
width-only panel transition (`[data-menu-instant]` is no longer set), and the footer
divider removal on `ngx-decaf-imenu .dcf-menu-footer`.

## Adding a variable later

Add the value as `--dcf-harness-<slug>` in `tokens.css` (light on `:root`,
dark on `.dcf-palette-dark` only when it differs). When the value overrides a
for-angular variable, also declare `--<for-angular-name>:
var(--dcf-harness-<slug>);` in `variables.css` and add a row to `TOKEN-MAP.md`.
A theme preset that changes the value needs a group in `paletteTokens`
(`theme-palette.service.ts`) — that service is the only place that decides
which colour of a palette each token takes. Never declare bare `--dcf-*` or
`--dcfh-*` names in `tokens.css`, and never inline a value literal in
`variables.css`.
