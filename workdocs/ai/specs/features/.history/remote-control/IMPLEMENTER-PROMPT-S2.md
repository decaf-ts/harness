# Implementer, remote control S2: enter by QR code or PIN

You run alone and nobody answers a question. In a doubt take the more careful way, go on, and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## Gate

S1 is approved **with the access choice**: the newest review of remote control S1 in `workdocs/ai/reports/` (`REVIEW-remote-control-1*.md`) covers `RemoteSettings.access` and ends in `APPROVED`, and `git status --short` shows no change left in `plugins/remote`, `src/backend/server/remote`, `src/shared/remote`, `src/backend/core/context`, `harness-plugin-sdk/src/shared/remote-visitor.ts` (changes of the slice that runs beside you, in the files it owns, do not count).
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

Skills, in this order: `harness-plugin` with `references/decorators.md` and `references/updates.md`, then `harness-ui-components` with `references/transport.md` and `references/menus-and-dialogs.md`, `harness-settings`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`; then global `typescript`, `vitest`, `spec-lean` (`references/build.md`) and `security-check` before each commit. The repository ones are in `workdocs/ai/skills/<name>/SKILL.md` and win over the global ones.

License: the code of the reference application is GPL-2.0 and cannot be joined with this repository. Do not open it, copy it, quote it or name it. The plan says what must be done.

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes before the code: see it fail for the reason you expect, and copy that line into the report.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice and the `Build` line of `checks.md`. The live scenario is the real server and the real entry; the phone and the browser are the owner's.
4. Write the report.

## What it does

It ends when a phone enters by pointing its camera at the screen, or by typing a PIN. Criteria 25 to 29, checks C31 to C35 and the S2 rows of C43. "Ask to enter" of S1 stays as it is. Way in use: Tailscale only.

## Shape of the data

| What | Where | Life |
| --- | --- | --- |
| code of entry | memory of `RemoteCodesService`: `{ hash, expiresAt }`, at most one | 120 s, one use; ended by a new one, Cancel, stop, plugin off, server stop |
| PIN of entry | vault (`ctx.secrets`, name `remote.entry-pin`): scrypt with its own salt. A secret there means "on"; **no new field in `RemoteSettings`** | until turned off or changed; stays after a stop |
| wrong tries | memory of `RemoteCodesService` | 60 s windows |
| device that entered | the `RemoteDevice` row of S1, `enteredBy: "qr"` or `"pin"` | 30 days, as S1 |

`RemoteState` gains `pin: boolean` and `qrExpiresAt: number | null`. Never the code, its hash, the link or the PIN.

## Slice 1 - the codes, in the server

New `plugins/remote/src/backend/services/RemoteCodesService.ts` (`harness-remote-codes`), the one owner of code, PIN and tries. Tests first, in `tests/unit/plugins/remote/devices.test.ts` with fake timers: C31, C34.

1. `RemoteDevicesService`: take the creation of a device out of `decide()` into one method (label, way, host, `enteredBy`; it gives the cookie value) and make `decide()` use it. There must be one place that creates a device. The tests of S1 stay green with no edit.
2. Code: `randomBytes(32).toString("base64url")` (43 characters), kept as SHA-256 only. Compare with `timingSafeEqual`. **Take the code out of memory in the same turn of the event loop that found it right, before any `await`**: two phones at once make one device. If creating the device then fails, the code is spent and the owner makes another.
3. PIN: 8 digits, `String(randomInt(0, 100_000_000)).padStart(8, "0")`. Use the asynchronous `scrypt`. The answer that turns it on is the only one that carries it. Turning on again makes a new one; devices already in stay.
4. Limits, all decided before what was sent is looked at:
   - 5 wrong codes or PINs of one address in 60 s: 429 to that address for 60 s, also for a right one, which is not spent.
   - 50 wrong PINs of everybody in 60 s: only the PIN pauses, for 60 s. A right QR code still enters. While no PIN entered with success and none was changed, each next pause of this kind doubles, up to 60 minutes. (Added to criterion 28: a device has the whole computer now, so the PIN deserves more than a fixed pause. Flag it.)
   - **Count the try when it arrives and give it back when it was right.** Counting after the scrypt lets many tries at once pass.
   - Bounded memory: at most 1,000 addresses, the oldest leave; no `setTimeout` for each one.
5. What "address" means. The peer of every connection is the program of the way, on this computer, so the peer address says nothing. The key is the address that `tailscale whois` confirmed for this very request, by the private method that S1 uses for "Ask to enter" (never remembered, two lookups at once). No confirmed address: one shared key for the PIN, and no limit by address for the QR code, whose 256 bits cannot be guessed: a stranger must never lock the QR code of the owner. A header or cookie the client can write is never the key. At most 5 tries wait for a lookup; one more gets 429 with no lookup.

Commit: `DECAF-895 feat(remote): keep one entry code, a PIN and the wrong tries`

## Slice 2 - the routes and the sign-in page

Tests first, in `tests/integration/server/remote.test.ts` (its helpers `boot`, `entryCall`, `mainJson`, `startDeviceBoot`): C32, C33 and each status below in C43.

| Route | In | Out | Status |
| --- | --- | --- | --- |
| `POST /sign-in/qr` | `{ code }` | the cookie | 200, 401, 429 |
| `POST /sign-in/pin` | `{ pin }` | the cookie | 200, 401 (wrong, or PIN off: same answer), 429 |
| `POST /remote/qr` * | - | `{ link, expiresAt }` | 200, 401, 409 when remote control is not on |
| `DELETE /remote/qr` | - | state | 200 |
| `PUT /remote/pin` * | `{ on: boolean }` | `{ pin }` when on, `{}` when off | 200, 400 when `on` is not a boolean, 401 |

- `*` asks `ApprovalAccessService`, as `RemoteController` already does. A stranger gets 401 at the entry on the last three; `limited` gets 403 and `full` the answer of the computer: test the three.
- The sign-in routes go in `RemoteService.answerSignIn`, with its `readBody` limit and its cookie function. The entry already judges `Host` and `Origin`: change nothing in `src/backend/server/remote` (it belongs to S5A).
- A phone that is already in and posts a code or PIN gets 200, with no new device and nothing spent.
- The link is `<address>/sign-in#code=<code>`. The two answers that carry a secret have `cache-control: no-store`.
- Nothing sends a name here: the label of the device is one of `iPhone`, `iPad`, `Android`, `Mac`, `Windows`, `Linux` or `Device`, chosen from the user agent. Never the text of the header.
- The list of devices draws `remote.panel.owners.<enteredBy>`: add the texts of `qr` and `pin`.
- `restore`, `stop`, `shutdown` and a child that ends call one method that ends the code.
- `sign-in-page.ts` stays one inline script and style. It reads `location.hash`, calls `history.replaceState` **before anything else**, then posts. A used or old code: plain text and the "Ask to enter" form. The PIN field shows only when the PIN is on (`inputmode="numeric"`, 8 digits, `autocomplete="off"`). All text by `textContent`. After entering: `location.replace("/")`.
- C32 looks for the code, the PIN and the cookie in every log line (capture the logger, as "does not write a device name" in `devices.test.ts` does), in `GET /remote/state` and in the addresses the server received.

