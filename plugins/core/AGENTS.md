# AGENTS.md - core

`@decaf-ts/harness-core`: general and theme settings, the components every plugin uses (settings, PIN, menu, the decisions card and what `@decaf-ts/harness-core/ui/common` exports), the undrawn components (`plugins/core/src/ui/undrawn`), the token stylesheets (`plugins/core/src/ui/styles`) and the slot contract (v2 plugin, id `core`, always on: `LOCKED_PLUGINS`).

## Boundaries

- `src/shared/models/GeneralSettings.ts` is the only settings model: the stored row and the form of every
  group of the General section. A new general or theme option is a field of it, its default (`DEFAULT_GENERAL_SETTINGS`) and
  its reader in `src/shared/settings.ts`, and its name in the fields of a group (`GENERAL_SECTION`, `plugins/core/src/ui/helpers/settings-tabs.ts`).
  Allowed values and limits: `src/shared/constants/general.ts`.
- `src/shared/` never imports `node:*`, Nest, Angular or `@decaf-ts/harness/shared` (the plugin build does
  not resolve it).
- `src/backend/`: `GeneralSettingsService` (`harness-general-settings`) validates, merges and stores the row
  and copies the old groups of `harness-settings` once; a failed read of them throws and stores nothing.
  It rereads the row from the filesystem adapter on read and before a command (`refreshCommandEnvironmentFilter`)
  and applies the command environment filter there and on save, with no repository observer, so another
  server's settings change never crashes this one. `GeneralSettingsController` serves `/general-settings`.
  `sessionDays()` reads the stored session lifetime (`GeneralSettings.sessionDays`, default `""`); the bundle
  registers it with `AccountService.useSessionDays` when `harness-account` is registered, so a stored value
  applies to open sessions and prunes older ones. The bundle closes the generated routes.
- `plugins/core/src/ui/components/settings/`: the page, its card, group, item, switch row of a plugin, rows, empty state, delete question, failure over the page, form, section, tabs, palette and upload rows, and the one save queue of the settings sections (`plugins/core/src/ui/services/save-queue.service.ts`). It imports only its own plugin files,
  `../shared`, `@decaf-ts/harness/shared` and `@decaf-ts/for-angular`. Other plugins draw their settings with
  these components, imported from `@decaf-ts/harness-core/ui` (hooks uses the item).
- `plugins/core/src/ui/components/pin/`: the PIN of the harness (`ngx-decaf-harness-pin`), for any screen that asks or
  changes one (approval PIN rows, chat box). It calls no server.
- `plugins/core/src/ui/components/approval-question/`: the one question shown when a wide action is refused with `401`
  (`ngx-decaf-harness-approval-question`, from `@decaf-ts/harness-core/ui`): the confirmation PIN
  (`ngx-decaf-harness-pin`) or the configured credential (`ngx-decaf-input`), used by the agent pane, the team run, the
  workflow canvas and the board. `DcfHarnessApprovalService` (`@decaf-ts/harness-core/ui/common`) is the one flow:
  each screen takes its own `owner()` (`HarnessApprovalOwner`); `request(error, access, retry)` asks only on a `401`
  that names a secret, `headers()` sends the PIN once and the credential for the screen, `submit(typed)` retries,
  `cancel()` closes, and `release()` (on destroy) closes the question and drops its retry and credential so another
  screen never sees them. `DcfHarnessConfirmService` wraps the library `presentModalConfirm` for a screen that
  discards unsaved input.
- `plugins/core/src/ui/components/menu/`: the one menu of the harness (`ngx-decaf-harness-menu`, from `@decaf-ts/harness-core/ui`): rows,
  boxes beside them, search and keys (a row's `key` runs it with that letter at the level of the focus and is said with
  `aria-keyshortcuts`). It knows no caller. `src/ui` takes it from `@decaf-ts/harness-core/ui/menu`, which imports nothing of the core outside its folder. Its README.
- `plugins/core/src/ui/components/decisions/`: the shared decision card `ngx-decaf-harness-decisions` (`HarnessDecisionsComponent`, exported from `@decaf-ts/harness-core/ui`): one card per decision with kind (`question` reads `Decision needed`), status text, options as a radiogroup with recommendation and chosen marks; choosing is not answering — an option click only marks, the main approve button (`chat-decision-approve-<id>`, `Approve "{label}"`, disabled while `loading()` or nothing marked) emits `choose`, Discuss emits `discuss`; settled cards are read-only. Used by the board drawer for the open question of a task. Its README.
- `plugins/core/src/ui/components/markdown/`: the one Markdown reader of the harness (`ngx-decaf-harness-markdown`). Any place that shows Markdown uses it; no
  other file imports a Markdown parser. Entry `@decaf-ts/harness-core/ui/markdown`, which imports nothing of the core outside its folder: `src/ui` takes it from there, and
  `@decaf-ts/harness-core/ui` imports `src/ui`. Limits, links and streaming: its README.
