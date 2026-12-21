# ngx-decaf-harness-theme-settings

One "Theme" row with two menus: the palette preset (name and three colour dots) and the mode
(System / Light / Dark). No inputs or outputs.

- `ThemePaletteService` (`../theme-palette.service.ts`) injects the preset stylesheet, sets
  `data-dcf-palette` on `<html>` and keeps the choice in `localStorage`. Inject it at app boot.
- `ThemeModeService` (`../theme-mode.service.ts`) is shared with the sidebar footer.
