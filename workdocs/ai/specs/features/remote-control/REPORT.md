# Report: remote control

**Base commit:** b900ee18f395f6e12a2e9f3571bf00ce2189edc1

## Playbook

feature. Route: spec, written with `spec-lean` because the owner named it, and it also touches more than 10 product files, opens the server to other computers and adds public contracts. Source: `workdocs/ai/artifacts/TICKET-26-12-2026-07-remote-control-by-a-tunnel-or-by-tailscale.md`.
State: plan and draft of the checks; waiting for the approval of the owner. The dispatch prompts are written after it.

## Slices

| Slice | Ends when | Useful alone | Waits for | Files, about |
| --- | --- | --- | --- | --- |
| S1 Tailscale, admission, devices | a phone of the network, admitted on the computer, follows a turn | yes | approval | 50, in three commits: built page (5), entry, guards and policy (20, most of them one mark on a controller), plugin (24) |
| S2 QR code and PIN | the camera enters | yes | the owner's word on the package | 10 |
| S3 own domain by Cloudflare | a phone without Tailscale enters | yes | - | 10 |
| S4 temporary address | the same, with no account | yes | steps 2, 3 and 5 of `connections` | 6 |
| S5 every day | commit from the phone; line in the session info | yes | the slot `workspace.info.environment` of the session info | 8 |

## Decision

How a request from outside reaches the server, looked at three ways:

| Shape | Smallest change | Safest | Fits the code | Verdict |
| --- | --- | --- | --- | --- |
| P1. proxy in the plugin that presents the request as local | yes | no: the server cannot tell who asks | no: against decision 15 | refused |
| P2. second listener in the same process, the request marked by its door | one core folder, one question in each of eight guards | yes: nothing a client writes counts, and what is only for this computer stays closed without a change | yes: same application, same guards | **chosen** |
| P3. bind the server to the network with an API token | none in the core | weak: one secret for all, no device to see or put out; the page would carry it | the token exists | refused |

## Decisions

1. DECISION FLAGGED FOR REVIEW: local network by plain HTTP left out vs kept as in the reference - two ways were asked, and there the credential would cross the network readable.
2. DECISION FLAGGED FOR REVIEW: a device may talk, edit files, allow a command and widen up to `auto`, but not reach `full`, secrets, plugins, new workspaces or the PIN vs everything as on the computer (the reference) - each of those outlives the device or opens more of the computer. File editing stays, with no confirmation, and it can lead to code that runs; the other option is to refuse it too.
3. DECISION FLAGGED FOR REVIEW: terminal on a device off, with a switch vs on - the terminal asks no confirmation.
4. DECISION FLAGGED FOR REVIEW: a row for each device vs the signed cookie of the reference - only so a device can be seen and put out alone.
5. DECISION FLAGGED FOR REVIEW: PIN of 8 random digits, off until asked vs 4 digits always on - on a public address 4 digits fall in hours even with the limit.
6. DECISION FLAGGED FOR REVIEW: `@bwip-js/browser` (MIT) to draw the QR vs only a link to copy - nothing installed draws one, and the library component already expects this package. Not installed; needs the owner's word.
7. DECISION FLAGGED FOR REVIEW: the phone gets a built page, made by one command vs the development page of `npm start` - the second is bigger, reloads at each change and is another server behind the door. Building it at each start is the other option.
8. DECISION FLAGGED FOR REVIEW: `cloudflared` 2026.12.2 fixed, official source, sha-256 vs the latest from several mirrors - a mirror could change a program that carries all the traffic. Each new version is a change in the code.
9. DECISION FLAGGED FOR REVIEW: no download on macOS vs trusting one of the two hashes - the notes and the files of that release disagree for macOS.
10. DECISION FLAGGED FOR REVIEW: temporary address after `connections` vs now with parts that do not update - Cloudflare says it does not support SSE.
11. DECISION FLAGGED FOR REVIEW: Tailscale `funnel` not offered vs a third way - Cloudflare already is the public one.
12. DECISION FLAGGED FOR REVIEW: Tailscale identity shown, not used to enter vs entering without admission for the same user - a shared machine has the identity of another person, a tagged one has none.
13. DECISION FLAGGED FOR REVIEW: mobile adjustments in a ticket apart vs inside - the shell already has the drawers; nothing was looked at in a browser.

14. DECISION FLAGGED FOR REVIEW: a mark on each route that is only for the computer, with a test that lists all the routes that write, vs a list of paths in the core - the core would name the plugins, and a new route would be open without anybody seeing.
15. DECISION FLAGGED FOR REVIEW: opening a public address asks the confirmation PIN only when it is on vs requiring it to be on - with no PIN, a program of this computer can call these routes, as it can answer approvals today.
16. DECISION FLAGGED FOR REVIEW: the text of `AGENTS.md`, decision 15, changes in S1 to include the device vs leaving it - the rule would no longer say what the code does.

Proposed for `workdocs/ai/specs/STATE.md` on approval, not written there: doors 1, 2, 4 and 6 of the plan.

## Baseline gates

Not run: the request forbids test suites, builds and writing outside this folder. Whoever starts S1 records first, on a clean tree: the `Build:` line of `checks.md`; `npx vitest run tests/unit/server tests/unit/structure`; `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/approval-pin-http.test.ts tests/integration/server/updates.test.ts`; and `cd src/frontend && npx ng build --configuration production`, which nothing in the repository runs today and may already be red.

## To confirm first in S1

- the production build of the client, above;
- that `tailscale serve` gives each event of a stream at once, on a real phone;
- the exact output of `tailscale serve` when HTTPS is off and when the user has no permission.

## Complexity

9: a new way into a server that runs commands; eight guards of the core, a new plugin with server and screens, two external programs, three systems, and work that crosses `connections`. Mistakes here are a security problem, not a bug.

## Regression test

required: `tests/unit/server/remote/entry.test.ts` and `tests/integration/server/remote.test.ts` (to write), for C4 to C12, with `tests/unit/structure/remote-policy.test.ts` for C44; and the existing `tests/unit/server/approval-access.test.ts`, `tests/integration/server/approval-pin-http.test.ts`, `tests/integration/server/updates.test.ts` and `tests/unit/server/host/access.test.ts` stay green, since the guards and the confirmation of this computer must not change.

## Validators

- `validate_plan.py remote-control`: 0 errors, 1 warning (three open questions, none blocks the start).
- `validate_checks.py remote-control`: one error expected until the approval, the empty `**Approved**:` line. `--execute` was not used.

## Tokens

- planner: not available