- `plugins/core/src/ui/components/text-editor/`: the shared text editor (`ngx-decaf-harness-text-editor`): CodeMirror loaded on demand, dark palette, find and replace, Mod-s, a label with required mark, error with `aria-invalid`/`aria-describedby`, help, height presets and the Edit/Preview switch with the Markdown preview by `ngx-decaf-harness-markdown`. It is a form field; the files editor and the Markdown fields of the agents screens use it. Grammars beyond JavaScript and TypeScript come from `HARNESS_EDITOR_LANGUAGES` (`@decaf-ts/harness-core/ui/shell`), answered by the files plugin with its `languages` extra; without an answer the text stays plain. Its README.
- `plugins/core/src/ui/handlers/settings.handler.ts`: `HarnessSettingsHandler`, the one behaviour of a settings screen: read, save of what changed,
  queue, time limit, refusal, notice (`notify`, the only place that knows how the user is told: a toast for a save, the alert over the page for a failure) and the stop while the plugin is off. A plugin
  writes `load` and `save`. `MainComponent` saves through it too (`section.handler.ts` of the application). The library's
  `NgxTransactionHandler` persists whole records through a repository of the browser, which a plugin does not have.
- `plugins/core/src/ui/services/settings-state.service.ts`: whether the plugin of the page is on, and the row that switches it. The application
  provides one for each section; the first card of the page draws the row, and the settings items turn their controls off.
- `plugins/core/src/ui/connection/`: the updates of a page. A screen injects `HARNESS_UPDATES` (provided in the injector of each plugin; in the
  root it shares as `"app"`) and calls `observe(name, id, changed, { hidden: true })`; it knows no address and no type. `changed` carries the piece the
  update gave (`changed(data)`) or none (`changed()`), which means "read the present state"; `DcfHarnessNoticesService` follows the
  `Notice` item `all` there (a piece is a notice, no piece is a read of the statuses and `onConnected`). `connection.service.ts` is the
  only place that chooses: a valid forced type the page received once at load (`HARNESS_CONNECTION_TYPE`, written by the entry
  only for the temporary Cloudflare address) wins over both; else the type the plugin gives to the constructor of its base
  (`super({ connection: { type, own } })`), else the stored setting as it was at page load, else SSE; one connection for each type,
  and one for each plugin with `own`.
  `ConnectionAdapter.ts` (decaf's HTTP adapter; SSE by decaf's dispatcher, WebSocket by `WebSocketDispatcher.ts`) has no Angular and is
  loaded by `import()` on the first item. A hidden page rests by SSE: `ConnectionAdapter.rest(true)` lets every item leave decaf's
  adapter (`UPDATES_LIMITS.hiddenMs`, 250 ms after the page is hidden), which closes the stream when none is left, and keeps it in its
  list; an item observed with `hidden: true` stays alone on the SSE connection while the page is hidden, and one observed while hidden
  opens the connection at once. Seen again, `rest(false)` observes the resting items again and the server says each item once. By
  WebSocket `rest` does nothing, and a page that takes nothing for `UPDATES_LIMITS.stalledMs` is dropped; an SSE connection of its own
  follows the same rule. Server side: `harness-update-sources` of `src/backend/core`. A conversation is followed through the `Session` item by
  `HarnessSessionFollower` (`src/frontend/src/app/transport/session.follower.ts`): the application binds it to `HARNESS_SESSION_FOLLOWER` of `@decaf-ts/harness-core/ui/common`
  (`plugins/core/src/ui/workspace/session-follower.ts`), which `WorkspaceService` and the chat transport use; it reads `GET /sessions/:id/history?after=<last seq>`
  and hands each durable event once and each text piece once.
- `plugins/core/src/ui/workspace/workspace-new-session.registry.ts`: the two registrations a page uses for the first
  conversation: `registerNewSessionIsolation`/`currentNewSessionIsolation` (the worktree choice; a provider replaces the one
  before and the disposer puts it back) and `registerNewSessionCreator`/`currentNewSessionCreator` (a page creates the
  conversation instead of `HarnessApiClient.ensureSession` calling `POST /sessions`; an orchestration page registers it).
