# Browser backend — fix round 1 review

Head reviewed: `3b7c4d7` (scratch copy; commits `2b7e05d`, `c9db814`, `d9e2851`, `d95b957`, `c323d3c`, `71f926f`, `3b7c4d7`). No code changed; doc fix `db78ee2` below. `d95b957`'s nine `skillSource` lines per language belong to another task and were ignored. The scratch copy set aside only the half-moved files tab (`src/ui/harness/public-api.ts` stale `HarnessWorkspaceFilesTab` export and the files-tab spec) so the frontend test builder compiles.

## Gates (scratch copy of `3b7c4d7`)

- `./node_modules/.bin/tsc -p plugins/browser/tsconfig.json --noEmit` → exit 0; `-p tsconfig.json --noEmit` → exit 0 (the host's `npx tsc` picked global TypeScript 5.8.3 and reported 4 `page-state.ts` TS2488 errors; the repo's TypeScript 6.0.3 passes).
- `npm --prefix plugins/browser run build` → exit 0; `npx eslint plugins/browser` → exit 0.
- Unit: 14 suites, 169 tests pass. UI helpers: 8 files, 42 tests pass. Panel specs (with the files tab set aside): 3 files, 31 tests pass. Integration `browser-plugin*`: 5 suites / 18 tests pass, real-install skipped; `browser-plugin-real-chrome`: 3/3 pass (system Chrome, incl. C43). No real download, no `pkexec`, no install.
- Structure: tree matches `plan.md`; the three import greps print nothing; component has its six files, `DcfHarnessBrowserChromeInstallComponent`, `ngx-decaf-harness-browser-chrome-install`, `dcf-` classes.
- Regression tests: new backend tests fail at `2b7e05d` (16 `lifetime.test.ts` cases, tools C11, views C42 added later); UI helper tests fail at `d9e2851` (16 failed / 24 passed); all pass at the head.
- Secrets: none found in the diff (only dummy `t0ken`/`secret` test fixtures).

## Blocking finding

**A1 is incomplete: a wait the table misses — `ScreencastRegistry.follow` re-binds after the view ended.**
`plugins/browser/src/backend/screencast/registry.ts:283-287` awaits `entry.view.unbind()` and then calls `entry.view.bind(...)` with no owner check between them. If the view ends (panel stream closes / `close` / plugin dispose) while that `unbind()` awaits CDP, `end()` runs its own `unbind()`/`dispose()` before `bind()` starts; `bind()` then takes a fresh `turn` and its guard cannot see the end. Result: a new CDP session on the agent's next page, page listeners, permission script and `Fetch.enable` are installed after the view is gone and never detached; `refresh()` also runs `Browser.setWindowBounds` on the agent's browser. This contradicts the REPORT table row "`ScreencastView.bind` … detached, nothing more is sent".

Proof (scratch unit test over `tests/unit/plugins/browser/backend/fakes.ts`: gate `Page.stopScreencast` on the shared session, open a shared view, `manager.newTab()` to trigger `follow`, `registry.close("v1")` while gated, release, wait 50 ms):
```
$ NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="probe-follow" --runInBand
PAGE1 SESSIONS 2 [ { detached: false, methods: [ 'Page.enable', 'Page.getFrameTree', 'Fetch.enable', 'Runtime.enable',
  'Runtime.addBinding', 'Page.addScriptToEvaluateOnNewDocument', 'Runtime.evaluate…', 'Browser.getWindowForTarget',
  'Browser.getWindowBounds', 'Browser.setWindowBounds', 'Page.getNavigationHistory' ] } ]
✕ opens no protocol session on the agent's next page after the view ended
```
Required: no session on the new page (`[]`), or one detached with no further commands. Fix: check `if (entry.ended || entry.mode !== "shared") return;` after the `unbind()` await before `bind()` (and keep the post-bind check), plus a regression test for that window.

## Confirming runs of the refusing findings

