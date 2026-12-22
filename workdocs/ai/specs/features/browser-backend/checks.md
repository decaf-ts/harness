# Browser backend checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/browser/tsconfig.json --noEmit; npm --prefix plugins/browser run build; npx eslint plugins/browser
Run unit: NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/plugins/browser" --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest --testPathPatterns="tests/integration/server/browser-plugin" --runInBand --verbose
Run ui: npx vitest run plugins/browser/src/ui/helpers --cache=false --reporter=verbose
Run panel: NO_COLOR=1 npm run test:frontend -- ../../../plugins/browser/src/ui/browser-panel.component.spec.ts ../../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts
Plan: workdocs/ai/specs/features/browser-backend/plan.md

69 checks in 13 slices · 9 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Plugin activation, settings and Chrome discovery

**C1** - With `PLUGINS__ENABLED__0=@decaf-ts/harness-browser` the loader reports the `browser` bundle enabled with no boot error and `GET /plugins` lists it (AC 1)(startup: loader allowlist)
Proof: run integration | ✓ [C1]

**C2** - With the plugin absent or disabled, `/browser/view/:viewId/stream`, `/browser/view/:viewId/:command`, `/browser/settings`, `/browser/chrome/status` and the `/browser/chrome/install` GET/POST/DELETE routes answer 404 (AC 2)
Proof: run integration | ✓ [C2]

**C3** - `GET /browser/settings` answers 200 `{settings, defaults, display}` with defaults merged and `display` false only on Linux without `DISPLAY`/`WAYLAND_DISPLAY` (AC 3)
Proof: run integration | ✓ [C3]

**C4** - `PUT /browser/settings` persists `headless:false` in the `harness_browser_settings` singleton row and a restarted server returns it (AC 4)(door 4)
Proof: run integration | ✓ [C4]

**C5** - `PUT /browser/settings` rejects `chromePath`, `outputDir`, `approvalMode` and `viewportWidth` bad values with 422 naming the field and persists nothing (AC 5)
Proof: run integration | ✓ [C5]

**C6** - Chrome resolution returns the first candidate of plan `## Chrome discovery` that passes the probe: each source wins when every earlier one is absent, Google Chrome beats Chromium beats Edge, a missing, non-executable or launch-failing candidate falls through and is recorded with its outcome, two `externals` versions and two cache revisions resolve newest first, a second call launches no probe and concurrent calls share one (AC 6)
Proof: run unit | ✓ [C6]

**C7** - `GET /browser/chrome/status` answers 200 `{state, chrome, activeSessions}` with the resolved source or `state:"disabled"` (AC 6)
Proof: run integration | ✓ [C7]

**C8** - With no Chrome the plugin still loads, `GET /browser/settings` is 200, and view `open` emits `error` code `no-chrome` then `close` 4503, both carrying the same `noChrome` payload as `GET /browser/chrome/status` (AC 7)
Proof: run unit | ✓ [C8]

**C9** - With persisted `enabled:false` at activation no browser tool and no `tool:skt-browser` prompt section register, status is `disabled`; a live `enabled:false` makes tool calls return a disabled error (AC 8)(startup: bundle register/unwind)
Proof: run unit | ✓ [C9]

### S2 - Runtime, lifecycle, identity and window fit

**C10** - Headless launch uses `pipe:true`, `--disable-blink-features=AutomationControlled`, `--window-size=<w>,<h+143>`, sandbox disabled only when `noSandbox`, and presents `Chrome/` never `HeadlessChrome/` (AC 9)
Proof: run unit | ✓ [C10]

**C11** - Session archive (`workspace/session-archived`) and plugin disable close the browser, release tab resources within 5 s and kill the process after a close timeout (AC 10)
Proof: run unit | ✓ [C11]

**C12** - A second concurrent browser tool call for one session fails with `A browser call is already running for this Session` and runs no second action (AC 11)
Proof: run unit | ✓ [C12]

**C13** - After external browser close the next tool call fails with `Browser was closed. Call browser_start again` and the manager resets `runtimeId`, tabs and active tab (AC 12)
Proof: run unit | ✓ [C13]

**C14** - `fitWindow` runs at most 4 measured rounds clamped to 1920×1200 and falls back to `Emulation.setDeviceMetricsOverride` when measurement is unavailable (AC 13)
Proof: run unit | ✓ [C14]