- `plugins/core/src/ui/connection/ReadCache.ts` (no Angular) is the in-memory read cache of the page, exposed as `HARNESS_UPDATES.read(name, key, load)` / `drop(name)` and the root `HARNESS_READS` token: it holds only the items of `READ_ITEM` (`src/shared/updates.ts`), drops on the page's own writes, token change, CLI Refresh and plugin turns, and has no server announcement; `HarnessPlugin.warm()` names the warm reads run by the start owner.
- `plugins/core/src/ui/connection/WebSocketDispatcher.ts` is the one file that creates a WebSocket; no plugin or screen opens one itself
  (`tests/unit/structure/persistent-connections.test.ts`). What arrives by itself goes through `HARNESS_UPDATES` and a source of
  `harness-update-sources`.
- `plugins/core/src/ui/plugin/`: what a plugin is in the browser. `HarnessPlugin` (`plugin.ts`) is the base class (its settings section is the form of `settings` or the `layout`; `start()` is what it needs to work, `page()` what puts something in the page, `components` the selectors of its screens that a page places by hand), `provideHarnessPlugins(plugins, inPage = false)`
  (`provide.ts`) turns each plugin on and off with the one of the server: `start()` runs always, panels, declared `shortcuts` and `page()` only with `inPage` (`true` in this application). `plugin-injectors.ts` keeps the injectors of the plugins that are on and the selectors each plugin declares: `components/plugin-host/` (the body of a page) and `components/slot-outlet/` (a region) create a component of a plugin with the injector of that plugin while it is on, and draw nothing while it is off. `panels.ts` hands each panel
  to the owner of its slot, in any order of arrival. The mechanism names no slot: the plugin that draws one declares it with `registerPanelSlots` in `page()`
  (the Workspace page: `plugins/workspaces/src/ui/slots.ts`; the onboarding window: `plugins/core/src/ui/plugin.ts`). Exported by the light entry `@decaf-ts/harness-core/ui/shell`, which imports no component.
- Account sign-in: the decorated forms `AccountSignInForm` and `AccountTokenForm` (`src/shared/models/`, with their core-owned texts), their handlers (`src/ui/handlers/account.handler.ts`: `SignInHandler`, `SignInTokenHandler`, `signOutAccount`, `createAccount`, `changeAccountPassword`, error event names and handler maps) and the small root `DcfHarnessAuthService` (`src/ui/services/auth.service.ts`) that holds only the `GET /auth/session` answer for the guard, the `401` handling, the menu footer and later Settings/onboarding: it asks once, caches, re-asks on `401` or a dropped updates connection (`HARNESS_AUTH_RECHECK`), waits at most 5 s, never treats no answer or a network error as `admitted: false`, and `503` becomes `unreadable`. The application provides `HARNESS_AUTH_APP` (destination, token read/save/clear, `assign`); the plugin imports nothing from the application. All of it is exported by the light `@decaf-ts/harness-core/ui/shell` and draws with every plugin off. `src/frontend/src/app/pages/login/` mounts the screen; `HarnessUiApi` carries `authSession`, `login`, `tokenLogin`, `logout`, `createAccount`, `generateAccountToken` and `changePassword`.
- `plugins/core/src/ui/components/account/`: `ngx-decaf-harness-account` (`DcfHarnessAccountComponent`), the Account block of the first tab of Settings > General (`ACCOUNT_GROUP` in `settings-tabs.ts`, above the `sessionDays` field): with no account it creates one and shows its one-time token with a Copy button, with an account it shows the user name, offers the token button (`accountToken` of `GET /auth/session` picks "Generate token" or "Generate new token"), shows the generated token once with a Copy button, changes the password and signs out; a limited device (`limited` of `GET /auth/session`, or a `403` on a write) is told the account is managed on the computer and offered no form; the shared validation lives in `plugins/core/src/ui/helpers/account-rules.ts`. Its README.
- `plugins/core/src/ui/plugin.ts` (`CorePlugin`): the core plugin in the browser, its new texts (`plugins/core/src/ui/i18n`) and
  the one slot the core names, `onboarding.step`, since it owns the onboarding window.
- `plugins/core/src/ui/onboarding/`: the contract of a step (`OnboardingStepHooks`, `OnboardingStepProps`), the slot, the
  registry of the panels (`onboardingSteps` orders them by `order` and drops a plugin that is off), `DcfHarnessOnboardingService`
  (steps, page, busy, leaving, and the first-start rules: `homeEntry()` says whether Home opens the window, `begin()` decides
  first run or reopened and stores the first progress, `shownOnNext()` stores each next id, `storeDone()` stores `done`,
  `closeSteps()` runs `closed()` of every step) and `DcfHarnessOnboardingPluginsService` (the rules of the plugins step: the two lists,
  the switch start state, turning on and off only what differs, one at a time). `src/frontend/src/app/guards/onboarding.guard.ts`
  puts `homeEntry()` on Home and opens `/onboarding`.
