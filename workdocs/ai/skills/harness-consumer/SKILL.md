---
name: harness-consumer
description: Use the harness plugins in an Angular application - turn a plugin on, put a component of a plugin on a page, add its route and menu entry, or wire the whole app configuration of another Angular app that installs the plugins. Use when using the plugins from outside their repository: "ligar o plugin na minha página", "usar o plugin em outro app", "instalar os plugins do harness", "app.config do consumer", "colocar um componente do plugin numa página", "turn a plugin on in the app". Do NOT use to write or change a plugin (harness-plugin), to make a component (harness-ui-components), to build a settings page or model (harness-settings), or to create an ordinary page of an app (decaf-angular-pages).
---

# Harness consumer: use the plugins in an Angular application

For whoever **uses** the plugins: turn a plugin on, put a component of a plugin on a page, add the route and the
menu entry, here (`src/frontend`) or in another Angular application that installs the plugins.
Writing or changing a plugin: `harness-plugin`. Making a component: `harness-ui-components`. A settings page:
`harness-settings`.

## What you want -> what you write -> where

| What you want | What you write | Where |
|:--|:--|:--|
| Turn a plugin on here | nothing when it has `src/ui/plugin.ts`: `bin/plugin-list.mjs` lists it in `HARNESS_PLUGINS`, which the app hands to `provideHarnessPlugins` | `src/frontend/src/app/plugins/plugins.generated.ts`; `src/frontend/src/app/app.config.ts:137` |
| Put a plugin component on a page here | page model extending `HarnessPageModel` with `@uislot(Component, inputs)` | `src/frontend/src/app/pages/<name>/<Name>Page.ts` |
| Add a route and its menu entry | `@uipage<DcfPageComponent>({ path, model: () => import(...), isCrud: false, menu: { label, icon } })` | `src/frontend/src/app/AppRoutes.ts` |
| Add the menu texts | `menu.<key>` in both languages | `src/frontend/src/assets/i18n/en.json`, `pt.json` |
| Give a page slots of its own | a host registry of the page and `registerPanelSlots(...)` in `page()`; other plugins fill it with `@panel({ slot })` | `plugins/workspaces/src/ui/plugin.ts:98` |
| Give the right panel the page's session and workspace | `registerRightPanelPage(page)` in `page()` | `plugins/side-panel/src/ui/registry.ts:51` |
| Use the plugins in another Angular app | the app configuration, tokens, styles, tsconfig paths, route file and page | [references/there.md](./references/there.md) |

Complete copyable examples: [references/here.md](./references/here.md) for this repository,
[references/there.md](./references/there.md) for another Angular application.

## Turn on is not show

- **Turn on** is what `provideHarnessPlugins([...])` receives and the server enables: the plugin gets an injector with
  its `providers` and `HARNESS_UPDATES`, its `texts` are added and its `start()` runs. With the second argument `true`,
  it also puts itself in the page: its panels are registered, its declared `shortcuts` are registered and its `page()`
  runs.
- **Show** is the `@uislot(Component, inputs)` of a page: it puts a component where the page draws it, whether or not
  any panel of the plugin is on the screen. A component a plugin declares in `HarnessPlugin.components` is created with
  the injector of that plugin while the plugin is on, and not drawn while the plugin is off.

## What `provideHarnessPlugins` does today

`provideHarnessPlugins(plugins, inPage = false)` (`plugins/core/src/ui/plugin/provide.ts:38-82`) runs once as an app
initializer:

1. Remembers the component selectors each plugin declares in `components` (`:39`) and adds each plugin's `texts` under
   the application texts (`:44`).
2. Watches `isPluginActive(plugin.id)` (`:46`). While on, it creates one environment injector for the plugin with
   `HARNESS_UPDATES` of its connection and `plugin.providers` (`:54-64`), registers it for the components of the plugin
   that a page places by hand (`:65`), runs `plugin.start()` inside that injector (`:75`) and, only with `inPage`
   (`true`), registers its `panels` in the slots of their owners (`:66`), registers its `shortcuts` when the app provides
   `HARNESS_SHORTCUTS` (`:67`) and runs `plugin.page()` after `start()` (`:76`).
3. While off, with `inPage` (`true`) it hands `null` as the injector (`:51`) so each slot owner decides what stays (a
   right-panel card stays dimmed); it removes the injector, destroys the screens and keeps the texts.

`inPage` is `true` only in this repository (`src/frontend/src/app/app.config.ts:137`:
`provideHarnessPlugins(HARNESS_PLUGINS, true)`). Another application leaves it out: a plugin turns on and runs
`start()`, but puts nothing in its page.

Panels go to the owner of the slot their `@panel({ slot })` names (`plugins/core/src/ui/plugin/panels.ts:72-87`); a
slot with no owner is ignored. The workspaces plugin registers the Workspace page's slots and the Workspace as the
page the right panel follows in its `page()` (`plugins/workspaces/src/ui/plugin.ts:95-110`). `start()`, `page()` and
the plugin injector are disposed when the plugin turns off and made again when it turns on.

A page declares slots of its own in the `page()` of the plugin that owns it: `registerPanelSlots(slots)` returns a
disposer, passed to `inject(DestroyRef).onDestroy(...)` (`plugins/workspaces/src/ui/plugin.ts:98`). Each owner gets
each panel with its `injector` (`null` while the plugin of the panel is off). The same `page()` calls
`registerRightPanelPage({ sessionId, workspaceId, workspacePath, ... })` so the side panel follows the last page on
screen (`plugins/side-panel/src/ui/registry.ts:51-54`); the app binds the services the callbacks read.

## Hand-placed components

