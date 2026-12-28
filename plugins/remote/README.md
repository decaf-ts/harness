# @decaf-ts/harness-remote

Remote control of the harness of this computer from another device, through Tailscale or a Cloudflare named tunnel of
the owner. Off by default: it opens a second listener on `127.0.0.1` only while the owner started it, and only an admitted
device gets past the sign-in page.
A phone enters by "Ask to enter", by the one-use QR code (120 s) or by the entry PIN the person chose (4 to 12 digits,
kept in the vault as a scrypt hash). Ten wrong tries in a row from everybody turn the entry PIN off until it is turned on
again at the computer. The `access` setting chooses whether an admitted device has the access of the computer (`full`,
default) or the limited rules (`limited`).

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
- When what is missing is a program (Tailscale or `cloudflared`), the alert offers, in order: Install with one click through
  the core installer (the system permission dialog, only where `pkexec` exists and the system's constant script is offered),
  the real command for this system with Copy, "Open in the terminal" (goes to the Workspace of the last workspace opened
  and opens a terminal with the command typed and not run; offered only with a workspace registered; the terminal
  component's `typed` input types it once for the terminal id), and the download link last. A phrase is plain text, never a
  command box. Nothing of it is offered on a remote device. The shown command uses `curl`, or `wget` when there is no
  `curl`; the root script does the same and reports each step by its own code from 10 up (`curl` absent gives "Install
  curl first" with `sudo apt-get install -y curl`); 126 and 127 stay the codes of `pkexec`. Cancel stops only the waiting
  password dialog: after the authorization the root command keeps the job and its place until it closes. Every end, a
  failure included, makes the state look again and show the next step (the Tailscale sign-in, "Give permission" for the
  operator, the HTTPS link). "Sign in to Tailscale" starts `tailscale up`, reads the official sign-in link it prints,
  opens it and follows the state until the sign-in changes it; nothing asks for a link nobody asked. With no operator the
  shown command is `sudo tailscale up`. Changing the way, tunnel or domain while remote control is on asks first; a
  confirmed change closes it and puts every device out.
- The session info box has a Remote control line (`workspace.info.environment`, no `settingsKey`): it shows the state in
  words (or a link to Settings > Remote control when missing, failed, or the entry PIN is on), and its switch starts or
  stops remote control; turning it off from a device asks first, and a question already open survives the box closing.
- Each admitted device is a row of `harness_remote_devices` (30 days, put out alone or all), and the settings are the one row
  of `harness_remote_settings`.
- A device may call only the method/route pairs in `src/shared/remote/device-routes.ts`; every other
  server, generated and plugin route is refused by default. Terminal and job routes also require
  "Terminal on devices"; `tailscale whois` confirms the displayed address and the entry cookie
  (never a header) bounds requests per device.
