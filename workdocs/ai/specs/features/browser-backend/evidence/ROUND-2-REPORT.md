# Browser backend — fix round 2 report

Workdir `/home/demerson/development/pdm/harness`, branch `spec/terminal-plugin-owned-ui`.
No branch switch, no push, no dependency install, no real browser download, no `pkexec` or install.
Other tasks' files in the shared checkout were left untouched and unstaged.

## Commits

1. `7f432cf` `DECAF-895 test(browser): reproduce a view binding after it ended` — failing follow regression test.
2. `0a1a0f9` `DECAF-895 fix(browser): stop following an ended view before binding its next tab` — follow check after `unbind()` before `bind()`.
3. `baf5703` `DECAF-895 test(browser): cover the remaining view registry waits` — failing tab-close and `onAgentGone` tests.
4. `1b7ff7f` `DECAF-895 fix(browser): check the view after its tab command and session check waits` — registry fixes.
5. `cb25697` `DECAF-895 test(browser): cover manager cleanup during a tab start` — failing wait tests for newPage/session/fit/goto.
6. `db0b908` `DECAF-895 fix(browser): stop starting a tab after the browser is closing` — manager `cleanupPromise` guards.
7. `85deb9e` `DECAF-895 test(browser): reproduce a frame session opened after its session detached` — failing driver test plus the `PlaywrightSession` export test seam.
8. `903eddb` `DECAF-895 fix(browser): stop opening frame sessions after the session detached` — `ended` flag and per-wait checks.
9. `7e686b9` `DECAF-895 test(browser): cover restart waits after the session ended` — failing `waitIdle` and reopen-loop tests.
10. `09b192d` `DECAF-895 fix(browser): stop a restart once its session has ended` — lifetime signal in `waitIdle` and checks in `restart`.
11. `392ac01` `DECAF-895 test(browser): cancel an install whose search answers late` — failing `decide` race test.
12. `0c6cbe7` `DECAF-895 fix(browser): stop an install cancelled while its search was answering` — post-search abort check.
13. `555bf6d` `DECAF-895 test(browser): expect gone for a view id that cannot exist` — failing 410 test.
14. `627d69c` `DECAF-895 fix(browser): report an invalid view id as a gone view` — controller answers 410 for too-long view id.
15. `5eb474d` `DECAF-895 style(browser): keep the idle wait timer const` — lint tidy of the `waitIdle` fix (same behavior).
16. docs commit — `REPORT.md` Fix round 2, this report, `REVIEW-ROUND-1.md` as evidence, README route note.

## New waits found

The complete table (one row per `await` line, file:line) is in
`workdocs/ai/specs/features/browser-backend/REPORT.md` under `### Fix round 2` → `#### Every wait`.
The round-1 finding and the additional gaps found and fixed:

1. `plugins/browser/src/backend/screencast/registry.ts:284` — `follow` awaited `view.unbind()` then bound
   the next tab with no owner check. Fixed with `if (entry.ended || entry.mode !== "shared") return;`
   before `bind`; the post-bind check is kept.
2. `plugins/browser/src/backend/screencast/registry.ts:320` — `tabCommand` awaited `agent.closeTab`
   and then opened a replacement blank tab even after the view ended. Fixed with an owner check before
   the repair `newTab`.
3. `plugins/browser/src/backend/screencast/registry.ts:352` — `onAgentGone` awaited `sessionExists`
   then ended the entry based on the old session even if the view ended or moved to another session.
   Fixed by checking `entry.ended`, `entry.mode` and `entry.sessionId` after the wait.
4. `plugins/browser/src/backend/browser/manager.ts:189,215,217,222,227,236` — `newTab`/`registerPage`
   kept creating tabs, CDP sessions, window fits and navigations after `cleanup()`. Fixed by checking
   `cleanupPromise` after each wait, detaching/closing what was created, and throwing "Browser is closing".
5. `plugins/browser/src/backend/browser/playwright-driver.ts:65-67,85,93,105-123` —
   `PlaywrightSession.detach()` could race `attachFrame`/`openFrameSessions`, leaving frame CDP
   sessions open after the parent detached. Fixed with an `ended` flag set before the first detach
   wait, checked after each wait, detaching new sessions opened after the end.
