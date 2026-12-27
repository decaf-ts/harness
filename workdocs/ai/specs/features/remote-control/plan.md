# Remote control: the harness of this computer from another device

**Approved**: 2026-12-26 - user: "Eu não estou no computador não, lembre, é com você agora até o final da fila." (he delegated the decisions of the queue and has not read this plan: every decision takes the most careful proposal, the plugin is off by default, and he looks at it before he turns it on)

## Problem

The harness answers only on the computer where it runs. Whoever leaves that computer while an agent works cannot see the conversation, answer a question or allow a command, so the turn waits until they come back.
The request gives no measurement; it says the owner's reference application already has this and wants the same here, plus Tailscale.

When this ships, the owner turns remote control on in Settings, opens the address on the phone, signs in once, and goes on with the same conversations. He sees each device that entered and can put it out at once. Nobody else gets past the sign-in page.

## Shape

It reuses the running server, its confirmation check (`ApprovalAccessService`), the installer of external programs, the secret vault, the updates entry and the settings pages; nothing is proxied and no second server is started.
The rules that change an outcome (who enters, what a device may do, what is told to the user) run in the server, in classes that Vitest reaches from `tests/`.

1. phone -> Tailscale or `cloudflared` on this computer -> `RemoteEntry` (door 1) - a second listener on `127.0.0.1`, open only while remote control is on; it knows a request is from outside because of the door it used, never because of a header
2. `RemoteEntry` (door 1) -> `RemoteDevicesService` (new) - is there a valid device? No: only the sign-in page and its routes answer. Yes: the request gets its visitor (door 2)
3. a path outside `/api` -> `serveStaticShell` (exists) - the built page, with the address of the API written in it
4. a path under `/api` -> the application of the server (exists), in the same process, without the prefix
5. `createHostGuard`, `createRestAuthGuard`, `createStreamAuthGuard`, `RemoteMethodGuard`, `PluginHttpRegistry`, `LiveDoor`, `WebSocketUpdates`, `LiveConnection` (exists) - ask one function, `remoteVisitorOf`, and accept a visitor as signed in, its `Host` and `Origin` already judged by the entry; then `RemotePolicy` (door 6), the one place that says what is only for this computer, refuses the rest
6. `ApprovalAccessService` (exists) - takes the decision of a device, with the confirmation PIN when it is on, and records which device it was
7. Settings of the new plugin -> `RemoteService` (new) - starts and stops the way chosen; `TailscaleWay` (new), `CloudflareWay` (new)
8. out: state of the connection, devices and requests, told to the screens by `UpdateSourceService` (exists)

```mermaid
flowchart LR
    W["TailscaleWay (new) or CloudflareWay (new)"] -- "1. the phone comes in" --> E["RemoteEntry (door 1)"]
    E -- "2. who is it" --> D["RemoteDevicesService (new)"]
    E -- "3. page" --> S["serveStaticShell (exists)"]
    E -- "4. api, with its visitor" --> G["createHostGuard, createRestAuthGuard, createStreamAuthGuard, RemoteMethodGuard, PluginHttpRegistry, LiveDoor, WebSocketUpdates, LiveConnection (exists), then RemotePolicy (door 6)"]
    G -- "5, 6. decisions" --> C["ApprovalAccessService (exists)"]
    R["RemoteService (new)"] -- "7. opens" --> E
    R -- "7. starts and stops" --> W
    R -- "8. tells the screens" --> U["UpdateSourceService (exists)"]
```

**Where the code goes.** A plugin of its own, `plugins/remote` (`@decaf-ts/harness-remote`, id `remote`), off by default. The core gains one folder, `src/backend/server/remote/` (the entry and the policy), and one question in each guard of step 5. The core knows no way of connecting, no QR and no device table; it knows only "a visitor, admitted by whoever opened the entry".

**What a device may do**

`RemoteSettings.access` decides between `full` (the default) and `limited`. The one owner
`RemoteAccessService` holds the choice; it is read once from the stored row where the remote
plugin loads or saves it, the visitor admitted at the door carries it, and every guard asks it.
Under `full` an admitted device is the person at the computer: every route, update topic, live
stream, WebSocket, terminal, approval and mode answers as on the computer, settings, plugins,
providers and remote control included; a conversation it opens has no lower ceiling or
`deviceOrigin` mark; local-only rules see the local peer; the phone page lists devices and offers
Leave. Under `limited` the rows below stay whole. A change of the choice holds at once for open
connections too.

