# AGENTS.md - remote

Remote control of the harness of this computer from another device.

## Layout

- `src/shared/`: `models/RemoteSettings.ts` (the settings row, one per plugin), `contracts.ts` (the state, devices and
  requests the screen reads; never a secret) and `errors.ts`.
- `src/backend/`: `bundle.ts` registers the models, the controller and the shutdown of the service; `models/RemoteDevice.ts`
  is a device row closed to generated routes (`tokenHash` only, never the cookie); `services/RemoteDevicesService.ts` owns
  requests to enter, cookies and devices (the one `createDevice` place); `services/RemoteCodesService.ts` owns the one
  entry code, the 8-digit entry PIN in the vault as a scrypt hash and the wrong tries; `services/RemoteSettingsService.ts`
  the settings row; `services/RemoteService.ts` the connection state, start/stop/restore, the sign-in routes and the
  QR/PIN owner routes; `ways/TailscaleWay.ts` runs `tailscale serve` in the foreground.
- `src/ui/`: the settings layout and its components: `components/panel` draws the state, devices, requests and settings
  and hosts `components/qr` (the entry QR code through `ngx-decaf-barcode`; its link stays only in that component's
  signal) and `components/entry-pin` (the entry PIN controls, always named entry PIN). Every request goes through the
  panel's `run(...)` and its one confirmation PIN dialog. The plugin starts off and opens nothing by itself.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The entry listener, the admission check and the "computer only" policy belong to the core (`src/backend/server/remote/`);
  the plugin knows no way of connecting beyond what it starts.
- No secret (cookie, entry code, entry PIN, tunnel token) is written to a log, the state or an error. Only the SHA-256 of a
  device cookie and of the entry code are stored; the entry PIN is a scrypt hash in the vault (`remote.entry-pin`; when a vault
  refuses the dot in its secret name it falls back to `remote-entry-pin`). The entry code travels only in the link fragment.
- Every registration goes through `ctx.effect(...)`; the shutdown closes the entry, ends the child and leaves no `serve`
  configuration it created.
- `tailscale` is never installed, never signed in and never run with `sudo`; a missing piece is shown with its command or link.
