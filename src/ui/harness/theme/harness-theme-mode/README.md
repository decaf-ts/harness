# ngx-decaf-harness-theme-mode

Light / dark / system button group (`DcfHarnessThemeModeComponent`), used by the sidebar footer and by
the Theme row of the settings.

- `collapsed` (`boolean`, default `false`): buttons in a column, for the collapsed rail.
- `theme`: override of the class slots of `theme.ts`.
- The selected button has `aria-pressed="true"`; each button has a translated name and tooltip
  (`settings.theme.*`).
- State: `ThemeModeService` (`../theme-mode.service.ts`).
- Do not regress: a click on `system` also returns the palette to the default preset, even when
  `system` is already selected. Loading the page never does: a stored palette stays.

Spec: `npm run test:frontend -- <path of harness-theme-mode.component.spec.ts>`.