6. `plugins/browser/src/backend/services/BrowserRuntimeService.ts:224,236,242` — `restart` waited
   out `waitIdle` without observing the session lifetime and continued reopening tabs/emitting
   `restarted` after the session ended. Fixed by passing the lifetime signal to `waitIdle` and
   checking `lifetime.aborted` after it and after each reopen/switch wait.
7. `plugins/browser/src/backend/services/BrowserInstallService.ts:256` — `decide` could emit
   `downloading` and return needed after a cancel/dispose answered in the same turn as the search.
   Fixed with `if (signal.aborted) return false;` after the search wait.

Small fix: `BrowserController.stream` now answers `410` for view ids longer than `MAX_VIEW_ID`
(`128`); `browser-feed.ts` already maps `410` to `4404`, giving the panel's `gone` notice instead of
`unavailable`.

## Regression proofs (before → after)

Each new test failed at its test commit before the fix and passed at the fix commit.

1. Follow (`tests/unit/plugins/browser/backend/lifetime.test.ts`, `7f432cf` → `0a1a0f9`):
```
Expected length: 1
Received length: 2
> 167 |     expect(next.sessions).toHaveLength(1);
```
After fix: `Tests: 17 passed, 17 total`.

2. Registry tab-close / `onAgentGone` (`baf5703` → `1b7ff7f`):
```
Expected length: 1
Received length: 2
> 192 |     expect(agent.browsers[0]!.pages).toHaveLength(1);
...
Expected number of calls: 0
Received number of calls: 1
    1: {"code": 1012, "reason": "browser-restarted", "t": "close"}
> 223 |     expect(next.close).not.toHaveBeenCalled();
```
After fix: `Tests: 19 passed, 19 total`; with all later additions `23 passed, 23 total`.

3. Manager waits (`cb25697` → `db0b908`):
```
● ... (newPage wait)
TypeError: received is not iterable
> 303 |       expect(await opening).toContain("closing");
```
All four phases failed at `cb25697`; after `db0b908`: all four pass.

4. PlaywrightSession detach (`85deb9e` → `903eddb`):
```
expect(received).rejects.toThrow()
Received promise resolved instead of rejected
Resolved to value: {"sessionId": "frame-frame-target"}
> 64 |     await expect(attaching).rejects.toThrow(/detached/i);
```
After fix: `Tests: 1 passed, 1 total`.

5. Runtime restart waits (`7e686b9` → `09b192d`):
```
● ... stops waiting for an idle session when the session ends
    restart still waiting
...
● ... opens no tab after the session ended while the tabs reopened
    -   "closed",
    +   "restarted",
    +   "closed",
```
After fix: `Tests: 12 passed, 12 total`.

6. Install search cancel (`392ac01` → `0c6cbe7`):
```
-     "state": "idle",
+     "progress": 0,
+     "state": "downloading",
-   "started": false,
+   "started": true,
```
After fix: target test `1 passed, 37 skipped, 38 total`.

7. Long view id 410 (`555bf6d` → `627d69c`):
```
Expected: 410
Received: 404
> 330 |     expect(answer[0]).toBe(410);
```
After fix: target test `1 passed, 39 skipped, 40 total`.

## Gate output

```
$ ./node_modules/.bin/tsc -p plugins/browser/tsconfig.json --noEmit
plugin-exit:0
$ ./node_modules/.bin/tsc -p tsconfig.json --noEmit
root-exit:0
$ ./node_modules/.bin/eslint plugins/browser
exit:0
$ npm --prefix plugins/browser run build
build-exit:0
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/plugins/browser" --runInBand
Test Suites: 15 passed, 15 total
Tests:       181 passed, 181 total
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/integration/server/browser-plugin" --runInBand
Test Suites: 1 skipped, 5 passed, 5 of 6 total
Tests:       1 skipped, 18 passed, 19 total
```

The skipped integration suite is `browser-plugin-real-install` (requires `BROWSER_REAL_INSTALL=1`);
no real download, `pkexec` or install was run.

## Notes

- `REVIEW-ROUND-1.md` committed as evidence in the docs commit.
- `PlaywrightSession` is exported from `playwright-driver.ts` solely as the unit-test seam; it is not
  re-exported from the plugin index.
- Tokens for this implementer run: not available.

STATUS: DONE
