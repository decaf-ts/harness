# AGENTS.md - remote

Remote control of the harness of this computer from another device.

## Layout

- `src/shared/`: `models/RemoteSettings.ts` (the settings row, one per plugin), `contracts.ts` (the state, devices and
  requests the screen reads; never a secret) and `errors.ts`.
- `src/backend/`: `bundle.ts` registers the models, the controller and the shutdown of the service; `models/RemoteDevice.ts`
  is a device row closed to generated routes (`tokenHash` only, never the cookie); `services/RemoteDevicesService.ts` owns
  requests to enter, cookies and devices; `services/RemoteSettingsService.ts` the settings row; `services/RemoteService.ts`
  the connection state, start/stop/restore and the sign-in routes; `ways/TailscaleWay.ts` runs `tailscale serve` in the
  foreground.
- `src/ui/`: the settings layout and its components. The plugin starts off and opens nothing by itself.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The entry listener, the admission check and the "computer only" policy belong to the core (`src/backend/server/remote/`);
  the plugin knows no way of connecting beyond what it starts.
- No secret (cookie, tunnel token) is written to a log, the state or an error. Only the SHA-256 of a device cookie is stored.
- Every registration goes through `ctx.effect(...)`; the shutdown closes the entry, ends the child and leaves no `serve`
  configuration it created.
- `tailscale` is never installed, never signed in and never run with `sudo`; a missing piece is shown with its command or link.
