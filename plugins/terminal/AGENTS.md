# `plugins/terminal` — harness plugin

Decaf port of the required capability surface of upstream
`@deepseek-harness-tui/dsh-tui` 0.20.2. The upstream tree is reference-only
(audit `SAA-1886`, pin `0caaae2c`; refreshed 2026-12-02 to `f3f7e7ce` by
SAA-2194): nothing here imports or reads it at runtime.

## Layout (v2, `shared`-first)

- `src/shared/` — the persisted `TerminalInteraction` model, the
  `TerminalSettings` model, `DEFAULT_TERMINAL_SETTINGS` (every default of that row, `settings.ts`), the bundle contracts, the
  PTY frames and the `TerminalPtyTransport` interface, `TERMINAL_DEFAULTS` (shape and defaults of the environment), and
  the error hierarchy. Imported by both the backend and the client; no Node, Nest,
  Angular or logging import.
- `src/backend/` — the interaction, approval, surface, live and settings
  services; the real-terminal `NodePtyBackend` (shell resolution, environment building and
  optional `node-pty` loader) behind the `@decaf-ts/integrations` `PtyBackend`; the
  eight `terminal_*` agent tools; the `/terminal/interactions`,
  `/terminal/pty` and `/terminal/live/:client/...` command controller (`TerminalInteraction` rows and pending
  waiters leave on `workspace/session-deleted` through `TerminalInteractionService.deleteSession`); the `TerminalEnvironment`
  config; `updates/TerminalSource.ts`, the `Terminal` updates item of the page; and `terminalBundle` for the
  imperative seams. Node-only. The live service is in-memory by tab id (limit, park, 30 s grace,
  1 MiB transcript replay, slow-reader back-pressure, waits, pins); `TerminalSettings` is a persisted
  `@table` row applied live and broadcast as `settings` pieces. `node-pty` is an optional peer loaded only by a
  literal dynamic import; a missing module degrades `status`/attach to `503` with
  `npm install node-pty@^1.1.0`, or `npm rebuild node-pty` when it is there and does not load.
- `src/ui/` — the Angular client entry (`public-api.ts`), imported as
  `@decaf-ts/harness-terminal/ui`: `components/terminal/` (`TerminalComponent`,
  `ngx-decaf-harness-terminal`), `transport/` (`TERMINAL_PTY_TRANSPORT`,
  `provideTerminalPtyTransport`, the default `TerminalPtyClient` and the page's one
  `TerminalLiveConnection`), `helpers/` (colours, font, keys, links, the emulator access) and `testing/` (xterm stub). It also re-exports the shared
  decorated models. What the application uses at start is the light `shell.ts` (`@decaf-ts/harness-terminal/ui/shell`):
  `plugin.ts` is the plugin, `TerminalPlugin extends HarnessPlugin`: settings, panel, the texts of `i18n/{en,pt}.json` and the
  service of the tabs, which lives while the plugin is on. `panels.ts` declares, with `@panel`, the right panel entry with its
  `hooks` and the terminal of the bottom part of the Workspace page (slot `workspace.dock.bottom`). Nothing the light entry reaches imports a component. The folder imports `../shared`, `@decaf-ts/harness/shared`, the core
  `@decaf-ts/harness-core/ui/common` and `@decaf-ts/harness-core/ui/shell` entries, `@decaf-ts/ui-decorators/plugin`, `@decaf-ts/harness-plugin-sdk/sse`, Angular, `@ngx-translate/core` and
  `@decaf-ts/for-angular`; never `../backend` or `src/frontend`. The terminal component and the panel service know
  the open page only through `HARNESS_WORKSPACE_PAGE` (the contract the application binds to `WorkspaceService`); for
  the component it is optional and its absence counts as on screen.
- `src/index.ts` is the only root file. There are no re-export shims: import from
  `shared/` or `backend/`, or from the package subpaths.
