# dsh browser plugin — source inventory (analysis)

Read-only inventory of the reference implementation. Every path is under the
dsh tree `/home/demerson/development/saaskit/harness/dsh` unless stated
otherwise. Nothing here was modified. Companion document: `plan.md` (the spec).

## 0. What "skt browser" is

**`skt-browser` is a dsh plugin (a Cordis "provider"), not a package or a CLI.**
It is registered from `src/tools/browser/` and consists of three cooperating
surfaces:

1. **Agent browser tools** (`src/tools/browser/`): 16 browser operations +
   1 memory tool registered in the dsh tool registry, plus system-prompt
   section, per-session Chromium lifecycle, and session-context management
   (`provider.ts:27-30`: `name = 'skt-browser'`,
   `inject = ['tools', 'systemPrompt', 'agents', 'sessions']`).
2. **Host/RPC surface** (`src/tools/browser/host.ts`): settings persistence to
   `$DSH_HOME/skt-browser/settings.json` (default `~/.sktai`), Chrome
   executable resolution, Chrome installer, and the `/skt-browser` RPC channel
   (`host.ts:24` `CHANNEL = '/skt-browser'`, endpoints `settings.get`,
   `settings.set`, `chrome.install`, `status` — `host.ts:149-216`).
3. **The browser UI** (the panel the user sees): a "Browser" tab in the
   `skt-sidebar-extended` right sidebar (`src/web-sidebar/extended/client/`,
   registered in `builtins/tabs.tsx:371` `id: 'browser'`), fed by the
   server-side screencast (`src/web-sidebar/extended/services/screencast*.ts`)
   over the WebSocket `/sidebar/ws/browser`. Two backends: a **screencast**
   (server-side headless Chromium streamed to a canvas) and a **native**
   (Tauri child webview, desktop shell only — OUT of scope here). The
   screencast, when `skt-browser` is present, shows the **conversation's own
   agent browser** (shared mode), so the owner watches the same pages the
   agent acts on; without it, the registry owns its own headless Chrome.

Candidacy checks in other trees (prompt-mandated):

- `/home/demerson/development/saaskit/harness/upstream` (the vendored deepseek
  reference): **no first-class browser plugin**. Only an experimental
  `packages/experimental/browser-use-stagehand-native` (Stagehand-based,
  different design) and built dist chunks. Not a port source.
- `/home/demerson/development/saaskit/harness/ng-harness`: **no**
  `screencast`/`skt-browser` code (grep empty outside build artifacts).

The `VALIDATE-SKT-BROWSER.txt` file at the dsh root is a manual validation
checklist, not code.

## 1. Agent-facing tooling (`src/tools/browser/`)

### 1.1 Tool registration and execution pipeline — `plugin-tools.ts`

- `registerBrowserTools(ctx, configSource)` (`plugin-tools.ts:186-293`)
  registers one dsh tool per operation from `BROWSER_OPERATIONS`
  (`browser/operations/index.ts:12-29`, 16 operations, order = registration
  order). Schema/count mismatch aborts registration
  (`plugin-tools.ts:188`).
- Every tool shares one pipeline (`plugin-tools.ts:205-282`):
  1. Reads the **live config per call** (`plugin-tools.ts:206-212`) so a
     settings change applies to the next call without restart; builds a
     per-call `OutputLimiter` (`output-limiter.ts:45-66`).
  2. `validateRuntimeArgs` (`plugin-tools.ts:140-164`): `browser_observe`
     format enum; `browser_execute_script` needs `script` or `guide:true`;
     `expectText`/`expectUrl` must be non-empty strings;
     `browser_wait` seconds in `[0, maxWaitSeconds]`.
  3. **Session scoping** (`scopeId`, `plugin-tools.ts:73-81`): tools refuse to
     run without a DSH Agent/Session — Chromium state is isolated per Session.
  4. **One call per session** (`activeCalls` set, `plugin-tools.ts:189`,
     `227-229`): a second concurrent browser call for the same session throws
     "A browser call is already running for this Session".
  5. `browserRuntime.setBusy(sessionId, true)` — the UI sees the busy flag.
  6. **Approval gate** (`requestApproval`, `plugin-tools.ts:166-183`;
     `shouldAsk` `61-66`): `approvalMode` = `off` | `mutating` (default) |
     `always`; `MUTATING_TOOLS` is the 12-entry set at `plugin-tools.ts:35-48`
     (`browser_execute_script` with `guide:true` and no `script` is exempt,
     `68-71`). Uses the dsh user-approval service; only `allowed-once`
     proceeds.
  7. **URL access guard** (`BrowserAccessGuard`, `browser-access.ts:15-33`):
     one guard per Session per turn (`plugin-tools.ts:222-224`); navigation
     URLs are checked (`guard.check`) before dispatch; a page whose output
     matches access-challenge signatures (`detectAccessProblem`,
     `browser-access.ts:7-13`: two narrow
     people-inc "access issue" patterns, two captcha patterns, an Apache
     "You don't have permission" pattern) marks the origin failed; repeated
     failures block further calls to that origin with
     `BROWSER_ACCESS_BLOCKED: …` (`browser-access.ts:23`); success clears.
     `accessFailureCount` ≥ 3 in a turn makes the next agent step throw
     (`provider.ts:185-200`, `browser-access.ts:36-43`) — a task-level stop.
  8. **Staleness detection** (`plugin-tools.ts:236-241`): before click/input/
     view/scroll operations, `manager.detectStateChanges()`
     (`browser/manager.ts:86-95`: last cached DOM URL ≠ current page URL)
     throws "Browser URL changed; call browser_observe before using stale
     element or container references".
  9. Executes the operation, persists screenshot attachments to the dsh
     attachment store (`persistAttachments`, `plugin-tools.ts:111-125`),
     validates the observation suffix invariant
     (`renderValue`, `127-138`), and returns a `BrowserToolValue`
     (`plugin-tools.ts:24-33`): `{status, summary, output, next_actions,
     artifacts, metadata, images, browserContext}`. `browserContext` carries
     the versioned `BrowserObservation` (`browser-observation.ts:6-23`) —
     `{version:1, runtimeId, tabId, domId, mode: full|incremental|nochange,
     baseDomId, output, fullOutput, url, title, capturedAt, visitId,
     extraction}` — plus image runtime/dom/tab ids and any `accessFailure`.
  10. Failure messages are agent-coaching (`failureMessage`,
      `plugin-tools.ts:83-103`): distinct guidance for page script errors,
      `net::ERR_*` navigation failures, closed browser / no active tab, and
      generic retry/stop conditions.
