# ShellMenuFooterComponent

App-level tools projected by `AppComponent` into the root shell left menu footer slot
(`menuFooter`).

## API

- `logoutEvent` (`output<void>`) — emitted by the logout button.
- `showTheme`, `showLanguage`, `showSettings`, `showLogout` (`input<boolean>`, default `true`) — per-control visibility.

## Behavior

- Fixed control order: theme, language, settings, logout (settings always above logout). Route rule: `/settings` shows only logout, `/workspace` shows theme, settings and logout (language hidden), every other route all four.
- Theme is `ngx-decaf-harness-theme-mode` (`@harness/ui`), the same button group as in the settings:
  `light`, `dark`, `system` (default). `system` also returns to the default palette. Persistence is the library key
  `dcf-color-scheme`; `system` is the absence of the key.
- Language reuses the library `DcfLangToggleButtonComponent` (`mode="full"` expanded, `mode="icon"`
  collapsed; library key `dcf-lang`). The collapsed control receives a `theme` override
  (`shellMenuFooterLangToggleTheme`) whose `icon` slot drops the library `!w-10 !h-10` classes,
  so it renders as a 36px square like the other rail controls. Clicking it in the collapsed rail
  expands the menu first.
- Settings navigates to the `settings` route.
- Logout only emits `logoutEvent`. **TODO:** wire it to the future auth/logout handler; no auth
  service exists in this app yet.
- The component reads `NgxMenuService.collapsed()`: expanded shows labels, collapsed renders
  icon-only 36px controls centred in the 48px rail with 4px gaps. In the mobile drawer the menu
  is expanded, so the controls render with labels in the drawer footer.
- The toolbar paints the solid menu surface (`bg-white dark:bg-gray-900`) in both rail states, so
  content in the menu header (the `/workspace` sessions list) never shows through the footer.
