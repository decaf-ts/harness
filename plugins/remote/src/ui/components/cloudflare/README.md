# cloudflare

`<ngx-decaf-harness-remote-cloudflare>` (`DcfHarnessRemoteCloudflareComponent`): the Cloudflare setup of Settings, Remote control.

Draws the tunnel token field (a password field, cleared after saving, with "saved" and never the token), the three
Cloudflare dashboard steps with the service URL `http://127.0.0.1:<port>` to copy, and the `cloudflared` download
box: version, source, size, Download, progress, Cancel and the failure by its code. The download box exists only while
the Cloudflare way is chosen and no program was found. On macOS no download is offered: the missing piece shows the
`brew install cloudflared` instruction. The missing alert's Install, command, terminal and link live in `../section`. All requests go through the input `run` of the page, which owns the confirmation PIN
question. For the temporary address (`settings.tunnel = "quick"`) the token field and the dashboard steps are hidden
(no domain and no token) and the download box remains. Inputs: `state`, `settings`, `run`; output: `changed`. Spec:
`cloudflare.component.spec.ts`.