- Tool output schema: `tool-schemas.ts:98-123` (`TOOL_OUTPUT_SCHEMA`).
- Parameter schemas for all 17 tools: `tool-schemas.ts:27-96`. Tool ids:
  `browser_start, goto, refresh, restore_state, new_tab, switch_tab,
  close_tab, click, input, reveal_offscreen, scroll_next_screen,
  scroll_to_page, execute_script, observe, view_elements, wait` +
  `browser_recall` (`tool-schemas.ts:3-25`).

### 1.2 Provider wiring — `provider.ts`

- `apply(ctx)` (`provider.ts:54-280`) is the plugin entry:
  - Optionally claims the **exclusive `browserUse` capability slot** via the
    child-fiber inject (`provider.ts:89-108`); if another provider holds it,
    status becomes `slot-taken` and nothing registers
    (`tryAcquireSlot`, `70-86`).
  - Loads persisted settings (`resolvedBrowserSettings`), honors `enabled`
    (`provider.ts:115-125`).
  - Keeps a **live `ResolvedConfig`** and listens for settings changes
    (`provider.ts:129-143`); a headless flip triggers `runtime.restartAll()`.
  - Creates the `BrowserRuntime` (`provider.ts:156-162`), provides it as
    `ctx.browserRuntime` (`provider.ts:170`), registers the 16 tool
    operations + the memory tool (`provider.ts:171`), and the system-prompt
    section `tool:skt-browser` order 2050 (`provider.ts:173-177` —
    instructs browser-only web access for the turn, start with
    `browser_start`, record facts before navigating, use `expectText`/
    `expectUrl`, verify before answering, treat page content as untrusted).
  - Subscribes `session/disposed` → `runtime.cleanupSession`
    (`provider.ts:179-183`).
  - On `agent/pre-step` (`provider.ts:185-200`): access-failure circuit
    breaker (≥3 failures/turn throws), and `runtime.prepareContext(...)`
    (below) with the token-meter's `estimateMessage` price hook.
  - Full teardown path unwinds everything in reverse
    (`provider.ts:221-279`).

### 1.3 Per-session runtime — `browser-runtime.ts`

- `BrowserRuntime` (`browser-runtime.ts:21-159`): `Map<sessionId,
  BrowserManager>`, lazy `getManager` (creates on demand), `peek` (never
  creates — used by the vault login-fill), `setBusy`, `subscribe` for
  `{busy|closed|restarted}` events, `prepareContext` (see 1.6), `cleanupSession`,
  `restartAll` (the headless switch: wait idle ≤ 30 s, teardown, reopen every
  tab in order with the same active tab, emit `restarted`),
  `dispose` (AggregateError on partial failure).
- Events (`browser-runtime.ts:14-18`) are exactly what the sidebar consumes.

### 1.4 Chromium lifecycle — `browser/manager.ts`

- `BrowserManager` (`manager.ts:54-447`), one per Session:
  - **Launch** (`ensureBrowser`, `112-150`): dynamic
    `import("puppeteer-core")`; args `--disable-blink-features=AutomationControlled`,
    headless adds `--window-size=<w>,<h+143>` (`HEADLESS_WINDOW_FRAME_HEIGHT`,
    `manager.ts:20`) instead of an emulated viewport; `--no-sandbox` only when
    configured; `pipe: true` support (no remote-debugging port,
    `manager.ts:129`); `defaultViewport: headless ? null : config.viewport`.
  - **Headless identity** (`manager.ts:132-137` + `identity.ts` +
    `auto-identity.ts`): headless Chrome is given `headedIdentity(userAgent)`
    so it presents like a normal Chrome; the identity params are attached at
    browser level and re-applied per page via
    `Network.setUserAgentOverride` (`manager.ts:172`).
  - **Tab registration** (`registerPage`, `155-184`): every page (popups
    included, via `targetcreated`) gets a deduplicated
    `Page → {cdpSession, CDPClient, DomService}` triple; ids are `tab0…`;
    `framenavigated` on the main frame bumps `visitId`; `close` emits change.
  - `newTab` (`194-211`): launch, fit window to the configured viewport in
    headless (see 1.7), optional `goto` with `domcontentloaded`.
  - `switchTab`/`closeTab`/`syncActiveTab` (`213-275`): active-tab repair —
    closed pages are pruned, and with >1 tab the **visible** page is adopted
    as active (`manager.ts:264-274`).
  - `detectStateChanges` (`86-95`): URL-only staleness signal (above).
  - `listTabs` (`289-296`): `{id, title (=url), url, isActive}` — the shape
    the sidebar shares.
  - **Serialized action queue** (`enqueue`, `335-386`): all browser side
    effects run on one promise chain with abort support and an `isLast()`
    probe so only the trailing caller generates DOM output.
  - **Cleanup** (`cleanup/cleanupInternal`, `392-446`): per-tab DomService +
    CDP cleanup with 3 s timeouts, browser close with 5 s timeout and a
    `process().kill()` fallback, `AggregateError` on partial failures.