- `plugins/core/src/ui/components/onboarding/`: the onboarding window (`ngx-decaf-harness-onboarding`): the library wizard
  (`ngx-decaf-crud-wizard`) changed only by `theme`, `locale` (`onboarding.wizard`), `handlers.pageChange` (the gate of
  `complete()`) and the projected `[wizardActions]`; `DcfHarnessOnboardingStepHostComponent` mounts each step with the
  injector of its plugin. `plugins/core/src/ui/panels.ts` declares the core's own steps, `core.onboarding-settings` (order 25),
  `core.onboarding` (order 20) and `core.account` (order 40, `props: { skippable: true }`, never required). The
  window is always dark (the root carries `dcf-palette-dark`; there is no theme selector), keeps only the language menu below
  the card, and a reopened window adds "Back to Settings"; a step with `props.skippable` gets Skip: on a middle step
  Skip shows the next page without running the step's `complete()` and stores progress as Next does; on the last step it
  stores `done` like Finish and leaves for the `leave()` of the last non-skipped step, else `/home`; the wizard's submit
  button reads "Finish"/"Concluir"; the end stores `done` (first run) before leaving and keeps the page with its alert when it cannot.
- `plugins/core/src/ui/components/onboarding-plugins/`: the content of the plugins step, drawn from
  `DcfHarnessOnboardingPluginsService`; the switch is named by the name of the plugin and described by its text.
- `plugins/core/src/ui/components/onboarding-settings/`: the content of the general-settings step (`core.onboarding-settings`,
  order 25, not skippable), rules in `DcfHarnessOnboardingSettingsService` (`plugins/core/src/ui/onboarding/onboarding-settings.service.ts`):
  the typed work folder field (shared folder field, `browse` off; stored through `WorkspaceSettings` via
  `HarnessPreferencesService.saveWorkspace`), the global folder row and the approval mode select (`sessionPermission`).
  `plugins/core/src/ui/onboarding/step-state.ts` holds `OnboardingStepState` and `onboardingFailedError`, shared by every
  step service (`@decaf-ts/harness-core/ui/shell`).
- `plugins/core/src/ui/components/onboarding-account/`: `ngx-decaf-harness-onboarding-account` (`DcfHarnessOnboardingAccountComponent`),
  content of the account step (`core.account`, order 40, skippable): with no account it states in one line that without an
  account other computers only get in with a token and with an account they sign in with it or a token, then user name,
  password and confirmation; Finish creates the account (`PUT /auth/account`), leaves the browser signed in (no login
  screen), shows the one-time account token with a Copy button and stays; the next Finish leaves, and with all fields
  empty nothing is created; an existing account is told, creates nothing and lets the person
  finish. Rules and state live in `DcfHarnessOnboardingAccountService` (`plugins/core/src/ui/onboarding/onboarding-account.service.ts`),
  held by `OnboardingStepScope`. Its README.
- `plugins/core/src/ui/components/folder-field/`: `ngx-decaf-harness-folder-field`, the shared form field for a folder of
  the server; it wraps the library `ngx-decaf-folder-input` (typed path, folder tree, computer chooser) with the host
  directory routes (`GET /host/directory/list`, `POST /host/directory/create`, `GET`/`POST /host/directory/pick`) and the
  library texts under `component.folder_input.*` in core i18n. It does not know what the folder is for. Used by the
  workspace step, the new-workspace dialog, the global folder row and the work folder field.
- `plugins/core/src/ui/components/home-row/`: `ngx-decaf-harness-home-row`, the row of the global folder of the harness
  (`GET`/`PUT /harness-home`), shared by the general-settings onboarding step and Settings > General (drawn as the `above`
  component of the General preferences group in `settings-tabs.ts`): closed with the current path and "Alterar" (no button
  when `HARNESS__HOME` sets the folder, read-only sentence), open with the shared folder field ("Salvar"/"Cancelar"),
  waiting for a restart (in use / after restart), and the reason of a refused path or a failed copy. The server applies a
  chosen folder at the next start (`src/backend/core/home/`); the row copies nothing.
