# quota

`<ngx-decaf-harness-providers-quota />` (`DcfHarnessProvidersQuotaComponent`): in the tab "CLIs", the
profiles of the open CLI and the rows of the quota of its default profile. No inputs besides
`theme`, `className`, `uid`, `locale` and `enableDarkMode`; its state is `DcfHarnessProvidersCliService`.

- Controls sit in settings rows of the core plugin; a window of the quota is its name (`5 hours`,
  `Week`, `Week, <model>`, or its length such as `30d`), the used percentage, the reset in local time
  and the progress bar of the library.
- The profile select is the profile of the new conversations. `terminal` takes no token and is never
  removed; neither is the default one. A removal asks first.
- A login token is sent once and never shown again. Its help names the program of the open CLI
  (`claude setup-token` for Claude Code, `CODEX_ACCESS_TOKEN` for Codex).
- It reads again when another CLI, another login state or a new read of the screen arrives; an answer
  that arrives late is dropped.

Spec: `quota.component.spec.ts` and `../../layout/CliLayoutModel.spec.ts`, run with `npm run test:frontend`.