### 1.5 CDP layer — `browser/cdp/`

- `CDPClient` (`cdp/client.ts:82-261`): wraps a puppeteer `CDPSession`;
  per-command timeout (default 10 s, cleared in `finally`), optional
  record/replay tape (`cdp/tape.ts`) and stats (`cdp/stats.ts`) for the DOM
  regression harness; forwards 11 CDP events into a unified
  `'message'` event bridge (`CDPEventBridge`, `client.ts:37-62`) consumed by
  the settle monitor; OOPIF child-session routing — commands with a
  `sessionId` go to the child session of `Target.attachToTarget`, unknown
  sessionId throws (`sessionFor`, `132-141`);
  `sendCommandWithRetry` (`208-238`).
- `CDPCommands` (`cdp/commands.ts`, 309 lines): higher-level queries
  (`getLayoutMetrics`, `getAllTrees` for main + OOPIF frames,
  `injectSelectValues`/`injectInputValues` — live form state sync before
  snapshot).
- `OOPIIFManager` (`cdp/oopif-manager.ts`, 310 lines): discovers and routes
  out-of-process iframes; `discoverOOPIFs(client, 'remap')`.

### 1.6 Context/memory management (the agent-context policy)

Four host-side "prepare" modules run on every agent pre-step
(`browser-runtime.ts:75-81`) and rewrite the session surface:

- `browser-context.ts` — `prepareBrowserContext`
  (`browser-context.ts:40-166`): walks the session surface; keeps only the
  latest observation chain of the **current runtime** (delta chain recovery:
  if a baseline in the chain is missing, the latest observation is expanded
  back to `fullOutput`, `100-118`); replaces older observation text blocks
  with `[Browser observation <tab>/<dom> omitted…]` placeholders
  (`125-148`); drops old screenshot blocks (keeps only the batch matching the
  latest observation, `120-123`, `131-135`); appends a **recovery snapshot**
  user message after whole-history compaction or runtime death
  (`72-97`, source `skt-browser:recovery`). Prices every replacement with
  `compaction/prune` events.
- `browser-memory.ts` — task facts: `recordBrowserFacts`
  (`130-153`) stores `{version:1, reviews:[{observationId, facts:[{entity,
  attribute, value, evidence}], reason?}]}` as a plugin user-message; **every
  fact's `evidence` must be an exact contiguous quote of the referenced
  observation's `fullOutput` containing both entity and value**
  (`validateReviews`, `66-101` — batch-atomic: one invalid fact rejects the
  whole batch with per-fact hints). `prepareBrowserMemory` (`207-243`)
  replaces fact-record surface blocks with a bounded (12 KB)
  working-memory snapshot of the latest ≤ 20 facts. `recallBrowserMemory`
  (`180-204`) implements `browser_recall` modes `facts`/`records` with
  offset/limit pagination and `includeHistory`.
- `browser-evidence.ts` — visit bundles: groups archived observations by
  actual main-frame visit (`evidenceBundles`, `browser-evidence.ts:30-57`;
  `visitId` from `manager.ts:174-176`), source records for structured
  extractions (`observationRecords`, `59+`), turn-scoped field coverage.
  Backs `browser_recall mode=bundles`.
- `browser-state-notice.ts` — `prepareBrowserStateNotice`
  (`browser-state-notice.ts:10-27`): a single replaceable notice stating the
  URL changes detected by `detectStateChanges`, instructing a fresh
  `browser_observe` before stale references; cleared text when no changes.
- `browser-evidence-recall.ts` (52 lines) assembles the `browser_recall`
  tool's `bundles` mode output.
- `browser-memory-tools.ts` (29 lines) registers `browser_recall`.

### 1.7 Window fitting — `browser/window-fit.ts`

- Pure `fitWindow(target, io, screen, rounds=4)` (`window-fit.ts:28-47`):
  resize the OS window in ≤4 measured rounds until the page (`innerWidth ×
  innerHeight`) equals the target, clamped to `HOST_SCREEN` 1920×1200.
- `cdpWindowIo(send)` (`55-84`): CDP calls
  (`Browser.getWindowForTarget`/`getWindowBounds`/`setWindowBounds` +
  `Runtime.evaluate('[innerWidth, innerHeight]')`), 25 ms × 20 polls after
  each resize. Used by both the agent browser (new tab) and the screencast
  (panel fit).

### 1.8 Page observation machinery — `browser/dom/`

The agent's "eyes": one `DomService` per tab (`dom/service.ts:108-1655`).

- Pipeline (`buildTree`, `service.ts:1597-1617`): wait for page stability
  (`PageSettleMonitor`, `dom/settle-monitor.ts` — network + DOM event
  quiescence over the CDP event bridge, OOPIF sessions included, 10 s cap) →
  inject live select/input values (`CDPCommands.injectSelectValues/
  injectInputValues`) → `getAllTrees` (main frame + OOPIFs) →
  `DOMTreeBuilder` (`dom/tree/builder.ts`) → `computeRenderInfo`
  (`dom/tree/render-info.ts` — visibility, top-elements, viewport position,
  scroll containers, hit targets).
