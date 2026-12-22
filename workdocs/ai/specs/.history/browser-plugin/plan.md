# Browser plugin port (`@decaf-ts/harness-browser` ← dsh `skt-browser`)

**Approved**: not yet — human review pending (spec-only task; approval happens
on the spec, before any build batch starts).

**Status (2026-12-21)**: superseded for its backend scope by
`workdocs/ai/specs/features/browser-backend/` (`REPORT.md`, "Previous browser-plugin plan - kept,
changed, dropped"), which covers B1-B7 and the panel's no-Chrome/install slice. That spec is
approved but not built yet (its `checks.md` Handoff: "no source file edited";
`plugins/browser/src/backend/index.ts` is still an `export {}` stub). The panel of B8 exists in
`plugins/browser/src/ui/`. This plan stays as the reference for the remaining client items (B9);
it is not rewritten here.

Reference: `analysis.md` beside this file — the full dsh inventory with
file:line citations. All dsh paths below are
`/home/demerson/development/saaskit/harness/dsh/…`, read-only.

## Problem

The decaf harness has no way for an agent to operate a real browser and no way
for the user to watch or drive the pages the agent is on. Web tasks that need
login, JS rendering, clicking or scrolling are impossible for the agent today,
and interactive-website work that the model fakes (guessing URLs from training
data) cannot be verified. The dsh harness solved this with `skt-browser`: 17
agent tools over a per-session Chromium, a session-scoped context/memory
policy, and a live browser panel (server screencast) where the owner watches
and acts on the same pages with no lock.

When this ships: an agent can open, inspect, click, input, scroll, script and
recall state from a real Chromium isolated per harness session (guarded by
approval, URL policy and access-challenge detection), and the user sees the
conversation's own browser live in a right-side shell panel — canvas
screencast, address bar, tabs, device sizes, dialogs, sign-in, site
permissions and element inspection into the composer.

Scope fixed by the owner: **IN** the screencast, the skt-browser tooling, and
the browser UI panel. **OUT for now** anything Tauri/native (§ Differences).
The browser is served independently (its own plugin, own backend routes) and
plugged into a UI **slot** of the harness frontend, never hard-wired into a
page.

## What "skt browser" is (one paragraph)

A dsh provider (not a package or CLI): agent browser tools
(`src/tools/browser/`), a host RPC/settings surface (`host.ts`,
`/skt-browser`), and the browser tab of the `skt-sidebar-extended` right
sidebar fed by the server screencast (`src/web-sidebar/extended/services/screencast*.ts`,
WS `/sidebar/ws/browser`). Two viewer backends: the screencast (server-side
headless Chromium streamed to a canvas; shows the conversation's own agent
browser when skt-browser is present) and a Tauri child-webview (desktop only —
out of scope). Full inventory: `analysis.md` §0.

## Shape

Reuse before building: puppeteer-core's CDP plumbing and the harness's
existing plugin surface (`HarnessBundle.register(BundleContext)`,
`ctx.tools.register`, `ctx.registerController`, `ctx.enableSse` — `src/plugins/types.ts`),
the SlotRegistry shell slots (`src/ui/slots/registry.ts`,
`app.config.ts:30-36` declares `shell.*` kind `single`), the page-slot glue
(`page-slots.service.ts`), and the plugin-settings frontend registry
(`plugin-settings.registry.ts`). All outcome rules (URL policy, pacing,
permissions decisions, input mapping) run in pure modules under
`plugins/browser/src/shared` and `src/backend` where the repo's tests reach
them — mirroring dsh's pure-rules split (`screencast-core.ts`,
`screencast-permissions.ts`, `window-fit.ts`).

**The path (agent side)**

1. model turn → harness tool registry → `browser_*` tool (`plugins/browser/src/backend/tools/`, new)
   — validates args, scopes by session id, one call per session, approval
   gate, URL access guard, staleness check, dispatches the operation
2. tool → `BrowserRuntimeService` (`src/backend/services/`, new) —
   per-session `BrowserManagerService` (`@service`), lazy Chromium launch
   (puppeteer-core, pipe transport, headless identity), tab registry, one
   CDP session / CDP client / DOM service per tab, serialized action queue
3. operation → CDP → Chromium — observation (`BrowserObservation`:
   `runtimeId/tabId/domId/mode/baseDomId/output/fullOutput/visitId`)
   rendered from the DOM snapshot pipeline (tree builder → pruner →
   highlight/selector map → serializer with `[N]`, `<N>`, `[container:N]`,
   `[view:ID]` markers)
