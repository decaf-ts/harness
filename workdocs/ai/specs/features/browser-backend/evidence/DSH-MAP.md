# DSH browser backend → planned decaf backend map

Reference tree (read-only): `/home/demerson/development/saaskit/harness/dsh`.
Target tree: `plugins/browser/src/backend/**` plus the shared contracts that already exist in
`plugins/browser/src/shared/**`.

## 1. Module map

| dsh source (`file:function`) | Planned decaf file / symbol | Notes |
| --- | --- | --- |
| `src/tools/browser/provider.ts:apply` | `plugins/browser/src/backend/bundle.ts:browserBundle` | Cordis provider → decaf `{ name: "browser", registerAlways, register }`; bundle is the v2 entry export scanned by `PluginLoaderService`. |
| `src/tools/browser/provider.ts:SYSTEM_PROMPT_SECTION` (`tool:skt-browser`, order 2050) | `plugins/browser/src/backend/bundle.ts` → `ctx.prompts.section({ name: "tool:skt-browser", order: 2050, text })` | Prompt text copied verbatim. |
| `src/tools/browser/provider.ts` `session/disposed` listener | `browserBundle` → `ctx.bus.register("workspace/session-archived", "parallel", ...)` → `BrowserRuntimeService.cleanupSession(sessionId)` | Decaf has no `session/disposed`; `WORKSPACE_SESSION_ARCHIVED_CHANNEL` is the archive hook (`src/core/workspace/WorkspaceRegistry.ts:88`). |
| `src/tools/browser/provider.ts` `agent/pre-step` handler | `plugins/browser/src/backend/tools/register.ts` → `agent/pre-step` waterfall listener checking `BrowserAccessGuard` failures | Counts `result.meta.browserContext.accessFailure` in `tool/result` events since the last `user/message`; throws `BROWSER_ACCESS_BLOCKED: ...` at ≥3. No surface rewrite (out of scope). |
| `src/tools/browser/provider.ts` `browserUse` slot / `ctx.provide("browserRuntime")` | `plugins/browser/src/backend/services/BrowserRuntimeService.ts` (`@service("harness-browser-runtime")`) | No Cordis slot; decaf service registry is the single runtime owner. |
| `src/tools/browser/config.ts:resolveConfig` | `plugins/browser/src/shared/config.ts:BrowserEnvironment` (`Environment.accumulate` `browser` group) + `plugins/browser/src/shared/settings.ts:DEFAULT_BROWSER_SETTINGS` | Live values come from the persisted `BrowserSettings` singleton row; env holds backend loop limits. |
| `src/tools/browser/host.ts:loadBrowserSettings` / `persistBrowserSettings` / `handleRpc` | `plugins/browser/src/backend/services/BrowserSettingsService.ts` + `plugins/browser/src/backend/http/BrowserController.ts` (`GET/PUT /browser/settings`) | Persisted through decaf `ModelService<BrowserSettings>` (table `harness_browser_settings`, id `"browser"`), validated by `validateBrowserSettingsPatch` (`plugins/browser/src/shared/settings.ts`). No JSON file under a home dir. |
| `src/tools/browser/host.ts` `chrome.install` / `status` RPC | `plugins/browser/src/backend/http/BrowserController.ts` (`GET /browser/chrome/status`, `POST`/`DELETE`/`GET` `/browser/chrome/install`) + `plugins/browser/src/backend/services/BrowserInstallService.ts` | Ported as decaf HTTP + SSE routes (no RPC): status returns `{state, chrome, activeSessions}` plus the structured `noChrome` payload; install exposes start, cancel and an SSE progress stream with states `idle\|downloading\|extracting\|verifying\|installing-deps\|ready\|failed` and `deps` (`status`, `command`, `manualCommand`). |
| `src/tools/browser/shared/chrome.ts:resolveChrome`, `getSystemChromePaths`, `findChromePathOrThrow` | `plugins/browser/src/backend/services/ChromeResolverService.ts` + `plugins/browser/src/shared/platform.ts` | Extended order: `BROWSER__EXECUTABLE_PATH` (`exec-path`) → `externals` download under `<HARNESS__HOME or ~/.decaf-harness>/externals/chromium/<platform>-<arch>/<version>/` newest installed version with marker and executable → settings `chromePath` (`configured`) → `CHROME_PATH` env (`env`) → per-OS system paths (`system`) → Playwright cache (`playwright-cache`) → none; `platform` holds the per-OS paths, arch normalization, externals layout, build selection, Linux deps command resolution from `/etc/os-release` and manual commands with `node:path`. `findChromePathOrThrow` yields the `no-chrome` error carrying the structured payload. |
| `src/tools/browser/shared/display.ts:hostHasDisplay` | `plugins/browser/src/backend/services/BrowserSettingsService.ts:display()` | Linux needs `DISPLAY` or `WAYLAND_DISPLAY`; other platforms `true`. |
| `src/tools/browser/shared/types.ts:BrowserSettings`, `validateSettingsPatch` | `plugins/browser/src/shared/settings.ts:DEFAULT_BROWSER_SETTINGS`, `validateBrowserSettingsPatch` (exists) | Shared contracts already ported; backend reuses them, never duplicates the rules. |
| `src/tools/browser/tool-schemas.ts:BROWSER_TOOL_IDS`, `PARAMETER_SCHEMAS`, `TOOL_OUTPUT_SCHEMA` | `plugins/browser/src/backend/tools/schemas.ts` | Same 16 tool ids/order and parameter schemas; `browser_recall` schema drops the legacy `facts` shape (keeps `bundles`, `records`, observation reads). |
| `src/tools/browser/plugin-tools.ts:registerBrowserTools` pipeline (`validateRuntimeArgs`, `scopeId`, `activeCalls`, approval, `BrowserAccessGuard`, staleness `detectStateChanges`, `persistAttachments`, `failureMessage`) | `plugins/browser/src/backend/tools/browser-tool.ts:BaseBrowserTool` + `plugins/browser/src/backend/tools/register.ts` | `requiresApproval = true` for all browser tools; a `tools/pre-execute` bail listener installed before the guard (via `tools.configure({})`) applies `approvalMode` (`off` allows, `always` defers to guard, `mutating` defers only for the 12 mutating tools and guide-only `browser_execute_script` is allowed). One active call per session; busy flag; same failure messages. |
| `src/tools/browser/plugin-tools.ts:MUTATING_TOOLS` | `plugins/browser/src/backend/tools/browser-tool.ts:MUTATING_BROWSER_TOOLS` | Same 12 ids. |
| `src/tools/browser/plugin-tools.ts:persistAttachments` | `plugins/browser/src/backend/tools/browser-tool.ts` (`browser_view_elements` only) | Harness tool results are text-only; the tool writes JPEG crops under `<dataDir>/outputs/` and returns their absolute paths + metadata instead of LLM image parts (divergence D7). |
| `src/tools/browser/browser-access.ts:detectAccessProblem`, `BrowserAccessGuard`, `accessFailureCount` | `plugins/browser/src/backend/browser/browser-access.ts` + `tools/register.ts` | Same narrow signatures and origin block; pre-step stop at ≥3 failures. |
| `src/tools/browser/output-limiter.ts:createOutputLimiter` | `plugins/browser/src/backend/browser/output-limiter.ts` | Same head/tail preview and persisted file under `<dataDir>/outputs/browser-script-<uuid>.txt`. |
| `src/tools/browser/browser-runtime.ts:BrowserRuntime` | `plugins/browser/src/backend/services/BrowserRuntimeService.ts` | Per-session `BrowserManager` map, `busy`, `subscribe` (`busy`/`closed`/`restarted`), `cleanupSession`, `restartAll`, `dispose`; `getManager` lazy. |
| `src/tools/browser/browser/manager.ts:BrowserManager` | `plugins/browser/src/backend/browser/manager.ts:BrowserManager` + `browser/driver.ts` + `browser/playwright-driver.ts` | Launch through the `BrowserDriver` seam (`playwright-core@1.65.0` adapter, P2 decision; pipe, automation flag, sandbox flag, headless window size, headed identity), tab registry `tab0…`, `visitId`, `onChange`, `detectStateChanges`, `syncActiveTab`, serialized `enqueue`, `cleanup` (3 s tab resources, 5 s close, process kill fallback). |
| `src/tools/browser/browser/identity.ts`, `auto-identity.ts` | `plugins/browser/src/backend/browser/identity.ts`, `auto-identity.ts` | Headed UA/`Network.setUserAgentOverride` on every target; same pure rules. |
| `src/tools/browser/browser/window-fit.ts:fitWindow`, `cdpWindowIo` | `plugins/browser/src/backend/browser/window-fit.ts` | Same 4-round measured fit, 1920×1200 host screen clamp, 25 ms × 20 polls. |
| `src/tools/browser/browser/runtime.ts` (`navigatePage`, `reloadPage`, `operationError`, `waitForBrowserDelay`) | `plugins/browser/src/backend/browser/runtime.ts` | Same abortable navigation, `chrome-error://` guard, error result shape. |
| `src/tools/browser/browser/dom-utils.ts:getPageDom`, `skippedDomOutput` | `plugins/browser/src/backend/browser/dom-utils.ts` | Same incremental/full/nochange selection, scroll map, tab list, observation id note. |
| `src/tools/browser/browser/page-state.ts`, `verification.ts`, `page-tools.ts`, `extraction-guide.ts` | `plugins/browser/src/backend/browser/page-state.ts`, `verification.ts`, `page-tools.ts`, `extraction-guide.ts` | Ported as-is (pure/typed). |
| `src/tools/browser/browser/operations/*.ts` (16) | `plugins/browser/src/backend/browser/operations/*.ts` | Same 16 operations and registration order; `browser_view_elements` writes files (D7). |
| `src/tools/browser/browser/cdp/client.ts`, `commands.ts`, `oopif-manager.ts` | `plugins/browser/src/backend/cdp/client.ts`, `commands.ts`, `oopif-manager.ts` | CDPClient timeout/event bridge/retry, CDPCommands, OOPIF routing. `tape.ts` and `stats.ts` are not ported (test-only record/replay instrumentation). |
| `src/tools/browser/browser/dom/**` (`service.ts`, `settle-monitor.ts`, `tree/*`, `serializer/*`, `markdown/*`, `snapshot/*`, `types/*`, `utils/*`, `exploration.ts`, `tool-markers.ts`) | `plugins/browser/src/backend/dom/**` (mirror layout) | Full DOM snapshot pipeline (10.9k lines in dsh) ported; no behavior change. |
| `src/tools/browser/browser-observation.ts:BrowserObservation`, `browserObservationId` | `plugins/browser/src/backend/browser/browser-observation.ts` | Versioned observation + `obs-<sha256[:20]>` id; persisted in `tool/result` `payload.result.meta.browserContext` (D8). |
| `src/tools/browser/browser-memory-tools.ts`, `browser-evidence-recall.ts:recallEvidence` | `plugins/browser/src/backend/tools/browser-recall.tool.ts` + `plugins/browser/src/backend/memory/recall.ts` | Modes `bundles`, `records`, observation reads (`observationId`, `offset`, `limit`, `query`, `recordOffset`); reads durable `tool/result` events through `ctx.sessions`. |
| `src/tools/browser/browser-evidence.ts:evidenceBundles`, `observationRecords`, `taskRecords` | `plugins/browser/src/backend/memory/evidence.ts` | Bundles group archived observations by `(runtimeId, tabId, visitId)` + visit-causing tool name; records are bounded extraction leaves. |
| `src/tools/browser/browser-memory.ts` (surface fact records/preparation), `browser-context.ts`, `browser-state-notice.ts` | **not ported** (out of scope) | Depend on dsh surface nodes / `compaction/prune` / plugin user messages; decaf agent loop has no surface model. `browser_recall` reads the durable log instead. |
| `src/tools/browser/chrome-install.ts` (phases, `runSmokeTest`, abort/cleanup) | `plugins/browser/src/backend/services/BrowserInstallService.ts` + `plugins/browser/src/backend/install/installer.ts` (`IChromeInstaller` + `playwright-installer.ts`) + `plugins/browser/src/backend/install/privilege-runner.ts` (`IChromePrivilegeRunner`, `pkexec`) | Ported on `playwright-core@1.65.0`'s own CLI/registry instead of `@puppeteer/browsers`: `node node_modules/playwright-core/cli.js install chromium` with `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>`; portable Chrome for Testing 158.0.8127.18 (revision 1254) extracted under `<HARNESS__HOME or ~/.decaf-harness>/externals`; states `idle\|downloading\|extracting\|verifying\|installing-deps\|ready\|failed`; SIGTERM/SIGKILL cancel, timeout, size cap, `INSTALLATION_COMPLETE` marker + `--version` check; Linux missing shared libraries run the deps command through `pkexec` (exact command shown, manual `sudo` fallback, browser still reaches `ready` on decline/unavailable/failure). See divergence D12. |
| `src/tools/browser/host-compat.ts` | **not ported** | dsh session representation adapters only. |
| `src/tools/browser/client/**` | Already ported into `plugins/browser/src/ui/**` | Panel, settings form model, helpers, dev fixture (complete). |
| `src/web-sidebar/extended/services/screencast-core.ts` (pure rules) | `plugins/browser/src/backend/screencast/core.ts` + existing `plugins/browser/src/shared/url-policy.ts`, `constants.ts`, `permissions.ts` | `urlPolicy`, loopback helpers, `clampViewport`, `encodeFrame` (unused by SSE), `FramePacer` adapted to `SseFramePacer`, `MotionTracker`, `screencastParams`, `tabsMessage`, `inspectEvents`, close codes, `parseClientMessage` → `parseBrowserCommand`, input mapping (`mouseParams`, `wheelParams`, `virtualKeyCode`, `keyEvents`). |
| `src/web-sidebar/extended/services/screencast-page.ts` | `plugins/browser/src/backend/screencast/page-scripts.ts` | `selectAtExpression`, `selectAnswerExpression`, `cursorAtExpression`, `inspectOn/Off/DrainExpression`. |
| `src/web-sidebar/extended/services/screencast-permissions.ts` | `plugins/browser/src/backend/screencast/permissions.ts` + shared `permissions.ts` (exists) | Store/decide/askable/page script appear in `page-scripts.ts`; backend owns the CDP descriptor map (D4). |
| `src/web-sidebar/extended/services/screencast.ts:ScreencastRegistry` | `plugins/browser/src/backend/screencast/registry.ts` + `plugins/browser/src/backend/services/BrowserViewRegistryService.ts` | Registry class keyed by `viewId` (not `<sessionId>:<tabId>`); shared/owned modes; frame events go to the SSE sink. |
| `src/web-sidebar/extended/services/screencast.ts:sinkOf`, `attachBrowserSocket`, `handleBrowserUpgrade`, `keepAlive` | `plugins/browser/src/backend/http/BrowserController.ts` + `plugins/browser/src/backend/screencast/sse-sink.ts` | WebSocket glue replaced by Nest `@Sse` Observable and `POST` command route; keepAlive replaced by HTTP connection lifecycle / Nest cancel on close. |
| `src/web-sidebar/extended/services/screencast-launch.ts:createScreencastRegistry` | `plugins/browser/src/backend/services/BrowserViewRegistryService.ts` | Wiring of chrome provider, manager factory, `allowedLoopback`, `harnessPort` (from request `socket.localPort`), `runtime`, `sessionExists` (`ctx.sessions.getSession`). |
| `src/web-sidebar/extended/client/design-runtime.ts:designRuntimeSource` | `plugins/browser/src/backend/screencast/design-runtime.ts` | Self-contained page script injected on inspect; emits `selection` + `mode off`. |
| `src/web-sidebar/extended/host.ts` `browser.probe`, iframe escape | **not ported** (out of scope) | Legacy sandboxed-iframe path; the finished panel has no iframe backend. |
| `src/web-sidebar/extended/client/native-*` (`native-browser.ts`, `NativeBrowserView.tsx`, `native-host.ts`, `native-host-types.ts`, `native/{index.ts,surface.ts,tab-adapter.tsx}`) | **not ported** (deferred) | Tauri desktop child webview. Constraints kept in the spec's `Carrier awareness`; carrier tracked in `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`; no Tauri code in this change. |