| Action | A device under `limited` | How it is decided |
| --- | --- | --- |
| Read, talk, attach, stop a turn, answer a question, open and archive conversations | yes | a visitor counts as signed in; only the method and matched route in the one list `src/shared/remote/device-routes.ts` are open |
| Edit, create and delete files of a workspace; change agents, workflows, commands, evals and other product data | yes | the same |
| Allow or deny one command; widen the mode to `edits` or `auto` | yes | `ApprovalAccessService`, `via: "device"`: the operator credential when one is configured (decision 15), else the confirmation PIN when it is on; only an ordinary workspace/command tool or a widening within the configured device ceiling; any management tool (plugins, settings, providers, schedules, runners, commands, mode), browser tools, worktree, goals and MCP tools wait for the person at the computer, and the page says so in plain words |
| Mode `full`, for a conversation or stored as the mode of new ones | no | the value is clamped where a mode is used, with the configured preset catalog; origin is recorded once in `SessionLogService` for every creator |
| Write in a conversation the person left in `full` (messages, commands, goals, actions, answers, resumes, jobs, rename, rewind, settings, permission, feedback, session-scoped plugin writes) | no | refused 403 in plain words at the session write owner (`SessionLogService.assertDeviceMayWrite`) and before side effects at each entry; every append and queued mutation passes it; it is decided once for each request and conversation, so an accepted message keeps its turn to the end; reads stay open; a fork is allowed and the refusal says so |
| Change a setting of this computer: general, workspace, files, git, side panel, memory, modlens, genui, workflow, AI routing or budget, active workspace | no | no settings write is on the device list; reads stay; the look of the page is local to the browser, so no field exception is needed |
| Terminal: open, type; start a command by `POST /jobs` | no, until the owner turns on "Terminal on devices" | the one device list, with the switch in the visitor; turning the switch off cuts open device connections |
| Remote control itself: start, stop, QR, PIN, admit, put out, its settings | no | the one device list (no `/remote` route is in it) |
| Confirmation PIN; keys of providers, credentials, integrations; turn plugins on or off or change their configuration | no | the one device list |
| Add, move or remove a workspace; import skills and commands from a folder of the computer | no | the one device list: it would open any folder of the user |
| What acts on the computer itself (open an application, folder window, install an engine, hooks, webhooks) | no | the one device list; a visitor is never this computer |
| Any other server, generated, plugin or future route | no | default-deny in `src/shared/remote/device-routes.ts`; the runtime route test asks every route of the running server, fails on an escape and fails on a list entry that matches no running route (except the `/live` upgrade) |
| Commit, branch, worktree (Changes tab) | yes under `full` as the computer; no under `limited` in S1, yes from S5 | a `full` device is the local peer; under `limited`, `requireLocal` of the git plugin learns to accept a visitor in S5 |

Under `limited`, an admitted device is a key to this computer: it can edit a file that later runs, and it can allow what an agent asks, with no other confirmation when the PIN is off. The refusals above keep out what would make a lost phone permanent or wider; they do not make a device harmless. The page says this in plain words.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "signed in" meant "this computer, or the token"; now also "a device admitted by the owner". Read by the guards of step 5 |
| domain | "this computer only" becomes one explicit default-deny list of method and route (`src/shared/remote/device-routes.ts`), checked against the route the server matched; old per-route marks leave; the entry still marks its sockets with an address that is not of this computer |
| domain | a conversation opened by a device, or descended from one, records `deviceOrigin` once where sessions are persisted; schedules and children inherit it |
| rule of the repository | the text of `AGENTS.md`, decision 15, gains the device: it follows the one device list, approves only ordinary tools within the device ceiling, never reaches `full`, and a configured credential stays required |
| stored data | two new tables, nothing to migrate; the token of the tunnel in the secret vault |
| readers | the record of an approval gains the source `device`; the client starts to be built, in `build/client`, since `npm run build` deletes `dist` and `lib`; today only the development server draws it |

```mermaid
erDiagram
    RemoteSettings ||--o{ RemoteDevice : "the way through which it entered"
    RemoteDevice ||--o{ Approval : "decided"
```

New: `RemoteSettings` (one row), `RemoteDevice` (one row for each device). One-way constraints: `RemoteDevice.tokenHash` unique (door 3). QR codes, requests to enter and counters of wrong tries live in memory.

```mermaid
stateDiagram-v2
    [*] --> Off
    Off --> Missing : start, and the program, the sign-in, HTTPS or the page is missing
    Missing --> Starting : start again
    Off --> Starting : start
    Starting --> Consent : Tailscale asks to turn on HTTPS
    Consent --> On : allowed
    Starting --> On : address ready
    Starting --> Failed : 30 s, or the process ended
    On --> Failed : the process ended by itself
    On --> Off : stop, plugin off, server stops
    Failed --> Starting : start again
```

## Surface

