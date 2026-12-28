# section

`<ngx-decaf-harness-remote-section>` (`DcfHarnessRemoteSectionComponent`): the body of Settings, Remote control. In
order: the alerts (failed action, what is missing, reason of a failure), Connection (`../qr`, only while on), Settings
(`../settings`), Cloudflare (`../cloudflare`, only that way), Entry PIN (`../entry-pin`), Requests to enter
(`../requests`), Devices (`../devices`) and, on an admitted device, Leave. The confirmation PIN is asked in the harness
window with the approval question of the core. State and requests live in `../../services/page.service.ts`, shared with
`../status` and `../about`. Spec: `section.component.spec.ts` and `../../layout/RemoteLayoutModel.spec.ts`.
