# `@decaf-ts/harness-browser`

Browser plugin port of dsh `skt-browser`: the agent browser tools, the live view streamed to the
right-sidebar panel (`BrowserPanelComponent`), the browser discovery and the in-app download.

Reference (read-only): `/home/demerson/development/saaskit/harness/dsh/src/web-sidebar/extended/client/`
(`ScreencastBrowserView.tsx`, `permissions-modal.tsx`, `sidebar.module.css`, `browser.ts`,
`screencast.ts`).

## Layout

| Path | Contents |
| --- | --- |
| `src/shared/` | `BrowserSettings` model, defaults, patch validator, errors, URL policy, permissions table, frame/event/command protocol types, constants |
| `src/backend/` | Server side: `bundle.ts` (registration), `config.ts` (environment), `platform.ts` (every rule that depends on the operating system), `http/` (controller), `services/`, `install/`, `browser/` (driver, manager, operations), `cdp/` and `dom/` (page snapshot), `screencast/` (views), `tools/`, `memory/` (recall) |
| `src/ui/` | `BrowserPanelComponent`, `theme.ts` Tailwind class map, decorated `BrowserSettings` UI model, feed contract, dev-only fake feed |
| `src/ui/components/` | `harness-browser-chrome-install/`: the screen shown while the server has no browser |
| `src/ui/transport/` | `BROWSER_INSTALL_FEED` token and the HTTP client of the install |
| `src/ui/helpers/` | Frame codec, input mapping, reconnect plan, client URL policy, dev-fixture guard, install flow, feed spec (+ `*.spec.ts`) |
| `tests/` | Plugin-local jest test placeholder; shared tests live in `tests/unit/plugins/browser/` |

## HTTP routes

All routes answer 404 while the plugin is disabled, and use the authentication of the harness.

| Route | Answer |
| --- | --- |
| `GET /browser/view/:viewId/stream?sessionId=` | Event stream of a view; 410 when the view id is too long. Close codes: 4401 refused token, 4504 backend missing, 4404 session gone, 4503 no browser, 1011 launch failed, 1012 browser restarted or closed, 1013 too many views |
| `POST /browser/view/:viewId/:command` | `{"ok": true}`; 404 without a stream, 409 too many views, 422 malformed command, 423 refused address |
| `GET /browser/settings`, `PUT /browser/settings` | Settings with their defaults; 422 names the invalid field |
| `GET /browser/chrome/status` | The browser found, or `no-chrome` with what was searched and how to install one |
| `POST /browser/chrome/install` | 202 started, 200 already running or ready, 422 no build for this machine |
| `GET /browser/chrome/install` | Event stream of the install, the current state first |
| `DELETE /browser/chrome/install` | Cancels the install; during the libraries step, only that step |

The routes write the event streams on the response themselves, because the harness gateway does not
tell when a client falls behind. A view keeps at most 64 waiting frames and drops the oldest.

A view opened with a session whose agent has a browser shows that browser and never closes its
pages. Any other view owns one page of a headless browser: downloads and file choosers are denied,
every main-frame address (redirects included) passes the URL policy, and the page closes 30 s after
the viewer leaves. New windows are closed before their first request, and their address loads in the
page through the same policy. Frames inside a page are not covered by the policy.

The controller knows only `IBrowserViewSource` (`src/shared/view-source.ts`).
`BrowserViewRegistryService` implements it with Chromium. A desktop carrier with a native webview
(Tauri) can implement the same interface; it is deferred to
`workdocs/ai/artifacts/TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`.

## Agent tools

`browser_start`, `browser_goto`, `browser_refresh`, `browser_restore_state`, `browser_new_tab`,
`browser_switch_tab`, `browser_close_tab`, `browser_click`, `browser_input`,
`browser_reveal_offscreen`, `browser_scroll_next_screen`, `browser_scroll_to_page`,
`browser_execute_script`, `browser_observe`, `browser_view_elements`, `browser_wait` and
`browser_recall`.

