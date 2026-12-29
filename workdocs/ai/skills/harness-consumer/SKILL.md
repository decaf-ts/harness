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
| Give a page slots of its own | a host registry of the page and `registerPanelSlots(...)` in `start()`; other plugins fill it with `@panel({ slot })` | `plugins/workspaces/src/ui/plugin.ts:98` |
| Give the right panel the page's session and workspace | `registerRightPanelPage(page)` in `start()` | `plugins/side-panel/src/ui/registry.ts:51` |
| Use the plugins in another Angular app | the app configuration, tokens, styles, tsconfig paths, route file and page | [references/there.md](./references/there.md) |

Complete copyable examples: [references/here.md](./references/here.md) for this repository,
[references/there.md](./references/there.md) for another Angular application.

## Turn on is not show

- **Turn on** is what `provideHarnessPlugins([...])` receives and the server enables: the plugin gets an injector, its
  panels are registered, its shortcuts are registered and its `start()` runs.
- **Show** is the `@uislot(Component, inputs)` of a page: it puts a component where the page draws it, whether or not
  any panel of the plugin is on the screen. A plugin that is off on the server still shows a component placed by hand
  (see Limits (b) and (c) for what that loses).

## What `provideHarnessPlugins` does today

`provideHarnessPlugins(plugins)` (`plugins/core/src/ui/plugin/provide.ts:32-69`) runs once as an app initializer:

1. Adds each plugin's `texts` under the application texts (`:37`).
2. Watches `isPluginActive(plugin.id)` (`:39`). While on, it creates one environment injector for the plugin with
   `HARNESS_UPDATES` of its connection and `plugin.providers` (`:47-57`), registers its `panels` in the slots of their
   owners (`registerPluginPanels(plugin.panels, injector)`, `:58`), registers its `shortcuts` when the app provides
   `HARNESS_SHORTCUTS` (`:59`), and runs `plugin.start()` inside that injector (`:65`).
3. While off, it hands `null` as the injector (`:44`) so each slot owner decides what stays (a right-panel card stays
   dimmed), destroys the injector and its screens, and keeps the texts.

Panels go to the owner of the slot their `@panel({ slot })` names (`plugins/core/src/ui/plugin/panels.ts:72-87`); a
slot with no owner is ignored. The workspaces plugin registers the Workspace page's slots and the Workspace as the
page the right panel follows (`plugins/workspaces/src/ui/plugin.ts:95-110`). `start()` and the plugin injector are
disposed when the plugin turns off and made again when it turns on.

A page declares slots of its own in the `start()` of the plugin that owns it: `registerPanelSlots(slots)` returns a
disposer, passed to `inject(DestroyRef).onDestroy(...)` (`plugins/workspaces/src/ui/plugin.ts:98`). Each owner gets
each panel with its `injector` (`null` while the plugin of the panel is off). The same `start()` calls
`registerRightPanelPage({ sessionId, workspaceId, workspacePath, ... })` so the side panel follows the last page on
screen (`plugins/side-panel/src/ui/registry.ts:51-54`); the app binds the services the callbacks read.

## Which plugins count as on

The **server** says. `DcfHarnessNoticesService` reads `GET /plugins` (`plugins/core/src/ui/services/notices.service.ts:247-258`),
`applyPluginStatuses` keeps the enabled ids (`:103-116`) and calls `setActivePlugins` (`plugins/core/src/ui/plugin/plugin-activity.ts:26`).
`isPluginActive(id)` returns true for every id while the list has not been read yet (`active() === null`, `:46-51`) and
for enabled statuses afterwards.

The app starts the service and re-reads on each page enter (`src/frontend/src/app/app.config.ts:130-136`). An app that
never calls `start()` leaves the list unread, so every plugin it passed to `provideHarnessPlugins` counts as on. Before
the first answer every listed plugin is on: its panels are registered and `start()` has run; once the answer arrives,
those off lose their injector and their screens. A plugin the app lists but the server does not enable stays in the
bundle (its class is loaded) and its screens are never mounted.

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

**(b) A component put by hand with `@uislot` lives outside the plugin injector.** The plugin injector exists only while
the plugin is on and is handed to its panels (`plugins/core/src/ui/plugin/provide.ts:47-58`). A page mounts its parts
through the page's own injector: a region goes to the slot registry (`src/frontend/src/app/services/page-slots.service.ts:88-113`)
and `main` is rendered by the engine as a `@uielement` tag (`plugins/core/src/ui/slots/layout-model.ts:130`). So a
provider of the plugin's `providers` is not found by a component placed by hand. What that affects today:

