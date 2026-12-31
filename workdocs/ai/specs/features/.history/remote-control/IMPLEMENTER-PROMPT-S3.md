# Implementer, remote control S3: an address of my own on the internet, by Cloudflare

You run alone and nobody answers a question. In a doubt take the more careful way, go on, and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## Gate

S2 and S5A are approved: `workdocs/ai/reports/REVIEW-remote-control-S2.md` and `REVIEW-remote-control-S5A.md` end in `APPROVED`, and `git status --short` shows no change left in `plugins/remote`, `src/backend/server/remote` and `tests/integration/server/remote*.ts`.
The orchestrator may open the gate in the message that sends you; then start, and copy its words into the report. Otherwise change nothing and answer `STATUS: BLOCKED - <what is missing>`.

## The decision that wins over the plan

Decision of the owner, 2026-12-26: **a device he admitted has the access of the computer.** `RemoteSettings.access` is `full` (default) or `limited`. Where `plan.md`, `checks.md` or an older report say that a device is refused something, that is true only for `limited`. In practice:

- You add **no** check of "is this a device" to a route, service or screen. `RemoteAccessService` (`src/backend/core/context/remote-access.ts`) owns the choice; the closed list `src/shared/remote/device-routes.ts` refuses with 403 whatever a `limited` device may not call, new routes included, with no line of yours. You add nothing to that list.
- A `full` device gets on your new routes the answer the computer gets, with the same PIN and credential questions.
- The protection is the **entry**: who gets in, how, how many tries, for how long, and how fast he is put out. Never loosen it, not even for a test.

## Read first

Repository root, branch `refactoring`, in place: no worktree, no other branch.
1. Root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests", "One settings model per plugin").
2. In this folder: `plan.md` (Shape, Surface, Landing, and the criteria named below), `checks.md` (the checks named below), `REPORT.md`.
3. The code as it is now: `plugins/remote`, `src/backend/server/remote`, `src/shared/remote`, `harness-plugin-sdk/src/shared/remote-visitor.ts`. This prompt names symbols, not lines: S1 kept moving after it was written. When the code differs, trust the code and say it.

