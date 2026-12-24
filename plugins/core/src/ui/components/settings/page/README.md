# page

`DcfHarnessSettingsPageComponent` (`ngx-decaf-harness-settings-page`): container, heading and tabs
of the settings. It draws no card: each group in it brings its own (`card`).

- Inputs: `title`, `tabs` (none: one content), `[(activeIndex)]`, `page` (name in the
  `dcf-page-<name>` class), `bare` (the section brings its own heading and frame: no title or tabs; the application
  sets it for a section layout with `static ownCard`), `theme`, `className`.
- Its first element is `../failure`: what could not be saved, with Retry, for every section.
- The title is the only level-one heading of the page. With tabs only screen readers get it: the tabs are the title
  one sees. They have no card around them.
- Content: one `ng-template let-tab`, drawn once per tab, or once without a tab.
- The tabs of General, their groups, fields, load and save, are `GENERAL_SECTION`
  (`../../helpers/settings-tabs.ts`). The application draws each one with the form of its sections.

Spec: `page.component.spec.ts`.
