# AGENTS.md - remote

Remote control of the harness of this computer from another device.

## Layout

- `src/shared/`: `models/RemoteSettings.ts` (the settings row, one per plugin), `contracts.ts` (the state, devices and
  requests the screen reads; never a secret) and `errors.ts`.
- `src/backend/`: `bundle.ts` registers the models, the controller and the shutdown of the service; `models/RemoteDevice.ts`
  is a device row closed to generated routes (`tokenHash` only, never the cookie); `services/RemoteDevicesService.ts` owns
  requests to enter, cookies and devices (the one `createDevice` place); `services/RemoteCodesService.ts` owns the one
  entry code, the chosen 4 to 12 digit entry PIN in the vault as a scrypt hash (`v2:` format; an earlier 10-digit
  `10:` hash stays valid until changed and an 8-digit hash counts as off) and the wrong tries (a try is counted and stored
  before the PIN is compared, one try at a time, so a store that refuses the write refuses the try without comparing; 10
  wrong tries in a row from everybody turn the PIN off, stored as `pinWrongs` in the settings row so a restart keeps the
  count; a right PIN sets it to 0; the sign-in route tells an open page when a refused try turned it off);
  `services/RemoteSettingsService.ts`
  the settings row; `services/RemoteService.ts` the connection state, start/stop/restore, the sign-in routes and the
  QR/PIN owner routes, the Cloudflare tunnel token and download routes; `ways/way.ts` and `ways/child.ts` are the common
  contract and foreground child runner; `ways/TailscaleWay.ts` runs `tailscale serve` and `ways/CloudflareWay.ts` runs
  the pinned `cloudflared` named tunnel with an own `0600` configuration, token only in the child environment and the
  official release plan of `ctx.installer` (no download on macOS, where the missing piece tells `brew install cloudflared`);
  `ways/install-commands.ts` owns the one table of install commands per system (platform and `/etc/os-release`, read
  through `installSystemFacts` of `@decaf-ts/harness-plugin-sdk/utils`), which `RemoteMissing` uses for `command`
  (only a real command) and `install`. `services/RemoteService.ts` registers the constant privileged script plans
  (`REMOTE_INSTALL_PLANS`, `tailscale-apt`, `tailscale-dnf`, `tailscale-pacman`, `tailscale-operator`,
  `cloudflared-pacman`) with `ctx.installer`, and `POST`/`DELETE /remote/install` (202, acceptance, approval check) start
  and cancel what is missing; the state carries the install view and looks again after every end, a failure included, so
  the next step (sign-in, operator permission, HTTPS link) appears by itself. `POST /remote/login` starts `tailscale up`
  as the person's click asks, reads the official sign-in link it prints and follows the state until it changes.
