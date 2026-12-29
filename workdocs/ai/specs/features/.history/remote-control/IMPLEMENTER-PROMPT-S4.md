# Implementer, remote control S4: a temporary address on the internet, with no account

You run alone and nobody answers a question. In a doubt take the more careful way, go on, and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## Gate

All of these hold:
- `workdocs/ai/reports/REVIEW-remote-control-S3.md` ends in `APPROVED`; S5B is not running.
- `workdocs/ai/specs/features/connections/REVIEW.md` has `APPROVED` for steps 4 and 5 (the commits alone are not enough), and step 6 of that spec is not running. When step 6 is already done, `LiveDoor` has another name: follow the code.
- Nothing of the page opens an event stream outside the updates entry: `grep -rnE "readSseStream|new EventSource" src/ui plugins/*/src/ui src/frontend/src --include=*.ts` finds nothing but specs and stories. Something found is what this address cannot carry: `STATUS: BLOCKED`, with its name.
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

Skills, in this order: `harness-plugin` with `references/decorators.md` and `references/updates.md`, then `harness-settings`, `harness-ui-components`, `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`; then global `typescript`, `vitest`, `spec-lean` (`references/build.md`) and `security-check` before each commit. The repository ones are in `workdocs/ai/skills/<name>/SKILL.md` and win over the global ones.

License: the code of the reference application is GPL-2.0 and cannot be joined with this repository. Do not open it, copy it, quote it or name it. The plan says what must be done.

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes before the code: see it fail for the reason you expect, and copy that line into the report.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice and the `Build` line of `checks.md`. The live scenario is the real server and the real entry; the phone and the browser are the owner's.
4. Write the report.

## What it does

It ends when a phone uses an address that Cloudflare gave, with no account. Criteria 37 to 39, checks C39 and C40. The way is the one of S3, `way: "cloudflare"` with `tunnel: "quick"`.

## Facts, read on 2026-12-26 in the official documentation and the source of release 2026.12.2

- `cloudflared tunnel --url http://127.0.0.1:<port>`, with no account or domain. "Quick Tunnels do not support Server-Sent Events (SSE)." At most 200 requests at once, then 429; no promise of uptime; for tests; the name changes each time. <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/> (it now shows `cf tunnels quick-start` first; the command above is its written alternative and is the program S3 already has).
- It asks `https://api.trycloudflare.com` for a name and prints the address, `https://<words>.trycloudflare.com`, in a box of its output, before it is connected.

Read the page again before you start; when it differs, it wins, and say it.

## Slice 1 - the server

Tests first: C39 in `tests/unit/plugins/remote/ways.test.ts` (the fake of S3 learns to print the box), C40 in `tests/integration/server/remote.test.ts`.

1. `CloudflareWay` with `quick`: the arguments of S3 without `run`, with `--url http://127.0.0.1:<port>`, the same `--config` of ours (a file of the user may have its own list of services), the same environment **without** `TUNNEL_TOKEN`. No token or domain is asked.
2. The address: read from the raw line, before anything masks long texts. Accept only `https://`, one name of `[a-z0-9-]` before `.trycloudflare.com`, never `api.`. On only when there is an address **and** `Registered tunnel connection`; 30 s for both. The port may be any free one: nothing outside points to it. Keep the configured one, and when it is taken use `0`.
3. The name is not known when the entry opens. `hosts()` answers an empty list until it is, and the entry refuses everything meanwhile. Test that.
4. This Node must take a WebSocket: ask `websocketSupport()` of `@decaf-ts/harness-plugin-sdk/backend` in `inspect`. When it does not, nothing starts, and the state says why, with the range `WEBSOCKET_NODE_RANGE`. Write our own text: the one it returns speaks of the terminal and the live image.
5. **When the address ends, its devices are out**, since the name may be given to somebody else, whose page would receive their cookies. One method, `revokeByHost(host)`, in `RemoteDevicesService`, with the order of S1 (connections first, then the row), called when it stops, when the child ends, when the plugin is turned off and when the server stops.
   A killed server calls nothing: when the plugin starts, before any entry opens, put out every device whose host ends in `.trycloudflare.com`. Devices of Tailscale and of the own domain stay.
   The host tells them apart: `RemoteDevice.way` is `cloudflare` for both tunnels.