**C15** - A shared view receives `agent` busy `true` at tool-call start and `false` at end (AC 14)
Proof: run unit | ✓ [C15]

### S3 - CDP/DOM pipeline and observations

**C16** - `browser_start` returns an observation `{version:1, mode:"full", domId:/dom\d+/, runtimeId, tabId, output}` with `[N]` and `[view:ID]` markers, and the skippable real-Chromium smoke test passes or skips (AC 15)(door 3)
Proof: run unit | ✓ [C16]
Proof: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest --runTestsByPath tests/integration/server/browser-plugin-real-chrome.test.ts --runInBand --verbose`

**C17** - `browser_observe` with `format:"markdown"` returns the pruned accessibility rendering ending in `## Action references`; `html` returns serializer output (AC 16)
Proof: run unit | ✓ [C17]

**C18** - Consecutive observations choose `incremental`/`nochange` with `baseDomId`; explicit `browser_observe` forces `full` (AC 17)
Proof: run unit | ✓ [C18]

**C19** - Main-frame navigation changes `visitId` and recall bundles group later observations under a new visit (AC 18)
Proof: run unit | ✓ [C19]

### S4 - Agent tools, approval, guards and recall

**C20** - Tool registry lists the 16 `browser_*` tools in dsh order plus `browser_recall`, and prompt section `tool:skt-browser` is registered at order 2050 (AC 19)(door 5)
Proof: run unit | ✓ [C20]

**C21** - Approval policy asks for exactly the 12 mutating tools under `mutating`, never asks with `off`, defers all tools with `always`, and allows non-mutating tools plus guide-only script without asking (AC 20)
Proof: run unit | ✓ [C21]

**C22** - `browser_execute_script` with `guide:true` and no `script` returns the guide only; missing both fails with `Provide script or guide: true` (AC 21)
Proof: run unit | ✓ [C22]

**C23** - `browser_wait` rejects non-finite, negative or above-`maxWaitSeconds` seconds naming the range and waits nothing (AC 22)
Proof: run unit | ✓ [C23]

**C24** - Click, input, view-elements, reveal and scroll tools fail with the URL-changed error and dispatch no CDP input after an unobserved URL change (AC 23)
Proof: run unit | ✓ [C24]

**C25** - Access-challenge signatures set `BROWSER_ACCESS_BLOCKED` error, block the origin for the turn, and 3 failures make the next `agent/pre-step` throw the task stop (AC 24)
Proof: run unit | ✓ [C25]

**C26** - `browser_execute_script` output over 100 lines or 8192 bytes writes `browser-script-<uuid>.txt` under `<dataDir>/outputs` and returns the truncated preview and path (AC 25)
Proof: run unit | ✓ [C26]

**C27** - `browser_view_elements` writes one JPEG per found `[view:ID]` under `<dataDir>/outputs` and returns status `success`, `partial` or `error` matching found ids (AC 26)
Proof: run unit | ✓ [C27]

**C28** - `browser_recall` lists bundles grouped by `(runtimeId, tabId, visitId)`, returns bounded `fullOutput` slices with exact `sourceSpans`, and rejects invalid mode, limit above 30 or unknown observation (AC 27)
Proof: run unit | ✓ [C28]

### S5 - View stream and commands

**C29** - `GET /browser/view/:viewId/stream` answers 200 `text/event-stream`, registers the view sink before commands, and emits `event: state`, `event: tabs` and `event: frame` JSON matching `protocol.ts` (AC 28)(door 2)
Proof: run integration | ✓ [C29]

**C30** - `open` clamps the viewport to 200–1920×200–1200 dpr 1–2, navigates the policy-checked URL, and emits `state`, `tabs` and `frame` (AC 29)
Proof: run unit | ✓ [C30]

**C31** - Frames are forwarded within 100 ms, acknowledged to CDP at the pace interval, and bounded at 64 pending frames dropping oldest (AC 30)
Proof: run unit | ✓ [C31]

**C32** - All 23 `BrowserClientCommand` types are accepted at `POST /browser/view/:viewId/:command` with matching body `t` returning 200 `{"ok":true}`; malformed or unknown commands return 422 with no side effect (AC 31)
Proof: run unit | ✓ [C32]

**C33** - Invalid scheme, link-local, harness port and non-allowlisted loopback URLs are refused with 423 `BrowserUrlBlockedError` reason and SSE `error` `url-blocked`; loopback literal and localhost on another port pass (AC 32)
Proof: run unit | ✓ [C33]

