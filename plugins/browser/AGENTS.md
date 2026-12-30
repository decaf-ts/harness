# AGENTS.md — `@decaf-ts/harness-browser`

## Purpose

Harness-internal plugin package of the browser capability:
the agent browser tools, the shared browser contracts, and the live right-side
browser panel (screencast viewer). It loads through `PluginLoaderService` from the
v2 `decaf.plugin` manifest (`apiVersion: 2`, `id: "browser"`, entry
`./dist/index.js`) only when `@decaf-ts/harness-browser` is allowlisted.

## Layout

- `src/shared/` — pure contracts shared by the server and the client: settings
  defaults and validator, `BrowserSettings` model, errors, URL policy, frame and
  event protocol types, constants.
- `src/backend/` — server-only surface: `bundle.ts`, `config.ts`, `platform.ts`,
  `http/BrowserController.ts`, `http/BrowserSettingsController.ts` (the settings routes, served also with the plugin
  off), `services/`, `install/`, `browser/`, `cdp/`, `dom/`,
  `screencast/`, `updates/BrowserSources.ts`, `tools/`, `memory/`. A view is addressed by its id
  alone: its events are pieces of the `BrowserView` updates item (the item is the JSON
  `[viewId, sessionId]`, `null` for no session, written and read by `browserViewId` and
  `parseBrowserViewId`), and commands go to `/browser/view/:viewId/:command`; `sessionId` is never
  a path segment. The other routes are `/browser/settings`, `/browser/chrome/status`,
  `/browser/chrome/install` (JSON present state), `/browser/sessions/:sessionId/tabs` and
  `/browser/sessions/:sessionId`. `BrowserPlugin` declares `WEBSOCKET`, `own: true`, so the view
  and the install job (`BrowserInstall`, item `all`) travel on a connection of their own, outside
  the browser's six.
  A session owns its browser: a view of a session shows the agent's. It ends with its panel tab,
  its archived session or the server, never on leaving a workspace. `BrowserTabService` stores the
  open tabs (`backend/models/BrowserTabRecord.ts`) and the runtime applies one tab limit to all.
  Never delete stored tabs on a shutdown, restart or disable path; a conversation deleted for good
  removes its stored tabs on `workspace/session-deleted`.
- `src/ui/` — client-only surface: pure helpers
  (frame codec, input mapping, reconnect plan, client URL policy), `BrowserPlugin`
  (`plugin.ts`, `panels.ts`), the live `BrowserPanelComponent` (`components/panel/`)
  and the dev-only fake feed used by specs and the marked dev fixture. Texts in
  `i18n/`. A new component goes to
  `src/ui/components/<name>/`, a transport to `src/ui/transport/`.
- `README.md` — routes, tools, configuration, download and the panel contract.

The tree and the imports of each folder are checked by
`tests/unit/plugins/browser/structure.test.ts`.

## Rules of the backend

- **Seams.** `playwright-core` is imported only by `browser/playwright-driver.ts`
  (loaded on first use) behind `IBrowserDriver`, and its CLI is started only by
  `install/playwright-installer.ts`. The controller uses the views only through
  `IBrowserViewSource` (`src/shared/view-source.ts`), so another carrier can replace
  Chromium. The Tauri carrier is deferred
  (`TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`).
- **Platform.** Only `platform.ts` depends on the operating system, as pure functions
  that take the platform as an argument. `CHROME_DISCOVERY_ORDER` is the only home of
  the discovery order: `BROWSER__EXECUTABLE_PATH`, `externals`, `chromePath`,
  `CHROME_PATH`, Google Chrome, Chromium, Microsoft Edge, Playwright cache.
- **Services** are decaf singletons: `new X()` returns the live instance. Each one has a
  `configure(...)` that `activateBrowser` calls on every activation and that tests use to
  replace collaborators.
- **Lifetimes.** A session, a view, an install job, a discovery and the plugin may end during any
  `await`. Take the owner's signal or state before the first wait and check it after each one,
  before starting anything that outlives the call (`browser/lifetime.ts`,
  `BrowserRuntimeService.lifetime`, `IEntry.ended`, the `turn` of `ScreencastView`).
- **Routes write their own response.** The plugin gateway fixes the status of a POST; the
  commands and the status routes write theirs.
- **Tools** return expected failures as error results, never as exceptions: the registry
  drops the metadata of an exception, and the recall needs it. `requiresApprovalFor`
  must stay an arrow function, the harness calls it without its owner.
- **Download.** Builds go to `<externals>/chromium/<platform>-<arch>/<version>/`
  (`BROWSER__EXTERNALS_DIR`, `BROWSER__INSTALL_TIMEOUT_MS`, `BROWSER__INSTALL_MAX_BYTES`).
  Never run an official installer. Only `install/privilege-runner.ts` may ask for root,
  through `pkexec`, and only for the Linux libraries; the harness never handles the password.
- **Secrets.** Site credentials typed in the panel go to the page and nowhere else: never
  log a command body.
- **Moving to a new Playwright** changes `CHROMIUM_VERSION` and the build table in
  `platform.ts` together with the dependency; `platform.test.ts` compares them with the
  installed registry.

## Boundaries

- Shared modules stay framework-free: no Angular, no Nest, no `node:*` imports.
- The backend never imports from `src/ui/`; the UI never imports `src/backend/`.
- Do not import host internals. Use the plugin context and the harness shared
  package only.
- Failures are `BaseError` subclasses from `src/shared/errors.ts`; never raw
  `Error`, never `console.*`.
- Styling follows the harness frontend rules: Tailwind utilities in `theme.ts`,
  class prefix `dcf-`, no `dsw-`, no BEM hooks, `dark:` pairs on every colour,
  `styleUrl` only, library components first.

## Tests

- Pure shared modules: `tests/unit/plugins/browser/**/*.test.ts` in the root
  Vitest tree (`.test.ts`, never `.spec.ts`).
- Plugin-local tests: `plugins/browser/tests/unit/**/*.test.ts`.
- Angular UI specs live beside their source as `*.spec.ts` and run through the
  frontend test runner:
  `npm run test:frontend -- "../../../plugins/browser/src/ui/**/*.spec.ts"`.
- Server suites: `tests/integration/server/browser-plugin-*.test.ts`, over the built
  plugin. They pretend the host (`pretendHost`): a default suite never looks for the
  browsers of the machine, never downloads one and never runs `pkexec`. The two
  `browser-plugin-real-*` suites are the exceptions, and skip by themselves.
