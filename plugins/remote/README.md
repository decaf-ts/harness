# @decaf-ts/harness-remote

Remote control of the harness of this computer from another device, through Tailscale or a Cloudflare named tunnel of
the owner. Off by default: it opens a second listener on `127.0.0.1` only while the owner started it, and only an admitted
device gets past the sign-in page.
A phone enters by "Ask to enter", by the one-use QR code (120 s) or by the 10-digit entry PIN kept in the vault. The
`access` setting chooses whether an admitted device has the access of the computer (`full`, default) or the limited rules
(`limited`).

- `npm run build:client` builds the page the entry serves into `build/client/browser`.
- `POST /remote/start` runs `tailscale serve` in the foreground for the entry, or with the Cloudflare way an own domain
  through the pinned `cloudflared` named tunnel (token in the vault, given by its environment; the public address needs
  `{ accepted: true }` after the notice). A device asks to enter on the sign-in page; the owner admits or denies it in
  Settings > Remote control (under Cloudflare, admitting asks the code shown on the phone).
- The entry is public under Cloudflare: every answer leaves with `private` or an already safe cache directive, plain HTTP
  only redirects to HTTPS (HSTS on HTTPS), the owner sees no Tailscale identity or address, and the limits count
  `cf-connecting-ip` (IPv6 by its first 64 bits) or the shared key.
- The temporary address works with no account or domain (`--url http://127.0.0.1:<port>`), shows the
  `https://<words>.trycloudflare.com` Cloudflare gives, forces WebSocket for the page, puts its devices out when it
  closes or the server restarts, and never restores itself. A Node without WebSocket support does not start it.
  Every entry answer forbids being framed by another site (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), and
  the application's own previews stay allowed. `cloudflared` is offered for download with its version, source and size
  when missing, and never downloaded on macOS.
- The session info box has a Remote control line (`workspace.info.environment`, no `settingsKey`): it shows the state in
  words (or a link to Settings > Remote control when missing, failed, or the entry PIN is on), and its switch starts or
  stops remote control; turning it off from a device asks first, and a question already open survives the box closing.
- Each admitted device is a row of `harness_remote_devices` (30 days, put out alone or all), and the settings are the one row
  of `harness_remote_settings`.
- A device may call only the method/route pairs in `src/shared/remote/device-routes.ts`; every other
  server, generated and plugin route is refused by default. Terminal and job routes also require
  "Terminal on devices"; `tailscale whois` confirms the displayed address and the entry cookie
  (never a header) bounds requests per device.
