# panel

`<ngx-decaf-harness-remote-panel>` (`DcfHarnessRemotePanelComponent`): the body of Settings, Remote control.

Draws the connection state, the notice of what a device can do, the waiting requests with Admit and Deny, the devices
with Put out and Put everybody out, the empty state, and Start and Stop. Tunnel and domain appear only under the
Cloudflare way; the Cloudflare token, dashboard steps and download live in `../cloudflare`. Under Cloudflare the owner
types the code shown on the phone in place of seeing it, and Start asks the public notice through `REMOTE_CONFIRM`
before sending `accepted: true`. The requests go through `REMOTE_TRANSPORT`. Spec: `panel.component.spec.ts` and
`../../layout/RemoteLayoutModel.spec.ts`.
