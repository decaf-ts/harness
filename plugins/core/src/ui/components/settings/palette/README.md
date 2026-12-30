# palette

One "Theme" row: the menu of palette presets (name and swatch) and, on its right, the
light / dark / system buttons (`plugins/core/src/ui/components/harness-theme-mode`). No inputs or outputs.

- `ThemePaletteService` (`plugins/core/src/ui/theme/theme-palette.service.ts`) injects the preset stylesheet, sets
  `data-dcf-palette` on `<html>` and keeps the choice in `localStorage`. Inject it at app boot.
- The buttons are the ones of the sidebar footer; `system` returns the menu to the default preset.
- The swatch shows real tokens of the preset: background, primary, success and danger, from the same
  map as the page (`paletteTokens`). The default preset takes them from `DEFAULT_PALETTE_SWATCH`,
  which a test compares with `tokens.css`.
- This is the only theme choice of the application: the terminals follow it too.
- The control column of this row is wider than in the others, so the menu and the buttons fit on one
  line. The menu is as wide as its name, so the buttons stay beside it. When there is no room, as at
  390 px with a long theme name, the buttons wrap under the menu.
