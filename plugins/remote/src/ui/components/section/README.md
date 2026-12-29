# section

`<ngx-decaf-harness-remote-section>` (`DcfHarnessRemoteSectionComponent`): the body of Settings, Remote control. In
order: the alerts (failed action, what is missing with Install or Give permission, the real system command with Copy and
Open in the terminal while the terminal plugin is on and a workspace is registered, then the download link last). Only a
real command is a code box with Copy and the terminal; a phrase is plain text in the language of the page by the code of
what is missing (`remote.panel.missingInstructions.<code>`). Then the install steps (Cancel only while the password
dialog waits; after it the state says the installation goes on; a failure names its step and, for a missing downloader,
shows `sudo apt-get install -y curl`), Connection (`../qr`, only while on), Settings (`../settings`), Cloudflare
(`../cloudflare`, only that way), Entry PIN (`../entry-pin`), Requests to enter (`../requests`), Devices (`../devices`)
and, on an admitted device, Leave. When Tailscale needs sign-in the button starts the login, opens the link it printed
and the page follows the state until it changes. Open in the terminal goes first to the Workspace of the last workspace
opened; the request is issued only after that navigation arrived and is dropped if not served, so it never opens later
in another conversation. The confirmation PIN is asked in the harness window with the approval question of the core. On
a remote device (`onDevice()`) neither Install nor Open in the terminal is offered. State and requests live in
`../../services/page.service.ts`, shared with `../status` and `../about`. Spec: `section.component.spec.ts` and
`../../layout/RemoteLayoutModel.spec.ts`.