Commit: `DECAF-895 feat(remote): let a phone enter by a QR code or a PIN`

## Slice 3 - the package that draws the code

`ngx-decaf-barcode` (`DcfBarcodeComponent`, `@decaf-ts/for-angular/barcode`) draws it with `type="qrcode"`. It needs `@bwip-js/browser`, its optional peer, not installed. Read on 2026-12-26: version 4.11.4 is the latest, MIT, no dependency and no install script; ESM entry `dist/bwip-js.mjs`; the component imports it by itself, lazily, and validates the SVG.

**An `npm install` of only this package still reconciles the whole tree** and would replace the link `node_modules/@decaf-ts/for-angular`. So:

1. `readlink node_modules/@decaf-ts/for-angular`: note it.
2. In a folder made by `mktemp -d`: `npm pack @bwip-js/browser@4.11.4`. Its sha512 in base64 must be `WZtwXE7YrBw+do7rKqqr2c7pprLa2qTKCA63to1pkwKEBQZ22eBX+L/X6MhNhXY/qP6nIbeHo73R7emRDJpzZA==` (`openssl dgst -sha512 -binary <file> | base64 -w0`). Different: stop this slice, use the way without the package, say it.
3. Unpack its `package/` as `node_modules/@bwip-js/browser`.
4. By hand: `"@bwip-js/browser": "^4.11.4"` in `dependencies` of the root `package.json`, beside `@xterm/xterm`; the same line in the root entry of `package-lock.json`, and the entry `node_modules/@bwip-js/browser` with `version`, `resolved` (`https://registry.npmjs.org/@bwip-js/browser/-/browser-4.11.4.tgz`), `integrity` (`sha512-` and the value above) and `license`. Optional peer in `plugins/remote/package.json`.
5. `readlink` again: the same. `git diff package-lock.json` shows only those lines.