4. out: tool result carries `browserContext` metadata persisted on the
   session event log; `browser_recall` reads that log (facts, visit bundles,
   archived observations); screenshot attachments persist through the
   harness attachment store

**The path (viewer side)**

5. browser panel (`plugins/browser/src/ui` → mounted in the frontend
   `shell.right` slot) opens the viewer stream
6. `BrowserController` (`src/backend/http/`, new) — `@Sse` stream per
   `<sessionId>:<viewId>`: state/tabs/frames/control events; input and
   commands return over REST POST routes
7. registry (`src/backend/services/screencast/`, new) binds the view to the
   session's agent browser when it exists (shared mode, dedicated CDP
   session), else to its own headless `pipe: true` Chromium (owned mode, max
   4 pages, 30 s grace) — `Page.startScreencast` JPEG frames paced to the
   client, URL policy on every navigation, dialogs/auth/select/permissions
   held and answered, inspect picks drained to the composer

```mermaid
sequenceDiagram
    participant M as Model turn
    participant T as browser_* tools
    participant R as BrowserRuntimeService
    participant C as Chromium (per session)
    participant V as Browser panel (shell.right)
    participant K as BrowserController (SSE + REST)
    M->>T: 1. browser_goto url
    T->>R: 2. manager(sessionId)
    R->>C: 3. CDP navigate + observe
    T-->>M: 4. observation in browserContext
    V->>K: 5. open view session:view
    K->>R: 6. bind shared manager tab (own CDP session)
    C-->>K: 7. JPEG frames (paced)
    K-->>V: 7. SSE frames + state
    V->>K: input (REST POST)
```