At the entry, seen by the phone. Everything else there needs a device: `401` as the sign-in page for a navigation, as JSON for the rest, and as a closed upgrade.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /sign-in` | - | the page, no script or style from outside | `200` | anyone |
| `POST /sign-in/ask` | `label` up to 40 characters | `{ id, code }`; the code matches both screens | `202`, `400`, `429` | anyone; the door's five places are checked before any lookup, then two for one confirmed address when known, else the entrant-device cookie |
| `GET /sign-in/ask/:id` | - | `state`; the cookie, once | `200`, `404` | who holds the `id` (128 bits) |
| `POST /sign-in/qr` (S2) | `code` | the cookie | `200`, `401`, `429` | anyone, counted |
| `POST /sign-in/pin` (S2) | `pin` | the cookie | `200`, `401`, `429` | anyone, counted |
| `POST /sign-in/leave` | - | the device is gone | `204`, `401` | the device |

On this computer. To a `limited` device all answer `403` and to another computer; a `full` device answers as the computer. The ones marked * also pass `ApprovalAccessService`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /remote/state` | - | state, address, what is missing, devices, requests; never a secret | `200`, `403` | this computer |
| `GET /remote/settings`, `PUT /remote/settings` * | the settings model | the same | `200`, `400`, `401`, `403` | this computer |
| `POST /remote/start` *, `POST /remote/stop` | `{ accepted: true }` for a public address | state | `200`, `400`, `401`, `403`, `409` | this computer |
| `POST /remote/requests/:id` * | `{ admit }`; `{ admit, code }` for a Cloudflare address | state | `200`, `400`, `401`, `403`, `404` | this computer |
| `DELETE /remote/devices/:id`, `DELETE /remote/devices` | - | state | `200`, `403`, `404` | this computer |
| `POST /remote/qr` *, `DELETE /remote/qr` (S2) | - | the link, once, and when it ends | `200`, `401`, `403`, `409` | this computer |
| `PUT /remote/pin` * (S2) | `{ on }` | a new PIN, once | `200`, `400`, `401`, `403` | this computer |
| `PUT /remote/tunnel-token` * (S3) | `token` | `{ saved }` | `200`, `400`, `401`, `403` | this computer |
| `POST /remote/cloudflared` *, `DELETE /remote/cloudflared` (S3) | `{ accepted: true }` for start; - for cancel | state of the download, or its cancel | `202`, `400`, `200`, `401`, `403`, `409` | this computer |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a request from outside comes in | core service `harness-remote-entry`: `open({ port?, hosts(): string[], admit(request): Promise<RemoteVisitor \| undefined>, answer(request, response) }): Promise<{ port, disconnect(visitorId), close() }>`; it listens on `127.0.0.1`, gives the request and the upgrade to the application of the same process, and replaces `remoteAddress` on each of its sockets by the text `remote`, so no rule reads it as this computer | a proxy to the main port that presents the request as local, as the reference does: the server would no longer know who asks |
| 2. how the server knows a visitor | `remoteVisitorOf({ headers }): RemoteVisitor \| undefined`, `RemoteVisitor = { id, label, terminal: boolean }`, kept under the symbol `Symbol.for("decaf.harness.remote-visitor")` on the headers object; a symbol cannot come from the network, and it follows a copy of the headers. In `@decaf-ts/harness-plugin-sdk/shared` | a header with a secret - every reader would have to check it, and one that forgets trusts text from outside |
| 3. the credential of a device | cookie `__Host-harness-device=<43 base64url>; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000`; the row `RemoteDevice { id, label, tokenHash (sha-256), way, host, enteredBy, createdAt, lastSeenAt, expiresAt }`, `@expose("never")`; 30 days, not renewed | a signed cookie with no row, as the reference: it can only be cancelled for everybody at once, and no device can be shown |
| 4. page and API in one address | at the entry, `/api/*` is the API without the prefix, the rest is the page; `index.html` gets `HARNESS_API_BASE_URL = location.origin + "/api"` and `HARNESS_API_TOKEN = ""` before it starts | the API at the root: `/settings` and `/usage` are pages and routes at once |
| 5. settings of the plugin | `RemoteSettings { way: "tailscale" \| "cloudflare", tunnel: "quick" \| "named", hostname, port = 3085, restore = true, open, terminal = false }`, table `harness_remote_settings`; devices in `harness_remote_devices` | a file of its own - refused by the rule of the repository |
| 6. what a device is refused | one explicit list of method and route in `src/shared/remote/device-routes.ts`, each with its reason; `RemotePolicyGuard`, plugin route middleware, `LiveDoor`, updates filtering and `LiveConnection` refuse anything else with 403 default-deny, using the route the server matched; terminal entries ask for `visitor.terminal`. A runtime integration test asks every route of the running server (default plugins and all plugins, generated included) and fails naming any escape | per-route marks - an unmarked new or generated route is open; a check written in each route - a new route would be open and nobody would see it |
| 7. new package, only if the owner accepts (S2) | `@bwip-js/browser` `^4.11.4`, MIT, the optional peer that `ngx-decaf-barcode` of the library already asks for; the code is drawn in the browser | drawing in the server - the code of entry would pass through one more place |

- Nothing else in this change is hard to reverse. Doors 1, 2, 4 and 6 also go to `STATE.md` when the plan is approved

## Criteria

### S1: a device in my Tailscale network, admitted by me, uses the harness (P1)

It ends when the phone, with Tailscale on, opens the address, asks to enter, is admitted on the computer and follows a running turn. Commits: the built page; the entry and the guards; the plugin with devices and Tailscale.

**Acceptance Criteria**

