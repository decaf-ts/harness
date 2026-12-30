# `ngx-decaf-harness-providers-accordion`

The CLIs as collapsible rows inside one settings card. `CliLayoutModel.main`.

- One row open at a time: the open row is `selectedId` of `DcfHarnessProvidersCliService` (`""` is all
  closed). The service holds one form, so do not open two.
- A row is the whole button (`aria-expanded`, `aria-controls`): mark and name on the left, the status badge
  (`ngx-decaf-badge`, same colours and words as the providers list) and the chevron on the right. A long name
  wraps, never cut.
- The body exists only while its row is open: pane header, form of `CliProvider`, quota, models, pane status.
  Every item in it is a settings row of the core plugin; the form is drawn with `DcfHarnessSettingsFormComponent`.
- The help of the Isolated, MCP servers and Login token rows names the program of the open CLI; no row names
  another CLI. The help is drawn once, by the row (`ngx-decaf-harness-settings-item`); the control inside has none.
- It reads the CLIs on init, saves what was typed on destroy and gives `CliHeadingHandler` the service: the
  refresh button works with every row closed.

Spec: `accordion.component.spec.ts` and `../../layout/CliLayoutModel.spec.ts`, run with `npm run test:frontend`.