**New:** one persisted model `BrowserSettings` (settings + defaults) and the
session event log gains `browserContext` metadata on browser tool results
(no new tables otherwise — managers, tabs, permissions decisions, view
states are all in-memory and die with the process or the session, exactly
like dsh).

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "browser capability" does not exist yet; `browserUse` becomes an exclusively-claimed capability id (one provider) — nothing branches on it today |
| stored data | nothing to migrate; `BrowserSettings` model is new; `browserContext` is additive metadata on tool-result events |
| readers | settings menu gains a "Browser" entry (`plugin-settings.registry.ts`); `shell.right` may render the browser panel entry beside page-contributed parts |
| `PARITY.md` | new §4.1 subsection (see Parity impact) |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /browser/settings` | — | `{settings, defaults, display}` | 200; 404 plugin disabled | harness client |
| `PUT /browser/settings` | `{settings}` patch | `{settings}` | 200; 422 per-field; 404 | harness client |
| `POST /browser/chrome/install` | — | `{started}` | 202; 409 in-flight | harness client |
| `GET /browser/chrome/status` | — | `{chrome, install, activeSessions}` | 200 | harness client |
| `GET /browser/view/:sessionId/:viewId/stream` (SSE) | — | `state`, `tabs`, `agent`, `frame`, `dialog`, `auth`, `select`, `cursor`, `inspect`, `inspect-pick`, `perm-*`, `error` events | 200 stream; 404 session gone (4404 semantics); 4503 no chrome; 1013-retry busy | harness client (auth-gated like every controller) |
| `POST /browser/view/:sessionId/:viewId/:command` | command JSON (`nav`, `back`, `forward`, `reload`, `resize`, `tab-*`, `live`, `inspect`, `dialog-answer`, `auth-answer`, `select-answer`, `perm-*`, `mouse`, `wheel`, `key`, `text`, `open`) | `{ok}` | 200; 422 malformed; 423 url-blocked | harness client |

Tool surface (no HTTP): 16 `browser_*` tools + `browser_recall` registered in
the harness tool registry when `enabled` and the `browserUse` slot is free.

## Landing (one-way doors)

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| New dependency: `puppeteer-core` + `@puppeteer/browsers` | imported only under `plugins/browser/src/backend/**` (module boundaries table); pinned managed Chrome build `151.0.7922.71` with `.skt-installed` marker | playwright (different API + bigger dep); hand-rolled CDP launch management (re-implementing what puppeteer maintains) |
| `shell.right` slot declared kind `list` (today `single`, `app.config.ts:33`) | `registry.declare("shell.right", { kind: "list" }, "app-root-shell")` — page parts and the browser panel coexist as ordered entries; the browser panel registers with `id: "browser.panel"`, `order: 100`, collapsed by default | dedicated `/browser` route (hard-wires the panel to a page — against the owner's scope); a second `single` registration (shadows/hides the page inspector instead of coexisting) |
| Frame transport: SSE `event: frame` carrying base64 JPEG (server-paced, no client ack) | `data: {"t":"frame","seq":N,"w":W,"h":H,"jpeg":"<base64>"}`; drop-oldest above 64 pending frames | raw WebSocket + `ws` dep (faithful binary protocol, but a new server-level dependency and an upgrade path outside Nest; revisit only if SSE overhead measurably hurts) |
| `browserContext` observation metadata on tool-result session events | `meta.browserContext = {version:1, observation?, imageRuntimeId?, imageDomId?, imageTabId?, accessFailure?}` — consumed by `browser_recall` and the frontend | a separate persistence table (splits the evidence trail from the tool results it annotates) |

Nothing else in this change is hard to reverse.

## Criteria

### S1: Plugin scaffold + settings (P1)

The plugin exists, is allowlist-enabled, and its settings round-trip.

**Acceptance Criteria**

1. WHEN the harness boots with `PLUGINS__ENABLED__N=@decaf-ts/harness-browser`
   THEN the server SHALL register the `browser` bundle (id `browser`,
   apiVersion 2, capabilities `["panels","models","tools","services","controllers","events"]`)
   with zero boot errors, and `GET /plugins` SHALL list it `enabled`.
2. WHEN the plugin is absent or disabled THEN the harness SHALL boot normally
   and every `/browser/*` route SHALL answer 404 (absent-safe, like
   `plugins/office`).
3. WHEN a client PUTs `{headless:false}` to `/browser/settings` THEN the
   stored settings SHALL persist and survive a server restart.
4. IF a settings patch sets `chromePath` or `outputDir` to a relative path
   THEN the server SHALL reject it with 422 naming the field
   (dsh `validateSettingsPatch`, `shared/types.ts:84-174`).
5. IF `outputDir` resolves outside the browser plugin data dir THEN the
   server SHALL reject it with 422 (dsh containment rule,
   `shared/types.ts:160-170`).
6. WHEN `enabled` is false THEN the harness SHALL register no browser tools,
   no prompt section, and `GET /browser/chrome/status` SHALL report
   `state: "disabled"`.

### S2: Chromium lifecycle (P1)

Per-session browser lifecycle with resource-safe teardown.

**Acceptance Criteria**

7. WHEN a `browser_*` tool runs for a session with no browser THEN the
   runtime SHALL launch Chromium lazily (puppeteer-core, `pipe:true` when
   configured, `--disable-blink-features=AutomationControlled`, sandbox on
   unless `noSandbox`) and reuse that browser for the session's later calls
   (dsh `manager.ts:112-150`).
8. WHILE a session's browser lives, WHEN the session ends THEN the runtime
   SHALL close Chromium and release every tab's DOM/CDP resources within 5 s,
   with a process-kill fallback when graceful close times out
   (dsh `manager.ts:397-446`).
9. WHEN the headless setting flips while browsers are running THEN the
   runtime SHALL restart every session's browser in the new mode and reopen
   each one's tabs in order with the same active tab (dsh
   `browser-runtime.ts:97-133`).
10. WHEN two browser tool calls for the same session run concurrently THEN
    the second SHALL fail with the "already running" error instead of
    corrupting tab state (dsh `plugin-tools.ts:227-229`).
11. IF the user closes the Chromium window manually THEN the next tool call
    SHALL report the closed state and instruct `browser_start` instead of
    crashing (dsh `manager.ts:311-317`).

### S3: Agent tools (P1)

The 16 operations behave as dsh defines them.

**Acceptance Criteria**

12. WHEN `browser_start` runs with a URL THEN the tool SHALL return status
    `success` with a `browserContext.observation` whose `mode` is `full`,
    `domId` matches `domN`, and `output` carries `[N]` element markers,
    `[container:N]` scroll containers and `[view:ID]` visual elements.
13. WHEN `browser_click` runs with `elementIndex` from the current snapshot
    THEN the tool SHALL click that element's center via CDP input events and
    return the refreshed observation; IF `expectText` is set and the text is
    absent for 5 s THEN the result SHALL be `error` naming the unmet
    expectation (dsh schemas `tool-schemas.ts:47-59`).
14. IF a click/input/scroll target comes from a snapshot whose URL no longer
    matches the page THEN the tool SHALL fail with the "URL changed; call
    browser_observe" error and perform no action (dsh
    `plugin-tools.ts:236-241`).
15. WHEN `browser_execute_script` runs with `guide:true` and no `script`
    THEN the tool SHALL return the extraction guide text only and perform no
    approval-requiring action (dsh `plugin-tools.ts:68-71`).
16. WHEN `browser_execute_script` output exceeds `scriptMaxLines` (100) or
    `scriptMaxBytes` (8192) THEN the tool SHALL persist the full text under
    the plugin outputs dir and return a head preview plus the file path
    (dsh `output-limiter.ts:45-66`).
17. WHEN `browser_observe` runs with `format:"markdown"` THEN the observation
    SHALL be the pruned accessibility-tree rendering (dsh
    `markdown/renderer.ts`), not the HTML serializer.
18. IF a tool runs without a session scope THEN it SHALL fail with the
    session-isolation error and launch no browser (dsh
    `plugin-tools.ts:73-81`).
19. WHEN `approvalMode` is `mutating` (default) THEN every mutating tool
    (`browser_start/goto/refresh/restore_state/new_tab/close_tab/click/
    input/reveal_offscreen/scroll_next_screen/scroll_to_page/
    execute_script`) SHALL pass through the harness approval handler and
    abort when denied; `browser_observe`, `browser_view_elements`,
    `browser_wait`, `browser_switch_tab`, `browser_recall` SHALL NOT require
    approval (dsh `MUTATING_TOOLS`, `plugin-tools.ts:35-48`).
20. IF a page output matches an access-challenge signature (captcha /
    access-denied) THEN the tool SHALL mark the origin failed and return the
    `BROWSER_ACCESS_BLOCKED:` guidance; a third access failure in one turn
    SHALL abort the next agent step with the task-level stop (dsh
    `browser-access.ts:7-43`, `provider.ts:185-200`).

### S4: Context/memory policy (P2)

Facts, bundles and recall over the session event log.

**Acceptance Criteria**

21. WHEN a browser tool returns an observation THEN the session event log
    SHALL hold it with `browserContext` metadata readable after a server
    restart (the log is append-only; no rewrite).
22. WHEN `browser_recall` runs with `mode:"bundles"` THEN the tool SHALL
    list archived visits grouped by actual main-frame navigation (visitId),
    each with its observation ids and event range (dsh
    `browser-evidence.ts:30-57`).
23. WHEN facts are recorded THEN every fact's `evidence` SHALL be an exact
    contiguous quote of the referenced observation containing both entity
    and value; IF one fact fails validation THEN the whole batch SHALL be
    rejected with per-fact hints and nothing stored (dsh
    `browser-memory.ts:66-101`).
24. WHEN the browsing runtime is gone THEN the context preparation SHALL
    mark old element references expired ("call browser_start and observe
    again") instead of silently keeping them (dsh
    `browser-context.ts:77-79`).

### S5: Viewer stream + panel (P1)

The user sees and drives the conversation's browser from the right panel.

**Acceptance Criteria**

25. WHEN the panel opens for a session whose agent browser exists THEN the
    registry SHALL attach to that browser's active tab through a dedicated
    CDP session (the agent's own CDP resources untouched) and stream frames;
    WHEN the agent switches tabs THEN the panel SHALL follow the new active
    tab and push the tab list (dsh `screencast.ts:823-925`).
26. WHEN no browser exists for the session THEN the registry SHALL show the
    agent's browser on first view by starting Chrome for it (shared-mode
    first tab, dsh `screencast.ts:855-879`), and WHEN skt-browser tooling is
    disabled THEN the registry SHALL fall back to an owned headless
    `pipe:true` Chromium with the same panel UX (max 4 pages, 30 s grace
    window, dsh `screencast.ts:928-972`).
27. WHEN the panel sends a navigation to a URL that violates the policy
    (non-http(s), link-local, the harness server's own port through any
    loopback spelling, or a non-allowlisted loopback authority) THEN the
    server SHALL refuse it with the `url-blocked` error naming the reason,
    and the panel SHALL show the blocked notice (dsh `urlPolicy`,
    `screencast-core.ts:153-197`; the always-allowed set
    `localhost, 127.0.0.1, ::1, 0.0.0.0` on any port stays browsable).
28. WHILE the panel is open, WHEN Chrome emits a screencast frame THEN the
    server SHALL forward it within one pace interval (≤100 ms after
    arrival), never accumulate more than 64 pending frames per client
    (drop-oldest beyond), and send a full-size still after every
    start/resize/tab change/reattach (dsh FramePacer `243-292`, still
    `1252-1263`).
29. WHEN the user clicks/types/scrolls on the canvas THEN the mapped CDP
    input events SHALL reach the page (mouse with press-before-release
    ordering, wheel, printable keys with `windowsVirtualKeyCode`, paste and
    IME as one `text` insert, dsh `screencast-core.ts:502-543`,
    `screencast.ts:370-409`).
30. WHEN the page opens a JS dialog, an HTTP auth challenge or a native
    `<select>` popup THEN the panel SHALL show the corresponding overlay
    (dialog/auth card, drawn option list) and answer through the command
    route; an unattended auth challenge SHALL fall back to the browser's
    default handling after 60 s (dsh `screencast.ts:501-535`).
31. IF the session is deleted or the browser restarts THEN the stream SHALL
    close with the session-gone (4404) or restarted (1012) semantics and the
    panel SHALL show the matching notice with reconnect backoff
    (`500,1000,2000,4000,8000…` ms, dsh `closePlan`, client
    `screencast.ts:146-155`).
32. WHEN the panel is dragged/resized THEN the cast SHALL pause (no frames
    of intermediate sizes) and resume at the settled size, one resize at a
    time (dsh `screencast.ts:308-334`, `457-479`).
33. WHEN the panel mounts THEN it SHALL render in the `shell.right`
    region as slot entry `browser.panel` beside page-contributed entries,
    collapsible, available on every page (owner scope: slot, not page).
34. WHEN the page runs headless THEN the server SHALL fit the OS window to
    the panel in measured rounds (≤4) instead of emulating, falling back to
    emulation when the window cannot be measured (dsh
    `window-fit.ts:28-84`); WHEN a device preset or custom size is chosen
    THEN the server SHALL emulate that viewport (dsh
    `applyViewport`, `screencast.ts:1204-1228`).

### S6: Site permissions + inspection (P2)

13-row permission table and element picks into the composer.

**Acceptance Criteria**

35. WHEN the panel's lock button opens site permissions THEN the panel SHALL
    show the 13 rows (camera-microphone, clipboard, location, notifications,
    midi, midi-sysex, idle-detection, speaker-selection, window-management,
    storage-access, top-level-storage-access, keyboard-lock, file-system)
    with the origin's stored setting and unsupported rows disabled (dsh
    `screencast-permissions.ts:41-55`).
36. WHEN a page calls an askable permission entry point THEN a stored
    decision SHALL apply at once; undecided AND view-attached SHALL show one
    ask card at a time (same-origin same-row requests join the open answer),
    unanswered for 60 s SHALL deny that request storing nothing, and a
    request with no view SHALL fail denied immediately (dsh
    `decide`, `permReport`, `screencast-permissions.ts:134-186`,
    `screencast.ts:670-715`).
37. IF the origin is plain http off the loopback THEN the permissions modal
    SHALL annotate and disable the rows (Chrome rejects every
    `Browser.setPermission` there, dsh `isInsecureOrigin`, `84-92`).
38. WHEN the session's browser closes or restarts THEN every stored
    permission decision SHALL be dropped (memory-only, dies with the Chrome,
    dsh `screencast.ts:780-782`).
39. WHEN inspection is on and the user clicks a page element THEN the panel
    SHALL append the pick (capped selector 500 / tag 32 / text 200 / html
    1000 chars, 5 whitelisted style names) to the composer's ONE inspection
    chip in click order, max 20 picks, Escape in the page ending select mode
    (dsh `screencast-core.ts:349-409`, client `screencast.ts:248-295`).

### S7: Chrome acquisition + settings UI (P2)

**Acceptance Criteria**

40. WHEN no Chrome is configured THEN resolution SHALL walk configured path →
    `CHROME_PATH` env → platform system paths → managed install (executable
    AND `.skt-installed` marker), and tool calls SHALL fail with the lookup
    order in the message, never downloading on the launch path (dsh
    `shared/chrome.ts:135-184`).
41. WHEN the user clicks Install Chrome in settings THEN the pinned build
    SHALL download with phases `idle|downloading|verifying|done|error` and
    progress visible; a second install SHALL be refused while one is
    in-flight (dsh `chrome-install.ts`).
42. WHEN the settings menu opens the Browser entry THEN the panel SHALL show
    the dsh settings surface (enabled, chrome path + install, headless with
    display awareness — Linux without `DISPLAY`/`WAYLAND_DISPLAY` disables
    "show browser window", sandbox, approval mode, viewport, timeouts,
    output limits, context-delta limit) rendered from the decorated
    `BrowserSettings` model (dsh `client/SettingsSection.tsx`,
    `shared/display.ts:7-13`).

### S8: Frontend craft (P1)

**Acceptance Criteria**

43. The panel SHALL follow the repo frontend rules: `dcf-` prefixed classes
    with a mandatory `theme.ts` class map, Tailwind tokens with `dark:` pairs
    in the same class strings (dark mode via the palette class), styles via
    `styleUrl` only, library components first (`@decaf-ts/for-angular` /
    `src/ui/*` before native elements), and every Angular unit spec beside
    its source (`*.spec.ts`).
44. The canvas, toolbar controls, overlays and modal SHALL expose accessible
    names/roles as dsh does (`role="toolbar"`, `aria-label`s, `role="tablist"`,
    `role="dialog"`/`alertdialog`, focus restore to the permissions button —
    dsh `ScreencastBrowserView.tsx:501-741`), and keyboard operation SHALL
    reach every control.
45. WHEN the component tree renders nothing because dynamic dependencies are
    unregistered THEN the page SHALL register them through the established
    `ngxProviders` mechanism (no silent blank panel).

## Batch plan (each batch one delegated run)

| # | Batch | Creates/changes | Notes |
| --- | --- | --- | --- |
| B1 | Scaffold + shared contracts + settings | `plugins/browser/` scaffold from `plugins/dummy` (manifest, package.json exports `./shared ./backend ./ui`, tsconfig/eslint/jest, AGENTS.md); `src/shared/` (settings model `BrowserSettings`, defaults, validator, errors, url-policy pure module, frame/event protocol types, constants); `src/backend/` settings service + `BrowserSettingsController`; root workspaces + `build:plugins` entry; allowlist test fixture | tests: settings validator, url policy, boot/inactive integration tests (pattern: `tests/integration/server/files-plugin-*.test.ts`) |
| B2 | Chrome acquisition + lifecycle core | `src/backend/services/ChromeResolverService.ts`, `ChromeInstallService.ts`, `window-fit.ts` port, `BrowserManagerService.ts` (launch/tabs/queue/cleanup), `BrowserRuntimeService.ts` (session map, busy, restart-on-headless-flip) | tests with a fake puppeteer; manager cleanup timing |
| B3 | CDP layer + settle monitor | `src/backend/browser/cdp/` (client, commands, tape, stats, oopif-manager), `settle-monitor.ts` port | pure/fake-CDP tests; event-bridge contract |
| B4 | DOM snapshot pipeline | `src/backend/browser/dom/` (types, tree builder, render-info, pruner, highlight, scroll containers, visual elements, serializer, markdown renderer/pruner, diff, utils) | the largest batch; port wholesale from dsh `browser/dom/` (self-contained: depends only on cdp/) — split into B4a/B4b if one run cannot hold it |
| B5 | The 16 operations + page tools | `src/backend/browser/operations/*`, `page-tools.ts` + extraction guide, output limiter, tool registration + schemas (`ctx.tools.register`), approval wiring via the harness tool settings approvalHandler (terminal pattern), access guard, staleness check, prompt section | tests: schemas, limiter, guard, one integration test per operation against a fake CDP |
| B6 | Memory/evidence/recall | `browser_recall` tool + facts validator + bundles over the session event log (SessionLogService query), state-change notice, context preparation **within what the harness session API supports** | assumption A3 — verify surface/projection APIs first; simplified fallback documented in Differences |
| B7 | Screencast registry + controller | `src/backend/services/screencast/` (registry shared/owned modes, pacer, motion, permissions store + page script, auth/dialog/select handling, inspect runtime), `src/backend/http/BrowserController.ts` (SSE + command routes) | pure-rule tests + registry tests with fake CDP/socket |
| B8 | Frontend panel | `plugins/browser/src/ui/` (decorated `BrowserSettings` model, pure helpers: frame codec, input mapping, reconnect plan, client URL policy), `BrowserPanelComponent` + overlays + theme.ts; frontend wiring: static import, `shell.right` list declaration + boot registration, settings entry in `plugin-settings.registry.ts`, i18n `assets/i18n` en | Angular specs beside source; visual verification against the running app |
| B9 | Permissions modal + inspect chip + parity gates | permissions modal (already inline in `BrowserPanelComponent`, `browser-panel.component.html:400`: edit it there), inspect chip into the workspace composer (placement: open question Q1), `PARITY.md` §4.1 subsection, plugin README/AGENTS.md finalization, `npm run parity:*` extension if the gate framework covers new plugins | end-to-end manual checklist ported from dsh `VALIDATE-SKT-BROWSER.txt` |

Placement (owner rule 2026-12-21, `harness-ui-components`): a plugin owns its UI, so the browser UI
stays in `plugins/browser/src/ui/` and is imported as `@decaf-ts/harness-browser/ui`. The existing
`BrowserPanelComponent` keeps its path (entry root) and its class name; it is not moved into
`components/` unless a task asks. A new browser component goes to
`plugins/browser/src/ui/components/<name>/` with a `DcfHarnessBrowser<Name><Type>` class name and
reaches the server through an injection token (interface in `src/shared`, token and default client
in `src/ui/transport/`).

## Test strategy

- **Pure modules without Chrome**: url policy, allowlist folding, frame
  codec/protocol parse, permission rules/store, output limiter, window-fit
  model, reconnect plan, input mapping — unit tests mirroring dsh's pure-rule
  suites (`screencast-core.test.ts` etc.).
- **Fake-CDP integration**: manager/registry/tool pipelines against fake
  puppeteer objects (dsh `CdpLike`/`PageLike`/`ManagerLike` structural faces
  are the pattern to copy).
- **Harness integration** (`tests/integration/server/*.test.ts`,
  `.test.ts`, `@decaf-ts/utils/tests` reporting helpers): boot/inactive/
  misconfigured plugin tests copied from the files-plugin pattern; settings
  HTTP round-trip; viewer stream lifecycle with a stubbed Chrome source.
- **Frontend** (`*.spec.ts` beside source under `src/frontend/src` and
  `plugins/browser`): component rendering, slot registration, backend choice
  and close-plan logic; visual verification with a real browser screenshot
  compared against the running app (frontend rule gate 3).
- **Real-Chrome suite**: optional, skippable (`*.real-chrome.test.ts`
  naming, never a default gate), covering launch, observation markers and
  input mapping end-to-end.

## Parity impact on `PARITY.md`

Add a §4.1 subsection `browser (@decaf-ts/harness-browser) — dsh skt-browser`
alongside the six existing plugin ports: upstream source map (tools/browser +
web-sidebar screencast/client → plugin sub-packages), what was dropped
(Tauri native view; iframe backend; Cordis browserUse fiber registry →
harness capability claim; surface-rewrite context policy reduced — see
Differences), what was added (SSE/REST transport, slot wiring via
`shell.right`), and the maintenance rule pointing at this spec's
analysis for the dsh file map. Upstream `upstream/deepseek` has **no** browser
plugin — the port source is the dsh tree only; `upstream/deepseek` stays
untouched (reference-only rule).

## Skills the implementer loads (surveyed per the spec-authoring rule)

| Skill | Why it applies |
| --- | --- |
| `harness-plugin` (repo-local) | plugin scaffold, manifest, bundle context, allowlist, build |
| `harness-ui-components` (repo-local) | placement and naming: the plugin owns its UI in `plugins/browser/src/ui` (`@decaf-ts/harness-browser/ui`); existing components edited in place; new classes `DcfHarness<Name><Type>`; transport by injection token; this plugin is the wiring reference |
| `decaf-angular-consumer` (repo-local) | frontend bootstrap, static plugin-ui import pattern, app wiring |
| `decaf-angular-component` (repo-local) | the panel component: theme.ts class map, `@Dynamic`, naming |
| `decaf-angular-styling` (repo-local) | Tailwind tokens, dark palette, styleUrl rules |
| `decaf-angular-testing` (repo-local) | `*.spec.ts` beside source, validation chain |
| `decaf-angular-pages` (repo-local) | only if a page-owned slot variant is chosen instead of boot registration |
| `typescript` (global) | plugin backend typing (generics, branded ids for session/tab/view keys) |
| `spec-lean` (global) | checks/builder phase after plan approval (this plan is its `plan.md`) |
| `accessibility-audit` (global) | S8 criteria 44 verification |

None of the global `frontend-design` aesthetic skills apply: the panel ports
an existing reference design, it does not originate one.

## Out of scope

| Excluded | Why |
| --- | --- |
| Tauri native view (`NativeBrowserView.tsx`, `native-browser.ts`, `native-host*.ts`, `client/native/`) | no Tauri carrier in this repo; owner decision. Re-add later behind the viewer-backend interface; dsh's native surface is inventoried in `analysis.md` §4 |
| iframe backend (dsh's legacy sandboxed-iframe view and its `embeddabilityOf` probe) | the screencast replaces it; dsh keeps it only as an escape hatch. A "back to iframe" escape can be added later behind the same backend interface |
| Runtime plugin hot-enable of the viewer while a stream is open | same disable-404 semantics as every controller; a live stream simply ends |
| Team/multi-viewer synchronization beyond dsh's behavior | dsh has none; each socket keeps its own inspect ask |
| Whole-history compaction cooperation (dsh's `compaction/prune` shadow pricing) | depends on the harness compaction internals; revisit with B6 |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| A1: session-end cleanup trigger | subscribe to the harness session-removal event (candidate `session/disposed`; verify the exact name in `src/core/events` + `src/shared/session/models.ts` event vocabulary at B2) | dsh cleans on `session/disposed`; the harness vocabulary mirrors upstream per PARITY §2.1 | n |
| A2: settings persistence | persisted `BrowserSettings` model + controller (files-plugin pattern), not a JSON file under a home dir | the harness persists plugin settings through models (`FilesSettingsService`); keeps one storage convention | n |
| A3: context-policy depth | B6 ports recall/evidence over the event log; the dsh surface-rewrite policy (`prepareBrowserContext` replace ops) is ported only to the extent the harness session/projection API supports | the harness owns compaction/projections; duplicating dsh's surface rewrites could fight it | n |
| A4: approval integration | reuse the harness tool-settings `approvalHandler` (terminal plugin pattern) instead of per-tool approval requests | one approval pipeline already exists; `approvalMode` maps onto it | n |
| A5: frontend registration | boot-time service registers the panel into `shell.right` (list entry) rather than a page-model slot, since the panel must exist on every page | page-model slots are per-route; dsh's browser is global | n |
| A6: SSE frame pacing | server-paced (ack Chrome on send after the 100 ms pace; client ack dropped) with drop-oldest at 64 pending | keeps zero new dependencies; dsh's client-ack backpressure is recovered as the pending cap | n |

**Open questions:** none blocking — A1–A6 are assumptions with defaults the
owner can veto at plan review; each names its verification point.

**Open questions for the owner:**

- Q1: Where the inspection chip (AC 39) lives. It is browser capability, but it renders inside the
  core workspace composer, and core `src/ui` never imports a plugin. Recommended: a plugin-owned
  `DcfHarnessBrowserInspectChipComponent` in `plugins/browser/src/ui/components/harness-browser-inspect-chip/`,
  registered into the composer by `src/frontend` wiring (as `browser-panel.registration.ts` does for
  the panel). Alternative: a generic core composer chip in `src/ui/agent` that the plugin feeds with
  data only.
- Q2: How plugin `ui/` specs run. `plugins/browser/jest.config.cjs` only runs `tests/**`, and
  `src/frontend/tsconfig.spec.json` does not include `plugins/browser/src/ui/**/*.spec.ts`, so
  `browser-panel.component.spec.ts` and the helper specs run nowhere today. Recommended: add the glob
  to `src/frontend/tsconfig.spec.json` until the planned ng-packagr build of plugin `ui/` entries.

## Differences from the source

The dsh tree is the binding reference (read from code, no visual captures
exist). Every departure:

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| WebSocket `/sidebar/ws/browser` with binary frames + client acks | SSE stream + REST commands, server-paced base64 frames | n - A6 (owner review) |
| Tauri child-webview native backend (desktop) | absent; screencast is the only backend | n - owner OUT decision |
| Sandboxed-iframe backend + `embeddabilityOf` probe | absent | n - owner OUT decision (listed above) |
| React client components | Angular components re-authored under repo frontend rules (layout parity at outcome level, not DOM level) | n - platform rule |
| Context policy rewrites the session surface (replace ops, recovery snapshots, compaction pricing) | reduced to what the harness session API supports; recall/evidence behavior preserved | n - A3 |
| `browserUse` Cordis child-fiber registry | harness capability claim inside the bundle register/teardown | n - platform rule |

## Sources

- dsh `src/tools/browser/**` — binding — agent tools, runtime, settings,
  Chrome acquisition (inventory: `analysis.md` §1)
- dsh `src/web-sidebar/extended/services/screencast*.ts` — binding —
  screencast protocol, registry, permissions (inventory: `analysis.md` §2)
- dsh `src/web-sidebar/extended/client/**` — binding — viewer behavior,
  overlays, inspection, backend choice (inventory: `analysis.md` §3-§4)
- dsh `src/tools/browser/README.md`, `src/web-sidebar/extended/README.md`,
  `VALIDATE-SKT-BROWSER.txt` — binding — contracts and the manual validation
  checklist
- `/home/demerson/development/saaskit/harness/upstream`,
  `.../ng-harness` — checked, no browser plugin exists there (analysis §0);
  non-binding
- Harness `AGENTS.md`, `PARITY.md`, `workdocs/ai/skills/harness-plugin`,
  `plugins/files`, `plugins/terminal`, `plugins/gen-ui`,
  `tests/integration/server/fixtures/plugins/harness-feature-frontend-fixture`,
  `src/ui/slots/**`, `src/frontend/src/app/{app.config.ts,app.component.html,
  services/page-slots.service.ts,pages/**,components/shell/**}` — binding for
  the target-side conventions cited in Shape/Landing
