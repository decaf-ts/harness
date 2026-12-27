# @decaf-ts/harness-remote

Remote control of the harness of this computer from another device, through Tailscale. Off by default: it opens a
second listener on `127.0.0.1` only while the owner started it, and only an admitted device gets past the sign-in page.
A phone enters by "Ask to enter", by the one-use QR code (120 s) or by the 8-digit entry PIN kept in the vault. The
`access` setting chooses whether an admitted device has the access of the computer (`full`, default) or the limited rules
(`limited`).

- `npm run build:client` builds the page the entry serves into `build/client/browser`.
- `POST /remote/start` runs `tailscale serve` in the foreground for the entry and serves HTTPS on the address of this machine
  in the tailnet. A device asks to enter on the sign-in page; the owner admits or denies it in Settings > Remote control.
- Each admitted device is a row of `harness_remote_devices` (30 days, put out alone or all), and the settings are the one row
  of `harness_remote_settings`.
- A device may call only the method/route pairs in `src/shared/remote/device-routes.ts`; every other
  server, generated and plugin route is refused by default. Terminal and job routes also require
  "Terminal on devices"; `tailscale whois` confirms the displayed address and the entry cookie
  (never a header) bounds requests per device.
