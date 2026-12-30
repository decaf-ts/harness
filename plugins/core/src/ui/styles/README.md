# Harness stylesheets

`variables.css` is the single app stylesheet entry for the harness token layer.
`src/frontend/angular.json` registers it (`../harness-core/ui/styles/variables.css`)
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

After the imports, `variables.css` holds only the wanted differences: the
library name overridden by a `--dcf-harness-*` token (for example
`--color-success: var(--dcf-harness-color-success)`), the text scale pointer
(`--text-theme-sm: var(--dcf-font-size)`), the base text size (`--dcf-font-size`, from
the setting of the narrow or, from 2400px, of the wide windows), the theme primary channels for the
library's dark icons and diagram rings (`--dcf-color-primary-rgb`,
`--dcf-focus-ring`), and the two colours of the side menu. Everything the library already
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

## Side menu

The look of the side menu is the library's (`ngx-decaf-imenu`): no stylesheet here restyles it. `variables.css` only sets
`--dcf-menu-background` (the sidebar surface, not the page colour), `--dcf-menu-text` (the palette's `--dcf-harness-color-menu-text`, which keeps an entry at rest at 4.5:1, else the harness foreground) and `--dcf-menu-muted` (the palette's `--dcf-harness-color-menu-muted`, which keeps the muted text of the sessions list at 4.6:1 over the menu, else the harness muted foreground); hover,
active and widths are the library's. A set background makes the glass of the `hover` mode a 60% mix of it. The parts of
ours inside the menu (actions, sessions list, footer controls) style themselves in their `theme.ts`. The scrollbar skin of
`src/frontend/src/global.scss` leaves the two menu scrollers to the library.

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