- `@decaf-ts/for-angular/terminal` (for-angular subpath export, compiled into
  the client build) — `TerminalSurfaceComponent` (`ngx-decaf-terminal-surface`:
  pending interactions and decisions), `TerminalQuestionComponent`
  (`ngx-decaf-terminal-question`: structured questions with options,
  multi-select, and secret answers), `TerminalApprovalComponent`
  (`ngx-decaf-terminal-approval`: tool-approval cards), plus the shared
  `types.ts` interaction contract (`TerminalInteractionKind`,
  `TerminalInteractionStatus`, question/approval payloads, answers, and
  decisions).

## Manifest and contributions

- v2 manifest: `apiVersion: 2`, `id: "terminal"`, `entry: "./lib/esm/index.js"`,
  capabilities `panels`, `models`, `tools`, `services`, `controllers`, `events`.
- The `@panel({ id: "terminal.settings", slot: "sidebar", … })` decorator on
  `TerminalSettings` is what the loader v2 entry scan publishes to the server catalog, from which
  the settings page takes the title and the order of the section. `decaf.plugin.settings` in `package.json` repeats them for
  when the plugin is off: change both (`tests/unit/structure/terminal-plugin-structure.test.ts` compares them). The right panel reads `src/ui/panels.ts`, which
  the server never sees.
- The `TERMINAL__*` values of approval and surface fill the first settings row; after
  that the row wins. `TERMINAL__SURFACE__ENABLED` also decides, at each start, whether the routes
  exist, except `/terminal/settings`: `TerminalSettingsController` is mounted by `registerAlways` and stays after the plugin is
  turned off (not in a server that starts with it off). An older row without a field reads the value of `DEFAULT_TERMINAL_SETTINGS`.
- The imperative registrations (persisted model, approval handler, controller,
  update source) stay in the `terminalBundle` escape hatch because they are not model
  metadata; each is pushed through `ctx.effect` so disable unwinds it.

## Build

- The plugin `tsc` build compiles `src/shared` and `src/backend` and excludes
  `src/ui`. The harness client compiles `src/ui` from source through its
  TypeScript paths, and the package `./ui` subpath serves the `shared` build until
  the ng-packagr build exists (`TICKET-22-12-2026-01`).
- `dependencies` holds only what `src/shared` imports; everything used only by
  `src/backend` or `src/ui`, and the two `@xterm/*` packages, is an optional peer.

## Invariants

- Every service is a core `@service(...)`; public/protected methods take
  trailing contextual args and resolve logging through `logCtx(...)`.
- Every failure thrown from the plugin is a decaf `BaseError` subclass; no raw
  `Error`, no `console.*`.
- The bundle registers everything through `ctx.effect`; disabling the plugin
  removes the tool, controller, model, update source contribution, and approval handler and
  restores the previous handler.
- Approval handling preserves the harness guard modes. A missing handler,
  timeout, abort, or cancellation is a deny (`APPROVAL_UNAVAILABLE`), never an
  allow. User questions are no longer this plugin's: the core `ask_user` and
  `exit_plan_mode` use `InteractionService` and `/interactions`; the terminal
  interaction rows and routes remain for approvals and for reading legacy
  `terminal/question` rows.
- Approval-kind `/terminal/interactions/:id/answer` and `/cancel` are
  human-authenticated through `harness-approval-access` (static credential,
  configured desktop secret, or a single-use `POST /approvals/session` nonce)
  with a server-derived actor; loopback alone and missing, invalid, expired, or
  reused credentials return `401` and leave the interaction pending. Legacy
  question answer/cancel stays unauthenticated. When active, the plugin's approval
  handler replaces the approval broker for guarded-tool approvals.
- `TerminalComponent` resolves its transport once, when it opens: the `transport`
  input, then `TERMINAL_PTY_TRANSPORT`, then `TerminalPtyClient`.
- No route starts or restarts an agent terminal's process; only `terminal_create` starts one. The
  user may type in one and close it.
- A secret answer goes to the core store (`harness-session-secrets`) before the row is saved; the plugin keeps
  no copy. Only an agent terminal gets the variables of its session, and `handleData` scrubs the secrets of
  the family of the session before the transcript and the stream.