A component of a plugin put by hand on a page (`@uislot(Component)` in a `HarnessPageModel`) finds the `providers` of
its plugin. The component is created with the injector of its plugin while the plugin is on: a region goes to the slot
registry (`src/frontend/src/app/services/page-slots.service.ts:88-113`) and `main` is drawn by
`ngx-decaf-harness-plugin-host` (`plugins/core/src/ui/components/plugin-host/`). While the plugin is off the component is
not drawn; turned on or off with the page open, it leaves and comes back with the new injector.

The plugin declares its hand-placed components by selector in `HarnessPlugin.components`
(`plugins/core/src/ui/plugin/plugin.ts`): `git` declares its four screens that inject the plugin's services
(`ngx-decaf-harness-git-pull-request`, `...-pull-request-button`, `...-branch-line`, `...-changes-summary`) and
`remote` its info line (`ngx-decaf-harness-remote-info-line`). A component no plugin declares is created with the
injector of the page. The step content of the onboarding window (`OnboardingStepScope`) is the exception: it only makes
sense inside the window, which mounts each step with the injector of its plugin.

## Which plugins count as on

The **server** says. `DcfHarnessNoticesService` reads `GET /plugins` (`plugins/core/src/ui/services/notices.service.ts:247-258`),
`applyPluginStatuses` keeps the enabled ids (`:103-116`) and calls `setActivePlugins` (`plugins/core/src/ui/plugin/plugin-activity.ts:26`).
`isPluginActive(id)` returns true for every id while the list has not been read yet (`active() === null`, `:46-51`) and
for enabled statuses afterwards.

The app starts the service and re-reads on each page enter (`src/frontend/src/app/app.config.ts:130-136`). An app that
never calls `start()` leaves the list unread, so every plugin it passed to `provideHarnessPlugins` counts as on. Before
the first answer every listed plugin is on: its `start()` has run (and, with `inPage`, its panels are registered and its
`page()` ran); once the answer arrives, those off lose their injector and their screens. A plugin the app lists but the
server does not enable stays in the bundle (its class is loaded) and its screens are never mounted.

## Splash and start owner

The harness application draws a static splash in `src/frontend/src/index.html` (`#harness-splash`,
the logo and name of `desktop/splash`) before any script of the application, with inline styles and
a 10000 ms fail-safe. `DcfHarnessStartService` (`src/frontend/src/app/start/start.service.ts`) is
started by an app initializer (`src/frontend/src/app/app.config.ts`): it waits for the first
`NavigationEnd`, runs the `warm()` of every plugin that is on (`HarnessPlugin.warm()`, empty by
default), and removes the splash once the non-background reads settle, at most 3000 ms after the
first route; a failed read never blocks it. `main.ts` removes the splash when the bootstrap fails.

On the desktop page (`HARNESS_DESKTOP = true`) an inline script in `index.html` adds the
`harness-desktop` class before the first paint, so the browser splash is never drawn; the Tauri
shell keeps the main window hidden and its own splash up until the page sends `page_ready` (or its
10 s limit), and keeps a hidden start hidden. The page sends `page_ready` when the start owner ends.

The held reads are behind the root `HARNESS_READS` token (`@decaf-ts/harness-core/ui/shell`,
`ReadCache`, no Angular); the plugins' warm reads and the clients (`ProvidersClient`, `CliClient`,
`OpenInAppClient`) share it. An application that adopts the splash copies its markup and id, wires
`DcfHarnessStartService.start()` in an app initializer, and gives `HARNESS_UI_API_BASE` /
`HARNESS_UI_API_TOKEN` so the cache and clients can read.

## What another application needs besides the front end

1. **A harness server** (`@decaf-ts/harness`, this repository's Nest application) reachable at an address, with the
   plugins enabled there; the server owns sessions, tools, stored rows and routes.
2. **Its address and token**: `HARNESS_UI_API_BASE` (string; defaults to `globalThis.HARNESS_API_BASE_URL` or `""`) and
   `HARNESS_UI_API_TOKEN` (a function returning the bearer token, no default).
3. **The preferences and providers contracts**: `HARNESS_PREFERENCES_API` (no default; the harness app binds its own
   `HarnessApiClient`, which is not a package) and `HARNESS_PROVIDERS_API` (`provideHarnessProviders()` answers it).
4. **The updates connection**: `provideHarnessPlugins` provides `HARNESS_UPDATES` in each plugin injector through
   `DcfHarnessConnectionService`; the type is the stored `GeneralSettings.connection` setting or what the plugin passes
   to `super({ connection })`. The app gives nothing else per plugin. A page that listens to updates injects
   `HARNESS_UPDATES`.
5. **Texts**: the plugin `texts` are added to `@ngx-translate/core` (`addPluginTexts`), so the app provides the
   translate service; the application catalogue wins over the plugin texts.
6. **Token stylesheets**: `plugins/core/src/ui/styles/variables.css` (imports the for-angular sheets and `tokens.css`,
   the `--dcf-harness-*` tokens) and a Tailwind 4 entry with `@source` lines over the plugin sources it uses.
7. **The tsconfig paths** that compile the plug-in sources today (Limits (a)).

## Limits today

**(a) The packages publish no screens.** Every plugin `package.json` maps `./ui` to its `shared` build (for example
`plugins/core/package.json:22-25`; `plugins/terminal/package.json:57-60`; `plugins/workspaces/package.json:42-45`)
and no package exports `./ui/shell`. An application that installs one of these packages gets the models and
contracts from `./ui`, never a component. Another application compiles the plugins from source: the tsconfig `paths`
of this app map each entry to `plugins/<id>/src/ui/...` (`src/frontend/tsconfig.json:33`, for example `:47-48`, `:90`).
That is the only way today; the packaging ticket is open (`workdocs/ai/artifacts/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin.md:16`).