1. The command `npm run build:client` SHALL write the client, optimised, in `build/client/browser`, a folder that no other build deletes, and IF it is missing when the owner starts remote control THEN the system SHALL stay off and show that command
2. WHILE remote control is off the system SHALL have no second listener and no child process; the plugin is off in a new installation
3. WHEN a request arrives by the entry without a valid device THEN the system SHALL answer only the sign-in page and its routes, with `401` for the rest
   - `GET /home` as a navigation → the sign-in page with 401; `GET /api/sessions` → 401 JSON; upgrade of `/api/updates` → 401 and closed; `POST /api/webhooks/github/x` → 401; the one exception is `GET /api/files-preview/<ticket>/...` and `GET /api/git-preview/<ticket>/...` with a valid ticket, which only a page already signed in receives
4. IF the `Host` is not the address that is open now, or a write or an upgrade has no `Origin` equal to it, THEN the entry SHALL answer 403
5. The system SHALL decide that a request is from outside by the listener it used, and no header sent by a client SHALL change it, at the entry or at the main port
   - the entry with `x-forwarded-for: 127.0.0.1`, `Host: localhost`, or a header named as the visitor → still a visitor or a refusal; the main port with the same headers → never a visitor
6. WHILE a request has a visitor the system SHALL accept it in the eight guards of step 5 without the API token, and SHALL refuse with 403 every route outside the one device list (`src/shared/remote/device-routes.ts`); a route of the running server that is not in that list SHALL answer 403 to a device, and the runtime route test SHALL fail naming any escape; no setting write of the computer is on the list, and a device that writes any setting gets 403
   - `GET /api/sessions` → 200; `POST /api/plugins/x/disable`, `PUT /api/workspace-settings/pin`, `GET /api/remote/state`, `GET /api/host/apps`, `POST /api/providers`, `POST /api/credentials`, `POST /api/workspaces`, `POST /api/jobs` → 403
7. WHEN a device allows or denies a command THEN the system SHALL take it by `ApprovalAccessService` and record the name of the device
   - operator credential configured and not sent → 401, still waiting, and once sent it is enough; no credential and confirmation PIN on and not sent → 401; neither → accepted; `GET /approvals/access` tells the page of the device which of the three holds for it with `via: "device"`; the same check guards, on the computer, the routes marked * in Surface, so a program that calls them needs the PIN when it is on; a device cannot approve browser tools, worktree, goal or MCP tools or a widening past its ceiling, and the page says in plain words that the approval waits at the computer
8. The system SHALL answer as the computer does to an admitted device when `RemoteSettings.access` is `full` (the default) on every route, update topic, live stream, WebSocket, terminal, approval and mode, with the same PIN and configured credential questions, and SHALL keep the limited rules of the other criteria when the owner sets `limited`; a change of the choice SHALL hold at once for open connections too; under `limited`, IF a device asks for the mode `full`, for a conversation or as the stored mode of new ones, THEN the system SHALL answer 403 and keep what was there; `edits` and `auto` SHALL follow criterion 7; under `limited` a conversation created from a device request, a task route, schedule, fork, rewind or import SHALL record its device origin in one place and stay at the device ceiling, while one opened from a `full` device SHALL have no `deviceOrigin` mark or lower ceiling; under `limited` a device SHALL not write in a conversation that is in `full` (a message, command, goal, action, answer, resume, job or plugin session write) and SHALL be told so in plain words; a fork SHALL be allowed because its child starts within the device limit, and the refusal message SHALL say so
9. IF a device calls a terminal route that reads or writes a terminal, or starts a job, while "Terminal on devices" is off THEN the system SHALL answer 403
10. WHEN someone uses "Ask to enter" on the sign-in page THEN the system SHALL show on the computer the name given, the Tailscale name when known, the address when Tailscale confirms it or "address not known", the code shown on the phone and the time left, and the phone SHALL wait with that code
   - admitted → the page opens; denied → says so; 5 minutes → expired; name with `<b>` → shown as text; name of 41 characters → 400
11. The system SHALL keep waiting requests in a bounded list: at most 2 for each device (the confirmed address when there is one, else its entry cookie, never a header), a large total of 10,000, and strangers SHALL add them no faster than 100 at once and then one every 2 s (slower than the 5 min a place lasts), refusing over that and over the per-device bound before any `tailscale whois` program starts; a full list SHALL refuse 429 and the settings page SHALL tell the owner to use the QR code, whose ways are apart; it SHALL confirm the address for each sign-in request with its own `tailscale whois` without remembering anything by connection or hint, run never more than two lookups at once, and stop a lookup whose input is not an address
12. WHEN the owner admits a request THEN the system SHALL create the device and give its cookie once, on the next question of that phone; only the hash of the cookie SHALL be stored
13. WHEN the owner puts a device out THEN the system SHALL refuse its next request with 401 and close its open streams and WebSockets within 1 s; "Put everybody out" SHALL do it for all, and "Leave" on the phone for itself with the same immediate close; the page on a device SHALL show Leave even when the owner state is refused, and the computer page SHALL not
   - a preview ticket already given ends by its own time, and at once when remote control stops