- An agent shell (from `terminal_create`) uses the host's core builder
  (`BundleContext.commandEnvironment.childEnvironment`, capability `services`) with an empty filter:
  the whole server environment minus the internal names (`HARNESS_*`, `GROUP__NAME`,
  `ENCRYPTION_KEY`), plus `TERM=xterm-256color`, `COLORTERM=truecolor` and the explicit secret
  answers of its session (without the builder wired it fails closed and gets no server variable). A
  user shell calls `BundleContext.commandEnvironment.environmentWithoutInternalNames`, which takes
  the whole server environment minus the internal names; without it wired it fails closed too. Both
  keep `-l`. A close ends the shell's whole session, never anything outside it.
- The events of a page travel as pieces of the `Terminal` updates item, whose item is the page
  client id (`TerminalSource`, `src/backend/updates`). `TerminalPlugin` declares
  `WEBSOCKET`, `own: true`: the item uses a connection of its own, outside the browser's six, and
  the entry (not the service) owns a page that takes nothing for 10 s (`UPDATES_LIMITS.stalledMs`).
  `TerminalSource` feeds `TerminalLiveService.connect` through a paced sender over
  `changed(data)`; when the service ends that sink while the item stays open (its own 10 s or 4 MiB
  waiting rule), the source connects a new sink and says `changed()`. There is no page signal
  (`onPageGone`): the end of the item closes the stream and starts the grace. `TerminalPtyClient.stream`
  observes the item through `observeSourceItem`: the first `changed()` is `onOpen` and a `ready`
  event, a later `changed()` means the source left or restarted and ends the stream so the
  connection opens it again; pieces are `onEvent`, also one before the first `changed()`; `lost`
  ends with the reason. `TerminalLiveConnection` keeps its reconnect states and three tries. On a Node without `shouldUpgradeCallback`, `GET /terminal/status`
  answers `available: false` with the reason and no repair command.
- One `Terminal` item per page: tabs never open their own connection. A view that leaves parks its terminal; only
  `closeTerminal(id)` (the closed tab) kills it. Typed input and output are never logged.
- A tab is keyed by its terminal id; a pinned terminal in another session's panel by
  `<id>@<panel>`, since the panel keeps one guest tab per key. Closing any tab ends its terminal.
- The terminal of the bottom part is `bottom.<workspaceId>`, one per workspace. It never becomes a tab of the right panel, and
  hiding the bottom part leaves it running. After a page reload with the part hidden nothing attaches to it, so the grace ends it.
  It belongs to the workspace (`isBottomTerminal`, `src/shared/live.ts`, for server and client): the archive or rollback of a
  conversation never ends it, it takes no place under the limit, and the removal of the workspace ends it.
- The plugin is allowlist-gated. Registration alone must never activate it.

## Boundaries

Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when this
package changes.

## Testing

Tests belong to the parent ticket's Tester child and live in the harness
`tests/unit` and `tests/integration` tree (`common/enforce-test-layout`). They
load the real `PluginLoaderService` over this package's real `package.json` +
`lib/esm/index.js`, boot a real harness server with the plugin allowlisted, and
exercise the approval round-trips through `/terminal/interactions`; core
question round-trips run with the plugin off through `/interactions`.
Build the plugin (`npm run build:plugins`) before boot.

The Angular specs are the exception: they sit beside their source in `src/ui`
and run with `npm run test:frontend`.
`tests/unit/structure/terminal-plugin-structure.test.ts` guards the exact source
tree, the import rules of each layer, the manifest and the client wiring; a new
file under `src/` is added to its list in the same change.

## Panel/slot model and SDK location

- A panel targets a host slot through `PanelContribution.slot`; there is no
  `@slot` decorator. The validated panel→slot and slot-control model (add /
  replace / remove / order / width / weight, contribution keys, precedence and
  known gaps) is `PARITY.md` §4.3 and `src/backend/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