**C34** - On `POST /browser/view/:viewId/:command`, unknown viewId returns 404, malformed body 422, and a 5th owned `open` emits `error` `too-many` plus `close` 1013 and returns 409 (AC 33)
Proof: run integration | ✓ [C34]

### S6 - Viewer interactivity

**C35** - Mouse, wheel, key and text commands dispatch the shared CDP mapping (press/release ordering, `char` for printable and Enter, `Input.insertText`) (AC 34)
Proof: run unit | ✓ [C35]

**C36** - Dialog, auth and select page events emit `dialog`/`auth`/`select`; `auth-answer`/`auth-cancel` continue auth and never log credentials; unanswered auth continues `Default` after 60 s (AC 35)
Proof: run unit | ✓ [C36]

**C37** - Inspect injects the design runtime, emits `inspect`/`inspect-pick` with `BROWSER_PICK_CAPS` and the five style names, Escape emits `inspect` off, and cursor events are throttled to 100 ms (AC 36)
Proof: run unit | ✓ [C37]

**C38** - `live:false` pauses the cast and keeps only the last `resize`; `live:true` resumes at the settled size; concurrent resizes run one at a time (AC 37)
Proof: run unit | ✓ [C38]

**C39** - Site permissions cover all 13 rows with dsh CDP descriptors, apply through `Browser.setPermission`, emit `perm-state` with `insecure` on plain-http remote origins, hold undecided asks up to 60 s, join same-origin same-row asks and deny with no view (AC 38)
Proof: run unit | ✓ [C39]

**C40** - Fixed resize calls `Emulation.setDeviceMetricsOverride`; free headless resize fits the window; visible browser resize reports measured size without resizing (AC 39)
Proof: run unit | ✓ [C40]

### S7 - View lifecycle, session binding and cleanup

**C41** - A missing `sessionId` closes 4404 `session-gone`; an existing session binds its manager active tab with a dedicated CDP session, follows active tab changes and emits `state`/`tabs` (AC 40)
Proof: run unit | ✓ [C41]

**C42** - Owned mode runs one headless `pipe:true` page with no tab strip, keeps the page 30 000 ms after stream close, reattaches to the same page inside grace and closes it after grace (AC 41)
Proof: run unit | ✓ [C42]

**C43** - Owned pages deny downloads and file choosers, redirect `window.open`/`target` anchors to the same page, follow popups into the page and pass every main-frame request through `urlPolicy` (AC 42)
Proof: run unit | ✓ [C43]

**C44** - Agent browser close/restart closes shared views 1012 when the session exists, 4404 when gone and 1011 on launch failure; plugin disable and shutdown release views, browsers, timers and listeners through `ctx.effect` (AC 43)
Proof: run unit | ✓ [C44]

**C45** - Flipping `headless` restarts a running session browser in the new mode, reopens tabs in order with the same active tab, and closes shared views 1012 (AC 44)
Proof: run unit | ✓ [C45]

### S8 - Documentation and parity

**C46** - `plugins/browser/README.md`, `plugins/browser/AGENTS.md` and `PARITY.md` name the view route, the install routes, the config keys (`BROWSER__EXTERNALS_DIR` included), the `externals` layout, `browser_recall` (README), the ported Chrome installer and its Linux deps step, and the deferred Tauri carrier (AC 45)(door 7)
Proof: run unit | ✓ [C46]

**C47** - `plugins/browser/package.json` declares `playwright-core` and no `@puppeteer/browsers` dependency, and no file outside `plugins/browser/src/backend/` imports `playwright-core` (door 1)
Proof: run unit | ✓ [C47]

### S9 - Extended Chrome discovery, platform module and no-chrome guidance

**C48** - `GET /browser/chrome/status` with no Chrome answers 200 with `state:"no-chrome"`, `chrome.source:"none"`, `platform`, `arch`, `searched` entries `{source, candidate, outcome}` in discovery order, `install.{commands,note,download}` and no secret in any field (AC 46)
Proof: run integration | ✓ [C48]