- `approvalMode` decides which calls the harness guard asks about: the twelve that act on a page
  (`mutating`), all (`always`) or none (`off`).
- Each result carries its page observation in `meta.browserContext` (version 1). `browser_recall`
  reads those observations back from the session log, without opening the page.
- One browser call runs at a time per session. After three refused accesses in a turn the next step
  stops with `BROWSER_ACCESS_BLOCKED`.
- Long script results and element images are written to `<data dir>/outputs`.

## Which browser is used

The first of these that launches (`CHROME_DISCOVERY_ORDER` in `src/backend/platform.ts`):

1. `BROWSER__EXECUTABLE_PATH`
2. the build downloaded into the `externals` folder
3. `chromePath` of the settings
4. `CHROME_PATH`
5. Google Chrome installed on the system
6. Chromium installed on the system
7. Microsoft Edge installed on the system
8. the Playwright cache

A browser that launched is remembered until it fails or the settings change. No shell is started.

## Downloading a browser

The panel offers it when none is found. The server runs the CLI of its own `playwright-core`
(`install chromium`) in a separate process, without the server's keys in its environment, and
extracts the portable Chrome for Testing build to:

```
<externals>/chromium/<platform>-<arch>/<version>/chromium-<revision>/
```

- No administrator is needed and no official installer (`.exe`, `.msi`, `.pkg`, `.dmg`) is run.
- The build must hold its completion marker and report the expected version. Otherwise, and after a
  cancel, the files are removed.
