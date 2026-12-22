# page

`DcfHarnessSettingsPageComponent` (`ngx-decaf-harness-settings-page`): container, card, title and tabs
of the settings.

- Inputs: `title`, `tabs` (none: one content), `[(activeIndex)]`, `page` (name in the
  `dcf-page-<name>` class), `theme`, `className`.
- Content: one `ng-template let-tab`, drawn once per tab, or once without a tab.
- The tabs General and Theme, with their fields, load and save, are `SETTINGS_TABS`
  (`../../helpers/settings-tabs.ts`). The application draws each one with the form of its sections.

Spec: `page.component.spec.ts`.
