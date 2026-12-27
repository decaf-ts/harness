# panel

`<ngx-decaf-harness-remote-panel>` (`DcfHarnessRemotePanelComponent`): the body of Settings, Remote control.

Draws the connection state, the notice of what a device can do, the waiting requests with Admit and Deny (under Cloudflare the owner types the phone code once and uses its own button; the list is short and says how many wait, and a full list points to the QR code), the devices
with Put out and Put everybody out, the empty state, and Start and Stop. Tunnel and domain appear only under the
Cloudflare way; the Cloudflare token, dashboard steps and download live in `../cloudflare`. The temporary address
("Temporary address (no account)") has no domain or restore switch, adds one sentence to the public notice, and while
it is on shows the address with Copy and the QR code of the entry. Under Cloudflare the owner types the code shown on
the phone in place of seeing it, and Start asks the public notice through `REMOTE_CONFIRM` before sending
`accepted: true`. The restore and terminal switches show the server value after every attempt (refused save or
cancelled PIN included), the clicked one only while the save runs. The requests go through `REMOTE_TRANSPORT`. Spec: `panel.component.spec.ts` and
`../../layout/RemoteLayoutModel.spec.ts`.