**C49** - `platform` helpers cover win32, darwin and linux from fixtures: the exact candidate list of plan `## Chrome discovery` per OS with that OS's separator, `PATH` and `XDG_CACHE_HOME`/`PLAYWRIGHT_BROWSERS_PATH` handling, no family outside the table, normalized arch, `externals` layout for platform/arch/version, supported build table (win32 arm64 unsupported), Linux deps command from `os-release` (apt/dnf/pacman/unknown) and manual commands; no shell spawn, no hard-coded `localhost` (AC 47)
Proof: run unit | ✓ [C49]

### S10 - In-app Chromium download and install

**C50** - `POST /browser/chrome/install` answers 202 and starts one `playwright-core` CLI child (`install chromium`, `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>`) extracting the portable archive under externals with per-OS/arch build selection table-driven over linux/darwin/win32 x64/arm64, no official installer run (AC 48)(door 1)(door 8)
Proof: run unit | ✓ [C50]
Proof: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest --runTestsByPath tests/integration/server/browser-plugin-real-install.test.ts --runInBand --verbose`

**C51** - Concurrent `POST /browser/chrome/install` returns 200 with current state and spawns no second installer; when `ready` it returns 200 `ready` and spawns nothing (AC 49)
Proof: run unit | ✓ [C51]

**C52** - `GET /browser/chrome/install` streams `event: install` transitions `downloading`, `extracting`, `verifying`, `installing-deps` (Linux missing libs), `ready`/`failed` with `deps`, replays current state to a late subscriber and pings every 15 s (AC 50)(door 7)
Proof: run integration | ✓ [C52]

**C53** - `DELETE /browser/chrome/install` terminates the child (SIGTERM, SIGKILL after 5 s), removes the partial externals version dir, emits `idle` and answers 200; during `installing-deps` it kills only the privilege child and reaches `ready` with `deps.status:"declined"`; no-op when idle (AC 51)
Proof: run unit | ✓ [C53]

**C54** - Failure modes: child exit 1 → `install-failed`, timeout → `install-timeout`, size cap → `install-too-large`, marker/executable/version failure (not missing shared libs) → `install-verify-failed`; partial dir removed and no secret logged (AC 52)
Proof: run unit | ✓ [C54]

**C55** - `POST /browser/chrome/install` after failure or cancel starts a fresh install with no stale state or partial dir (AC 53)
Proof: run unit | ✓ [C55]

**C56** - After `ready`, `GET /browser/chrome/status` reports `state:"ready"` and `chrome.source:"externals"` with no restart, and view `open` launches that executable; a build that does not launch is not reported and is probed again on the next call (AC 54)
Proof: run integration | ✓ [C56]

**C57** - Unsupported platform/arch answers 422 `unsupported-platform`, spawns no child and leaves no running job (AC 55)
Proof: run unit | ✓ [C57]

**C58** - Linux missing shared libraries enter `installing-deps` with the exact `pkexec` `deps.command` and `deps.manualCommand`; a fake privilege runner covers installed/declined (126)/unavailable (ENOENT or 127)/failed (exit 1) — browser reaches `ready` in every case with the matching `deps.status`; no real `pkexec` in tests (AC 56)(door 9)
Proof: run unit | ✓ [C58]

### S11 - Panel no-chrome download flow

**C59** - The no-chrome panel view model shows a Download button, the confirmation line (version, host, size cap), Cancel and an Advanced fold with per-OS commands, copy and `BROWSER__EXECUTABLE_PATH` hint; no request before Download (AC 57)
Proof: run ui | ✓ install-flow.spec.ts > no-chrome install flow > [C59]

**C60** - Clicking Download sends one POST and one SSE subscribe, renders state labels/progress, Cancel sends DELETE and `ready` retries the view stream once (AC 58)
Proof: run ui | ✓ install-flow.spec.ts > no-chrome install flow > [C60]

**C61** - The failed view model shows Retry and the translated failure message (AC 59)
Proof: run ui | ✓ install-flow.spec.ts > no-chrome install flow > [C61]

**C62** - Every new browser install/no-chrome/deps key exists in both `en.json` and `pt.json`, and `protocol.ts` additions are optional/new so the existing helper specs pass unchanged (AC 60)
Proof: run unit | ✓ [C62]

**C65** - The deps view model shows the exact `deps.command` while `installing-deps`, shows only `deps.manualCommand` with copy after `declined`/`unavailable`/`failed`, shows nothing for `installed`/absent, and never renders a password field (AC 61)
Proof: run ui | ✓ install-flow.spec.ts > no-chrome install flow > [C65]

### S12 - Carrier seam, cross-OS isolation and parity

**C63** - A fake `IBrowserViewSource` drives the view controller/registry through open, SSE events, command POST and close with no Chromium (AC 62)(door 6)
Proof: run unit | ✓ [C63]

**C64** - Docs name the discovery order, install routes, config keys, `externals` layout, Linux `pkexec` deps step, `IBrowserViewSource` seam, the ported `chrome-install.ts` row and the deferred Tauri ticket, with no Tauri code under `plugins/browser/src` or `src/frontend/src` (AC 63)
Proof: run unit | ✓ [C64]

**C66** - `.gitignore` ignores `externals/`, the installer writes only the portable archive under `<externals>/chromium/<platform>-<arch>/<version>/` and never runs `.exe`/`.msi`/`.pkg`/`.dmg` installers, and the ticket mentions the official installer as an optional alternative (AC 64)(door 8)
Proof: run unit | ✓ [C66]

### S13 - Plugin structure

**C67** - `plugins/browser/src` matches the tree of plan `## Plugin structure`: root, first-level entries, component folders with their six files, class names and `ui/index.ts` exports; the checker reports a synthetic extra file, a misplaced `shared/platform.ts` and a component folder without `README.md` (AC 65)
Proof: run unit | ✓ [C67]

