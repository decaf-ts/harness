---
author: claude/sonnet-5.5
date: 2026-12-17
---

# BUG: frontend2 anchors render the Ionic link color, so the library imenu links are low contrast

## Symptom

The unmodified library `ngx-decaf-imenu` (rendered by the root shell inside `ion-split-pane`) shows
its leaf `<a>` links in the Ionic link color: computed `rgb(76, 37, 184)` on the anchors, in light
and in dark. On the dark panel that is low contrast (WCAG AA likely fails; measure before fixing).
Rechecked 2026-12-17 after replacing the custom sidebar with the library imenu: it still
reproduces, and the previous `text-*!` workaround went away with the deleted nav theme, so nothing
masks it now.

## Cause (likely, confirmed by effect)

`src/frontend2/src/styles.scss` imports Ionic `core.css` unlayered; the Tailwind utilities that the
library menu theme uses (`text-gray-700`, `dark:text-gray-300`) live in `@layer utilities`, and
unlayered rules beat layered ones.

## Fix options

Import the Ionic css into a layer below `utilities` in `styles.scss`, or reset the `a` color for
`ngx-decaf-imenu`. If the library demo app does not show it, compare its style order.

## Resolution (2026-12-17)

Root cause: two unlayered global `a` color rules beat the layered Tailwind utilities: Ionic
`normalize.css`/`typography.css` (`a { color: var(--ion-color-primary) }`) and the legacy
`@decaf-ts/styles/dist/main.css` (`a { color: var(--dcf-color-primary-shade) }`), both imported in
`src/frontend2/src/styles.scss`. The library (`for-angular/src/assets/main.no-core.scss:23-34`) and
cleancrew (`angular.json` styles, no Ionic global css) deliberately import neither ("Tailwind-first,
no Ionic global CSS"). Fix: removed the five `@ionic/angular/css/*` and the `@decaf-ts/styles` imports
from `styles.scss`. imenu link color: dark rgb(76,37,184) 1.91:1 (fail) -> gray-300 12.05:1; light
9.28:1 -> gray-700 10.30:1. Login/home checked light and dark; no regression (buttons and inputs now
match the library styling).
