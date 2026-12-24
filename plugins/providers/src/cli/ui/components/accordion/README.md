# `ngx-decaf-harness-providers-accordion`

The CLIs as collapsible rows inside one settings card. `CliLayoutModel.main`.

- One row open at a time: the open row is `selectedId` of `DcfHarnessProvidersCliService` (`""` is all
  closed). The service holds one form, so do not open two.
- The body exists only while its row is open: pane header, form of `CliProvider`, quota, models, pane status.
  Every item in it is a settings row of the core plugin; the form is drawn with `DcfHarnessSettingsFormComponent`.
- It reads the CLIs on init, saves what was typed on destroy and gives `CliHeadingHandler` the service: the
  refresh button works with every row closed.

Spec: `accordion.component.spec.ts` and `../../layout/CliLayoutModel.spec.ts`, run with `npm run test:frontend`.