6. It never opens again after a restart: a start of `quick` writes `open = false`, and `restore()` does not know it.
7. The acceptance of S3 holds, each time.

Commit: `DECAF-895 feat(remote): open a temporary address through Cloudflare`

## Slice 2 - the page uses WebSocket there

The decision has one owner in the page: `DcfHarnessConnectionService` (`plugins/core/src/ui/connection/connection.service.ts`), by `connectionType(declared, stored)` of `src/shared/updates.ts`. No screen and no plugin learns about this address.

1. `connectionType(declared, stored, forced?)`: a valid `forced` wins over **both**. Its unit test (`tests/unit/plugins/core/connection.test.ts`) first.
2. The entry already writes globals in `index.html` (`injectRemoteApi`). Its options gain `connection?: ConnectionType`, and with it the page also gets `globalThis.HARNESS_CONNECTION_TYPE`; the name is a constant of `src/shared/updates.ts`. Only a value of `CONNECTION_TYPES` is ever written: no text of a request.
3. The service reads that global once, when it is made. Without it nothing changes.
4. `RemoteService` gives `websocket` only for `quick`.

Proof beyond the unit tests: in the integration test ask the page by the entry with `Host: <name>.trycloudflare.com` and look for the global; by Tailscale it is not there. Then open `/api/updates` as a WebSocket by the entry with a device, follow an item and receive a change. A plugin that declares SSE also gets a WebSocket: spec of the service.

Commit: `DECAF-895 feat(remote): use WebSocket on a temporary address`

## Slice 3 - the screen

The tunnel choice says "Temporary address (no account)" and "My domain". For the temporary one: no domain, no token; the notice of S3 and one more sentence: the address changes each time, its devices are put out when it closes, and Cloudflare means it for tests. While it is on: the address, "Copy", and the QR code of S2. The restore switch is not drawn for it.
Spec first. Commit: `DECAF-895 feat(remote): offer the temporary address in the settings`

## Traps

- `restore` runs without being waited for, in the bundle: the sweep of old devices must end before an entry can open, also when the owner presses Start at once.
- `RemoteService.configure()` resets the state at each activation: the host of the running address must be read before that, or its devices stay.
- `revokeByHost` and a request being admitted at the same moment: a device created after the end must not remain. Look again at the running host after the row is written.
- The connection general setting stays as the owner saved it: nothing writes it.

## Regression

`tests/unit/plugins/remote`, `tests/unit/plugins/core/connection.test.ts`, `tests/unit/server/remote`, `remote.test.ts`, `remote-access.test.ts`, `updates.test.ts`, the test of the updates door, and the specs of the connection and of the panel.

What the owner tries, not done by you: a phone on mobile data, a message written word by word, the terminal, stop, the same address again (nobody answers).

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

Commit everything first. Then write `workdocs/ai/reports/REPORT-remote-control-S4.md` (ignored by git): base commit and commits; each file and why; for each check the failing line seen first and the passing line; the result of `Build` and of the regression runs; what differs from the plan; what the owner must try; documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- plugins/remote/src/backend/ways/CloudflareWay.ts
- plugins/remote/src/backend/services/RemoteService.ts
- plugins/remote/src/backend/services/RemoteDevicesService.ts
- plugins/remote/src/backend/bundle.ts
- plugins/remote/src/shared/contracts.ts
- plugins/remote/src/ui/components/cloudflare/
- plugins/remote/src/ui/components/panel/
- plugins/remote/src/ui/i18n/en.json
- plugins/remote/src/ui/i18n/pt.json
- plugins/remote/AGENTS.md
- src/shared/updates.ts
- src/backend/server/remote/RemoteEntry.ts
- src/backend/server/remote/client.ts
- plugins/core/src/ui/connection/connection.service.ts
- plugins/core/AGENTS.md
- PARITY.md
- tests/unit/plugins/remote/fake-cloudflared.ts
- tests/unit/plugins/remote/ways.test.ts
- tests/unit/plugins/core/connection.test.ts
- tests/integration/server/remote.test.ts