**C68** - No file under `plugins/browser/src` crosses the import table of plan `## Plugin structure`; the checker reports synthetic `shared` -> `node:path`, `ui` -> `../backend`, `backend` -> `@angular/core` and `ui` -> `playwright-core` imports (AC 66)
Proof: run unit | ✓ [C68]

**C69** - In `no-chrome` the panel renders `DcfHarnessBrowserChromeInstallComponent` with the payload, and its `ready` output retries the view stream once (AC 67)
Proof: run panel | ✓ browser-panel.component.spec.ts [C69]
Proof: run panel | ✓ harness-browser-chrome-install.component.spec.ts [C69]

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| Surface `GET /browser/settings` statuses (2) | 200 C3 · 404 C2 | - |
| Surface `PUT /browser/settings` statuses (3) | 200 C4 · 422 C5 · 404 C2 | - |
| Surface `GET /browser/chrome/status` statuses (2) | 200 C7 · 404 C2 | - |
| Surface `POST /browser/chrome/install` statuses (4) | 202 C50 · 200 C51 · 422 C57 · 404 C2 | - |
| Surface `DELETE /browser/chrome/install` statuses (2) | 200 C53 · 404 C2 | - |
| Surface `GET /browser/chrome/install` statuses (2) | 200 C52 · 404 C2 | - |
| Surface `GET /browser/view/:viewId/stream` statuses (7) | 200 C29 · 404 C2 · 4404 C41 · 4503 C8 · 1012 C44 · 1013 C34 · 1011 C44 | - |
| Surface `POST /browser/view/:viewId/:command` statuses (5) | 200 C32 · 422 C34 · 423 C33 · 404 C34 · 409 C34 | - |
| BrowserClientCommand types (23) | C32 table-driven over all 23 | - |
| Server event types (15) | state C30 · tabs C30 · agent C15 · frame C29 · dialog C36 · auth C36 · auth-end C36 · select C36 · cursor C37 · inspect C37 · inspect-pick C37 · perm-state C39 · perm-ask C39 · perm-ask-end C39 · error C8 | - |
| Chrome resolution sources (7) | exec-path C6 · externals C6 · configured C6 · env C6 · system C6 · playwright-cache C6 · none C6 | - |
| System families per OS (9) | linux Google Chrome C49 · linux Chromium C49 · linux Edge C49 · darwin Google Chrome C49 · darwin Chromium C49 · darwin Edge C49 · win32 Google Chrome C49 · win32 Chromium C49 · win32 Edge C49 | - |
| Candidate outcomes (5) | unset C48 · missing C6 · not-executable C6 · launch-failed C6 · ok C6 | - |
| Structure layers (3) | shared C67 C68 · backend C67 C68 · ui C67 C68 | - |
| No-chrome payload fields (8) | state C48 · platform C48 · arch C48 · searched C48 · install.commands C48 · install.note C48 · install.download C48 · error+close parity C8 | - |
| Install states (7) | idle C53 · downloading C52 · extracting C52 · verifying C52 · installing-deps C52 · ready C56 · failed C54 | - |
| Install failure codes (5) | install-failed C54 · install-verify-failed C54 · install-timeout C54 · install-too-large C54 · unsupported-platform C57 | - |
| Install deps outcomes (5) | not-needed C58 · installed C58 · declined C58 · unavailable C58 · failed C58 | - |
| Linux deps managers (4) | apt C49 · dnf C49 · pacman C49 · playwright-fallback C49 | - |
| Platform build targets (6) | linux-x64 C49 · linux-arm64 C49 · darwin-x64 C49 · darwin-arm64 C49 · win32-x64 C49 · win32-arm64-unsupported C49 | - |
| Settings validation examples (4) | chromePath C5 · outputDir C5 · approvalMode C5 · viewportWidth C5 | - |
| URL policy refusal reasons (6) | scheme C33 · invalid C33 · link-local C33 · harness C33 · loopback C33 · dns C33 | - |
| Browser tool names (17) | browser_start C20 · browser_goto C20 · browser_refresh C20 · browser_restore_state C20 · browser_new_tab C20 · browser_switch_tab C20 · browser_close_tab C20 · browser_click C20 · browser_input C20 · browser_reveal_offscreen C20 · browser_scroll_next_screen C20 · browser_scroll_to_page C20 · browser_execute_script C20 · browser_observe C20 · browser_view_elements C20 · browser_wait C20 · browser_recall C20 | - |
| Mutating approval tools (12) | C21 table-driven over all 12 | - |
| Permission rows (13) | camera-microphone C39 · clipboard C39 · location C39 · notifications C39 · midi C39 · midi-sysex C39 · idle-detection C39 · speaker-selection C39 · window-management C39 · storage-access C39 · top-level-storage-access C39 · keyboard-lock C39 · file-system C39 | - |
| Landing doors (9) | door 1 C47 · door 2 C29 · door 3 C16 · door 4 C4 · door 5 C20 · door 6 C63 · door 7 C48 · door 8 C66 · door 9 C58 | - |
| Startup config assemblies (2) | loader allowlist C1 · bundle register/unwind C9 | - |

