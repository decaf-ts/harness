# `@decaf-ts/harness-browser`

Browser plugin: the agent browser tools, the live view streamed to the
right-sidebar panel (`BrowserPanelComponent`), the browser discovery and the in-app download.

## Layout

| Path | Contents |
| --- | --- |
| `src/shared/` | `BrowserSettings` model (stored, and drawn by the settings screen), defaults, patch validator, errors, URL policy, permissions table, frame/event/command protocol types, constants |
| `src/backend/` | Server side: `bundle.ts` (registration), `config.ts` (environment), `platform.ts` (every rule that depends on the operating system), `http/` (controllers; the settings routes also answer with the plugin off), `services/`, `install/`, `browser/` (driver, manager, operations), `cdp/` and `dom/` (page snapshot), `screencast/` (views), `tools/`, `memory/` (recall) |
| `src/ui/` | `BrowserPlugin` (`plugin.ts`, `panels.ts`, `shell.ts`), texts (`i18n/`), dev-only fake feed |
| `src/ui/components/` | `chrome-install/`: the screen shown while the server has no browser; `panel/`: the Browser tab |
| `src/ui/transport/` | Feed of the views, clients of the install and of the settings menu; the composer of the picks |
| `src/ui/helpers/` | Frame codec, input mapping, reconnect plan, client URL policy, dev-fixture guard, install flow, feed spec (+ `*.spec.ts`) |
| `tests/` | Plugin-local Vitest test placeholder; shared tests live in `tests/unit/plugins/browser/` |

## HTTP routes

All routes answer 404 while the plugin is disabled, and use the authentication of the harness.

| Route | Answer |
| --- | --- |
| `POST /browser/view/:viewId/:command` | `{"ok": true}`; 404 without an open view, 422 malformed command, 423 refused address. The local port of the request is kept as the harness port before the command is looked at; a command with no port refuses every loopback address as the harness |
| `GET /browser/sessions/:sessionId/tabs` | `{"tabs": [{"id", "title", "url", "active", "stopped"}]}`; never starts a browser |
| `DELETE /browser/sessions/:sessionId` | `{"ok": true}`; ends the browser of the session and forgets its tabs |
| `GET /browser/settings`, `PUT /browser/settings` | Settings with their defaults and `outputDirRoot` (the folder `outputDir` must stay inside); 422 names the invalid field |
| `GET /browser/chrome/status` | The browser found, or `no-chrome` with what was searched and how to install one |
| `POST /browser/chrome/install` | 202 started, 200 already running or ready, 422 no build for this machine |
| `GET /browser/chrome/install` | The present state of the install in JSON |
| `DELETE /browser/chrome/install` | Cancels the install; during the libraries step, only that step |

A view's events are pieces of the `BrowserView` updates item (`[viewId, sessionId]`, `sessionId`
`null` when none); the install progress is the `BrowserInstall` item `all`, whose present state is
read by `GET /browser/chrome/install`. `BrowserPlugin` declares `WEBSOCKET`, `own: true`, so both
items travel on a WebSocket of their own, outside the browser's six. The old
`GET /browser/view/:viewId/stream` is gone (`404`). A view keeps only the newest waiting frame
for a reader that is behind. `GET /browser/chrome/status` carries `cause` when this Node takes no WebSocket
(`^22.21.0 || >=24.9.0`).

The panel and the browser belong to the session. A view opened with a session shows the browser of
that session's agent, opening its first tab when the agent has not, and never closes its pages: the
person and the agent see the same tabs, whoever comes first, before the first message too. Moving
between sessions or workspaces keeps every browser. A browser ends when its panel tab is closed
(`DELETE /browser/sessions/:sessionId`), when its session is archived, or when the server stops. A hidden panel closes its feed and opens it again when shown;
one that was never shown opens none.

The open tabs of each session are stored (`harness_browser_tabs`, through `ModelService`): session,
address, title and times, never page content, cookies or form data. Only http(s) addresses are kept,
without user, password, parameters whose whole name is a credential, `code` with `state` (a sign-in
return), or a fragment that holds parameters.
After a restart the tabs come back stopped at their last address; the selected one loads when the
browser is shown or a tool uses it, each other one when it is selected. A tab that fails to load keeps its address and tries again when
selected. After a browser crash the tabs come back at the next use.

The server keeps at most `BROWSER__MAX_VIEWS` browser tabs, stopped ones included. Past it the least
recently used one is closed. A tab is protected when it is the selected one of a browser that a page
shows or that the agent uses, and also while it is loading or playing audio or video; when all are
protected the limit is passed. Downloads and Web Audio
are not detected.

A view without a session, or with the browser turned off in the settings, owns one page of a
headless browser: downloads and file choosers are denied,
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
| `BROWSER__MAX_VIEWS` | `32` | Browser tabs the server keeps; past it the least recently used one is closed |
| `BROWSER__GRACE_MS` | `30000` | Time an owned page waits for its viewer to return |
| `BROWSER__INSTALL_TIMEOUT_MS` | `600000` | Longest download |
| `BROWSER__INSTALL_MAX_BYTES` | `1073741824` | Largest build on disk (linux x64 takes about 730 MB) |

