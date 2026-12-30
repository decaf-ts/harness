# Theming the menu (`ngx-decaf-imenu` / `ngx-decaf-menu`) in a consumer app

Use this when a consumer wants a differently coloured drawer (brand background, light text) or a
different menu width. Both menus read tokens where they are used, so a consumer sets variables and
writes no CSS.

Source of truth: `src/lib/components/menu/theme.ts` (class slots), `menu-item*` utilities and the
`--color-menu*` bridge in `src/tailwind.theme.css`, and the side menu paragraph of `DESIGN.md`.

## Recipe (app theme file, light and dark)

```scss
// :root, or any ancestor of the menu (the split pane for the widths).
:root {
  --dcf-menu-background: #0f172a;      // menu surface: docked fill, drawer tint, hover glass tint
  --dcf-menu-text: #f8fafc;            // strong text, active row text, focus ring
  --dcf-menu-hover: rgb(255 255 255 / 0.08);  // row under the pointer
  --dcf-menu-active: rgb(255 255 255 / 0.14); // active row
}
```

Unset, they follow the palette: background `--dcf-background-color`, text `--dcf-text-color`,
hover/active the text colour at 5% / 9%. Resting rows and icons are derived: 72% of the text colour
over the background. Colours are read where the component uses them, so setting them on any
ancestor paints the menu (and `menuMain`/`menuFooter` projected content stays readable if it reads
the same tokens).

## Widths

Set on `:root` or above the split pane (the page margin and the Ion menu `--width` read them):
`--dcf-sidebar-width-expanded` (240px open), `--dcf-sidebar-width` (48px rail, imenu only) and
`--dcf-sidebar-width-mobile` (288px drawer below 1200px, imenu only). The plain `ngx-decaf-menu`
keeps its own 90px rail.

## Inset shell

`ShellModel({ inset: true })` (desktop split pane only) frames the page column: the split pane
paints `--dcf-shell-inset-frame-color` (light gray-50; dark gray-950, darker than the panel) and
the menu takes that same frame colour with no vertical edge (a menu placed inside the page keeps
the page background: the frame colour is for the side menu only). A consumer
`--dcf-menu-background` still wins for the menu. The panel keeps the page background,
`--dcf-shell-inset-radius`
(0.5rem) and a 1px ring (`--dcf-border-color`), separated from the frame by
`--dcf-shell-inset-gap` (0.5rem). Override the three `--dcf-shell-inset-*` tokens on `:root` or
above the split pane; no CSS over the component is needed. The panel's faint dark shadow shows on
the light palette only; do not add a light-coloured shadow on dark.

## Glass

`glassEffect` (imenu) only paints on the collapsed menu opened over the desktop page by hover or
keyboard focus: clear when `--dcf-menu-background` is unset, otherwise 60% of it mixed with
transparency. Docked beside the page (pinned or rail) the menu is flat and opaque; the mobile
drawer keeps an 85% tint.

## When a class override is still needed

Use the component `theme` input (`decaf-angular-overrides`) for a slot the tokens do not reach
(spacing, layout, icon size). The class override recipe is a last resort; if you take it, cover
every row of the checklist for both palettes:

```scss
ion-menu.dcf-imenu {
  --background: var(--app-menu-bg);

  &::part(container) {
    background: var(--app-menu-bg);
  }

  .dcf-menu-header {
    border-bottom-color: transparent;
  }

  // Hover and active rows are token colours by default; override only if the tokens are not enough.
  .menu-item:hover,
  .menu-item-active {
    background-color: var(--app-menu-active);
    color: #ffffff;
  }
}
```

| Element | Class | Default | Requirement on a custom background |
| --- | --- | --- | --- |
| item and icon | `.menu-item` | 72% of `--dcf-menu-text` over the background | text 4.5:1, icon 3:1 |
| item hover | `.menu-item:hover` | `--dcf-menu-hover` | text 4.5:1 while hovered |
| active item | `.menu-item-active` | `--dcf-menu-active` + `--dcf-menu-text` | text 4.5:1 |
| collapse button | `.dcf-menu-collapse-button` | 72% text, `--dcf-menu-hover` on hover | text 4.5:1 |
| separator button / heading | `.dcf-menu-separator-button`, `.dcf-menu-separator-heading` | 72% text | text 4.5:1 |
| keyboard focus ring | inset ring in `--dcf-menu-text` | text colour | 3:1 against the row |
| logo | `ngx-decaf-logo` | light or dark logo per palette | use the variant for dark backgrounds (`logoSrcDark`); size with `logoWidth`, `logoHeight`, `iconSize` |

Child items (nested depth > 0) share the row tokens (`menu-item-child-active` /
`menu-item-child-inactive`). Verify in the browser with the pointer **and** the Tab key: a
screenshot at rest shows none of the failures above.
