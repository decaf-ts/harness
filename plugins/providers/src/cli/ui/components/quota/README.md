# quota

`<ngx-decaf-harness-providers-quota />` (`DcfHarnessProvidersQuotaComponent`): in the tab "CLIs", the
profiles of the selected CLI and the rows of the quota of its default profile. No inputs besides
`theme`, `className`, `uid`, `locale` and `enableDarkMode`; its state is `DcfHarnessProvidersCliService`.

- Controls sit in settings rows of the core plugin; a window of the quota is its name, the used
  percentage, the reset in local time and the progress bar of the library.
- The profile select is the profile of the new conversations. `terminal` takes no token and is never
  removed; neither is the default one. A removal asks first.
- A login token is sent once and never shown again.
- It reads again when another CLI, another login state or a new read of the screen arrives; an answer
  that arrives late is dropped.
- It hands the state to the refresh button of the heading (`CliHeadingHandler`).

Spec: `../../layout/CliLayoutModel.spec.ts`.