- `src/ui/`: the settings layout and its components: `components/status` (state and Start or Stop, at the right of the
  title), `components/section` (alerts and the cards in order, the PIN question in the harness window),
  `components/settings` (one row for each field, saved on change; tunnel and domain only under Cloudflare; a change of
  way, tunnel or domain while remote control is on asks first and a confirmed change closes it and puts every device
  out),
  `components/qr` (the Connection card: address and entry QR code; the link stays only in that component's signal),
  `components/cloudflare` (token, dashboard steps and download), `components/entry-pin` (always named entry PIN),
  `components/requests` (under Cloudflare the owner types the phone code instead of seeing it), `components/devices` and
  `components/about`; `services/page.service.ts` holds what they share. `plugin.ts` adds the menu footer shortcut in `page()` and declares `ngx-decaf-harness-remote-info-line` in `components` so a page may place it by hand with the plugin's injector. `panels.ts` adds
  `components/line` as the `remote.info.line` panel in `workspace.info.environment` (no `settingsKey`: off, nothing is
  drawn); `services/info.service.ts` (`DcfHarnessRemoteInfoService`, a plugin provider) holds the row state and any
  question while the session info box closes or a dialog takes focus, reads `state()` and observes `Remote`/`all`, and
  starts or stops through `helpers/start.ts` and the transport (turning off from a device asks first). `helpers/start.ts`
  asks the public notice through `services/confirm.ts` (`REMOTE_CONFIRM`, the library dialog), then starts and lets the
  panel's `run(...)` ask the confirmation PIN on 401. The plugin starts off and opens nothing by itself.

## Boundaries

- `src/ui` never imports `src/backend`, and `src/shared` imports neither.
- The entry listener, the admission check and the "computer only" policy belong to the core (`src/backend/server/remote/`);
  every entry answer forbids another site's frame (`frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`) and keeps
  its own previews working. The plugin knows no way of connecting beyond what it starts.
- The right entry code is judged by its hash before any lookup; wrong tries never hold the places of right ones. Turning
  the entry PIN off kills it at once in memory and writes a durable off marker (`RemoteSettings.pinOff` and a vault
  sentinel when the delete fails); `clearPin` reports a vault failure as `RemotePinOffError` while the PIN stays dead.
- No secret (cookie, entry code, entry PIN, tunnel token) is written to a log, the state or an error. Only the SHA-256 of a
  device cookie and of the entry code are stored; the entry PIN is a scrypt hash in the vault (`remote.entry-pin`; when a vault
  refuses the dot in its secret name it falls back to `remote-entry-pin`); the tunnel token is in the vault (`remote.tunnel-token`,
  with `remote-tunnel-token` fallback for the same rule) and reaches the child only as `TUNNEL_TOKEN`, never its arguments;
  inherited `TUNNEL_*` names are removed. The entry code travels only in the link fragment.
- On a public Cloudflare address the entry never shows a Tailscale identity or address (`cf-connecting-ip` is only the key of
  the sign-in and waiting limits, an IPv6 address by its first 48 bits, else `shared`), admitting a request asks the phone code
  (five wrong codes deny it), and every entry answer leaves with `private` or an already safe cache directive.
  `POST /remote/start` needs `{ accepted: true }` for Cloudflare; `restore()` reopens an already accepted same way, tunnel and
  domain. Saving a different way, tunnel or domain closes the stored `open` flag in the same save.
- Every registration goes through `ctx.effect(...)`; the shutdown closes the entry, ends the child and leaves no `serve`
  configuration it created.
- Remote control installs Tailscale or cloudflared only when the person asks and authorizes it: one click through the
  core installer (`ExternalInstallerService`, `pkexec` only where it exists and the system script is a constant of its
  table, never free text and never a value of a request), or the person runs the shown command in a terminal. The harness
  never signs in to Tailscale by itself: "Sign in to Tailscale" runs `tailscale up` only when clicked, opens the official
  link (`https://login.tailscale.com/`) it prints and follows the state. Only a real command is a code box, Copy and
  "Open in the terminal" (`typed` input of the terminal component, written once per terminal id); a phrase is plain
  text. "Open in the terminal" goes first to the Workspace of the last workspace opened and is offered only with a
  workspace registered; the request is dropped when that navigation does not serve it. Nothing of this is offered on a
  remote device. The root scripts use absolute programs and a fixed `PATH`, download through `curl` or `wget` into a
  `mktemp -d` folder and move files with `install -m 0644`, remove our apt list when `apt-get update` fails, and exit
  with their own codes from 10 up (126 and 127 belong to `pkexec`). Cancel stops only the waiting password dialog; after
  the authorization the job and its place are held until the process closes.
  `cloudflared` is pinned to 2026.12.2 with its official sha-256 and size; its download starts only with the acceptance,
  never runs on macOS, a failed or cancelled download leaves no file, and the downloaded program is checked again
  against its sha-256 before each run.
- The temporary address (`cloudflare/quick`) starts `cloudflared` with `--url http://127.0.0.1:<port>` and no account,
  token or domain; the name is read from the raw output box, the entry accepts no host until it is known, and it is on
  only with an address and `Registered tunnel connection`. When it is absent (Node without WebSocket support) nothing
  starts and `missing.code` is `websocket`. The port uses the configured one, else a free one. A start of `quick`
  writes `open = false`; restore never opens it. When it stops, its child ends, the plugin goes off or the server stops,
  every device of that host is put out, and at startup devices of `.trycloudflare.com` hosts are put out before any
  entry opens; Tailscale and named-domain devices stay.
- On a public address plain HTTP gets only a 308 to HTTPS, HTTPS carries HSTS, `/remote/state` leaves out the phone
  code, and an unauthenticated unfinished body is closed in a few seconds. A failed vault read is reported and retried,
  never cached as no token. An entry address closure ends its waiting requests, entry code and QR.