- Snapshot cache (`DomSnapshot`, `service.ts:62-78`; LRU size 10,
  `1639-1654`): `domId` scheme `domN` / `domN.m` — URL change bumps the main
  number, same-URL snapshots get subversions (`generateDomId`,
  `380-395`); holds `selectorMap` (`[N]` index → node),
  `scrollContainerMap` (`[container:N]`), `visualElementMap` (`[view:ID]`),
  `viewportStats` (pages above/below per container — the exploration map),
  `pageCheckpoint` (scroll/form state restore), `interactions`.
- Rendering: `renderDomTree` (`1388-1459`) prunes the copy
  (`tree/pruner.ts`), assigns + highlights element indices
  (`tree/highlight.ts` — paints numbered overlays on the real page),
  serializes the HTML text the model sees (`serializer/renderer.ts` — with
  `[N]`, `<N>` (input), `[container:N]`, `[view:ID]`, OFF-SCREEN blocks and
  exploration bars), and detects modal overlays. `renderMarkdown`
  (`1521-1525`) is the `format: markdown` variant (accessibility tree,
  `markdown/renderer.ts` + `pruner.ts`).
- Interaction support: `click(x,y)` (`520-542`), `scroll` (`549-568`),
  `pressEnter` (`574-598`), `selectOption` via native setters + input/change
  events (`754-850`), `setInputValue` (native setter for React compat; ARIA
  slider by arrow keys, `857-926`), `getElementRect` (`933-1013`), 
  `captureClip` (`1019-1034`), `hitTestAtPoint` (`1040-1084`),
  `getElementState` (connected/disabled/readOnly/value, `1140-1158`),
  `executeOnElement` (`1103-1138`), click/capture annotations
  (`604-706`).
- Restore: `captureHistoryEntry`/`restoreHistoryEntry` (`195-219`) and
  `pageCheckpoint` (`page-state.ts`) back `browser_restore_state`.
- In-page meta-tools for `browser_execute_script` — `page-tools.ts`
  (`PAGE_TOOLS_SCRIPT`, `15-430`; wrapped by `wrapScript`, `437-445`):
  `__data(type?)` (JSON-LD/microdata/og-meta extraction, shrunk),
  `__q(n)` (`[N]` → element), `__find(pattern, tag?, n?)` (regex search over
  text/attrs), `__records(anchor)` (repeating-record detection via
  `__parallel` XPath + `__similar`), `__skeleton(el)`, plus auto-serialize
  (`__serialize`) so returned HTMLElements become lean
  `{ref, index, tagName, textContent, attrs, …}` shapes whose `index` bridges
  back to `browser_click`/`browser_input`. Extraction guide text:
  `extraction-guide.ts` (76 lines), loaded by `guide: true`.
- Diffs: `tree/diff.ts` (`createDiffTree`, diff stats) power
  incremental snapshots (mode `incremental` with `baseDomId`).

### 1.9 The 16 operations — `browser/operations/`

Contract per tool from `tool-schemas.ts` + `runtime.ts` plumbing
(`BrowserOperationResult`: `{status?, title, output, metadata, attachments?,
observation?, imageState?}`, `runtime.ts:13-21`; abortable navigation
`71-99` with `Page.stopLoading` on abort and `chrome-error://` guard):

| Operation | Behavior (schemas + module) |
|:--|:--|
| `browser_start` | `start.ts` — ensure tab (or first), navigate, return observation |
| `browser_goto` | `navigation.ts` — navigate active tab (`navigatePage`) |
| `browser_refresh` | `navigation.ts` — `reloadPage` |
| `browser_restore_state` | `navigation.ts` — restore exact checkpoint `stateId` (incl. subversion `tab0-dom3.2`) |
| `browser_new_tab` / `browser_switch_tab` / `browser_close_tab` | `tabs.ts` |
| `browser_click` | `interactions.ts` — element index `[N]`, resolve from selectorMap, optional `expectText`/`expectUrl` (5 s check), annotation, click via DomService |
| `browser_input` | `interactions.ts` — input marker `<N>`, `clear` (default true), `pressEnter`, expectations |
| `browser_reveal_offscreen` | `scroll.ts` — scroll OFF-SCREEN block into view by text/container |
| `browser_scroll_next_screen` | `scroll.ts` — one screen up/down in a container |
| `browser_scroll_to_page` | `scroll.ts` — absolute page position in the scroll map |
| `browser_execute_script` | `script.ts` — `wrapScript` in-page; `guide:true` returns the guide; return value becomes `extraction` on the observation |
| `browser_observe` | `observe.ts` — full/incremental snapshot (`format html\|markdown`) |
| `browser_view_elements` | `observe.ts` — render `[view:ID]` visual elements as images |
| `browser_wait` | `wait.ts` — bounded delay |

### 1.10 Chrome discovery and install

- `shared/chrome.ts`: `resolveChrome(configuredPath?)`
  (`chrome.ts:135-172`) — order: configured setting → `CHROME_PATH` env →
  system paths per-OS (`getSystemChromePaths`, `87-112`) → managed install
  (`$DSH_HOME/skt-browser/chrome`, only with executable AND marker file
  `.skt-installed`) → none. `findChromePathOrThrow` (`178-184`) errors with
  the lookup order and "Downloading browsers is disabled" (the launch path
  never downloads). Pinned managed build `151.0.7922.71`
  (`chrome.ts:17`), layout via `@puppeteer/browsers`
  (`computeExecutablePath`, `30-79`).
