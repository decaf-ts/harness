# page

`DcfHarnessSettingsPageComponent` (`ngx-decaf-harness-settings-page`): container, card, title and tabs
of the settings.

- Inputs: `title`, `tabs` (none: one content), `[(activeIndex)]`, `page` (name in the
  `dcf-page-<name>` class), `bare` (the section brings its own card: no card, title or tabs; the application
  sets it for a section layout with `static ownCard`), `theme`, `className`.
- Content: one `ng-template let-tab`, drawn once per tab, or once without a tab.
- The tabs General and Theme, with their fields, load and save, are `SETTINGS_TABS`
  (`../../helpers/settings-tabs.ts`). The application draws each one with the form of its sections.

Spec: `page.component.spec.ts`.