- **A1 (original waits):** `probe/race.mjs` → `view dispose/close during open: browsers launched=0 cleaned=0 views=0`; `install dispose during start: started=false installerRuns=0 aborted=false state=idle`; `install cancel during start: cancel answered=idle installerRuns=0 state=idle`. `probe/leak-real.mjs` → `browser still running=undefined`, `chrome child processes=1` (the `pgrep` shell). Unit `lifetime.test.ts` (16), install C53/C55/C54 pass. The follow gap above remains.
- **A2:** real-Chrome `[C43]` test passes. Own real-Chrome probe (system Chrome, local sites; site A stands for the harness port): `js-window-open`, `script-window-open`, `click-plain-base-blank`, `ctrl-click-real`, `middle-click-real`, `click-target-blank-real`, `click-rel-noopener`, `form-submit-base-blank`, `detached-anchor-form`, `cross-site-frame-detached-link` all ran with `reached=[]`, no extra page, `managerTabs=1` (main-frame cases emit `url-blocked`). Allowed popup and allowed `target=_blank` link load in the page through the policy (`currentUrl` moves to `/allowed`, no extra window). `cross-site-frame-window` only navigated the frame itself (`B/framewin`, frame not covered — documented); no popup request before policy.
- **A3:** install tests pass: `[C55] keeps a complete earlier build when a new install is cancelled or fails`, `[C54] removes an earlier build that does not pass its check`, `[C55] starts again from an empty folder…`.
- **B1:** unit `[C42]` tests pass. Live server + real Chrome: 6 reopens with unique view ids all got `state` in 100–276 ms, no `error`/`close`; 4 attached views then a 5th → `post=409`, `error too-many`, `close 1013`, snapshot keeps the 4 attached; after one stream closes, the retry opens (`post=200`, `stateUrl="about:blank"`) and evicts only the detached view; snapshot `limit-1..3` stay attached. Panel spec `says when the limit of views is reached, and stops saying it once a page shows` passes.
- **B2:** live server with a dummy `HARNESS__AUTH__TOKEN`: view stream and install stream → `401` without header, `200` with `Bearer`; `chrome/status` → `401`/`200`; response bodies and the full captured server log contain no token (`token-hits=0`); feed specs assert the token is only in the header, 401 maps to 4401 and stops retries; panel spec `stops with its own notice when the server refuses the token` passes; install-flow spec `connects again… gives up when the server refuses it` passes.
- **B3:** component spec `leaves the libraries command to the user and waits for a new check` asserts `document.activeElement === browser-check-again` and passes.

## Flagged decisions

- **16 own stream reader:** sound (`readSseStream` at `3b7c4d7` takes no headers, exposes only an error, and is not exported; the reader is 75 lines and reports HTTP status).
- **17 any 404 means backend missing:** sound (stream route returns 404 only for a >128-char view id; plugin disabled/gateway 404 is a missing backend; gone sessions arrive as close events). Edge: an invalid long view id shows "backend unavailable" instead of gone — note only.
- **18 window opened by a cross-site frame is closed, not followed:** sound as a security choice; note that a `target=_blank` popup from a cross-site iframe is dropped without navigating (AC 42 says popups are followed), but following it before the policy is the A2 hole; no bypass observed.
- **19 Ctrl+click handled by the page script:** sound; real pointer Ctrl/middle clicks and the detached-element fallback all produced no request before policy and no popup window (allowed address then loads in the page through the policy; forbidden emits `url-blocked`).

## Documentation fixed

`DOC FIXED: plugins/browser/README.md:28 - stream close codes now include 4401 refused token and 4504 backend missing.`
`DOC FIXED: plugins/browser/src/ui/browser-panel.component.ts:116-118 - class doc now mentions the unauthorized blocked notice.`
Committed as `db78ee2` (two paths only); `npx eslint plugins/browser` exit 0, local plugin `tsc` exit 0.

## Notes

- `npm run lint` at repo root was not rerun (known pre-existing failure at the base).
- `npx tsc` on this host resolves global TypeScript 5.8.3; the repo's local 6.0.3 is the passing compiler.
- Tokens for this review: not available.

CHANGES REQUESTED
STATUS: DONE