## 2. Divergences from dsh

- **D1 transport**: dsh uses `/sidebar/ws/browser` WebSocket with binary frames and client `ack`;
  the decaf panel uses SSE `GET /browser/view/:viewId/stream` and REST
  `POST /browser/view/:viewId/:command` (shared `protocol.ts` + `browser-feed.ts`). Frames are
  `event: frame` with base64 JPEG `{t:"frame",seq,w,h,jpeg}`; pacing is server-side
  (`SCREENCAST_ACK_PACE_MS` 100 ms, bounded pending queue 64, drop-oldest); close codes travel as
  SSE `close` events (`{code, reason}`) or close-coded `error` events, not WebSocket close frames.
- **D2 keying**: dsh keys a view by `<sessionId>:<tabId>` and requires a session. The decaf
  contract keys by `viewId` alone and treats `sessionId` as an optional `?sessionId=` query
  association. `viewId` is opaque, 1–128 chars, URL path segment; no session means owned mode.
- **D3 commands**: shared `BrowserClientCommand` has no `ack` and no `close` command; `open`
  carries `allowedLoopback`; each command is its own POST path (`/:command`) with the same JSON
  body (`t` field must match the path segment).
- **D4 permission descriptors**: shared `BROWSER_PERMISSIONS` lists string labels
  (`videoCapture`, `clipboardReadWrite`, …), not CDP descriptors. The backend maps row id → dsh
  CDP descriptors (`camera`/`microphone`, `clipboard-read`, `geolocation`, `notifications`,
  `midi`, `midi {sysex:true}`, …) and reuses the shared table only for ids/order/askable.
