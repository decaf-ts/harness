# Browser backend — fix round 2 review

Head reviewed: `e5b863dd` (scratch copy), incremental diff of `7f432cf`, `0a1a0f9`, `baf5703`, `1b7ff7f`, `cb25697`, `db0b908`, `85deb9e`, `903eddb`, `7e686b9`, `09b192d`, `392ac01`, `0c6cbe7`, `555bf6d`, `627d69c`, `5eb474d`, docs `fcc95f77`/`1f6f10d4`. No code or doc change by the reviewer. Sensitive-data scan of the diff: clean.

## Gates (scratch copy, own port/home, mock LLM)

- `./node_modules/.bin/tsc -p plugins/browser/tsconfig.json --noEmit` exit 0; `-p tsconfig.json --noEmit` exit 0; `./node_modules/.bin/eslint plugins/browser` exit 0; plugin `tsc` build exit 0.
- Unit `tests/unit/plugins/browser`: 15 suites, 181 tests pass.
- Integration `browser-plugin*`: 5 suites pass, 1 skipped (`browser-plugin-real-install`), 18 tests pass / 1 skipped; `browser-plugin-real-chrome` ran 3/3 ([C16], [C30], [C43]) on system Chrome. No real download, `pkexec` or install.
- Live server from scratch `lib/esm` + scratch plugin dist: `GET /browser/view/<129 x>/stream` → `410 {"statusCode":410,"error":"BrowserNotFoundError","message":"The browser view does not exist"}`; short view stream → `200`; `POST open` → `200 {"ok":true}`; events `state, tabs, frame`; snapshot `[{viewId:"r2", mode:"owned", attached:true}]`. Only my server was started and stopped; scratch copy deleted with `rimraf`.

## Round-1 finding rerun

Own probe (existing fakes, gate `Page.stopScreencast` on the shared session, open shared view, `manager.newTab()`, `registry.close("v1")` while gated, release, 50 ms):
```
PAGE1 SESSIONS 1 []
✓ opens no protocol session on the agent's next page after the view ended during unbind
```
Fixed (`registry.ts:284-287`). No protocol session, listener, permission script or window fit runs on the next page after the view ended.

## Completed waits table

Every `await` line in the seven files of the report's table (`screencast/registry.ts`, `screencast/view.ts`, `browser/manager.ts`, `browser/playwright-driver.ts`, `services/BrowserInstallService.ts`, `services/BrowserRuntimeService.ts`, `tools/browser-tool.ts`) matches one row, with the new guards in place:

- `follow` checks `ended`/`mode` after `unbind` before `bind`; `tabCommand` checks before the repair `newTab`; `onAgentGone` checks `ended`, mode and `sessionId` after `sessionExists`.
- `manager`: `cleanupPromise` checked after `ensureBrowser`, `newPage`, `fitWindow`, `goto` and after `createCDPSession` in `registerPage` (new session detached, page closed, throws closing). Normal tabs, starts and cleanup tests pass.
- `PlaywrightSession`: `ended` set before the first detach wait; `send`, `attachFrame`, `child` and per-frame awaits in `openFrameSessions` assert/check it and detach sessions opened after the end. `CDPClient.cleanup` detach order unaffected; real-Chrome suite passes.
- `BrowserRuntimeService`: `waitIdle` takes the lifetime signal (timer/subscription cleaned); `restart` checks `lifetime.aborted` after `waitIdle`, `teardown`, each `newTab` and `switchTab` before emitting `restarted`.
- `BrowserInstallService.decide`: `signal.aborted` checked after the search before emitting `downloading`/`ready` or returning.

Residual waits outside the table were checked and are not harmful: `ChromeResolverService.search` may resolve a last passing probe after dispose, but callers check `entry.ended`/`cleanupPromise` before using it and `resolve` does not cache it; `installLibraries`' post-root `verify` starts no resource and only reports the installed build; in-flight tool operations after an abort hit the manager guards and cannot create a browser. Minor non-blocking note: in `manager.newTab` the pre-existing-registration path can reach `return tab` without a final `cleanupPromise` check when not headless and without `url` (row 222 relies on the check inside `registerPage`); the tab is already closed by `cleanup()` and callers abort via their signal, so no harm was provable.

## Wanted work not skipped

Own probes: restart while a tool call is busy still waits and then restarts (`browsers` `[true, false]`, `restarted` emitted, tab reopened); a shared view still open keeps following the agent's next tab (`second` page gets its session and `Page.startScreencast`). Unit/integration passes cover: C41 shared follow and last-tab blank repair while attached, C42 view limit/reopen, C44 lifetimes, C45 restart same tabs/active tab, C50-C58 install states/cancel/keep-complete-build, C69 panel flow.

## Flagged decisions of round 2

- **410 for a too-long view id:** sound; 404 stays the gateway's "backend missing" signal, and 410 already maps to `4404` → panel `gone`. Live check above confirms the response; unit test confirms `attach` is not called.
- **Skip the blank-tab repair when the view ended during the last-tab close:** sound; the ended view owns no tab, and an agent browser with zero tabs is repaired by the next `browser_start`/`browser_new_tab` (no stale viewer).
- **Export `PlaywrightSession` as the test seam:** sound; not re-exported from the plugin index, no runtime surface added, unit test needs no `playwright-core` mock.

## Documentation

No stale doc comment found in the round-2 diff: `PlaywrightSession`, `waitIdle`, `BrowserController.stream`, `writeError` and the README route row were updated with their behaviour. No doc fix made.

Tokens for this review: not available.

APPROVED
STATUS: DONE