Skills, in this order: `harness-plugin` with `references/decorators.md` and `references/updates.md`, then `harness-settings`, `harness-ui-components` with `references/menus-and-dialogs.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; then global `typescript`, `vitest`, `spec-lean` (`references/build.md`) and `security-check` before each commit. The repository ones are in `workdocs/ai/skills/<name>/SKILL.md` and win over the global ones.

License: the code of the reference application is GPL-2.0 and cannot be joined with this repository. Do not open it, copy it, quote it or name it. The plan says what must be done.

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes before the code: see it fail for the reason you expect, and copy that line into the report.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice and the `Build` line of `checks.md`. The live scenario is the real server and the real entry; the phone and the browser are the owner's.
4. Write the report.

## What it does

It ends when a phone without Tailscale opens the domain of the owner. Criteria 30 to 36, checks C36 to C38 and the S3 rows of C43. The temporary address (`tunnel: "quick"`) is S4: here its start still answers 400 in plain words.

From now on the sign-in page is on the internet and an admitted device has the whole computer: read every line below about who gets in twice.

## Facts, read on 2026-12-26 in the official documentation and the source of release 2026.12.2

- `cloudflared tunnel [flags] run`: flags go between `tunnel` and `run`. The token comes by the variable `TUNNEL_TOKEN`; `--token` would put it in the arguments. `--protocol` takes `auto`, `http2`, `quic`. `--grace-period` is 30 s by default: how long it waits for open requests when asked to stop. Metrics listen on 127.0.0.1, port 20241 to 20245, unless `--metrics` says otherwise.
- It says `Registered tunnel connection` for each connection to the edge. A line that names another failure is not a sign of success.
- It reads a configuration file of the user when there is one (`config.yml` or `config.yaml`, in `~/.cloudflared`, `/etc/cloudflared` and others) unless `--config` names one.
- For a tunnel made in the dashboard, the domain and the local address are set **there**: Networking > Tunnels > the tunnel > Routes > Add route > Published application, "Service URL".
- `CF-Connecting-IP` is the address that connected to Cloudflare. The documentation says it is no credential, and that it may serve rate limits when the origin is reached only through the tunnel. The entry listens only on 127.0.0.1.
- By default Cloudflare caches by the extension in the address (`.js`, `.css`, `.png`, `.pdf`, `.zip`, ...), and does not cache an answer whose `Cache-Control` has `private`, `no-store`, `no-cache` or `max-age=0`.
- Files of release 2026.12.2, `https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/<name>`:

| System | Name | Bytes | sha-256 |
| --- | --- | --- | --- |
| Linux x64 | `cloudflared-linux-amd64` | 40733367 | `758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2` |
| Linux arm64 | `cloudflared-linux-arm64` | 38129246 | `4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947` |
| Windows x64 | `cloudflared-windows-amd64.exe` | 56006800 | `6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264` |

macOS is not downloaded: the notes of the release and its files give different hashes. The instruction there is `brew install cloudflared`; elsewhere, <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/>.

Pages: <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/>, <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/>, <https://developers.cloudflare.com/cache/concepts/default-cache-behavior/>, <https://developers.cloudflare.com/fundamentals/reference/http-headers/>. Read them again before slice 2; when they differ, they win, and say it.

## Slice 1 - one way of running a child, with no change of behaviour

Pin first: `ways.test.ts`, C22, C22b, C23 and C24 green at your base.

`TailscaleWay` has everything a second way needs: spawn with a ready line, time limit, cancel, end (`SIGTERM`, then `SIGKILL`), last useful line without secrets, a child left behind. Take that into `plugins/remote/src/backend/ways/child.ts` and the common types (what `inspect` and `start` give, the child handle) into `ways/way.ts`, with neutral names. `TailscaleWay` uses them; its public behaviour and its tests do not change.
`RemoteService` still knows one way by its class: make it choose by the settings in one method, and let nothing else ask which way it is. The texts "Tailscale ended", "Tailscale did not start" come from the way.

**The running way is kept when it starts** (`way`, `tunnel`, host), and `state`, `decide`, the address of a visitor and the end of a child read it. Today they read the saved settings, which may change while it is on. When it is off the state shows the saved one.

Commit: `DECAF-895 refactor(remote): give every way the same child`

## Slice 2 - the named tunnel

New `ways/CloudflareWay.ts`. New `tests/unit/plugins/remote/fake-cloudflared.ts`, beside `fake-tailscale.ts`: it logs its arguments and the **names** of its `TUNNEL_*` variables, and prints what the test asks. Tests first: C36, C38.

- Program: found on `PATH`, else the downloaded one (slice 3).
- `inspect` says what is missing, with no child: program, token, domain, each with its own code and text. The domain is one DNS name, in lower case: no scheme, port or path (400 when it is saved wrong).
- Arguments: `tunnel --config <file> --no-autoupdate --protocol http2 --metrics 127.0.0.1:0 --grace-period 2s run`. `<file>` is one we write, `0600`, with only `no-autoupdate: true`, in `ctx.installer.path("cloudflared", "config.yml")`: a file of the user must never decide what is exposed.
- Environment: `childEnvironment({ ...every inherited name that starts with TUNNEL_ as undefined, TUNNEL_TOKEN: <token>, HARNESS_REMOTE_CHILD_OWNER: <owner> })`. An explicit value passes the filter of names; `undefined` removes one.
- Order as in S1: the entry opens first, on the configured port, then the child. A taken port: say so, 409, no child, **no other port** (the domain points to that one). Ready: the first `Registered tunnel connection`. 30 s without it, or an early end: end the child, close the entry, show its last line that says an error, with the token and any long text taken out.
- `hosts()` is the domain. The address is `https://<domain>`.
- A child left behind is ended only with **our owner variable and a dead parent**. The user may run a `cloudflared` of his own: arguments alone never decide.
- `RemoteService.start` for this way needs `accepted === true`, whoever calls it, else 400 and nothing starts.
- Acceptance is for one way, tunnel and domain. So: saving a different `way`, `tunnel` or `hostname` writes `open = false` in the same save (what runs goes on until it is stopped); `open` in the body of `PUT /remote/settings` is no longer taken (it is written by start and stop; the tests that send it lose that field, say it). Then `restore()` may open a named tunnel again after a restart by an internal call, never by loosening the route. Test: open by Tailscale, save Cloudflare, restart: closed, 0 children.

Commit: `DECAF-895 feat(remote): open an own domain through Cloudflare`

## Slice 3 - the token and the download

| Route | In | Out | Status |
| --- | --- | --- | --- |
| `PUT /remote/tunnel-token` * | `{ token }` | `{ saved }` | 200, 400 (not a text, or characters a token does not have), 401 |
| `POST /remote/cloudflared` * | `{ accepted: true }` | state | 202, 400 without the acceptance, 401, 409 (already there, or this system is not offered) |
| `DELETE /remote/cloudflared` | - | state | 200 |

