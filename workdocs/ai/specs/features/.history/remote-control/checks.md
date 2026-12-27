# Remote control: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/backend/server src/shared plugins/remote harness-plugin-sdk/src tests/unit/server tests/unit/plugins/remote`
Run entry: `npx vitest run tests/unit/server/remote/entry.test.ts --reporter=verbose`
Run devices: `npx vitest run tests/unit/plugins/remote/devices.test.ts --reporter=verbose`
Run ways: `npx vitest run tests/unit/plugins/remote/ways.test.ts --reporter=verbose`
Run server: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/remote.test.ts --reporter=verbose`
Run routes: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/remote-device-routes.test.ts --reporter=verbose`
Run policy: `npx vitest run tests/unit/structure/remote-policy.test.ts --reporter=verbose`
Run structure: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/remote-control/plan.md`

Draft: the plan is not approved yet, and the tests named here do not exist yet. The line of each proof is confirmed against a real run when its slice is built.
`Run server` boots the server from the builds on disk: `npm run build` and `npm --prefix plugins/remote run build` run first. `Run ways` uses small programs of the test in place of `tailscale` and `cloudflared`: no tunnel is opened and nothing is downloaded by a test.

44 checks in 5 slices · 7 one-way doors · 3 open, of which 0 block

## Checks

### S1 - a device of the Tailscale network, admitted by the owner

**C1** - With no `build/client/browser/index.html`, `POST /remote/start` answers the state `missing` with `npm run build:client`, and no listener and no child exist (AC 1)
Proof: run server | ✓ remote.test.ts C01 the page is not built

**C2** - `npm run build:client` leaves `index.html` in `build/client/browser` (AC 1)
Proof: `npm run build:client && test -s build/client/browser/index.html`

**C3** - A new installation has the plugin off; with it on and remote control off there is one listener and no child (AC 2)
Proof: run server | ✓ remote.test.ts C03 closed until asked

**C4** - Without a device: navigation to `/home` is 401 with the sign-in page, `/api/sessions` is 401 JSON, the upgrade of `/api/updates` is 401 and closed, `POST /api/webhooks/github/x` is 401, `GET /sign-in` is 200; a preview with a valid ticket is 200, with another 401 or 404, and 0 previews answer after the stop (AC 3, 13)
Proof: run server | ✓ remote.test.ts C04 only the sign-in page without a device

**C5** - `Host` of another name, and a write or an upgrade with a missing, different or plain-`http` `Origin`, are 403 at the entry (AC 4)
Proof: run entry | ✓ entry.test.ts C05 host and origin

**C6** - Headers sent by a client change nothing: the entry never yields "this computer" and the main port never yields a visitor, for `x-forwarded-for`, `Host`, and a header named as the visitor; the visitor follows a copy of the headers made with spread (AC 5, doors 1 and 2)
Proof: run entry | ✓ entry.test.ts C06 the door decides, not the headers

**C7** - With a device and a configured `HARNESS__AUTH__TOKEN` that is not sent, REST, event stream, session route, plugin route, `/api/updates` and `/api/live` by WebSocket are accepted, past the Host rule; the same with no token configured (AC 6)
Proof: run server | ✓ remote.test.ts C07 a device is signed in at every guard

**C8** - With a device, `POST /api/plugins/x/disable`, `PUT /api/workspace-settings/pin`, `GET /api/remote/state`, `GET /api/host/apps`, `POST /api/providers`, `POST /api/credentials`, `POST /api/workspaces` and `POST /api/jobs` are 403, and each works on this computer (AC 6)
Proof: run server | ✓ remote.test.ts C08 what is only for this computer

**C9** - A device that allows a command: PIN on and not sent 401 and still waiting; operator credential configured and not sent 401, sent accepted; neither, accepted with `via: "device"` and the name of the device in the record; `GET /approvals/access` answers `pin`, `token` and nothing in the three cases (AC 7)
Proof: run server | ✓ remote.test.ts C09 approvals of a device (device, credential and PIN)

**C10** - With the PIN on, each route marked * in Surface is 401 without it on this computer: `PUT /remote/settings`, `POST /remote/start`, `POST /remote/requests/:id` (AC 7)
Proof: run server | ✓ remote.test.ts C10 opening asks the same check

**C11** - A device that asks `full`, by `POST /sessions/:id/permission`, `PUT /general-settings` or a generated model route, gets 403 and the value stays; `edits` and `auto` follow C9; a device-origin conversation stays at the ceiling through task route, fork and configured presets; no settings write is open to a device (AC 8)
Proof: run server | ✓ remote.test.ts C11 the mode of a device; C45 device approval ceiling and origin; C46 settings and full conversation; run policy | ✓ remote-policy.test.ts settings writes, generated routes refused; unit | ✓ preset-gating.test.ts configured catalog

**C12** - With the switch off the terminal routes that read or write a terminal are 403 to a device; on, they answer; turning the switch off cuts an open terminal stream (AC 9)
Proof: run server | ✓ remote.test.ts C12 terminal on devices

**C13** - A request to enter goes from waiting to admitted, denied or expired at 5 minutes; 41 characters is 400; control characters leave the name; two concurrent admits make one device (AC 10)
Proof: run devices | ✓ devices.test.ts C13 request states and concurrent admit

**C14** - Waiting requests are not put out by age; 2 per device/address group and a 10,000 total with 5 min TTL are the only bounds; a clean address still enters Ask at the first try and is admitted by the code while 75 address groups wait; a full list answers 429 and the page points to the QR code (AC 11)
Proof: run devices | ✓ devices.test.ts C14/C48 bounds of the requests; run server | ✓ remote.test.ts C48 75 groups and owner; panel.component.spec.ts full list hint

**C15** - The cookie comes once, with the exact flags of door 3; the row has its sha-256 and not the cookie; the generated route of the table answers 404 (AC 12, door 3)
Proof: run server | ✓ remote.test.ts C15 the cookie and its row

**C16** - A device put out is 401 on its next request, and its open event stream and WebSocket end within 1 s, while those of another device stay; "all" ends both; `POST /sign-in/leave` ends its own stream within 1 s; disconnect happens before delete (AC 13)
Proof: run server | ✓ remote.test.ts C16 putting a device out; run devices | ✓ devices.test.ts leave and revoke ordering

**C17** - At 30 days minus 1 ms the device enters, at 30 days it does not, and an open stream of it ends (AC 14)
Proof: run devices | ✓ devices.test.ts C17 thirty days

**C18** - The command is `serve` in the foreground, with HTTPS and the port of the entry, and the address comes from `status --json` (AC 15)
Proof: run ways | ✓ ways.test.ts C18 tailscale starts

**C19** - No command, `NeedsLogin`, `Stopped`, HTTPS off and permission denied each give their own reason and instruction, and no other command runs (AC 16)
Proof: run ways | ✓ ways.test.ts C19 what tailscale misses

**C20** - 443 in use takes 8443; both in use says so; no `reset` and no `off` of a configuration of somebody else is ever run (AC 17)
Proof: run ways | ✓ ways.test.ts C20 the ports of others

**C21** - A request with `Tailscale-Funnel-Request` is 403, with a device too (AC 18)
Proof: run entry | ✓ entry.test.ts C21 funnel is refused

**C22** - Stop, plugin off, server close and a stop/close during start each leave no listener, no open connection and no child; the entry opens before `tailscale serve` and a taken port starts no child (AC 19, 21)
Proof: run server | ✓ remote.test.ts C22 nothing is left; C22b stop during start; C43 taken port starts no serve

**C23** - A child that ends by itself closes the entry, gives the reason and is started 0 times more (AC 20)
Proof: run ways | ✓ ways.test.ts C23 the child ended; run server | ✓ remote.test.ts C23 the entry closes

**C24** - After a restart it opens on the same port and the same cookie enters; with the port taken it stays closed and says so (AC 21)
Proof: run server | ✓ remote.test.ts C24 after a restart

**C25** - A child left by a killed server is ended by the next start; another process that got the same number, or the child of another live server, is not touched (AC 22)
Proof: run ways | ✓ ways.test.ts C25 a child left behind and live owner

**C26** - After 30 s of silence the entry adds one comment to an event stream, never inside an event that is half written (AC 23)
Proof: run entry | ✓ entry.test.ts C26 the comment of a silent stream

**C27** - Any path outside `/api` that is not a file gives `index.html` with the API at `<origin>/api` and an empty token; `/api/settings` is the route and `/settings` the page (door 4)
Proof: run entry | ✓ entry.test.ts C27 page and API in one address

**C28** - The settings page draws the state, the notice, devices, requests, the empty state and settings controls; its buttons admit, deny, put out, start, stop and Leave; a device sees Leave even when the state is refused and the computer does not; a 401 opens the PIN dialog and retries with the PIN; the Remote update source refreshes by itself without replacing typed settings (AC 10, 24)
Proof: `npm run test:frontend -- '../../../plugins/remote/src/ui/layout/RemoteLayoutModel.spec.ts' '../../../plugins/remote/src/ui/components/panel/panel.component.spec.ts'`

**C29** - Files, entries, decorators and layout names of the plugin follow the contract, with no row added to the pending work (AC 24, door 5)
Proof: run structure | ✓ plugin-structure.test.ts remote

**C30** - On a real phone in the tailnet: ask, admit, see a running turn write word by word, allow a command, be put out (AC 10, 13, 15, 24)
Proof: walk - the owner, with the steps of the slice; also says whether events arrive one by one through `serve`

### S2 - QR code and PIN

**C31** - A code enters once: the second use is 401, at 119 s it enters, at 121 s not; a new code and "Cancel" end the one before (AC 25)
Proof: run devices | ✓ devices.test.ts C31 one code one device

**C32** - The code has 43 base64url characters, is only in the fragment, and what is kept is its hash; no log line, state or address received by the server has a code, a PIN or a cookie (AC 26, 29)
Proof: run server | ✓ remote.test.ts C32 secrets stay out

**C33** - No PIN in a new installation; turned on it has 10 digits on every way, comes in one answer only and enters; a PIN stored by an earlier version with 8 digits counts as off and the settings ask for a new one; changed, the old one is 401 and the device already in stays (AC 27)
Proof: run server | ✓ remote.test.ts C33 the PIN

**C34** - The right QR code is judged first and always enters, with no address lookup; the other limits are decided before what was sent is looked at and a right PIN gives its count back: 5 wrong codes or PINs of one confirmed address group in 60 s answer 429 to a wrong code or any PIN from that group for 60 s, IPv6 counted by its first 48 bits; no confirmed address uses one shared key for the PIN and no address limit for QR; 50 wrong PINs of everybody pause only the PIN, first 60 s and each next pause without a successful PIN or a change doubles up to 60 min, while a right QR code still enters; 191 wrong PINs in 60 s slow every PIN (one search of the 10-digit space in a year needs about 317 tries a second; at 191 a minute it takes about 99 years, 0.003% a day) (AC 28)
Proof: run devices | ✓ devices.test.ts C34 wrong tries

**C35** - The camera of a phone enters with the code on the screen (AC 25)
Proof: walk - point the camera at the code, then open the same link again

### S3 - own domain by Cloudflare

**C36** - Start without the acceptance is 400 and no child; with it, the token is in the environment of the child, not in its arguments, nor in a state, a log or the error shown; an empty field keeps it; changing way, tunnel or domain closes the stored open flag and a restart opens nothing without a new acceptance (AC 30, 31, 32, 36)
Proof: run ways | ✓ ways.test.ts C36 named tunnel

**C37** - Not found: the state has version, source and size, and nothing is asked from the network before `POST /remote/cloudflared`; the file is executable; a wrong hash and `DELETE /remote/cloudflared` leave no file; macOS gives the instruction (AC 33, 34)
Proof: run ways | ✓ ways.test.ts C37 cloudflared is asked first

**C38** - 30 s without a connection, an early end and a taken port each stop everything and show their reason (AC 35, 36)
Proof: run ways | ✓ ways.test.ts C38 named tunnel fails

### S4 - temporary address

**C39** - The address is read from the output; the page that comes by it asks for WebSocket whatever is stored; without WebSocket in the server it does not start and says why (AC 37, 38)
Proof: run ways | ✓ ways.test.ts C39 temporary address

**C40** - When it closes, its devices are out and those of the other way stay; after a restart it stays closed (AC 39)
Proof: run server | ✓ remote.test.ts C40 a temporary address ends

### All slices - each one adds its rows

**C43** - A table of every route of Surface and every status it lists: each pair is asked once and answers that status, with the headers and the body shape written there (the ask answer carries `code`; limits use the entrant cookie; `400` for `{}` in `PUT /remote/pin` and `POST /remote/cloudflared`) (AC 3, 10, 12, 13, 27, 31, 32, 33)
Proof: run server | ✓ remote.test.ts C43 every status of the surface (409 included)

**C45** - A device approves only ordinary tools and preset widening within the configured ceiling; plugins, schedules, creator, runners, commands, settings, browser, worktree, goal and MCP tools wait for the person at the computer and the page says so; the device origin and ceiling cover task route, fork and server default (AC 7, 8)
Proof: run server | ✓ remote.test.ts C45; run unit | ✓ preset-gating.test.ts device approvals; frontend | ✓ workspace.service.spec.ts plain wait message

**C46** - A device changes no setting of the computer (every settings write 403 and values stay) and cannot write in a conversation in `full` by a message, command, goal, action, answer, resume, job, rename or plugin session write (403 in plain words); a new event type cannot bypass the session log; reads stay open; a fork is allowed and its child stays in the device ceiling (AC 6, 8)
Proof: run server | ✓ remote.test.ts C46

**C47** - Sign-in limits count the door before whois, two for the confirmed address without a cookie, each sign-in request confirms its own address with no memory by connection or hint (a changed or failed confirmation is never replaced by an earlier one), never more than two whois at once, and an input that is not an address starts nothing (AC 10, 11)
Proof: run server | ✓ remote.test.ts C47; run unit | ✓ ways.test.ts whois; devices.test.ts C14c/C14d

**C60** - With `RemoteSettings.access` at its default `full`, an admitted device gets on every route of the running server with all plugins on the same answer the computer gets, while a stranger without a device gets 401 on all of them; a row stored before the field reads as `full` (AC 8)
Proof: run server | ✓ remote-access.test.ts C60 and the default/old-row case

**C61** - Both choices of `access` govern an approval, a write in a conversation in `full`, a settings write, the terminal and a WebSocket topic; changing the choice while a device is connected and with an open socket holds at once; a full device opens a conversation with no `deviceOrigin` mark or ceiling and the phone page shows Leave and the devices; the PIN question and configured credential stay as at the computer (AC 7, 8)
Proof: run server | ✓ remote-access.test.ts C61; run unit | ✓ remote-policy.test.ts full visitor; devices.test.ts access visitor; frontend | ✓ panel.component.spec.ts access choice, full Leave and hidden terminal

**C62** - A change of `access` reaches an open event stream of the updates entry at once: under `limited` a piece of an item a limited device may not follow is not sent, one it may follow is, and the same stream brings both again under `full` (AC 8)
Proof: run server | ✓ remote-access-change.test.ts C62; the WebSocket in remote-access.test.ts C61

**C63** - An open stream whose route the new choice closes ends without one more piece, and opening it again answers 403 (AC 8)
Proof: run server | ✓ remote-access-change.test.ts C63

**C64** - The write of a device in a conversation is decided when its message is taken in: the turn of an accepted message has its message, its answer and its end when the conversation goes to `full` or the choice goes to `limited` before or during it, and the next message is 403 (AC 8)
Proof: run server | ✓ remote-access-change.test.ts C64 (four cases)

**C44** - The running server's routes (default plugins and all plugins, reads and writes, generated included) asked against the one default-deny device list: every route outside `DEVICE_ROUTES` answers 403 naming the route; every entry of `DEVICE_ROUTES` matches a running route; no `@ComputerOnly` mark remains (AC 6, door 6)
Proof: run routes | ✓ remote-device-routes.test.ts C44 default and all plugins, C44b every entry matches; run policy | ✓ remote-policy.test.ts list and default deny

### S5 - every day

**C41** - A `full` device commits with 200 and a `limited` device gets 403; another computer without a device gets 403; JSON of 1 KiB or more is compressed and an event stream never (AC 40, 41)
Proof: run server | ✓ remote-access.test.ts C41 commits; compression.test.ts

**C42** - The line of the box shows the state and the switch, asks the notice for a public address, and does not exist on a `limited` device or with the plugin off; a `full` device sees and uses it; no file outside `plugins/remote` names the plugin, but the generated list (AC 42, 43)
Proof: `npm run test:frontend -- '../../../plugins/remote/src/ui/components/line/line.component.spec.ts'`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| guards that ask for the visitor (8) | `createHostGuard` C7 · `createRestAuthGuard` C7 · `createStreamAuthGuard` C7 · `RemoteMethodGuard` C7 · `PluginHttpRegistry` C7 · `LiveDoor` C7 · `WebSocketUpdates` C7 · `LiveConnection` C7 | - |
| what a device may not do (8) | `full` C11 · terminal C12 · jobs C8 · remote control C8 · PIN C8 · secrets C8 · plugins and workspaces C8 · the computer itself C8 | - |
| routes that write (all) | C44, one table over all of them | - |
| headers that must not decide (3) | `x-forwarded-for` C6 · `Host` C6 · name of the visitor C6 | - |
| `GET /sign-in` statuses (1) | 200 C43 | - |
| `POST /sign-in/ask` statuses (3) | 202 C43 · 400 C43 · 429 C43 | - |
| `GET /sign-in/ask/:id` statuses (2) | 200 C43 · 404 C43 | - |
| `POST /sign-in/qr` statuses (3) | 200 C43 · 401 C43 · 429 C43 | - |
| `POST /sign-in/pin` statuses (3) | 200 C43 · 401 C43 · 429 C43 | - |
| `POST /sign-in/leave` statuses (2) | 204 C43 · 401 C43 | - |
| `GET /remote/state` statuses (2) | 200 C43 · 403 C43 | - |
| `GET /remote/settings`, `PUT /remote/settings` statuses (4) | 200 C43 · 400 C43 · 401 C43 · 403 C43 | - |
| `POST /remote/start`, `POST /remote/stop` statuses (5) | 200 C43 · 400 C43 · 401 C43 · 403 C43 · 409 C43 | - |
| `POST /remote/requests/:id` statuses (4) | 200 C43 · 401 C43 · 403 C43 · 404 C43 | - |
| `DELETE /remote/devices/:id`, `DELETE /remote/devices` statuses (3) | 200 C43 · 403 C43 · 404 C43 | - |
| `POST /remote/qr`, `DELETE /remote/qr` statuses (4) | 200 C43 · 401 C43 · 403 C43 · 409 C43 | - |
| `PUT /remote/pin` statuses (4) | 200 C43 · 400 C43 · 401 C43 · 403 C43 | - |
| `PUT /remote/tunnel-token` statuses (4) | 200 C43 · 400 C43 · 401 C43 · 403 C43 | - |
| `POST /remote/cloudflared`, `DELETE /remote/cloudflared` statuses (6) | 202 C43 · 400 C43 · 200 C43 · 401 C43 · 403 C43 · 409 C43 | - |
| states of the connection (7) | off C3 · missing C19 · starting C18 · consent C19 · on C18 · failed C23 · off again C22 | - |
| what Tailscale can miss, AC 16 (5) | command C19 · `NeedsLogin` C19 · stopped C19 · HTTPS C19 · permission C19 | - |
| one-way doors (7) | 1 C6 · 2 C6 · 3 C15 · 4 C27 · 5 C29 · 6 C44 runtime default-deny list · 7 C35 | - |
| stored entities (2) | `RemoteSettings` C24 · `RemoteDevice` C15 | - |

## Swept

- validation: C5, C13, C34
- failure modes: C1, C23, C38
- idempotency: C15, C31
- authorization: C4, C7, C8, C10
- concurrency: C13 concurrent admit, C14, C22 start/close, C24, C31
- data lifecycle: C16, C17, C24, C40
- dependency failure: C19, C23, C37, C38
- state transitions: C13, C22, C23
- observability: C9, C32

## Handoff

- **Settled mid-build:** none, not started
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