- On Linux, when the browser misses system libraries, the server tries to install them through
  `pkexec`: the desktop asks for the password, and the harness never sees it. The command depends
  on the distribution (apt through Playwright's `install-deps`, dnf or pacman). When the step is
  declined, unavailable or fails, the browser stays and the panel shows the `sudo` command to run.
- Windows on ARM has no published build. Set `BROWSER__EXECUTABLE_PATH` there.
- Playwright publishes no checksum for the archive: the check is the HTTPS source, the marker and
  the version.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `BROWSER__EXECUTABLE_PATH` | empty | Browser to use before any other |
| `BROWSER__EXTERNALS_DIR` | `<harness home>/externals` | Downloaded builds; ignored by git |
| `BROWSER__DATA_DIR` | `<harness home>/browser` | Output files; `outputDir` of the settings must be inside it |
| `BROWSER__ALLOWED_LOOPBACK` | empty | Local addresses a view may open besides `localhost` and loopback literals |
| `BROWSER__MAX_VIEWS` | `4` | Views that may own a page at the same time |
| `BROWSER__GRACE_MS` | `30000` | Time an owned page waits for its viewer to return |
| `BROWSER__INSTALL_TIMEOUT_MS` | `600000` | Longest download |
| `BROWSER__INSTALL_MAX_BYTES` | `1073741824` | Largest build on disk (linux x64 takes about 730 MB) |

The harness home is `HARNESS__HOME`, or `~/.decaf-harness`. The user settings (visible browser,
sandbox, viewport, approvals, limits) are one row of `harness_browser_settings`.

## Panel contract

- Selector `ngx-decaf-browser-panel`, `@Dynamic()`, OnPush, `IDecafComponent` surface, theme
  class map in `theme.ts`, styles via `styleUrl`, class prefix `dcf-`.
- Inputs: `sessionId` (optional), `viewId`, `initialUrl`, `allowedLoopback`, `devFixture`, `feed`,
  `apiBaseUrl`, `apiToken`, plus the `IDecafComponent` inputs. `sessionId` only associates the view
  with an open session; the panel works without it and never shows a no-session restriction.
- Output: `inspectPickEvent` (picked page element).
- Default feed: a view is addressed by view id alone — HTTP/SSE `/browser/view/:viewId/stream` +
  REST `/browser/view/:viewId/:command` POSTs. When a session is open, `sessionId` is sent as the
  optional `?sessionId=...` query parameter on both routes.
  Both streams (view and install) are read with `fetch` (`helpers/event-stream.ts`), because
  `EventSource` cannot send the `Authorization: Bearer` header; the token (`apiToken`) is never part
  of an address. The feed leaves its stream on transport error, on server `close` / close-coded
  `error` events and on retry/replacement; HTTP statuses map 401/403→4401 (stops with a notice),
  404→4504, 410→4404, 4503, 429/503→1013, 502/504→1012, other 5xx→1011 (`closeCodeForHttpStatus`).
- `viewId` is unique per panel by default. At the limit of views, the page that has waited longest
  for its viewer gives its place, so a panel can be reopened or reloaded any number of times.
  **No fake data is ever used by default.** The dev-only fixture is opt-in through
  `?browserFixture=1` or `[devFixture]="true"` **only when `ngDevMode` is truthy** (the same
  check as `isDevMode()`); the dynamic import is eliminated from optimized builds
  (verified: optimized build grep finds no fixture JPEG/string). It is clearly marked in
  `src/ui/dev-fake-feed.ts` (`320x200` static JPEG + two canned tabs).
- Input changes (`feed`, `sessionId`, `initialUrl`, `apiBaseUrl`, `apiToken`, `viewId`,
  `devFixture`) restart the feed: the old feed closes and the new configuration opens.
- Wheel events are attached with a non-passive listener and sent as `{t:"wheel",x,y,dx,dy,mods}`.
  Native selects bind each option's `[selected]` to the state value so presets, zoom and
  permission rows render the stored value after options are created.
- Panel root is `h-full w-full` inside the sidebar body; with two list entries (Workspace
  inspector + browser panel) they stack vertically, each full body height, body scrolls.
- The permissions modal implements the 13 rows, ask/allow/block selects, unsupported/insecure
  disabling, reset, failure marker, focus restore to the permissions button on close/Escape.

## Pixel-parity table (dsh source values)

Line references are against the dsh tree files above. Tailwind classes live in `src/ui/theme.ts`.

| Element | dsh source value | dsh `file:line` | Theme slot / Tailwind mapping |
| --- | --- | --- | --- |
| Root column | `flex:1; min-height:0; display:flex; flex-direction:column` | `sidebar.module.css:1454` | `root` — `flex h-full min-h-0 w-full min-w-0 flex-1 flex-col` |
| Tab strip | 44 px band: `padding:7px 8px`, `gap:4px`, 1 px top+bottom border | `sidebar.module.css:2850` | `tabs` — `gap-1 px-2 py-[7px] border-y` |
| Tab list | `flex:1; min-width:0; gap:4px; overflow-x:auto; scrollbar hidden unless hovered` | `sidebar.module.css:2861,2876,2880` | `tabsList` — `gap-1 overflow-x-auto [scrollbar-width:none] hover:[scrollbar-width:thin]` |
| Tab wrapper | `max-width:15rem; flex:1 1 auto; gap:2px` | `sidebar.module.css:2888` | `tab` — `max-w-60 flex-[1_1_auto] gap-[2px]` |
| Tab pill | `height:30px; padding:0 4px 0 8px; gap:7px; 13px/16px 500; transparent; hover bg` | `sidebar.module.css:2897-2913` | `tabPill` / `tabPillActive` — `h-[30px] px-1 pl-2 gap-[7px] text-[13px] leading-4 font-medium` |
| Tab close | `22x22; label-secondary` | `sidebar.module.css:2928` | `tabClose` — `size-[22px]` |
| Toolbar | `gap:8px; padding:8px 16px`, 1 px bottom border, 48 px row with 32 px address | `sidebar.module.css:1461,2967` | `toolbar` — `gap-2 px-4 py-2 border-b` |
| Toolbar buttons | `28px` square, 16 px icon, `radius 8px`, ghost hover | `sidebar.module.css:2974`; `ScreencastBrowserView.tsx:77-96` | `toolButton` — `h-7 w-7 rounded-lg`; `toolButtonActive` — primary tint |
| Toggle on | `state-business-tertiary` bg + `state-business-primary` text | `sidebar.module.css:2979` | `toolButtonActive` — `bg-primary-50 text-primary-600 dark:bg-primary-500/[0.12] dark:text-primary-400` |
| Permissions dot | 7 px circle, `top:3px right:3px`, accent | `sidebar.module.css:3331-3346` | `toolButtonWithDot` — `after:size-[7px] after:right-[3px] after:top-[3px] after:bg-primary-500` |
| Address pill | `height:32px; radius:999px; 1px border l2; bg layer-2` | `sidebar.module.css:2986` | `addressWrap` — `h-8 rounded-full border` |
| Address focus | `outline:2px` accent, `offset:-1px` | `sidebar.module.css:2995` | `addressWrap` — `focus-within:outline-2 focus-within:-outline-offset-1` |
| Address input | `padding:0 16px; 13px/16px; centered; transparent` | `sidebar.module.css:3000` | `addressInput` — `px-4 text-[13px] leading-4 text-center` |
| Agent busy badge | `padding:2px 8px; radius:10px; 11px/14px; warn label/tertiary` | `sidebar.module.css:2940` | `agent` — `rounded-[10px] px-2 py-0.5 text-[11px] leading-[14px] bg-amber-100 text-amber-700` |
| Free-size row | `height:30px; padding:0 16px; gap:16px; 13px/16px` | `sidebar.module.css:3018` | `viewport` — `h-[30px] px-4 gap-4 text-[13px] leading-4` |
| Free-size select/input | `height:24px; padding:0 4px; transparent; radius:8px; select padding-right:22px; width:48px` | `sidebar.module.css:3027-3052` | `select` / `deviceInput` — `h-6 rounded-lg pr-[22px]` / `w-12 text-center` |
| Select chevron | 6 px rotated border chevron, `right:6px` | `sidebar.module.css:3090` | `field` — `after:size-[6px] after:rotate-45` |
| Message banner | `padding:4px 12px; 11px/14px; warn label/tertiary` | `sidebar.module.css:1487` | `message` — `px-3 py-1 text-[11px] leading-[14px]` |
| Blocked notice | `padding:24px; gap:6px; centered; warn` | `sidebar.module.css:1517` | `blocked` — `gap-[6px] p-6` |
| Blocked title/desc | title `12px/18px 500`; desc `max-width:280px; 11px/14px` | `sidebar.module.css:1530,1535` | `blockedTitle` / `blockedDesc` |
| Blocked actions/button | `gap:8px; margin-top:6px`; button `padding:4px 12px; radius:6px; 11px/14px` | `sidebar.module.css:1541,1549` | `blockedActions` / `blockedButton` |
| Stage | `flex:1; min-height:0; display:flex; overflow:auto; relative` | `sidebar.module.css:3234` | `stage` — `relative flex min-h-0 flex-1 overflow-auto` |
| Device stage | `align-items:flex-start; justify-content:center` | `sidebar.module.css:3243` | `stageDevice` |
| Canvas | `flex:1; width:100%; object-fit:contain; outline:none; caret transparent` | `sidebar.module.css:2833` | `canvas` — `flex-1 w-full object-contain outline-none [caret-color:transparent]`; cursor from `theme.cursor` class map |
| Device canvas | `flex:none; width:auto; margin-block:auto` | `sidebar.module.css:3251` | `canvasDevice` / `canvasDeviceFit` — classes; zoom percent through `[zoom:*]` classes (`canvasZoom`) |
| Select list | `max-height:240px; padding:4px; radius:6px; 12px/18px; shadow lv2` | `sidebar.module.css:3289` | `selectList` — centered over stage via classes (deviation flagged below) |
| Select option | `padding:4px 8px; radius:4px; hover/selected layer-1` | `sidebar.module.css:3304-3322` | `selectOption` / `selectOptionSelected` |
| Overlay backdrop | `absolute inset:0; z-index:2; centered; bg-base at 0.98` | `sidebar.module.css:3258` | `overlay` — `absolute inset-0 z-[2] bg-white/[0.98] dark:bg-gray-950/[0.98]` |
| Overlay card | `width:min(360px,90%); padding:14px; gap:8px; radius:8px; 12px/18px; shadow lv2` | `sidebar.module.css:3269` | `overlayCard` — `w-[min(360px,90%)] p-3.5 gap-2 rounded-lg text-xs leading-[18px] shadow-xl` |
| Overlay actions | `justify-content:flex-end; gap:8px` | `sidebar.module.css:3283` | `overlayActions` |
| Permissions modal | modal panel, section `16px/20px 600`, note `13px/16px`, head `margin-bottom:12px` | `sidebar.module.css:3349-3374` | `modalPanel` / `permSection` / `permNote` / `permHead` |
| Permission row | `padding:2px 0`; icon `margin-right:8px`; label `14px/20px`; select `min-width:175px` | `sidebar.module.css:3376-3390,3445`; `permissions-modal.tsx:79-127` | `permRow` / `permIcon` / `permLabel` / `permSelect` |
| Permission failure/desc | fail `12px/16px` error; desc visually hidden | `sidebar.module.css:3393,3401` | `permFail` / `permDesc` (`sr-only`) |
| Permissions dropdown | `width:352px`, label `14px/22px 500`, padding `12px 14px 10px` | `sidebar.module.css:3423-3442` | `menu` / `menuLabel` |
| Typography tokens | `xxs-12 = 12/18`, `xxs-strong-12 = 12/18 500`, `xxxs-11 = 11/14`, `s-strong-14 = 14/22 500` | `src/tools/theme/client/theme-tokens.ts:96-101` | arbitrary `text-[12px] leading-[18px]`, etc. |
| Colour tokens | `border-l1/l2`, `bg-base/layer-1/layer-2`, `label-primary/secondary/tertiary`, `state-business-*`, `state-warn-*`, `interactive-bg-hover` | `src/tools/theme/client/theme-tokens.ts:155-230`; `tokens.css:477-486` | mapped to `gray-*`/`primary-*`/`amber-*`/`error-*` with `dark:` pairs; **not exact** — flagged below |

### Token mapping flags (nearest palette token, not exact dsh values)

- dsh aliases are `color-mix` values over user-selected theme colours; the panel uses the
  harness palette pairs (`border-gray-200 dark:border-gray-700`, `text-gray-900 dark:text-white`,
  `text-gray-500 dark:text-gray-400`, `bg-primary-*`, `bg-amber-*`, `text-error-*`). Exact hex
  equality is impossible because dsh themes are runtime-mixable; geometry, sizes, spacing,
  radii, font sizes/weights, borders and z-order match the table above.
- The dark pairs follow the `.dcf-palette-dark` palette class. `bg-white/[0.98]` and
  `dark:bg-gray-950/[0.98]` stand in for `bg-base` at 0.98 opacity; modal overlay has
  `bg-black/40 dark:bg-black/60`.
- **Style rule choice (flagged):** to keep `styleUrl`-only, all inline `[style.*]` and imperative
  canvas style writes are gone. Canvas display size/zoom uses theme classes (`canvasDeviceFit`,
  `canvasZoom` with `[zoom:*]`) and page cursor uses theme cursor classes. The remote native
  `<select>` popup list is centered over the stage with classes instead of the computed
  page-rect coordinates; exact anchoring would need runtime coordinates and re-introduce an
  inline style.
- **Dev fixture choice (flagged):** fixture guard uses the inline `ngDevMode` check (same as
  `isDevMode()`) so esbuild production define (`ngDevMode=false`) removes the dynamic import;
  optimized build checked clean of fixture strings.

## Dev-only fixture

`createDevFakeFeed()` emits a canned two-tab state and one static `320x200` JPEG. Enable it
only for development/visual comparison with `?browserFixture=1` (or `[devFixture]="true"`), and
only in dev builds (`ngDevMode`); production builds drop the dynamic import/chunk. Specs inject
their own `IBrowserFeed` through `[feed]`.

## Verification

- Typecheck plugin: `npx tsc -p plugins/browser/tsconfig.json --noEmit`
- Shared unit tests: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="tests/unit/plugins/browser"`
- Helper specs: `npx vitest run plugins/browser/src/ui/helpers --cache=false`
- Frontend app typecheck: `./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src`
  (the plain check resolves `@decaf-ts/harness-browser/ui` through
  `src/frontend/src/app/plugins/browser-ui.d.ts`; the Angular build uses
  `src/frontend/src/app/plugins/tsconfig.browser-app.json`, which maps both
  `@decaf-ts/harness-browser/ui` and `@harness/agent` to their sources so the Angular compiler
  processes the component template).
- Angular specs: `npm run test:frontend -- "../../../plugins/browser/src/ui/**/*.spec.ts"` (the paths
  are relative to `src/frontend/src`)
- Server tests: `npm --prefix plugins/browser run build`, then
  `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks" npx jest --testPathPatterns="tests/integration/server/browser-plugin" --runInBand`.
  `browser-plugin-real-chrome` drives an installed browser and passes without one;
  `browser-plugin-real-install` downloads the real build only with `BROWSER_REAL_INSTALL=1`.
- Visual verification (worktree dev server on 127.0.0.1:4320, `/home?browserFixture=1`, expanded
  panel with free-size bar open so every control is visible; 1440×900 viewport) was performed in
  both light and dark modes; the screenshots are not committed in this tree.
- Two-entry layout verified on `/workspace?browserFixture=1`: body 859px client / 1718px scroll,
  Workspace inspector at y=41 h=859, browser panel at y=900 h=859 (stacked full height).

## Measured vs dsh (computed styles, 2026-12-18)

| Element | dsh source value | Measured in panel | Result |
| --- | --- | --- | --- |
| Tab strip | padding `7px 8px`, gap `4px`, pill `30px`, 1px top/bottom border | height `46px` (`7+30+7+2`), padding `7px 8px`, gap `4px`, borders `1px solid` | matches source formula (the `44px` comment excludes the two borders) |
| Tab pill | `30px` high, padding `0 4px 0 8px`, gap `7px`, `13px/16px 500` | height `30px`, padding `0px 4px 0px 8px`, gap `7px`, font `13px/16px`, weight `500` | exact |
| Tab close | `22x22px` | `22x22px`, radius `8px` | exact |
| Toolbar | `padding:8px 16px`, `gap:8px`, bottom border `1px`, 48px row content | height `49px` (48 + 1px border), padding `8px 16px`, gap `8px`, border `1px solid` | matches source |
| Tool button | `28x28px`, radius `8px` | `28x28px`, radius `8px` | exact |
| Address pill | height `32px`, radius `999px`, 1px border | height `32px`, radius pill, border `1px solid` | exact |
| Address input | padding `0 16px`, `13px/16px` | padding `0px 16px`, font `13px/16px` | exact (width shrinks to `32px` at the shell's default 320px sidebar, same flex squeeze as dsh) |
| Canvas | `object-fit:contain`, block, transparent caret, no outline | expanded panel canvas class `object-contain`, bitmap `320x200` rendered `320x200` centered in `1375x734` stage | matches |
| Stage/root | flex column root; stage flex `overflow:auto` | expanded panel 1375×859 at y=41 under 41px bar (fills 900px sidebar body): panel `h-full`, stage `h-734`, toolbar `h-49`, viewport `h-30`, all 8 toolbar controls visible | matches |
| Canvas/select style rule | dsh uses inline frame size + computed select coords | classes only: `[zoom:*]`/`canvasDeviceFit`/cursor classes; select list centered over stage | styleUrl rule satisfied; select anchor deviation flagged |
| Select state | stored preset/zoom/permission selected | `preset=custom`, `zoom=fit`, permissions `granted` render after options exist | fixed |
| Dark palette | `.dcf-palette-dark` class | panel text `oklch(0.967 0.003 264.542)`, canvas bg `oklch(0.13 0.028 261.692)`, toolbar border `oklch(0.373 0.034 259.733)`; light and dark screenshots re-shot with all controls | dark pairs applied via palette class |