- **D5 host integration**: Cordis provider / `browserUse` slot / RPC replaced by a v2 decaf bundle,
  `@service(...)` services and a Nest controller; settings persisted through the existing
  `BrowserSettings` model instead of JSON; session cleanup via `workspace/session-archived`.
- **D6 URL policy harness port**: dsh passes a server-configured `harnessPort`; the decaf viewer
  reads the actual bound local port from the HTTP request (`@Req().socket.localPort`) so port `0`
  tests and non-default CLI ports stay blocked. Effective allowlist combines
  `BROWSER__ALLOWED_LOOPBACK` and the `open` command's `allowedLoopback`.
- **D7 view-elements attachments**: harness tool results are text-only; `browser_view_elements`
  saves each JPEG clip under the browser output directory and reports the paths and metadata
  instead of attaching image parts to the model message.
- **D8 tool-result meta**: dsh reads `event.data.meta.browserContext`; decaf `ToolRegistry`
  appends `{ call, result, message }`, so the observation lives at
  `event.payload.result.meta.browserContext`. `browser_recall` and the access-failure pre-step
  read that path.
- **D9 recall facts mode**: dsh's `browser_recall` `facts` mode depends on plugin-owned user
  messages written by `recordBrowserFacts`, which has no caller outside tests in dsh. The decaf
  port drops fact records and keeps `bundles`, `records` and observation reads.
