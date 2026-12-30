# Review C - asking a provider without handing the key

Reviewed commits of track C: `0dcbd02a` (code), `76ecb839` (report), `7ff86a02` (report), each by `git show`; not the branch diff as a whole. Reviewer doc commit: `fdf28b2d` (comment only, see DOC FIXED). Working tree of other tracks untouched; nothing of theirs restored, reset or committed. Branch head during the review was `d22f521a` (later tracks, out of scope).

## Checks proved again (page items 5-6)

Command behind every run line: `cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/query-account.test.ts --verbose` -> `Tests: 12 passed, 12 total`.

- **C11** - real output `✓ C11 sends the key in the asked form (62 ms)`. Would fail if false: it asserts the recorded requests are exactly `GET PATH` with `authorization: Bearer <key>` and then the bare key; any other form, header or URL breaks the `provider.seen` equality.
- **C12** - real output `✓ C12 refuses another origin before the key is read (18 ms)`. Would fail if false: seven bad paths must each answer `{status: "blocked"}` while `secrets.reads` stays 0 and the fake server records nothing; one accepted path gives `ok` and a recorded request.
- **C13** - real output `✓ C13 does not follow a redirect (10 ms)`. Would fail if false: a `302` to `/elsewhere` is recorded by the fake server if followed, breaking both `unavailable` and `seen` length 1.
- **C14** - real output `✓ C14 bounds the time and the size (125 ms)`. Would fail if false: a 1 MiB + 1 JSON string must be `unreadable` while exactly 1 MiB is `ok` (no bound would make both parse); `/silent` and `/stalled` answer only when their captured 15 000 ms timer is fired by hand, so a missing or mis-sized deadline leaves the test hanging.
- **C15** - real output `✓ C15 never shows the key or the headers (17 ms)`. Would fail if false: a `500` that echoes the key and the `Authorization` header, a 200 that echoes them, an escaped key, and a transport error carrying the key must give exactly `unavailable`/`unreadable`/`unreadable`/`unavailable`, and every console line at `silly` level must contain neither the key nor `Bearer`.
- **C16** - real output `✓ C16 refuses a provider that changed meanwhile (31 ms)`. Would fail if false: the key read is held (`secrets.hold`), a save that rotates the key (same reference) or moves the address lands in the middle, and the answer must be `{status: "unavailable", stale: false}` with zero recorded requests on both servers; the report says the mutation check was removed once and the test failed, which matches the code: `keyOfRow` compares reference and host but a rotated value under the same reference passes it, so only the replaced answers object closes it.
- **C17** - real output `✓ C17 joins two calls for one account (14 ms)`. Would fail if false: two concurrent calls must record one request and return the same answer.
- **C18** - real output `✓ C18 reuses an answer for five minutes (23 ms)`. Would fail if false: with a frozen clock, 4 min 59 s must reuse (1 request), `refresh` must ask again (2), expiry must ask again (3), a rename must keep (3), a new key must drop (4, sent with the new key).
- **C19** - real output `✓ C19 keeps the last good answer (11 ms)`. Would fail if false: after a good answer, `500`s at +5 min and +10 min must each return the old body with `stale: true` and the first `fetchedAt`, and still have made one request per call (3).
- **C20** - real output `✓ C20 waits the time the provider asked (20 ms)`. Would fail if false: a `429` with `retry-after: 120` must hold `PATH` and `/another`, with and without `refresh`, until 119 999 ms (1 request total), let one through at 120 000, and the date form of the header must behave the same.
- **C26** - real output `✓ C26 maps every answer to a status (39 ms)`. Would fail if false: 200/401/403/404/500/429 map one-to-one to ok/unauthorized/unauthorized/unavailable/unavailable/rate-limited, a non-JSON 200 is `unreadable`, and a `169.254.169.254` address is `blocked` with `secrets.reads` still 0.
- Extra test in the file - real output `✓ lists the providers that are on, and sends nothing without a key or with the plugin off (27 ms)`: `accounts()` lists the enabled ones with `host`, a keyless provider answers `unauthorized` with nothing sent, unknown/off/disposed throw `ProviderNotFoundError`, and after `dispose()` the list is empty.

Whole plugin suite after the change: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit --testTimeout=60000` -> `Test Suites: 14 passed, 14 total`, `Tests: 291 passed, 291 total` (more than the report's 255/11 because later tracks added suites; none failed). `npm run typecheck` clean; `npx eslint src tests` clean at commit content and clean again after the doc fix.

## Cases nobody named (probes)

Run once through a temporary file `tests/unit/tmp-reviewer-probe.test.ts` against the real transport and fake server; the file was deleted right after the run and never committed (method flagged below). All four passed:

- `429` with a garbage `retry-after` (`soon`) holds five minutes, `refresh` included, then goes; `retry-after: 0` holds nothing.
- One `refresh: true` and one plain call started together make one request and get the same answer.
- A `307` with an absolute `https://elsewhere.example/x` location is not followed: one request seen, `unavailable`.
- A query started while a save is in flight waits for it (`writes` gate), sends nothing meanwhile, then goes once.

I also verified the URL parser empirically: `/\t/other.host` composes a cross-origin URL, so the origin comparison refuses it, and `/\tfoo` parses to the same origin - C12's expectations hold without a text-level check.

## Security review of the key (page item 6)