14. WHEN 30 days pass since a device entered THEN the system SHALL refuse it, and its open connections SHALL end as in criterion 13
15. WHEN the owner starts remote control by Tailscale THEN the system SHALL run `tailscale serve` in the foreground for the entry, with HTTPS, and show the HTTPS address of the machine in that network, which ends in `ts.net`
16. IF something of Tailscale is missing THEN the system SHALL start nothing and show which one, with the command or link the user runs; it SHALL never install, sign in or use `sudo`
   - no command → link to install; `NeedsLogin` → `tailscale up`; stopped → `tailscale up`; HTTPS off → the consent link that the command gives; Linux without permission → `sudo tailscale set --operator=$USER`
17. IF port 443 of Tailscale already serves something THEN the system SHALL use 8443, and IF both are taken it SHALL say so; it SHALL never change or reset what it did not create
18. IF a request carries `Tailscale-Funnel-Request` THEN the entry SHALL answer 403, since this way is private
19. WHEN the owner stops remote control, turns the plugin off or stops the server THEN the system SHALL close the entry and its connections, end the child process and leave no `serve` configuration behind; the entry SHALL open before `tailscale serve` starts, and a failed or stopped start SHALL leave no child
20. IF the child process ends by itself THEN the system SHALL close the entry, show the reason and wait for the owner; it SHALL not start it again in a loop. After a server restart with `restore` on and an accepted `open` row, a failed or dead restore SHALL be tried again with pauses that start at 1 s and double up to 5 min; the pause SHALL go back to 1 s only after the address stayed up for 3 min
21. WHEN the server starts with `restore` on and remote control was open THEN the system SHALL open it again on the same port, and the devices SHALL still be valid; IF the port is taken, by another server for example, THEN it SHALL not open and SHALL say so
22. IF the server was killed and left its child behind THEN the next start of remote control SHALL end that child, after it confirms the process is the one it started (owner marker and dead parent); a second server SHALL never end the child of a live first server
23. WHILE a stream of events passes by the entry and is silent for 30 s, the entry SHALL send an SSE comment between two whole events
24. WHERE the owner opens the settings page, the system SHALL show in English and Portuguese: what a device can do, that the name of the machine goes to a public list of certificates, the state, the devices with name, way, how and when they entered and were last seen, the requests (Tailscale name, confirmed address or "address not known", code, time left), the empty state, controls for way, tunnel, hostname, port, restore and terminal, a PIN dialog when a control asks for it, automatic refresh through the update source (without replacing settings being typed), and "Leave" on the phone

### S2: enter by QR code or PIN (P1)

It ends when the phone enters by pointing its camera at the screen, or by typing the PIN, as in the reference.

**Acceptance Criteria**

25. WHEN the owner uses "Show QR code" THEN the system SHALL show a code that enters one device, once, for 120 s, with the time left and "Cancel"; a new one or "Cancel" SHALL end the one before
   - used twice → the second is 401; at 119 s → enters; at 121 s → 401
26. The code of entry SHALL have 256 random bits, travel only in the fragment of the link, leave the address bar as soon as it is read, and be kept only as a hash
27. WHEN the owner turns the PIN on THEN the system SHALL make 10 random digits on every way, show them once, keep only their hash, and let a phone enter by typing them until the PIN is turned off or changed
   - a new installation → no PIN; a PIN stored by an earlier version with 8 digits counts as off and the settings ask for a new one; PIN changed → the old one is 401, devices already in stay
28. IF 5 wrong codes or PINs come from one address group in 60 s, THEN the system SHALL answer 429 to that group for 60 s; IPv6 counts by its first 48 bits; the right QR code is judged first and SHALL always enter, with no address lookup, while a PIN from that group is refused before it is looked at; the key is the address `tailscale whois` confirms for this very request (under Cloudflare, `CF-Connecting-IP` only as a counter), never the peer address and never another client header; with no confirmed address the PIN uses one shared key and the QR code has no limit by address; 50 wrong PINs from all addresses SHALL pause only the PIN, first for 60 s, and each next pause while no PIN entered with success and none was changed SHALL double, up to 60 min, and 191 wrong PINs in 60 s SHALL slow every PIN (one search of the 10-digit space in a year needs about 317 tries a second; at 191 a minute it takes about 99 years, 0.003% a day), so nobody outside can lock the QR code of the owner
29. The system SHALL never write a code, a PIN or a cookie in a log, a state answer or the address sent to the server

### S3: an address of my own on the internet, by Cloudflare (P2)

It ends when a phone without Tailscale opens the domain of the owner.

**Acceptance Criteria**

30. WHEN the owner chooses a named tunnel, with token and domain saved, and accepts the notice THEN the system SHALL run `cloudflared` for the entry on the configured port and show the domain with HTTPS
31. IF the start of a public address does not carry the acceptance THEN the system SHALL answer 400 and start nothing, whoever calls the route; the notice SHALL say that the address is public and that Cloudflare can read the traffic
32. The token SHALL be kept in the secret vault, given to the child by its environment, never by its arguments, and never be returned or logged; saving with an empty field SHALL keep it
33. IF `cloudflared` is not found THEN the system SHALL offer to download it, showing version, source and size, and download only after the owner says yes
   - Linux x64 and arm64, Windows x64 → version 2026.12.2 of the official release, sha-256 written in the code, made executable before it is used; macOS and others → the instruction to install it