- **D10 code locations**: shared pure rules already in `src/shared/` (`urlPolicy`,
  `clampViewport` constants, `BROWSER_PERMISSIONS`, protocol types, errors) are reused; dsh
  duplicates client/server copies, the decaf port imports the shared module.
- **D11 driver**: dsh launches `puppeteer-core` directly; the decaf backend owns a structural
  `BrowserDriver` seam with a `playwright-core@1.65.0` adapter (P2 decision in `REPORT.md`), so
  the manager, CDP and DOM layers use structural browser/page/session faces and the adapter is
  verified with the real Chromium smoke test.
- **D12 installer**: dsh drives `@puppeteer/browsers` in-process with a progress callback and an
  `AbortController`, pinned Chrome for Testing 151.0.7922.71 under `$DSH_HOME/skt-browser/chrome`
  with a `.skt-installed` marker. The decaf port uses no new dependency: it spawns
  `node node_modules/playwright-core/cli.js install chromium` with
  `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>` to extract the
  portable Chrome for Testing 158.0.8127.18 (revision 1254; builds for linux/darwin x64+arm64 and
  win32 x64) under `<HARNESS__HOME or ~/.decaf-harness>/externals` (git-ignored; `externals`
  discovery sits right after `BROWSER__EXECUTABLE_PATH`), cancels by terminating the child,
  verifies with the `INSTALLATION_COMPLETE` marker plus `<exe> --version` (a Linux
  missing-shared-library failure enters state `installing-deps` instead of failing), and exposes
  progress plus the `deps` command on a dedicated `GET /browser/chrome/install` SSE route. The
  Linux deps step runs through `IChromePrivilegeRunner` (`pkexec`, password handled by polkit,
  never seen by the harness); on decline/unavailable/failure the browser stays installed and the
  panel shows the manual `sudo` command. No official Chrome installer (`.exe`, `.msi`, `.pkg`,
  `.dmg`) is executed on any OS. Playwright publishes no checksum manifest, so verification is
  marker + version smoke test (see `evidence/INSTALLER-CONTEXT.md`).