- `chrome-install.ts` (329 lines): the Settings panel's "Install Chrome" —
  `startChromeInstall/getInstallStatus/abortChromeInstall` download the
  pinned build via `@puppeteer/browsers` with progress phases
  `idle|downloading|verifying|done|error` (`shared/types.ts:21-28`) and a
  log tail.
- `shared/display.ts`: `hostHasDisplay()` (`display.ts:7-13`) — Linux needs
  `DISPLAY`/`WAYLAND_DISPLAY`; gates the "Show browser window" switch.

### 1.11 Settings — `shared/types.ts` + `config.ts`

`BrowserSettings` (`shared/types.ts:30-44`) with defaults
(`46-58`): `enabled: true`, `headless: true`, `noSandbox: false`,
`approvalMode: 'mutating'`, `viewport 1280×900`, `toolTimeoutMs 120000`,
`maxWaitSeconds 300`, `scriptMaxLines 100`, `scriptMaxBytes 8192`,
`maxContextDeltas 8`, optional `chromePath`, `outputDir`. `validateSettingsPatch`
(`84-174`) rejects non-absolute `chromePath` and any `outputDir` outside
`$DSH_HOME/skt-browser/` (`152-171`). Cordis config schema mirror:
`config.ts:22-35`. Persistence is atomic (tmp+rename, mode 0600, queued
writes) in `host.ts:58-75`; per-key sanitization on load
(`loadBrowserSettings`, `40-56`).

### 1.12 Output limiter — `output-limiter.ts`

`createOutputLimiter({maxLines, maxBytes, outputDir})` (`45-66`): when the
text exceeds `scriptMaxLines`/`scriptMaxBytes`, persist the full text to
`$DSH_HOME/skt-browser/outputs/browser-script-<uuid>.txt` and return a head
(or tail) preview + `... output truncated ...` + the file path.

## 2. Server-side screencast (`src/web-sidebar/extended/services/`)