- Another host, redirect: the URL is composed from the stored origin only (`accountUrl`: leading-slash regex, origin equality after composition, no userinfo), the egress policy and `resolveEgressTarget` run before the key is read, and `maxRedirects: 0` makes any redirect throw without a second request. Proof: C12, C13, probe 3, C26's `blocked` with `secrets.reads` 0.
- Log, error text, answer, cache: the only log line carries `{status}`; `requestAccount` converts every error into a status and repeats no message; a 200 body that contains the key (raw or escaped) is `unreadable`; the cache stores only `AccountAnswer` shapes. Proof: C15, C19, C26.
- Private address or name resolving to one: `providerPolicy` refuses blocked names and addresses; a name that resolves entirely to local addresses is pinned to them (local-network providers stay allowed, as the plugin's rules require). Proof: C26.
- Unbounded body or wait: 15 s deadline over the body via `boundedGet`, 1 MiB cap via `boundedText`, and a `429` wait is `retry-after` or the 5-minute default, never unbounded. Proof: C14, probe 1.
- Two calls at the same time: joined per provider and question (`pending` map). Proof: C17, probe 2.
- Provider changed or deleted mid-call: `queryAccount` waits for the serialized write, takes the answers object before reading the row, and re-checks it after the key read and before returning; saves replace the object before their first write and `remove`/`dispose` drop it. Proof: C16, probe 4.

## Judged decisions (page item 7)

All seven `DECISION FLAGGED FOR REVIEW` lines of `REPORT-C.md` stand against the plan:

1. Failure after a good answer keeps `body`/`fetchedAt` with the failure status and `stale: true` - matches AC 18 and door 2 at once; accepted.
2. Refusals as statuses (`blocked`, `unavailable`) - door 2 lists both; one provider must not break the S3 list; accepted.
3. Unknown/off/plugin-off throws `ProviderNotFoundError` - the Surface needs it for `404` on `GET /usage/accounts/:id`; accepted.
4. No usable key is `unauthorized` with nothing sent - safer than a keyless request; consistent with AC 25's vocabulary; accepted.
5. A `429` with no valid `retry-after` waits five minutes, `refresh` included - the guide's DSH rule ("never lets force pass a waiting time"); accepted.
6. A 200 body repeating the key is `unreadable`, not masked - AC 14 forbids the key in an answer; accepted.
7. Stalled bodies in the connection test and model listing are now a timeout - the change the page weighs most. The old `response.json().catch(() => undefined)` turned an aborted read into an empty listing under status 200, so the new deadline-covers-body behavior is a strict correction, reached by sharing `boundedGet` (the guide forbids a second request with a key). The whole suite passes with it; accepted.

## Findings

Refusing findings: none. No sensitive data in the diff (the only key-shaped strings are the synthetic `fake-key-*` fixtures of the tests; `workdocs/ai/project/secret-allowlist.md` does not exist and nothing needed it).

Notes (not refusing):

- The DNS resolution of `resolveEgressTarget` and the one `egressFetch` makes are separate lookups; a rebinding window between them exists in the base stack and already applies to the key-bearing connection test, so the change does not introduce it.
- A provider can name a huge `retry-after` (a far date) and silence its own account queries for that long; it is the provider's own limit and matches AC 19.
- A cached answer can survive an `enabled` off/on toggle within the five minutes (an off provider refuses queries while off); freshness only, same class as the tested rename.
- `jest` reports `A worker process has failed to exit gracefully` on the full-suite run; all tests passed, and the warning is not tied to a track C file.
- The PR-level script swept 5 commits (track B's report and track E's code interleave with track C in history), so its file list is wider than this delivery; the manual diff review of the three track C commits is the deciding evidence.
- Quality Gate Scoring: PR analyzer complexity 6/10 (Complex), risks empty; per-file scores from `code_quality_checker.py` - `accounts.ts` 100 (A), `account-answers.ts` 93 (A), `shared/index.ts` 100 (A), `support.ts` 100 (A), `ProvidersService.ts` 66 (D, the pre-existing 153-method service), `connection-test.ts` 42 (F, long/complex functions flagged by structural heuristics, among them the new `accountResult` and `requestAccount`), `query-account.test.ts` 52 (F, magic numbers of a test table). Combined generator verdict: APPROVE, 95/100, zero issues at every severity. A low structural score alone is not a finding; no script-reported critical issue exists.

DECISION FLAGGED FOR REVIEW: the probe cases were run through a temporary file inside `plugins/providers/tests/unit/` (created, executed, deleted in the same session, never committed) vs writing them only as prose - jest by file was allowed by the flow rules and the cases needed a runnable proof; nothing remains of it.

DOC FIXED: plugins/providers/src/backend/services/connection-test.ts:548 - the comment of `accountUrl` claimed the URL parser "drops tabs and line breaks"; empirically `/\t/other.host` composes another origin (which is what C12 relies on) while `/\tfoo` loses its tab, so the comment now says a tab or line break inside the path can compose another origin. Committed as `fdf28b2d`, comment only; typecheck and eslint clean.

Tokens: not available.

Completion: files created - `workdocs/ai/specs/features/usage-accounts/REVIEW-C.md` (this file, not committed). Files changed in the repository - `plugins/providers/src/backend/services/connection-test.ts` (one comment line, commit `fdf28b2d`). No source behaviour touched; no other commit, push, stash or reset. Validators: query-account suite 12/12, full plugin unit suite 291/291 at `--testTimeout=60000`, plugin `tsc` clean, `eslint` clean, four reviewer probes passed.

APPROVED

STATUS: DONE