- `plugins/core/src/ui/components/settings/video-acceleration/`: `ngx-decaf-harness-settings-video-acceleration`,
  the desktop "Video acceleration" switch (`GeneralSettings.videoAcceleration`, default off): toggling asks in
  `ngx-decaf-dialog`, Confirm saves through `HarnessPreferencesService.saveGeneral` and invokes the desktop
  command `restart_app_at` with the current path and query; Cancel, close, Escape and the mask revert the switch
  without saving, and are ignored while the save or restart runs (`closeDisabled` of `ngx-decaf-dialog`). The
  shell reads the stored row before its first webview, always sets `WEBKIT_DISABLE_DMABUF_RENDERER=1`, sets
  `WEBKIT_DISABLE_COMPOSITING_MODE=1` only when the choice is off (each variable left alone when the person set it),
  and drops its own values before every relaunch so a change applies after the restart
  (`desktop/src-tauri/src/video.rs`).
- `plugins/core/src/ui/components/onboarding-row/`: `ngx-decaf-harness-onboarding-row`, the "Open" button of the row
  "First-run setup" of Settings > General; the field `onboarding` of `GeneralSettings` declares it with `@uielement` and is
  the last field of the first group of General (`settings-tabs.ts`); the row only opens `/onboarding` and stores nothing.
- `GeneralSettings.onboarding` (`""`, `"done"` or the id of a panel matching `/^[a-z][a-z0-9.-]{0,63}$/`): progress of the
  first-run onboarding; drawn as the "First-run setup" row. `HarnessPreferencesService.generalLoaded` says whether the row was
  read, so an unread setting is never taken for an empty one.
- `plugins/core/src/ui/theme/theme-mode.service.ts`: the default theme is `DEFAULT_THEME_MODE` (`dark`), the one owner used
  by `provideDecafDarkMode` in `app.config.ts` and by the dark first paint of `index.html`, which reads the stored choice
  before the first frame; a stored `light` or `dark` keeps its scheme and a stored `system` (stored explicitly as `system`)
  follows the OS. With nothing stored the default holds while the OS changes and the app runs. `index.html` scopes the
  first-paint background to `html` and `html.dcf-palette-dark`; `color-scheme` belongs to the palette class of the library,
  never to `body`. The onboarding window and its steps live under `onboarding/` and `components/onboarding`; their
  step rules load with the component (lazy panel hooks) and live in `OnboardingStepScope` of the plugin injector,
  disposed when the plugin is turned off; leaving replaces the window in history and the brand is the same
  in every step. Home decides as soon as the general settings answer (`done` first, with a time limit that
  leads Home); a first run whose general settings answer later in the same page load still opens the window if
  the person stayed on Home and touched nothing (`lateFirstRun` + the guard; never for a stored value).

- `plugins/core/src/ui/components/info-group/`: `ngx-decaf-harness-info-group`, one group of the session info box, and the class map
  of its rows (`harnessInfoRowTheme`), used by the plugins that give a group.
- `plugins/core/src/ui/slots/`: the slot contract every screen uses (`HarnessLayoutModel`, `HarnessPageModel`, `@uislot`, `SlotRegistry`, `SLOT_REGISTRY`, theme helpers), with the outlet `ngx-decaf-harness-slot-outlet` in `plugins/core/src/ui/components/slot-outlet/`. One entry, `@decaf-ts/harness-core/ui/slots`: the application reads it at start, so it reaches no settings component, and `shared/` of a plugin may not import it.

- `plugins/core/src/ui/provide.ts`: `provideHarnessPageTransition()` is the one owner of the Ionic page transition of the harness (`provideIonicAngular({ navAnimation: harnessPageTransition })`, imported from `@decaf-ts/harness-core/ui/shell` and used by `app.config.ts` in place of the library `provideDecafPageTransition()`): the entering page fades in with opacity only over `HARNESS_PAGE_TRANSITION_MS` (110 ms, no transform), the leaving page is held hidden for that time, and `prefers-reduced-motion: reduce` returns an empty animation with no visible change. `spec` beside it.

## What stays outside

- The logo and favicon images, their versions and `/branding/:target`: `src/backend/server`.
- `HarnessPreferencesService` (`@decaf-ts/harness-core/ui/common`): the store the chat, shell and sidebar read. The core names
  the values it reads in `HarnessGeneralValues`, checked against the model where `HarnessApiClient` gives it the defaults (`generalDefaults`).
- Workspace and Files groups drawn under the general settings: their models and storage are not of this
  plugin. `src/frontend` mounts them (`plugin-settings.registry.ts`).

## Tests

`tests/unit/markdown.test.ts` of this plugin (what the reader reads, links, growing and hostile sources),
`tests/unit/plugins/core`, `tests/integration/plugins/model-settings.test.ts` (restart and old groups),
specs beside the components and the plugin contract, and `src/frontend/src/app/components/main/main.component.spec.ts` for the page.