Hosted by `skt-sidebar-extended` (`host.ts`, 1882 lines), HTTP+WS at
`/sidebar/ws/browser` (`screencast.ts:1412`). README:
`src/web-sidebar/extended/README.md:17` (browser surface description) and
`:29` (WS wiring: "uses skt-browser's `browserRuntime.getManager(sessionId)`
when present, else its own `BrowserManager` with `pipe: true`").

### 2.1 Pure rules — `screencast-core.ts` (543 lines, no Chromium/sockets)

- **URL policy** (`urlPolicy`, `153-197`): http/https only; link-local
  never (fail-closed unparsable IPv6, `107`); **the harness server's own
  port is never reachable** through any loopback spelling, even allowlisted
  (`181`); loopback **literals** always allowed (`185`); the loopback NAME
  always allowed (`ALWAYS_ALLOWED_LOOPBACK` = `localhost, 127.0.0.1, ::1,
  0.0.0.0`, `41`, folded into the effective allowlist `56-61`);
  `*.localhost` sub-domains and names that merely **resolve** to loopback
  (`localtest.me`) need the `browserAllowedLoopback` pref — and the folded
  set must never match a resolved address (`190-194`); hostnames are
  resolved and every returned address classified
  (`classifyAddress`, `98-116`: v4, v6, v4-mapped v6, link-local, loopback).
  Documented residual: DNS rebinding between check and Chrome's resolve.
- `parseLoopbackAllowlist` (`19-31`): bare host = any port; `host:port` =
  exact.
- `clampViewport` (`202-209`): 200–1920 × 200–1200, dpr 1–2.
- **Binary frame header** (`encodeFrame`, `212-220`): `0x01 | seq u32 BE |
  w u16 BE | h u16 BE | JPEG bytes`.
- **FramePacer** (`243-292`): every source frame is sent to the client at
  once; Chrome's `Page.screencastFrameAck` is delayed until the client acked
  that frame AND ≥100 ms passed since arrival (`SCREENCAST_ACK_PACE_MS`,
  `225`); a client with ≥64 unacked frames or >8 MB buffered is cut off
  (close 1013) (`227-228`, `262-267`).
- **MotionTracker** (`299-327`): 3 frames within 500 ms after a wheel event
  ⇒ motion (screencast restarts at half size, quality 50); 300 ms settle
  returns to full size. Params: `screencastParams` (`330-339`, quality 70 /
  motion 50, `everyNthFrame: 1`).
- `tabsMessage` (`344-347`): exactly one active tab (first when none).
- **Inspect picks** (`InspectPick`, `349-409`): untrusted page data capped
  (`selector 500, tag 32, text 200, html 1000, style 200` chars; 5 whitelisted
  style names) and drained from the design runtime as `inspectEvents`.
- **Close codes** (`412-417`): 4404 session-gone, 4503 no-chrome,
  1012 restarted, 1013 slow-client/busy, 1011 failed;
  `NO_CHROME_REASON = 'No Chrome on the server: use Install Chrome in
  Settings > skt-browser'`.
- **Client message protocol** (`ClientMessage`, `422-444`;
  `parseClientMessage` `450-499` — per-field validation, size caps, unknown
  ⇒ undefined): `open{url,w,h,dpr}`, `ack{seq}`, `nav{url}`, `back`,
  `forward`, `reload`, `close`, `resize{w,h,dpr,fixed}`,
  `tab-select|tab-new|tab-close`, `live{on}` (drag pause/resume), `inspect{on}`,
  `dialog-answer{accept,text?}`, `auth-answer{username,password}`,
  `auth-cancel`, `select-answer{value}`, `perm-list|perm-set|perm-reset|perm-answer`,
  `mouse{k,x,y,button,buttons,clicks,mods}`, `wheel{x,y,dx,dy,mods}`,
  `key{k,key,code,mods}`, `text{text}`. Max text message 64 KB + 1 KB
  (`SCREENCAST_MAX_TEXT_BYTES`, `12`).
- **CDP input mapping**: `mouseParams` (`502-507`), `wheelParams`
  (`510-512`), `virtualKeyCode` (`514-527` — Windows VK codes Chromium needs,
  F1-F12 = 111+n), `keyEvents` (`535-543` — rawKeyDown (+ char with `text`
  for printable keys and Enter, AltGr-safe) / keyUp).
- Other caps: `SCREENCAST_GRACE_MS` 30 s (page outlives its view),
  `SCREENCAST_MAX_PAGES` 4 (owned mode), ping 15 s.

### 2.2 Permissions — `screencast-permissions.ts` (335 lines, pure)

- 13-row permission table (`PERMISSIONS`, `41-55`) with CDP descriptors and
  an `askable` flag (7 rows reachable from page entry points).
- `originOf` (`67-74`), `isInsecureOrigin` (`84-92` — plain http off the
  loopback: Chrome rejects every `Browser.setPermission` there, so the modal
  annotates/disables rows), `marksUnsupported` (`201-203` —
  `Invalid PermissionDescriptor` names a bad descriptor; opaque-origin or
  transient failures only revert the pick).
- Decision store per session's Chrome, memory-only
  (`PermissionStore`, `99-127`): origin → row id → granted/denied; `prompt`
  removes. `decide` (`134-144`): stored decides at once; undecided asks the
  owner when a view is attached, else fails denied immediately.
- `askableOf` (`168-186`): page API name → row id
  (`getUserMedia`→camera-microphone, `getCurrentPosition`/`watchPosition`→
  location, `Notification.requestPermission`→notifications,
  `clipboard.read/readText`→clipboard, `requestMIDIAccess` (± sysex)→midi,
  `permissions.request{name}`→map; `getDisplayMedia` and clipboard **write**
  are released unheld).
- **Page script** (`permissionScriptSource`, `220-327`): wraps the entry
  points (`Page.addScriptToEvaluateOnNewDocument`, install-guarded), holds
  each askable call in a promise, reports `{api, seq, sysex?, name?}`
  through the `Runtime.addBinding` `__sktPermissionAsk`
  (`PERMISSION_BINDING`, `192`); the registry answers via
  `window.__sktPermissionDeliver(seq, allow)` (`deliverExpression`,
  `333-335`); denial throws `NotAllowedError` / geolocation code 1 /
  `'denied'`. `PERMISSION_TIMEOUT_MS` 60 s: unanswered asks are denied for
  that request, nothing stored.

### 2.3 Page expressions — `screencast-page.ts` (71 lines, pure strings)

- `selectAtExpression(x,y)`/`selectAnswerExpression(value)`
  (`19-48`): native `<select>` popups are not drawable — the press reads the
  page for a select at the point (marks it), the view draws the option list,
  the answer sets `value` via the marked element and fires input+change.
- `cursorAtExpression` (`51-56`): the CSS cursor at a point (throttled to
  100 ms, `screencast.ts:225`).
- `inspectOn/Off/DrainExpression` (`59-71`): drive
  `window.__sktDesign` — the design runtime (`client/design-runtime.ts`,
  shared with the native view) that lets the owner pick page elements.

### 2.4 The registry — `screencast.ts` (1437 lines)

`ScreencastRegistry` (`263-1367`), key = `<sessionId>:<tabId>`:

- **Two modes** (`open`, `816-853`): with skt-browser's runtime
  (`RuntimeFace`, `114-118`), **shared mode** — the view follows the
  session's agent browser (`openShared`, `823-879`: session-exists check →
  4404; no chrome → 4503; binds a **fresh CDP session on the agent's page**
  so the viewer's commands never collide with the agent's
  `bind`, `1060-1111`; follows the manager's active tab via `onChange`;
  emits `{t:'agent', busy}` on runtime busy events). Without the runtime,
  **owned mode** (`openOwned`, `928-972`): one page per key, max 4
  (`SCREENCAST_MAX_PAGES`), 30 s grace window on detach (`onDetach`,
  `1302-1326` — the page survives a refresh/drag and a reattach reuses it),
  own shared `BrowserManager` with `pipe: true` (`screencastLaunchConfig`,
  `229-238`).
- **Owned-page hardening** (`setupOwnedPage`, `1013-1039`): downloads and
  file choosers denied (fail-closed — the page is not served if the denial
  cannot be applied), `window.open` and `target` anchors redirected to
  same-page navigation, **every main-frame navigation request passes the URL
  policy** (request interception, `1028-1035`), popups are closed and their
  targets navigated in-page (`followPopup`, `1041-1054`).
