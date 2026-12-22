# ngx-decaf-harness-theme-settings

One "Theme" row with two menus: the palette preset (name and swatch) and the mode
(System / Light / Dark). No inputs or outputs.

- `ThemePaletteService` (`../theme-palette.service.ts`) injects the preset stylesheet, sets
  `data-dcf-palette` on `<html>` and keeps the choice in `localStorage`. Inject it at app boot.
- `ThemeModeService` (`../theme-mode.service.ts`) is shared with the sidebar footer.
- The swatch shows real tokens of the preset: background, primary, success and danger, from the same
  map as the page (`paletteTokens`). The default preset takes them from `DEFAULT_PALETTE_SWATCH`,
  which a test compares with `tokens.css`.
- This is the only theme choice of the application: the terminals follow it too.
- The two menus share the whole control column of the row.