- `terminal`: `TerminalPlugin.providers` holds `DcfHarnessTerminalPanelService` only (`plugins/terminal/src/ui/plugin.ts:23`,
  `@Injectable()` of `plugins/terminal/src/ui/panel/terminal-panel.service.ts:64-65`). No exported component injects it;
  `TerminalComponent` reads root and optional tokens (`plugins/terminal/src/ui/components/terminal/terminal.component.ts:157-161`).
  Not affected.
- `git`: `GitPlugin.providers` holds `DcfHarnessGitHostService`, `GIT_HOST` and the info services
  (`plugins/git/src/ui/plugin.ts:35-40`; all `@Injectable()` without `providedIn`, e.g.
  `plugins/git/src/ui/helpers/info.service.ts:18`). Affected (inject without `optional`):
  `DcfHarnessGitPullRequestComponent` (`plugins/git/src/ui/components/pull-request/pull-request.component.ts:72`),
  `DcfHarnessGitPullRequestButtonComponent` (`plugins/git/src/ui/components/pull-request-button/pull-request-button.component.ts:34`),
  `DcfHarnessGitBranchLineComponent` (`plugins/git/src/ui/components/branch-line/branch-line.component.ts:27`),
  `DcfHarnessGitChangesSummaryComponent` (`plugins/git/src/ui/components/changes-summary/changes-summary.component.ts:32`).
  Not affected: `DcfHarnessGitChangesComponent`, `DcfHarnessGitDiffComponent`, `DcfHarnessGitBranchComponent`,
  `DcfHarnessGitWorktreesComponent` take `GIT_TRANSPORT` and `GIT_HOST` as optional
  (`changes.component.ts:172-173`, `diff.component.ts:146-148`, `branch.component.ts:108-109`,
  `worktrees.component.ts:221`) and fall back to the HTTP client. `DcfHarnessGitWorktreeToggleComponent` needs the
  application's `HARNESS_WORKSPACE_PAGE` (`worktree-toggle.component.ts:39`), not a plugin provider.
- `browser`: `BrowserPlugin.providers` binds `BROWSER_PICK_CHAT` (`plugins/browser/src/ui/plugin.ts:33`).
  `BrowserPanelComponent` injects it as optional (`plugins/browser/src/ui/components/panel/panel.component.ts:157`) and
  says so when absent; `BROWSER_INSTALL_FEED` and `BROWSER_SETTINGS_CLIENT` are root-provided
  (`plugins/browser/src/ui/transport/install-feed.ts:168-171`, `settings-client.ts:63-66`). Not fatal; pick-to-chat is
  off.
- `remote`: `RemotePlugin.providers` holds `DcfHarnessRemoteInfoService` (`plugins/remote/src/ui/plugin.ts:19`,
  `@Injectable()` of `plugins/remote/src/ui/services/info.service.ts:22-23`). Affected:
  `DcfHarnessRemoteInfoLineComponent` (`plugins/remote/src/ui/components/line/line.component.ts:23`, no `optional`). The
  other remote components use the root `DcfHarnessRemotePageService` (`plugins/remote/src/ui/services/page.service.ts:43`)
  and the root tokens `REMOTE_TRANSPORT` and `REMOTE_CONFIRM` (`remote.transport.ts:188`, `confirm.ts:12`); not affected.
- Onboarding components of `core`, `workspaces` and `providers` inject `OnboardingStepScope`, which only those plugins
  provide (`plugins/core/src/ui/plugin.ts:36`, `plugins/workspaces/src/ui/plugin.ts:30`,
  `plugins/providers/src/ui/plugin.ts:24`): `DcfHarnessOnboardingPluginsComponent`
  (`plugins/core/src/ui/components/onboarding-plugins/onboarding-plugins.component.ts:57`),
  `DcfHarnessOnboardingSettingsComponent` (`plugins/core/src/ui/components/onboarding-settings/onboarding-settings.component.ts:59`),
  `DcfHarnessWorkspacesOnboardingComponent` (`plugins/workspaces/src/ui/components/onboarding/onboarding.component.ts:56`).
  Affected.

Put such a component on a page only inside the slot of a slot owner (a panel of the plugin) or where the plugin's
providers are reachable.

**(c) No option turns a plugin on without it registering itself in the page.** `provideHarnessPlugins` always
registers `plugin.panels` (`plugins/core/src/ui/plugin/provide.ts:58`) and runs `start()` (`:65`); the only option of
a plugin is its connection (`HarnessPluginOptions`, `plugins/core/src/ui/plugin/plugin.ts:34-37`). A plugin with no
panels registers none, and its `start()` still runs.

