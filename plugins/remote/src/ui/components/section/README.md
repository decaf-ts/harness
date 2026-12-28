# section

`<ngx-decaf-harness-remote-section>` (`DcfHarnessRemoteSectionComponent`): the body of Settings, Remote control. In
order: the alerts (failed action, what is missing with Install or Give permission, the command with Copy, Open in the
terminal while the terminal plugin is on, and the link last; an instruction without a system command is shown in the
language of the page by the code of what is missing, `remote.panel.missingInstructions.<code>`; then the install steps,
reason of a failure), Connection
(`../qr`, only while on), Settings
(`../settings`), Cloudflare (`../cloudflare`, only that way), Entry PIN (`../entry-pin`), Requests to enter
(`../requests`), Devices (`../devices`) and, on an admitted device, Leave. The confirmation PIN is asked in the harness
window with the approval question of the core. On a remote device (`onDevice()`) neither Install nor Open in the
terminal is offered. State and requests live in `../../services/page.service.ts`, shared with
`../status` and `../about`. Spec: `section.component.spec.ts` and `../../layout/RemoteLayoutModel.spec.ts`.