34. IF the hash does not match or the download is cancelled THEN the system SHALL keep nothing and start nothing
35. IF no connection is registered within 30 s, or the process ends, THEN the system SHALL end it and show the useful line of its output, without the token
36. IF the port of a named tunnel is taken THEN the system SHALL say so and not use another, since the domain points to that one

### S4: a temporary address on the internet, with no account (P2)

It ends when a phone uses an address given by Cloudflare. It starts only after steps 2, 3 and 5 of the spec `connections`: Cloudflare says this kind of tunnel does not support SSE, and until then the conversation, the notices and the terminal arrive only by SSE.

**Acceptance Criteria**

37. WHEN the owner chooses the temporary address and accepts the notice THEN the system SHALL start it without an account and show the address ending in `trycloudflare.com` that Cloudflare gave
38. WHILE the page is opened by a temporary address it SHALL use WebSocket for everything that arrives by itself, whatever the setting says; IF this Node cannot take a WebSocket THEN the system SHALL not start this way and say why
39. WHEN a temporary address closes THEN the system SHALL put out the devices that entered by it, since the name may be given to somebody else, and SHALL not open it again after a restart

### S5: good to use every day from the phone (P3)

It ends when commit works from the phone and the line of the session info turns the connection on and off.

**Acceptance Criteria**

40. WHEN a `full` device commits, or creates or changes a branch or worktree, THEN the git plugin SHALL accept it as on the computer; a `limited` device SHALL be refused by the closed list; from another computer without a device it SHALL still answer 403
41. WHEN a device asks for text, JSON or script above 1 KiB and accepts compression THEN the entry SHALL send it compressed; an event stream SHALL never be compressed
42. WHERE the plugin is on, the floating box of the session info SHALL have its line, with the state and a switch, by a `@panel` in the slot `workspace.info.environment` of that box, with no name of this plugin written there; at a `limited` device, or with the plugin off, there is no line; a `full` device sees and uses it
43. WHEN the switch of that line is used for a public address THEN the system SHALL ask the same notice of criterion 31

## Parity with the reference

| There | Here | Reason |
| --- | --- | --- |
| Public address, temporary or with a domain | kept: S3, S4 | request |
| Tailscale only as one more address of the local network | changed: a way of its own, with HTTPS | request |
| Local network by plain HTTP, open on every interface, on by default, PIN optional | left out | two ways were asked; plain HTTP lets the network read the credential, and Tailscale serves the same case. Decision for the owner |
| A proxy rewrites the request so the server believes it is local | changed: doors 1 and 2 | here "local" gives approvals and a wider mode |
| QR code, one use, 120 s, in the fragment, only the hash kept | kept | - |
| A phone asks, the owner admits; 5 waiting, 2 for each address, 5 min | changed: 2 for each address group, large total, strangers add slower than places last, 5 min, no eviction by age | a crowd cannot fill the list and lock the owner out |
| PIN of 4 digits, one for the network and one public, remade at each temporary address; own PIN from 4 characters | changed: one PIN, 10 random digits on every way, off until asked, no own PIN | 4 digits on a public address fall in hours even with the limit; QR and admission are the easy ways |
| Limit of wrong tries, by address and for all | kept | - |
| Signed cookie of 30 days; "reset" cancels all | changed: one row for each device, put out one by one or all | the owner must see and revoke a device |
| PIN session dies when the server restarts | changed: devices stay, 30 days | one kind of session; revoking is explicit |
| Notice accepted at each public start, checked by the server | kept | - |
| Opens again after a restart | kept, not for the temporary address | nobody would know the new one |
| `cloudflared`: found, or downloaded from the latest release and third-party mirrors, checked by size | changed: asked first, one version, official source, sha-256, no mirror | a mirror can change the program, and it carries all the traffic |
| HTTP/2 instead of QUIC; 30 s to start; useful line of the error; no update by itself | kept | networks block QUIC |
| Token of the tunnel in a file | changed: secret vault | rule of the repository |
| Compression, streams untouched | kept: S5 | - |
| Ping of the WebSocket by the proxy | already here: the server pings every 15 s; for SSE, criterion 23 | - |
| Fixes for pages without HTTPS (missing browser functions, lost cookie on redirect) | left out | both ways are HTTPS |
| Exchange of the start token of the engine | left out | there is none here |
| Local address picker, Windows address seen from WSL | left out | only for the local network |
| Phone layout: drawer, wide sheets, status line, 16 px fields | mostly here already; the rest apart | see "Phone screen" |
| Button that copies a file of the computer to the phone | left out | the Files tab opens the file |
| Hides "add workspace" on the phone | changed: the folder window of the computer is refused, the list stays | - |
| Check of what is missing, with the instruction by system | kept: criteria 16 and 33 | - |
| Reset to defaults | changed: "Put everybody out" and the settings page | each secret has its own button |

