# ShellMenuFooterComponent

App-level tools projected by `AppComponent` into the footer of the menu of the library
shell, given by `DECAF_MENU_CONFIG` (`app.config.ts`).

## API

No inputs and no outputs.

## Behavior

- Fixed control order: theme, language, settings, logout (settings always above logout). Route rule: `/settings` shows only logout, `/workspace` shows theme, settings and logout (language hidden), every other route all four.
- Theme is `ngx-decaf-harness-theme-mode` (`@decaf-ts/harness-core/ui/common`), the same button group as in the settings:
  `light`, `dark`, `system`. Persistence is the library key `dcf-color-scheme`: `light` and `dark` are stored as
  their value and `system` is stored explicitly as `system`; nothing stored is the application dark default
  (`DEFAULT_THEME_MODE`), which also holds while the system changes and the app runs.
- Language reuses the library `DcfLangToggleButtonComponent` (`mode="full"` expanded, `mode="icon"`
  collapsed; library key `dcf-lang`). The collapsed control receives a `theme` override
  (`shellMenuFooterLangToggleTheme`) whose `icon` slot drops the library `!w-10 !h-10` classes,
  so it renders as a 36px square like the other rail controls. Clicking it in the collapsed rail
  expands the menu first.
- Settings navigates to the `settings` route.
- Plugin actions (`registerMenuFooterAction` of `@decaf-ts/harness-core/ui/common`: `id`, `labelKey`, `icon`, `order`,
  `route`, `active?`) are icon squares at the far right of the Log out line, which keeps the space that is left; in the
  rail they stand above Log out, one under the other. They show wherever Log out shows. The footer names no plugin.
- Logout is drawn only when there is a session or a saved token (`DcfHarnessAuthService.signedIn`). It calls
  `signOutAccount` of the core plugin: `POST /auth/logout`, clears the stored bearer token and opens `/login` with a
  full page load.
- The component reads `NgxMenuService.collapsed()`: expanded shows labels, collapsed renders
  icon-only 36px controls centred in the 48px rail with 4px gaps. In the mobile drawer the menu
  is expanded, so the controls render with labels in the drawer footer.
- The toolbar paints the solid menu surface (`bg-white dark:bg-gray-900`) in both rail states, so
  content in the middle of the menu (the `/workspace` sessions list) never shows through the footer.