The plugin takes the harness home from the host (`ctx.harnessHome`, resolved by the harness home owner); its browser folders live under that folder and never fall back to the current folder. The user settings (visible browser,
sandbox, viewport, approvals, limits) are one row of `harness_browser_settings`.

## Panel contract

- Selector `ngx-decaf-harness-browser-panel`, `@Dynamic()`, OnPush, `IDecafComponent` surface, theme
  class map in `theme.ts`, styles via `styleUrl`, class prefix `dcf-`.
- Inputs: `sessionId` (optional), `viewId`, `initialUrl`, `allowedLoopback`, `devFixture`, `feed`,
  `apiBaseUrl`, `apiToken`, plus the `IDecafComponent` inputs. With a `sessionId` the panel shows that session's
  browser, and a change of session starts it over; it works without one and never shows a
  no-session restriction.
- Output: `inspectPickEvent` (picked page element).
- Picked elements also go to the composer the application provides as `BROWSER_PICK_CHAT`
  (`ui/transport/pick-chat.ts`): one chip per conversation, at most 20 elements of one
  page (`ui/helpers/inspect-picks.ts`). Without a provider the panel says no conversation can
  receive them.
- The more menu reads `GET /browser/settings` each time it opens and offers "Show browser window"
  (checked while `headless` is false, disabled on a host without a display, absent when the
  settings cannot be read). It writes `headless`, which applies to the browsers of the sessions:
  they restart with their tabs.
- Default feed: a view is addressed by view id alone — the `BrowserView` updates item
  (`browserViewId(viewId, sessionId)`) observed through the `HARNESS_UPDATES` of the plugin's
  injector, and REST `/browser/view/:viewId/:command` POSTs with the token (`apiToken`) in the
  `Authorization` header, never in an address. `changed()` or the first piece calls `onOpen`; a
  `changed()` after the first closes with `1012` (the plugin restarted), and a `close` piece, a
  close-coded `error` piece or `lost` closes the feed once; the panel retries with its backoff.
  `lost` asks `GET /browser/chrome/status` with a time limit (`BROWSER_STATUS_TIMEOUT_MS`): a
  refused token and a missing backend keep `4401` and `4504`, and any other answer or silence
  closes `1006`. The install feed follows `BrowserInstall` `all`, reads the present
  state by `GET /browser/chrome/install` at each `changed()` (a piece that arrives meanwhile wins),
  and retries on `lost` with the same delays. When the panel is lost it reads
  `GET /browser/chrome/status` and shows its `cause` in the place of the lost notice.
- `viewId` is unique per panel by default.
- The `closed` hook of the panel (`ui/panels.ts`) runs when the person closes the panel tab and calls
  `endSessionBrowser` (`DELETE /browser/sessions/:sessionId`); its `restore` hook shows the tab again
  after a reload while the server holds tabs (`hasSessionBrowser`).
- **No fake data is ever used by default.** The dev-only fixture is opt-in through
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

## Dev-only fixture

`createDevFakeFeed()` emits a canned two-tab state and one static `320x200` JPEG. Enable it
only for development/visual comparison with `?browserFixture=1` (or `[devFixture]="true"`), and
only in dev builds (`ngDevMode`); production builds drop the dynamic import/chunk. Specs inject
their own `IBrowserFeed` through `[feed]`.

## Verification

- Typecheck plugin: `npx tsc -p plugins/browser/tsconfig.json --noEmit`
- Shared unit tests: `npx vitest run tests/unit/plugins/browser`
- Helper specs: `npx vitest run plugins/browser/src/ui/helpers --cache=false`
- Frontend app typecheck: `./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src`
  (`tsconfig.app.json` and `tsconfig.browser-app.json` map `@decaf-ts/harness-browser/ui` to its sources).
- Angular specs: `npm run test:frontend -- "../../../plugins/browser/src/ui/**/*.spec.ts"` (the paths
  are relative to `src/frontend/src`)
- Server tests: `npm --prefix plugins/browser run build`, then
  `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration/server/browser-plugin --no-file-parallelism`.
  `browser-plugin-real-chrome` drives an installed browser and passes without one;
  `browser-plugin-real-install` downloads the real build only with `BROWSER_REAL_INSTALL=1`.
- Visual verification (worktree dev server on 127.0.0.1:4320, `/home?browserFixture=1`, expanded
  panel with free-size bar open so every control is visible; 1440×900 viewport) was performed in
  both light and dark modes; the screenshots are not committed in this tree.
- Two-entry layout verified on `/workspace?browserFixture=1`: body 859px client / 1718px scroll,
  Workspace inspector at y=41 h=859, browser panel at y=900 h=859 (stacked full height).