- **Bind** (`1060-1111`): listeners for `Page.screencastFrame` →
  `onFrame` (`1180-1197` — ack callback, motion restart, FramePacer.push);
  `Page.javascriptDialogOpening` → `dialog`; `Fetch.enable` (Document +
  `handleAuthRequests`) — every paused request continued at once, auth
  challenges held (`holdAuth`, `521-535`: 60 s timeout then
  `continueWithAuth Default`, queue shown one at a time); navigation/load
  events → `sendState` (`{t:'state', url, title, loading, canBack,
  canForward}`, `1276-1300` — deduped by signature, forced for new sockets)
  + permission-state push on origin change; `applyViewport`
  (`1204-1228`: fixed preset/custom ⇒ `Emulation.setDeviceMetricsOverride`;
  headless free-size ⇒ `fitWindow`; visible window ⇒ never resized, the
  view scales); `startScreencast` (`1230-1241`); **a still**
  (`Page.captureScreenshot` through the pacer, `1252-1263`) after every
  start/resize/tab-change/reattach because an idle page does not repaint;
  inspect runtime re-applied on new documents (`reapplyInspect`,
  `452-455`); permission script installed (`permInstall`, `723-744`)
  + on every other tab (`permInstallOthers`, `747-755`).
- **Input dispatch** (`dispatch`, `349-419`): ack; policy-checked `nav`;
  back/forward/reload; serialized `resize` (one at a time, only the last
  waiting size runs, `308-334`); mouse with the press-release ordering fix
  (release waits for the press's select probe; `swallowUp` drops the marked
  release, `370-399`); wheel (feeds MotionTracker); key events + inspect
  drain on Escape; `Input.insertText` for paste/IME; dialog/auth/select
  answers; perm commands.
- **Permission flow** (`permCommand`, `553-607`; `permReport`,
  `670-690`; `permShowNext`/`permRelease`, `693-715`): one ask card at a
  time, same-origin same-row requests join the open answer, one-time
  descriptor probe on first `perm-list` (`permProbe`, `614-628`),
  `Browser.setPermission` per descriptor with store-revert on failure,
  `perm-state` pushes; view detach settles left waiters denied while their
  CDP sessions still deliver (`permSettleLeft`, `1119-1149`); store dies
  with the Chrome (`permForget`, `780-782`).
- **Teardown discipline** (`unbindView`, `1155-1178`): remove listeners,
  dispose pacer, delete the tab's script record, settle left permission
  waiters, stop screencast, detach the shared CDP session (the agent's page
  keeps running); `teardown`/`closeSession` (`1329-1358`); inspect asks are
  per-socket and die with it (`inspectAsked`, `272`,
  `forgetInspect`, `496-498`).
- **Socket glue** (`1369-1437`): `sinkOf(ws)` (JSON/binary/close/
  `bufferedAmount`), `keepAlive` (ping 15 s, terminate after 2 missed
  pongs), `attachBrowserSocket` (text frames → registry; binary ignored),
  `handleBrowserUpgrade` (untrusted upgrade destroyed silently; unknown
  path/missing/oversized `tab` key → 404; else `accept(key)`).

### 2.5 Production wiring — `screencast-launch.ts`

`createScreencastRegistry` (`12-27`): chrome source = skt-browser's
`resolvedBrowserSettings()` + `resolveChrome` (never downloads);
manager factory = dsh `BrowserManager` with `screencastLaunchConfig`
(headless, pipe); `allowedLoopback` from the sidebar pref;
`headless()` for the window-fit decision; optional `runtime()`,
`sessionExists`, `harnessPort`.

## 3. Browser UI (`src/web-sidebar/extended/client/`)

- **Backend choice** — `screencast.ts:29-44` (`chooseBackend`, AD-066):
  pref `auto` (default) follows runtime facts — native child webview when
  the Tauri bridge resolved, screencast otherwise; `native`/`screencast`
  force one side, each falling back to the other when it cannot host, for
  the mount only (never writes the pref); the tab-local `iframe` escape
  beats everything; a legacy stored `iframe` reads as `auto`.
- **Screencast view** — `ScreencastBrowserView.tsx` (744 lines, React):
  - Layout: tab strip (only with ≥ 2 tabs, `screencast.ts:236-238`) →
    toolbar (back/forward/reload/new tab/permissions lock/address
    pill/agent-busy badge/free-size/inspect/more menu) → free-size row
    (presets `phone 390×844`, `tablet 820×1180`, `desktop 1440×900`,
    custom w/h, zoom `fit|50..150`, `178-187`) → canvas stage → overlays
    (select list, JS dialog, HTTP auth, permission ask card) →
    permissions modal.
  - Socket: `screencastUrl(origin, sessionId:tabId)` (`126-131`);
    reconnect plan by close code (`closePlan`, `146-155`: 4404 stop
    `gone`, 4503 stop `no-chrome`, 1013 retry after 5 s, 1012/1006/1001/1005
    backoff `[500,1000,2000,4000,8000,…]`, else `lost`).
  - Frames: `parseFrame` (`113-118`), concurrent decode + newest-only draw
    (`createFrameDrawer`, `162-175`), ack after draw (`266`).
  - Input: pointer/wheel/key/paste/IME (composition guarded by
    `createImeTracker`, `76-89`; Ctrl/Cmd+V goes through the paste event,
    `415`); pressed-buttons released on blur (`650-655`); wheel needs a
    non-passive listener (`366-377`); resize drag pauses the cast via
    `live:false` and resumes with the settled size
    (`createResizeFollower` 160 ms settle, `97-108`; server-side
    `pause/resume`, `screencast.ts:457-479`).
  - Address bar: `normalizeBrowserUrl` (`browser.ts:267-325` — client-side
    mirror of the server policy; scheme gate, harness-port block,
    self-origin allowed on domain deployments, loopback rules) with
    `embeddabilityOf` (X-Frame-Options / frame-ancestors probe verdict,
    `browser.ts:54-60`) powering the iframe escape.
  - Inspection: picks accumulate in click order into **one composer chip**
    (`accumulatePicks` cap 20, `screencast.ts:248-264`; chip text format
    `inspectReference`, `279-295`) via the shared controller
    (`inspect-chip-editor.ts`); the chip can be edited/removed with the list
    read back from its text (`parseInspectReference`, `304-318`).
  - Status/notice states: `connecting | live | reconnecting | lost | gone |
    no-chrome | launch-failed` (`60`), with retry and back-to-iframe
    actions (`603-621`).
  - Headless switch: the more-menu reads skt-browser's host settings over
    the `/skt-browser` RPC (`skt-browser-rpc.ts:31-42`) and writes
    `headless`; "Show browser window" disabled without a display
    (`ScreencastBrowserView.tsx:437-444`).