## How each way works

| | Tailscale (`serve`) | Cloudflare, own domain | Cloudflare, temporary |
| --- | --- | --- | --- |
| Who reaches the sign-in page | devices of the user's network that its rules allow | anyone | anyone |
| Who can read the traffic | nobody between; TLS ends in this computer | Cloudflare | Cloudflare |
| SSE | the proxy is part of the program; to confirm in the test on a phone | `cloudflared` sends each event at once; the 125 s limit without an answer is why criterion 23 exists | not supported, by the documentation |
| WebSocket | to confirm in the test on a phone | yes; closed when idle, and the server pings every 15 s | yes |
| Limits | - | the program may be restarted at the edge: the page connects again | 200 requests at once; no promise of uptime |
| Address of the visitor | the address `tailscale whois` proves for this very request, never a client header | `CF-Connecting-IP` when it is one valid address, only as the counter of the limits; else the shared key | the same as the own domain |

The peer address of the connection is always the program of the way on this computer, so it is not a key of any limit. Under Tailscale the address is confirmed for each request by its own `tailscale whois` (never remembered, two lookups at once), never `x-forwarded-for` or another client header; under Cloudflare `CF-Connecting-IP` is a valid address used only as the counter, never shown or logged, and anything else uses the shared key. `Tailscale-User-Login` is shown beside a request to enter; it does not admit anybody, because a tagged machine has none and a shared machine has the one of another person.

**Public exposure by Tailscale (`funnel`)** is not offered: Cloudflare already is the public way, and funnel is in beta.

| System | Tailscale | `cloudflared` |
| --- | --- | --- |
| Linux | changing `serve` needs root or the operator set once by the user | download |
| macOS | the command may be only inside the application (`/Applications/Tailscale.app/Contents/MacOS/Tailscale`): both places are looked at | installed by the user: the release publishes two different hashes for its files |
| Windows | `tailscale.exe`; ports need no administrator | download |
| WSL | Tailscale recommends it on Windows, not inside. The Linux command is used when it exists, else `tailscale.exe`, which reaches the entry only if this WSL forwards `localhost`; the harness opens its own address once and says so when nothing answers | as Linux |

## Phone screen

Read in the code only; nothing was looked at in a browser.

| At 390 px | State |
| --- | --- |
| Menu | works: drawer of the library below 1200 px |
| Right panel | works: drawer at 768 px and below |
| Conversation, composer, questions | written for it: rows wrap, question limited to 60% of the height, checked at 390 px in earlier deliveries |
| Actions that show on hover | the list of conversations already shows them on touch; 14 class maps use hover and need a look |
| Bottom terminal | hidden at 768 px and below, by decision of the shell; the one of the right panel stays |
| Notch and home bar | nothing in the code treats the safe area |
| Fields with text below 16 px | an iPhone zooms the page when one is touched |
| Opened from the home screen, as an application | nothing |

No mobile layout is brought. Proposed apart, as a ticket after S1 is used on a real phone: safe area, 16 px fields on touch, the 14 hover maps. About 6 files, small. A layout of its own is not needed.

## Order and collisions

Can run beside the queue: S1 to S3, with care in the files below. Must wait: S4 (steps 2, 3 and 5 of `connections`), criteria 42 and 43 (the box of the session info).

| Other work | Meets in | Rule |
| --- | --- | --- |
| `connections` | `src/backend/server/bootstrap.ts`, `live/LiveDoor.ts`, `updates/WebSocketUpdates.ts`, `plugins/core/src/ui/connection` | the guards take the question of door 2 in one commit, between two steps of that spec; when `LiveDoor` goes away its rules move with the question |
| session info (`workdocs/ai/specs/features/session-info/plan.md`, door 2) | the slot `workspace.info.environment` | approved, in work: this criterion starts after it. Needed from it: the component of the plugin in one row, and nothing while the plugin is off |
| pull request in the git plugin | `GitController` | criterion 40 after it |
| tidy of the right panel and of `src/ui` | none | - |

## Out of scope