## Swept

- validation: C5, C23, C26, C33, C39, C49, C54, C57, C58, C66
- failure modes: C6, C8, C13, C44, C53, C54, C57, C58
- idempotency: C42, C51, C53, C55
- authorization: C21, C33, C36, C48, C58 - install routes use the same loopback/bearer guard; pkexec shows the polkit dialog and the harness never sees the password
- concurrency: C6, C12, C31, C38, C51, C53
- data lifecycle: C4, C19, C42, C44, C55, C56, C66
- dependency failure: C8, C13, C44, C54, C58
- state transitions: C42, C44, C52, C53, C54, C56, C58
- observability: C36 - credentials never logged; C54 - no secrets logged on failed install; C58 - deps command shown to the panel; stream errors surface as `error`/`close` events

## Handoff

- **Settled mid-build:** owner override 2026-12-18: the in-app Chrome installer is in scope (Download button downloads and installs per OS/arch); owner corrections 2026-12-18: install under harness-home `externals` (platform/version subfolders, git-ignored), Linux deps tried through `pkexec` with command shown and manual fallback, macOS/Windows use the portable archive (no official installer; ticket optional alternative); Tauri native webview carrier deferred to `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`
- **Amend 3 (2026-12-21, base `97e8125`):** C6, C48, C49, C56 amended and C67-C69 appended; discovery order decided by the owner, the rest pending owner review; no source file edited
- **Dispatched:** fix-proposal subagent (one) wrote `evidence/PROPOSALS.md` in the first planner run; the 2026-12-18 amendment runs dispatched no subagent
- **Boundary:** plan and checks frozen at base `c8730ab`; amended 2026-12-18 at base `4204e5e`; no source file edited
- **Abandoned:** none
- **Walked:** panel states exist (no-chrome Download/Advanced, install progress and deps command/fallback); no binding capture, so no picture proof
- **Closed (2026-12-21, build):** C1-C69, each with its proof passing at the build head; outputs in `REPORT.md` `## Implementation`
- **Corrected in the build:** the `Run panel` paths are relative to `src/frontend/src`, so they need `../../../`; with `../../` the runner answers "No tests found". No check claim changed
- **Not run:** the real download behind `BROWSER_REAL_INSTALL=1` (C50, second proof) is skipped by default, as planned