If the tarball cannot be fetched: build slice 4 with the link to copy in place of the drawing, and say it. Never draw the code in the server.

Commit: `DECAF-895 build(remote): add the package that draws a QR code`

## Slice 4 - the screen

Specs first, beside the components, with a fake transport.

- `components/qr/`: button "Show QR code" (only while remote control is on), the drawing (`label` is a text of ours, dark modules on white in both palettes, at least 200 px), the time left (one interval, ended by `DestroyRef`), "Copy link", "Cancel". It leaves at zero, on Cancel and when `qrExpiresAt` of the state becomes `null`. The link lives only in the signal of this component and is dropped with it: never in storage, never in a log.
- `components/entry-pin/`: on, off, "New PIN"; the PIN shown once in its answer, with "I wrote it down". The text says **entry PIN**, never only "PIN": the harness already has a confirmation PIN, asked by the dialog of the panel.
- Both are drawn by `panel.component` and use its `run(...)`, which already opens the confirmation PIN on 401. Do not make a second dialog. The barcode component is imported only by `components/qr`, which loads with the settings section: compare the initial bundle of `npm run build:client` before and after (budget error at 6 MB); it must not grow by the size of the drawer.
- `RemoteTransport` gains `showQr(pin?)`, `cancelQr()`, `setPin(on, pin?)`.

Proofs: the specs by `npm run test:frontend -- '<path>'`, with their names seen in the output; frontend typecheck; `npm run build:client`.
Commit: `DECAF-895 feat(remote): show the QR code and the entry PIN`

## Traps

- `PUT /remote/pin` with `{}` must be 400, never "off": the route test of S1 calls every route with an empty body.
- `RemoteService.configure()` runs at each activation and resets its fields: the codes must end there too.
- The limit answers 429 before the body is judged, but the body is always read or drained, or the socket stays half used.
- A test that waits 120 s is wrong: fake timers in the unit test, a short life given by the options in the integration one.

## Regression

C13 to C17, C22, C24, C43 and C47 (`devices.test.ts`, `remote.test.ts`), `remote-access.test.ts` and `remote-device-routes.test.ts` whole, `approval-pin-http.test.ts`.

What the owner tries (C35, say it is not done): camera at the code; the same link again; a PIN typed; put the device out.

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
- Forbidden: browser, push, `npm install` or `npm ci` in any form (slice 3 says what to do instead), `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`, stopping the ports 3080, 3480, 4210, 4270 or 6007.
- The repository is public: no private name, token, path outside it, name of a reference application, or recipe of a security fault in a committed file or message. Say what now holds.
- Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-remote-control-S2.md` (ignored by git): base commit and commits; each file and why; for each check the failing line seen first and the passing line; the result of `Build` and of the regression runs; what differs from the plan; what the owner must try; documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- plugins/remote/src/backend/services/RemoteCodesService.ts
- plugins/remote/src/backend/services/RemoteDevicesService.ts
- plugins/remote/src/backend/services/RemoteService.ts
- plugins/remote/src/backend/http/RemoteController.ts
- plugins/remote/src/backend/sign-in-page.ts
- plugins/remote/src/backend/bundle.ts
- plugins/remote/src/backend/index.ts
- plugins/remote/src/shared/contracts.ts
- plugins/remote/src/ui/components/qr/
- plugins/remote/src/ui/components/entry-pin/
- plugins/remote/src/ui/components/panel/panel.component.ts
- plugins/remote/src/ui/components/panel/panel.component.html
- plugins/remote/src/ui/components/panel/panel.component.spec.ts
- plugins/remote/src/ui/transport/remote.transport.ts
- plugins/remote/src/ui/public-api.ts
- plugins/remote/src/ui/i18n/en.json
- plugins/remote/src/ui/i18n/pt.json
- plugins/remote/package.json
- plugins/remote/AGENTS.md
- package.json
- package-lock.json
- PARITY.md
- tests/unit/plugins/remote/devices.test.ts
- tests/integration/server/remote.test.ts