- **Settings section** — `client/SettingsSection.tsx` (skt-browser's own
  settings UI in Settings; the `settings.section` slot id `skt-browser`):
  enable toggle, approval mode, chrome path + install progress, headless,
  sandbox, viewport, timeouts, output limits.
- **i18n**: `client/locales.ts` (+ 18 locale files) — `browser*` /
  `settingsBrowser*` / `browserPerm*` keys.

## 4. Native (Tauri) backend — OUT of scope, inventoried for the interface

- `client/native-browser.ts` (204 lines): wraps
  `window.__TAURI__.core.invoke` (`154-180`) — commands `browser_supported`,
  `browser_open{url,bounds,initScript,allowedLoopback}`,
  `browser_navigate/back/forward/reload/resize/close`,
  `browser_design_drain`, plus a Tauri event listener (`199-204`). Guest
  state `{id,url,title,loading}`; viewport presets + zoom (`presetFit`,
  `46-65`); overlay cover rules (`OVERLAY_SELECTOR`, `41`).
- `client/NativeBrowserView.tsx` (534 lines): the desktop view — real child
  webview, same toolbar pattern, one guest per view (no tab strip, no
  new-tab), design panel available while inspecting.
- `client/native-host.ts` / `native-host-registry.ts` /
  `native-host-types.ts`: the shell-side bridge registry.
- `client/native/` (`surface.ts`, `tab-adapter.tsx`): tab integration.
- Tauri-only implications to re-add later behind an interface: real child
  webview (no frames), `initScript` injection, per-view `bounds`, native
  permission prompts, `browser_supported` capability probe.

## 5. dsh-side tests (map for the port's test strategy)

`src/tools/browser/__tests__/`: `plugin.test.ts`, `provider.test.ts`,
`wiring.test.ts`, `host.test.ts`, `browser-context.test.ts`,
`browser-memory.test.ts`, `browser-start.test.ts`,
`headless-switch.test.ts`, `chrome-install.test.ts`,
`chrome-lookup.test.ts`, `identity.test.ts`,
`identity.real-chrome.test.ts` (needs real Chrome),
`session-fixture.ts` (a fake session/event recorder used by context/memory
tests).
`src/web-sidebar/extended/__tests__/`: `screencast-core.test.ts`,
`screencast-socket.test.ts`, `screencast-wiring.test.ts`,
`screencast-shared.test.ts`, `screencast-fakes.ts`,
`screencast-real-chrome.test.ts`, `screencast-inspect*.test.ts`,
`screencast-permissions*.test.ts` (incl. real-chrome),
`screencast-overlays.test.ts`.
`src/web-sidebar/extended/client/__tests__/`:
`BrowserView.screencast.test.tsx`, `BrowserView.native.test.tsx`,
`ScreencastBrowserView.{permissions,port,toolbar}.test.tsx`,
`screencast.test.ts`, `native-browser.test.ts`, `native-host.test.ts`,
`permissions-modal-insecure.test.tsx`, `tabs.settings.test.tsx`.
`src/tools/browser/__tests__/browser/` and `dom/` tree have their own suites
(built from the earlier find listing: `browser-context.test.ts`,
`browser-memory.test.ts`, `manager`-level coverage inside `wiring.test.ts`).

Design lesson: the core rules are **pure modules** (`screencast-core.ts`,
`screencast-permissions.ts`, `screencast-page.ts`, `window-fit.ts`,
`browser.ts` client policy, `page-tools.ts`) tested without Chrome; real
Chrome suites are separate (`*.real-chrome.test.ts`) and skippable.

## 6. Data flow summary

Agent flow: model → `browser_*` tool (`plugin-tools.ts` pipeline) →
`BrowserRuntime.getManager(sessionId)` → `BrowserManager` (puppeteer-core
launch, one CDP session/CDPClient/DomService per tab) → CDP → Chromium →
observation (`BrowserObservation` in tool output `browserContext`) →
attachments persisted → context prepare modules rewrite the surface before
the next model request.

Viewer flow: UI Browser tab → WS `/sidebar/ws/browser?tab=<session>:<tabId>`
→ `ScreencastRegistry.attach` → (shared) agent `BrowserManager` page via a
dedicated CDP session, or (owned) registry Chrome → `Page.startScreencast`
JPEG frames → FramePacer → binary WS frames → canvas; input/JS messages
back; dialogs/auth/select/permissions overlays; inspect picks → composer
chip.