- **D13 carrier seam and no-chrome payload**: dsh's panel is React inside the host page with
  direct desktop bindings; the decaf transport depends on `IBrowserViewSource`
  (`plugins/browser/src/shared/view-source.ts`) so a future Tauri carrier can replace the
  Chromium source without touching controllers, and discovery exposes a structured, secret-free
  `noChrome` payload (`platform`, `arch`, `searched`, `install`) on status and 4503 events so
  the panel can guide or install the right build.

## 3. Deliberately not ported (and why)

| dsh capability | Reason |
| --- | --- |
| Tauri native child webview, iframe backend, `browser.probe` | No Tauri carrier yet; carrier constraints recorded in the spec and the carrier itself deferred to `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`. |
| OS package-manager Chrome installs by the server without user consent (apt/dnf/pacman/brew/winget/choco) and the official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) | The only root step is the Linux system-library deps step through `pkexec` (polkit dialog, user consent); manual package commands stay as unverified suggestions; macOS/Windows use the portable Chromium archive in `externals`, and the official installer is recorded in the Tauri ticket as an optional alternative. |
| Pinned checksum/signature for the browser download | `playwright-core` publishes no checksum manifest; verification is the marker plus `<exe> --version`. |
| dsh context surface rewriting (`browser-context.ts`, `browser-memory.ts` surface prep, `browser-state-notice.ts`) and `compaction/prune` pricing | Decaf agent loop derives requests from the append-only session log; there is no replaceable surface API. Recall over durable tool results preserves archived evidence. |
| `browser_recall` legacy `facts` records | No producer outside tests in dsh; omitted from the tool schema. |
| `cdp/tape.ts`, `cdp/stats.ts` record/replay and stats | Test/regression instrumentation of dsh's own DOM harness; not needed for the port. |
| `host-compat.ts` legacy session translation | dsh session representation only. |
| Image parts in tool results | Harness `ToolOutput` is text-only; saved files + metadata carry the crops instead. |