| Excluded | Why |
| --- | --- |
| Local network without Tailscale | see Parity |
| Tailscale funnel, Cloudflare Access, `--allowed-mail` | one more barrier in front of ours; can be added without changing a door |
| Installing or signing in to Tailscale | the harness does not touch the network of the user |
| Several users, each with their own data | the harness has one owner; a device is his |
| Notifications on the phone with the page closed | another feature |
| Public webhooks through the entry | the entry has no route without a device |
| Development page (`npm start` on 4210) through the entry | it is several times bigger, reloads at each change and would be a second server behind the door |
| Mobile layout, installable application | see Phone screen |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Local network by plain HTTP | not offered | see Parity; adding it later is one more way, but not with the cookie of door 3 | n |
| File editing from a device | allowed, with no confirmation | without it the phone is only a reader; the reference allows it | n |
| Secrets, plugins and new workspaces from a device | refused | each would outlive the device or open more of the computer | n |
| Confirmation PIN to open a public address | not required, asked when it is on | as for every approval today: with no PIN, a program of this computer can also call these routes | n |
| Mode `full` from a device | refused | one tap on a lost phone would end every confirmation; nothing else is taken away | n |
| Terminal on a device | off, with a switch | a terminal asks no confirmation | n |
| PIN | 10 random digits on every way, off until asked (an earlier 8-digit PIN counts as off) | the request names QR and PIN; the QR and the admission do not need it | n |
| The built page | made by `npm run build:client`, by hand | building it at each `npm start` costs more than a minute for whoever does not use this | n |
| Devices last 30 days, not renewed | as the reference | a lost phone ends by itself | n |
| Order of the ways | Tailscale, own domain, temporary | the first needs no public address and works with SSE | n |
| WSL with Tailscale on Windows | tried, and told when it does not answer | could not be tested here; Linux, macOS and Windows do not depend on it | n |
| Node | S1 to S3 with the versions of today; S4 needs the version that takes WebSockets (24.9) | the server already turns the WebSocket off below it | n |
| Frames of preview | pass by their ticket of 256 bits (criterion 3) | an isolated frame does not send the cookie | n |
| `serve` of Tailscale and SSE | sends each event at once | the documentation does not say; it is the first thing the S1 test on a phone checks, and if it fails the page uses WebSocket, as in S4 | n |

**Open questions:** three, none blocks the start of S1:

- `open` - (before S2) May `@bwip-js/browser` be installed? Recommended: yes. Without it S2 shows the link to copy, and the PIN
- `open` - (before S1 ends) Does a device get the mode `full` and the terminal as on the computer? Recommended: no, and the terminal by the switch
- `open` - (before S3) Is the local network by plain HTTP missed? Recommended: no

## Differences from the source

None - no source draws a screen

## License of the reference

Nothing of it is copied, and no text or code of it is quoted here. This plan says what it does; whoever implements works from this plan and does not open that code.

| Part of the reference | Origin | Use |
| --- | --- | --- |
| Proxy, tunnel, service, settings, contract of the messages, start of the plugin, settings page and its texts, address helper | GPL-2.0 project, said in each file | behaviour described here, written again |
| Phone layout: all its files, sheets and texts | MIT project, but it came through the GPL one, which changed it | counts as GPL; not needed |
| Devices: one-use code, signed cookie, requests to enter | written by the owner's team: no such file in the original project, first commit is theirs, later than the notice that covers the folder | could be copied with the owner's word; not needed, since door 3 is another design |
| Tests of the parts above | the ones of the GPL parts follow them; the ones of the devices are of the team | not copied |

The original says GPL-2.0 in its license file and its package, and nowhere "or later". GPL-2.0 alone cannot be joined with the AGPL-3.0 of this repository, so this does not change.

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` (with `references/decorators.md`, `persistence.md`, `updates.md`, `porting.md`) | new plugin with server, models, sources of updates; bringing a feature from another application |
| `harness-settings` | the page is a layout: state, devices, requests and the form of the settings model |
| `harness-ui-components` | where the components live, menus, confirmations, transport |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-renderer`, `decaf-angular-styling`, `decaf-angular-providers` | layout model, components, tokens, services |
| `decaf-angular-testing`, `decaf-code-smells` | specs beside the components, review of the classes |
| `security-check` | the entry, the sign-in and the child processes, before each commit |
| `typescript`, `vitest` | the core contract and the tests |
| `frontend-design`, `accessibility-audit` | the settings page and the sign-in page, which has no component of the library |
| `spec-lean` | this spec, its checks and its verifier |

## Sources

- request of the owner, 2026-12-26 - binding - parity, two ways, Tailscale new, a plugin of its own
- `workdocs/ai/artifacts/TICKET-26-12-2026-07-remote-control-by-a-tunnel-or-by-tailscale.md` - binding - license, trust, the line in the floating box
- `AGENTS.md`, decision 15, and `workdocs/ai/project/instructions.md` - binding - approvals, live connection, settings model, plugin rules
- `workdocs/ai/specs/features/session-info/plan.md` - binding - the slot of the line
- `workdocs/ai/specs/features/connections/plan.md` - binding - what still arrives by SSE and in which order it changes
- <https://tailscale.com/docs/features/tailscale-serve>, <https://tailscale.com/docs/reference/tailscale-cli/serve>, <https://tailscale.com/docs/reference/tailscale-cli>, <https://tailscale.com/docs/how-to/set-up-https-certificates>, <https://tailscale.com/docs/features/tailscale-funnel>, <https://tailscale.com/docs/install/windows/wsl2> - binding - read 2026-12-26: foreground, `off`, operator, identity headers, public list of certificates, beta of funnel, WSL
- <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/>, <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/>, <https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-524/>, <https://developers.cloudflare.com/network/websockets/> - binding - read 2026-12-26: no SSE and 200 requests in temporary tunnels, token by environment, 125 s, idle WebSockets
- <https://github.com/cloudflare/cloudflared/releases/tag/2026.12.2> - binding - version, sizes and hashes; the program is Apache-2.0