- Token: vault, name `remote.tunnel-token`. Empty text keeps the one saved. The state says only `tokenSaved`.
- Download: a plan of `ctx.installer` (`ExternalInstaller`, `src/backend/core/externals/types.ts`; the capability `services` gives it), registered through `ctx.effect` for this system only, id and folder with the version, `sha256`, `bytes` and `maxBytes` of the table. The installer writes a file **without** the execution bit: set `0o755` in `verify(folder)`, which runs after the hash and before the folder becomes real. Hash, https, cancel and cleanup are already its work: write no downloader.
- The state gains `download: { version, source, bytes, state, progress } | null`, present when this way is chosen and no program was found. The installer sends no event: while a job runs, ask its state every 500 ms and tell the screens (`REMOTE_CHANGE_CHANNEL`); one timer, ended with the job and the plugin.
- `{}` is refused because the route test of S1 (C60) calls **every** route with an empty body: without the acceptance it would start a real download. Tests give the installer a `fetch` of their own (`configure({ fetch })` in the unit test; `vi.spyOn(globalThis, "fetch")` in the integration one, only for that address).

Tests first: C37 (nothing asked from the network before the yes; executable; wrong hash and cancel leave no file; macOS gives the instruction), C36 (the token in no argument, state, log or error), C43 rows.
Commit: `DECAF-895 feat(remote): keep the tunnel token and offer cloudflared`

## Slice 4 - the entry on the internet

In `src/backend/server/remote/RemoteEntry.ts` and `RemoteService`. Tests first, in `entry.test.ts` and `remote.test.ts`.

1. **No copy of an answer outside.** Every answer of the entry whose `Cache-Control` has none of `private`, `no-store`, `no-cache` leaves with `private`: absent becomes `private, no-cache`; `public` becomes `private`. One place, where the headers are sent. Test: a file with an image extension by `/api`, the page, a preview, a `304`.
2. **Who is it.** Names and addresses of Tailscale (`tailscale-user-*`, `whois`) are read only while the running way is Tailscale. Under Cloudflare the owner reads "address not known" and no identity, whatever the request says.
3. **Limits.** Under Cloudflare the key of the tries of S2, and of the 2 waiting requests, is `cf-connecting-ip` when it is one valid address (`node:net` `isIP`; an IPv6 counts by its first 64 bits), else the shared key. It is only a key of limits: it never admits, is never shown and never logged. The limits for everybody of S2 stay above it.
4. **Admitting a stranger by mistake.** Under Cloudflare anyone may ask to enter, with any name. So `POST /remote/requests/:id` with `admit: true` also needs `code`, the one shown on the phone, typed by the owner: missing or wrong is 400 and the request goes on waiting; 5 wrong ones deny it. The screen asks for it in place of showing it. Under Tailscale nothing changes. (Not in the plan. Flag it.)
5. A body of a sign-in route that does not arrive whole in 10 s ends the connection.

Commit: `DECAF-895 feat(remote): keep the entry strong on a public address`

## Slice 5 - the screen

Specs first.

- The controls follow the way: domain, token and tunnel only for Cloudflare. The three steps in the dashboard, with the service URL ready to copy: `http://127.0.0.1:<port>` (never `localhost`, which may mean another address family).
- **The notice.** `RemoteClient.start(accepted = true)` accepts in silence today. Remove the default: the client sends `accepted: true` only after the person said yes, for Cloudflare. The question is the library one (`presentModalConfirm`), behind a token `REMOTE_CONFIRM`, as `VOICE_CONFIRM` in `plugins/voice/src/ui/services/confirm.ts`. It says: the address is public, anyone can open the sign-in page, Cloudflare can read the traffic, and a device you admit controls this computer (or what `limited` allows).
- Put "ask when it is public, then start, then the PIN on 401" in one helper, `ui/helpers/start.ts`: S5B uses the same one.
- Download box: version, source, size, "Download", progress, "Cancel", failure by its code. macOS: the instruction.
- The token field is a password field, empty after saving, with "saved".

Commit: `DECAF-895 feat(remote): set up the own domain in the settings`

## Traps

- `state()` is read by screens every time something changes: do not look for the program on the disk more than once for each start, save or end of a download.
- `cloudflared` connects again by itself: a lost connection is not an end. Only the end of the process is.
- On Windows `SIGTERM` ends at once; on macOS there is no `/proc`: a child left behind is not found there, as in S1.
- The secret store may be absent in a small context: then the token cannot be saved, and it says so (never a file, never the settings row).
- `RemoteSettings.tunnel` is `"quick"` by default: whoever chooses Cloudflare must see that the named one has to be chosen until S4.

## Regression

All of `tests/unit/plugins/remote`, `tests/unit/server/remote`, `remote.test.ts`, `remote-access.test.ts`, `remote-device-routes.test.ts`, `approval-pin-http.test.ts`, the installer tests (`grep -rl ExternalInstallerService tests`), and the specs of the panel.

What the owner tries, not done by you: a tunnel of his, a phone without Tailscale, the token saved, stop.

## Beside whom you may run

| Slice | Starts after | May run at the same time as | Owns |
| --- | --- | --- | --- |
| S2 QR code and PIN | S1 with the access choice approved | S5A | `plugins/remote/**`, `package.json`, `package-lock.json`, `tests/unit/plugins/remote/**`, `tests/integration/server/remote.test.ts` |
| S5A size of the answers, commit proof | S1 with the access choice approved | S2 | `src/backend/server/remote/**`, `tests/unit/server/remote/**`, `tests/integration/server/remote-access.test.ts` |
| S3 own domain | S2 and S5A approved | nobody of this plan | all of the above |
| S5B line of the session info | S3 approved | nobody of this plan (never S4) | `plugins/remote/src/ui/**` |
| S4 temporary address | S3 approved, step 5 of `connections` approved | nobody of this plan (never S5B, never step 6 of `connections`) | all of the above, and the connection files its page names |

A row owns files, not test runs or builds: those are one at a time for everybody. `PARITY.md` and `plugins/remote/AGENTS.md` belong to S2 while S2 and S5A run together.

## Rules

- The owner refuses excess: no option, class, file or setting that this page does not name. He also refuses a caller that goes around the owner of a decision.
- Failures are `BaseError` subclasses (`RemoteError` and its children); never a raw `Error`, never `console.*`. Services are `@service`, take trailing contextual arguments, use `logCtx`, and are exported from `plugins/remote/src/backend/index.ts` (imported only as a type, a service is never registered). Every registration goes through `ctx.effect(...)`. State only through the decaf persistence; secrets only in the vault.
- Texts in `en` and `pt`. Component rules: `harness-ui-components`; library components first, tokens with their `dark:` pair, no `style`, names without `harness` or `remote` in the folder.
- Update the documentation comments of what you touch and give each new public symbol its own. Update `plugins/remote/AGENTS.md`, the README of each component and `PARITY.md` when what they say changes.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file that has a change of somebody else is not edited: write the exact lines it needs in the report, for the orchestrator.
- One build and one test run of this repository at a time, by anybody: look for another first (`ps`), and wait.
- Before a `Run` that boots the server build what you changed: `npm --prefix harness-plugin-sdk run build`, `npm run build`, `npm --prefix plugins/remote run build`. Without `build/client/browser/index.html` the integration files skip: run `npm run build:client` first and never report a skipped test as passed.
- After each commit that touches the plugin: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/remote-policy.test.ts`. Never loosen a structure rule nor add to its table of pending work.
- Tests use the fake programs of `tests/unit/plugins/remote/`: no real `tailscale`, no real `cloudflared`, no network, no download. Free ports only.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each one run `graphify update .` in the foreground.
- Forbidden: browser, push, `npm install` or `npm ci` in any form, `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`, stopping the ports 3080, 3480, 4210, 4270 or 6007.
- The repository is public: no private name, token, path outside it, name of a reference application, or recipe of a security fault in a committed file or message. Say what now holds.
- Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-remote-control-S3.md` (ignored by git): base commit and commits; each file and why; for each check the failing line seen first and the passing line; the result of `Build` and of the regression runs; what differs from the plan; what the owner must try; documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- plugins/remote/src/backend/ways/child.ts
- plugins/remote/src/backend/ways/way.ts
- plugins/remote/src/backend/ways/TailscaleWay.ts
- plugins/remote/src/backend/ways/CloudflareWay.ts
- plugins/remote/src/backend/services/RemoteService.ts
- plugins/remote/src/backend/services/RemoteSettingsService.ts
- plugins/remote/src/backend/services/RemoteCodesService.ts
- plugins/remote/src/backend/services/RemoteDevicesService.ts
- plugins/remote/src/backend/http/RemoteController.ts
- plugins/remote/src/backend/bundle.ts
- plugins/remote/src/backend/index.ts
- plugins/remote/src/shared/contracts.ts
- plugins/remote/src/ui/components/panel/
- plugins/remote/src/ui/components/cloudflare/
- plugins/remote/src/ui/helpers/start.ts
- plugins/remote/src/ui/services/confirm.ts
- plugins/remote/src/ui/transport/remote.transport.ts
- plugins/remote/src/ui/public-api.ts
- plugins/remote/src/ui/i18n/en.json
- plugins/remote/src/ui/i18n/pt.json
- plugins/remote/AGENTS.md
- src/backend/server/remote/RemoteEntry.ts
- PARITY.md
- tests/unit/plugins/remote/ways.test.ts
- tests/unit/plugins/remote/fake-cloudflared.ts
- tests/unit/server/remote/entry.test.ts
- tests/integration/server/remote.test.ts
