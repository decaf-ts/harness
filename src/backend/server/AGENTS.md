# AGENTS.md — `src/backend/server`

`for-nest` application layer for the harness. This layer owns HTTP routing,
request-scoped decaf contexts, persistence boot order, the SSE bridge, and the
plugin/profile/patch composition. It does not implement runtime capabilities;
those live in `src/backend/core`. Current state only; no changelog.

## Module map

| Path | Responsibility |
|:--|:--|
| `../core/config.ts` | `HarnessServerEnvironment` — `Environment.accumulate` config grouped as `harness` (`home`, `host`, `port`, `profile`, `llm` (`provider`, `baseUrl`, `apiKey`, `model`, `timeoutMs`), `guard`, `auth.token`, `cors.origins`, `tools`), top-level `llm` (`baseUrl`, `apiKey`, `model`), `persistence` (`adapter`, `root`, `alias`, `watch`), `logging` (`level`, `style`), and `plugins` (`mode` = `source\|npm\|auto`, `roots`, `sourceRoots`, `enabled`, `disabled`, `registries`, `watch`, `watchDebounceMs`). Runtime overrides use `GROUP__KEY` (`HARNESS__PORT`, `HARNESS__LLM__PROVIDER`, `HARNESS__GUARD`, `HARNESS__AUTH__TOKEN`, `HARNESS__CORS__ORIGINS`, `LLM__BASE_URL`, `LLM__API_KEY`, `LLM__MODEL`, `PERSISTENCE__ADAPTER`, `PLUGINS__MODE`, `PLUGINS__ROOTS__0`, `PLUGINS__SOURCE_ROOTS__0`, `PLUGINS__ENABLED__0`, `PLUGINS__REGISTRIES__0`, `PLUGINS__WATCH`, `PLUGINS__WATCH_DEBOUNCE_MS`, …). `HARNESS__APPROVAL__BROKER` is read as raw env by the web-app bundle (`src/backend/plugins/builtin/web-app.bundle.ts`), not by `HarnessServerEnvironment`; `creator.console` (`enabled`, `sandboxRoot`, `sourceRoots`, `maxFiles`, `maxFileBytes`, `maxSnapshotBytes`, `buildStepTimeoutMs`, `buildTimeoutMs`, `buildMaxOutputBytes`, `allowDependencyInstall`, `maxWorkspaces`, `retainAppliedDays`) is `CreatorEnvironment` in `plugins/creator/src/backend/console/config.ts`; `pluginStylesheetOrigins` is a client env field (`src/frontend/src/environments/types.ts`, `src/frontend/src/app/runtime/browser-environment.ts`). Plugin/creator env is read at boot; runtime plugin config updates use `updateConfig`/`POST /plugins/:id/config`. `resolveToolGuardMode()` validates `harness.guard` and throws `ConfigurationError` for unknown values. |
| `module.ts` | `HarnessServerModule` plus `createHarnessServerModule({ decaf, flavour, includeWeb })`. Builds `DecafCoreModule.forRoot` and `getModuleFor(flavour).forRoot(...)`, so generated model controllers snapshot the built-in `Adapter.models(flavour)` at build time; plugin-contributed models are excluded from the static snapshot and mounted live by the `PluginHttpRegistry` gateway. Custom controllers and `@service` providers are attached here. |
| `bootstrap.ts` | `bootstrapHarnessServer(...)` / `startHarnessServer(...)`. Boot order: adapter constructed + initialized (`DecafCoreModule.bootPersistence` → `PersistenceService.boot`), then the `HARNESS_SERVER_MODELS` repositories (`Session`, `SessionEvent`, `Settings`, `SkillRecord`) attached to the same adapter alias via `Repository.forModel` before `Service.boot()` (the credential resolver reads `CredentialBinding` during boot, so the active adapter flavour must already be registered), then `Service.boot()`, then `SessionLogService.initialize` on the same adapter, then built-in profile bundles, then the boot patch overlay is read and its `plugins.enable`/`plugins.disable` lists are folded into the effective boot allowlist `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable` (excluding uninstalled names) before loader `activateAll()`, which resolves and activates effective-allowlisted installed plugin bundles (compatibility/dependency-gated); the overlay's remaining prompt/settings/plugin-config payload applies after activation, then Nest is created with the Host-header guard, CORS policy, and plugin HTTP gateway mounted with the Host-header guard and CORS middleware. `close()` first ends every open event stream (`shutdown.ts`, later requests get `503`), unwinds all plugin and bundle effects within one shared `PLUGIN_STOP_BUDGET_MS` budget (8 s, treating process-owning plugins first, all plugins concurrently, below the desktop server's 20 s limit) and shuts the app down, dropping connections still open after `CLOSE_GRACE_MS`. No Nest signal hooks: the host (CLI, `bin/`) handles the signals and calls `close()`. |
| `patch.ts` | User overlay at `~/.decaf-harness/harness.patch.json`: append prompt sections, merge settings values, enable/disable plugins. Invalid overlays raise `HarnessError` named `HarnessPatchError` (400). |
| `events/sse.ts` | `harness-sse` service. Merges `session/event` and the agent channels (`turn/*`, `step/*`, `agent/*`, message/tool/llm channels) into one hot stream; disabled until a profile bundle enables it. Frames are `{ id, type, data }`. Also produces the notices (`noticeStream`): short notices mapped by `events/notices.ts` from `plugin.catalog`, `session/change`, the durable title and goal events, `goal/activation`, and `session/live`, after which it reads the whole live state of the session from the workspace registry. `updates/NoticeSource.ts` hands them to pages through the updates entry. |
| `events/notices.ts` | The notice vocabulary map: plugin catalogue, session created/removed/deleted/title (with optional workspace/parent/origin scope), `session-marks` for a pin or unread change, durable goal change and activation change (`session-goal`, only the session id), and the live state of a session with its order. |
| `updates/UpdatesController.ts` | SSE side of the updates entry, mounted with the web surface: `updatesModule` is decaf's `DecafStreamModule` at `/updates` in subscription mode (`GET /updates`, `POST /updates/subscribe`, `POST /updates/unsubscribe`), with `subscribe` answering only the accepted topics (at most 256) and without decaf's `/updates/:model`. REST auth and Host rules apply, the Origin rule on the posts. |
| `updates/UpdateSubscriptions.ts` | decaf's `ObserverSubscriptionRegistry`, shared by both types: a connected page starts its items, a gone page ends them. |
| `updates/NoticeSource.ts` | The notices as an update source (`Notice`, item `all`): `check` takes only `all`; `open` subscribes to `SseBridgeService.noticeStream` and hands each notice to the pages as a piece. |
| `updates/SessionSource.ts` | One conversation as an update source (`Session`, item: the conversation id, `SESSION_UPDATES` in `src/shared/session/info.ts`): `check` is `getSession`; `open` follows `SseBridgeService.frames` and sends `{ channel, data }` only for the durable `session/event` and for `llm/stream` of that conversation, with provider replay taken out as the history route does. The other channels repeat the log and are not sent, nor frames without a conversation. When the conversation is deleted for good, `open` calls `changed()` with no piece so the page reads again, gets `404` and stops following. |
| `updates/RunSources.ts` | The workflow run and agentic run sources (`WorkflowRun` and `AgenticRun`, item: the run id; `WORKFLOW_RUN_UPDATES`, `AGENTIC_RUN_UPDATES` in `src/shared/updates.ts`): `check` reads the run and refuses an unknown one; `open` sends only what happens from now on through `WorkflowService.liveRun` / `AgenticRunService.liveRun`, the live halves that `streamRun` / `streamFrom` compose with the replay; a child conversation that begins later is followed too. |
| `updates/WebSocketUpdates.ts` | The same entry over a WebSocket, behind `UpdatesDoor`: first message `{ token?, topics }`, later `{ topics }`, out `[name, "update", id]` with `{ data }` in the fourth place when the update carried a piece; the promise of `refresh` ends in the callback of `socket.send` or when the socket closes, and a page that takes nothing for `UPDATES_LIMITS.stalledMs` (buffered amount not getting smaller) is dropped; `4401` wrong token, `1008` bad message or no first message in 5 s, ping every 15 s. |
| `updates/UpdatesDoor.ts` | The way in of the updates WebSocket: an upgrade passes by no middleware, so the door asks the Host and Origin rules of `createSourceRules` itself, the visitor of the remote entry is checked against the device routes, another path answers `404`, `close()` refuses new upgrades with `503` and ends the sockets before the plugins stop, and `attach` stays off with one warning on a Node without `shouldUpgradeCallback`. |
| `models/settings.model.ts` | `Settings` (`harness_settings`, singleton row id `global`) carrying user-tunable values. Decorated for the UI model renderer. |
| `models/skill-record.model.ts` | `SkillRecord` (`harness_skills`) read model mirrored from the live skill catalog. |
| `services/SessionsApiService.ts` | `harness-session-api`. Session create/list/get/history, message enqueue and active-turn cancel (`cancelTurn` validates the session, aborts its running controllers through `SessionLogService.cancelRunningTurns`, returns `{ sessionId, cancelled }` and never appends `turn/end`). Turns run in the background, serialized per session; controller requests return immediately while SSE frames stream. |
| `services/commandSource.ts` | Contract of the commands that depend on the conversation: a plugin provides a `CommandSource` as `command-source` (today `plugins/commands`), `CommandDispatcherService` reads it on each call, and the host answers it on `harness-commands` (`CommandHost`: folder, names taken, line parser, menu reload). |
| `services/SettingsService.ts` | `harness-settings`. Materializes the settings row from environment defaults and merges partial updates; validates the `workspace` and `skills` groups and pushes a valid `skills` group into the skill registry. The `skills` group is stored in its own `SkillSettings` row (`harness_skill_settings`, `shared/settings/SkillSettings.ts`, no generated route); a group left in the general row is moved there once. The `preferences` and `branding` groups are not taken from a patch: `plugins/core` owns those values, and `branding` only keeps the asset versions the server writes. |
| `services/SkillsApiService.ts` | `harness-skill-api`. Catalog/load/save/source through `SkillRegistryService`, mirroring the catalog into `SkillRecord`; `source(name)` returns at most 256 KiB of the raw source file a provider listed (400 invalid name, 404 unknown or excluded). |
| `controllers/sessions.controller.ts` | `POST /sessions`, `GET /sessions`, `GET /sessions/page?workspace=&search=&page=&limit=` (the conversations of a workspace for the side menu, never an archived or delegated one, with the pinned ones apart in page 1 and the lineage of forks and rewinds, and the non-pinned orchestrations apart in page 1 with no search, never in `rows` or `total`), `GET /sessions/archived?page=&limit=&workspace=&search=` and `GET /sessions/archived/ids?workspace=` (the archived conversations by page, most recent first, and the ids of a filter), `GET /sessions/archived/groups?search=` (each workspace with an archived conversation, its title and how many the search finds; all before `GET /sessions/:id`), `GET /sessions/:id`, `PATCH /sessions/:id` (rename through `SessionTitleService`), `DELETE /sessions/:id?stopActivity=true&archivedOnly=true` (computer only; deleted for good through `SessionDeletionService`, `403` when the workspace setting is off, `409` with activity when work runs without `stopActivity`, and `409` when `archivedOnly` is given and the conversation is no longer archived), `POST /sessions/:id/fork` (with `messageId` as before, or after the last finished turn; `409` when nothing ended), `GET /sessions/:id/events`, `GET /sessions/:id/history` (last page adds `partial` — `{ stepId, pieces, blocks }` — while a step writes, read in the same turn of the event loop as the log), `POST /sessions/:id/messages`, `POST /sessions/:id/turns/current/cancel`. The page follows a conversation through the `Session` item of the updates entry (`updates/SessionSource.ts`) and reads the log through `/history`; `/sessions/:id/stream` and `/events/stream` stay for programs outside the page. |
| `controllers/settings.controller.ts` | `GET /settings`, `PUT /settings`. |
| `controllers/skills.controller.ts` | `GET /skills`, `GET /skills/:name/source`, `POST /skills/:name` (load, or save when `content` is supplied; over 256 KiB or a non-writable layer is `400` `ValidationError`). |
| `controllers/plugins.controller.ts` | `GET /plugins` (status includes compatibility, managed/uninstalled, effects, unwind errors, config, missing dependencies/services, approval channel), `GET /plugins/:id/detail` (live surface catalogue + generated README section), `GET /plugins/ui-contributions` (revisioned client-plane contribution catalog with the served `catalogRevision` short-circuit, plus the `settings` sections of the installed plugins, on or off), `GET /plugins/:id/ui/index.js` and `GET /plugins/:id/theme/:file` (plugin UI/theme assets), `POST /plugins/:id/enable`, `POST /plugins/:id/disable`, `POST /plugins/:id/config` (runtime config update). Plugin self-management (install/remove/update) is tool-only — the `harness_plugins` tool — and has no REST route. |
| `remote/` | The remote entry listener (`harness-remote-entry`), the visitor the guards read (`remoteVisitorOf`, symbol on the request headers), the runtime route inventory (`inventory.ts`) and the default-deny policy (`RemotePolicyGuard`, `ComputerOnlyError`) over the one device list in `src/shared/remote/device-routes.ts`; the route is judged again at each piece of an event stream (`holdDeviceRoute`), and `UpdateSubscriptions.matches` judges each piece of the updates entry for both carriers. The entry binds `127.0.0.1` only while remote control is on, judges `Host`/`Origin`, serves the built page and forwards `/api/*` and upgrades in the same process with the visitor marked. A whole text, JSON or script answer of 1 KiB or more goes out with gzip (`compression.ts`); a body sent in pieces, event streams included, passes as it is, and `/sign-in` is left alone. |
| `local/LocalPage.ts` | `harness-local-page`, the desktop app's local page. Listens on `127.0.0.1` on the first free port of 17480 to 17489 (stop with a `LocalPagePortError` naming the range when all are busy), serves the built page and hands `/api/*` requests and WebSocket upgrades to the application of the same process using the functions of `remote/client.ts` (`stripApiPrefix`, `serveClientPage`, `installFrameHeaders`, `HARNESS_DESKTOP` true). Every answer carries the anti-framing headers of `installFrameHeaders` (`frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`), the same ones `RemoteEntry` adds. A `Host` that is not a loopback name with the port the socket bound is `403`; a write or upgrade whose `Origin` is another site is `403`; no `Origin` is accepted. `bootstrap.ts` opens it on `listen()` when `localPage` is on and closes it on `close()`. |
| `auth/approval-access.ts` | `harness-approval-access` service verifying human credentials (`HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`, `HARNESS__HOST__TOKEN`, or the desktop secret) and issuing/consuming short-lived single-use approval nonces. Recorded actors derive from `HARNESS__APPROVAL__ACTOR` (default `human`) or the nonce principal. Used by the approval broker, creator controller, and approval-kind terminal interaction routes. |
| `controllers/interactions.controller.ts` | Core pending interactions for `ask_user` and `exit_plan_mode` (and any core approvals): `GET /interactions?sessionId=`, `GET /interactions/:id`, `POST /interactions/:id/answer`, `POST /interactions/:id/cancel`. Approval-kind answers/cancels pass `ApprovalAccessService` and record the server-derived actor; question answers/cancels stay unauthenticated. The list has only what this server can answer; another row answers `409`. Mounted with the core, independent of any plugin; `RootSseController` is registered before this controller so the literal `/interactions/stream` (and `/approvals/stream`) SSE routes are not shadowed by `:id`. Terminal interactions keep `/terminal/interactions` for terminal approvals and legacy question rows. |
| `controllers/approvals.controller.ts` | Approval broker for guarded-tool approvals: `GET /approvals`, `GET /approvals/access`, `GET /approvals/:id`, `POST /approvals/session` (authenticated single-use nonce issuance), `POST /approvals/:id` (human-only decision), and SSE `/sse/approvals/stream` (`approval/requested`, `approval/resolved`). The web-app bundle installs the broker as the `ToolRegistry` approval handler by default (`HARNESS__APPROVAL__BROKER`); enabling the terminal plugin replaces that handler with `TerminalApprovalService`, routing guarded-tool approvals to approval-kind `POST /terminal/interactions/:id/answer` and `/cancel` (restoring the prior handler on disable). `GET /plugins` reports `approvalChannel`: `interactive` when guard mode is `ask` and a human approval handler is configured (broker or terminal), otherwise `unavailable`. Creator `approve`/`apply`/`rollback` use the dedicated `POST /creator/requests/:id/approve\|apply\|rollback` routes rather than the broker; all human approval mutations share the same credential/nonce check. |
| `controllers/events.controller.ts` | `GET /sse/events/stream` and `GET /events/stream` as SSE, with optional `?sessionId=` filter. |
| `controllers/cost.controller.ts` | `GET /ai/cost` (rows in memory, or the saved calls of `from`..`to`), `GET /ai/cost/days` (each local day), `GET /ai/cost/groups` (calls equal in day, project, task, agent, provider, model, currency and known price, added up with a `calls` count), `GET /ai/cost/page?from&to&page&limit` (one page of calls, the most recent first, with the total), and `GET /ai/cost/totals`. Answers empty while cost tracking is off (`HARNESS__AI__COST=false`). |

## Transport security

- CORS is disabled by default: `app.enableCors({ origin: false })` emits no
  `Access-Control-Allow-Origin` and no credentials header. A listed origin also
  gets `Access-Control-Allow-Credentials: true`, which decaf's event client asks
  for. The intended client
  is same-origin (dev proxy or static host). A fixed allowlist can be set with
  `HARNESS__CORS__ORIGINS` (comma-separated or indexed array); reflection is
  never used.
- Every request passes a Host-header guard before CORS runs. Only loopback
  names (`127.0.0.1`, `localhost`, `::1`) with the actual listening port are
  accepted unless the configured `harness.host` names a specific non-wildcard
  host, which is then also accepted. Wildcard binds (`0.0.0.0`, `::`) do not
  widen the accepted Host names. Foreign or port-mismatched Host headers receive
  `403 Forbidden` before any controller or SSE route runs (DNS-rebinding
  defense).
- The same middleware mediates write requests (`POST`, `PUT`, `PATCH`, `DELETE`)
  for CSRF: a present `Origin` header must match a fixed
  `HARNESS__CORS__ORIGINS` entry or the loopback/configured origin of the actual
  `Host`; otherwise the request gets `403` before routing. A missing `Origin`
  stays allowed so same-origin tooling and `curl` keep working. Write requests
  that carry a `Content-Type` must use JSON (`application/json` or `*+json`);
  form-encoded and text bodies get `415`. This closes the simple-request
  (non-preflighted) write path that CORS response headers alone cannot block.
- Authentication is one shared bearer token (`HARNESS__AUTH__TOKEN`), not a
  per-tenant principal: when it is set, REST routes and live event streams
  require `Authorization: Bearer <token>`; when it is empty those surfaces only
  accept requests on a loopback bind, and a non-loopback bind fails closed by
  rejecting every request. Binding to `0.0.0.0` is therefore an explicit
  opt-in, and a non-loopback deployment without a token still requires network
  isolation.
- Human approval mutations (`POST /approvals/:id`, `POST /approvals/session`,
  creator `POST /creator/requests/:id/approve|apply|rollback`, and
  approval-kind `POST /terminal/interactions/:id/answer` and
  `POST /terminal/interactions/:id/cancel`, and approval-kind
  `POST /interactions/:id/answer` and `/cancel`) pass `ApprovalAccessService`,
  as does widening a session mode. With no credential configured, a server
  whose bind host is loopback (`bind`, called by `listen`) takes them as they
  are, unless `x-forwarded-for` names another computer; every other bind
  refuses. The owner accepts that a local process can then answer them. An
  optional PIN (`x-harness-approval-pin`, its hash in the secret vault,
  five wrong ones pause a minute) is then required, also for a request that
  carries only the API token. `GET /approvals/access` tells the page what to
  ask. With a credential configured they require `x-harness-approval-token` or `Authorization: Bearer` matching
  `HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`, or
  `HARNESS__HOST__TOKEN`, a `x-harness-desktop-secret` matching
  `HARNESS__HOST__DESKTOP_SECRET` or `HARNESS__HOST__DESKTOP__SECRET`, or a
  short-lived single-use nonce issued by authenticated
  `POST /approvals/session` and consumed from `x-harness-approval-token` (or
  `Authorization: Bearer`). Recorded actors derive from
  `HARNESS__APPROVAL__ACTOR` (default `human`) or the nonce principal, never
  from a body-supplied `actor`; approval answers are sanitized to
  `{ approved: boolean }` and the server records the verified
  `credentialSource`. Missing, invalid, expired, or reused credentials return
  `401` and leave the approval pending; the terminal controller also fails
  closed `401` when the approval-access verifier is unavailable. Question-kind
  core and legacy terminal answer/cancel stays unauthenticated. Read-only `GET /approvals`,
  `GET /approvals/:id`, `GET /interactions`, `GET /terminal/interactions`, and read-only
  creator/status routes stay usable on loopback. Local-process trust boundary:
  loopback is not a human identity; an agent sharing the same OS user can
  answer approvals unless a PIN or a credential it cannot read is set.
- `organizationId` on the scoping routes is caller-asserted; it is
  defense-in-depth only, not an authorization boundary. Multi-tenant isolation
  requires a tenant identity source and remains a follow-up.
- The live tool guard mode comes from `harness.guard` (`HARNESS__GUARD`,
  default `ask`). With no approval handler on the web surface, `shell` and
  `fs_write` fail closed with `APPROVAL_UNAVAILABLE`; `HARNESS__GUARD=auto`
  opts in to automatic approval. Malformed values throw `ConfigurationError`
  during boot.

## Persistence and route generation

- `@decaf-ts/for-nest` exposes `DecafModule.forRootAsync`, `DecafCoreModule`,
  `getModuleFor(flavour)`, and `FromModelController.create`; there is no
  `forModels([...])` helper.
- The adapter is created and initialized before any harness service boots. The
  same adapter alias is then reused by `SessionLogService.initialize`, so the
  session log, server models, and plugin models share one adapter.
- Built-in models must be flavoured for the adapter before the Nest model
  module is built. `bootstrap.ts` creates repositories for `Session`,
  `SessionEvent`, `Settings`, and `SkillRecord`. Plugin-contributed models are
  excluded from the static snapshot and served live through the
  `PluginHttpRegistry` gateway (generated `FromModelController` parity: paths,
  exposure rules, validation, request context), so enable/disable/update mount
  and unmount them at runtime. Plugin controllers are mounted through the same
  gateway and are not in the static OpenAPI/Swagger document.
- `autoServices` is off; generated controllers resolve repositories through
  `Repository.forModel`. Server services resolve `ModelService.forModel`.
- One server per process: decaf's persistence boot is process-wide, so a second
  bootstrap in the same process reuses the first adapter. Integration tests use
  one adapter per test process.

## Request context and services

- Every custom controller injects `DecafRequestContext` and passes it as the
  trailing contextual argument to its `@service` dependency, so service methods
  resolve `logCtx(...)` with the request context.
- No `console.*`; all failures are decaf `BaseError` subclasses. Validation
  failures use `HarnessError(name: "ValidationError", code: 400)`.
- Services are core `@service(...)` classes; `@injectable`/`@inject` are for
  non-service values only.

## Profiles, bundles, and plugins

- Built-in bundles: `base` (built-in tools, the skills filesystem provider and
  `skill` tool, the bundled creator-skill provider, the skill
  catalog publisher, the `harness_plugins` and `harness_inspect` tools, prompt
  tool schemas, workspace/guard/source sections, agent limit) and `web-app`
  (enables the SSE bridge and adds the web prompt section). Profiles: `base`,
  `web` (default). `base` resolves the live guard mode through
  `resolveToolGuardMode()` so the server environment, not the core default,
  decides approval behavior.
- The SSE controllers are part of the `web-app` surface: under the `base`
  profile `/sse/events/stream` and `/events/stream` are not mounted (404). The
  `SseBridgeService` itself still raises `SseDisabledError` (503) when a caller
  uses it directly without the web surface enabled.
- Plugin packages declare a v2 `package.json#decaf.plugin` manifest
  (`apiVersion: 2`, `id`, `entry`, `capabilities`, optional `dependsOn`,
  `compatibility`/`engines.harness`, `config` schema) or the v1 `bundles`
  escape hatch. The loader discovers packages under `plugins.roots` + optional
  `plugins.sourceRoots` (defaults include `process.cwd()/node_modules` and
  `~/.decaf-harness/plugins`), validates compatibility/entry/capabilities,
  resolves dependency order (`dependsOn` semver + topological; cycle paths
  reported; missing dependencies leave the plugin `pending`), scans v2 entries,
  and registers bundles after built-ins. Failures are wrapped in
  `PluginLoadError`. Disabling unwinds effects in reverse (dependent-stop order).
- Boot activation is allowlist-only: `plugins.enabled` (`PLUGINS__ENABLED__0`, ...)
  lists the packages that may activate at boot; `plugins.disabled` remains the
  kill-switch and wins over the allowlist. A discovered plugin that is not
  allowlisted is reported as installed/disabled and is only activated by an
  explicit operator action (`POST /plugins/:id/enable`, `harness_plugins`, or
  the patch overlay's `plugins.enable`). Built-in profile bundles are unaffected
  because they mount directly through `registerBundle`, not the loader map.
- Enabling a plugin is full process-level trust: its `register()` runs in the
  harness process with the complete service graph, environment secrets,
  persistence root, and network access. The sandbox boundary is the OS process,
  not `BundleContext`; logical `ServiceScope` isolation is not OS isolation.
  Out-of-process plugin sandboxing is out of scope. `GET /plugins` reports this
  as `trustModel: "process"`, and every activation or state change emits a
  structured log line (`{plugin, version, directory, bundles}`).
- The base bundle registers two model-facing plugin tools. `harness_plugins`
  (only when the loader is booted) exposes `list`, `enable`, `disable`,
  `install`, `remove`, `update`, and `update_config`; `list` is read-only and
  needs no approval, while every mutating action is approval-gated via
  `requiresApprovalFor`. `install` validates the manifest/compatibility before
  placement, places a package under the managed install root or explicit
  directory without activating it, tries configured `plugins.registries`, and
  rolls back on failure. `remove` refuses built-in packages and supports
  logical source uninstall; `update` is transactional (versioned snapshot +
  full-graph reload, rollback on failure) and preserves the enable state;
  `update_config` validates against the manifest config schema, persists, and
  notifies `onConfigChange` listeners. `harness_inspect` is registered
  unconditionally and is read-only: omit arguments for the redacted snapshot,
  or pass `provider` (`services|events|plugins|tools|skills|prompts|routes|config|api|all`) with optional `id`/`detail`. There is no market discovery surface.
- Plugin bundles receive a `BundleContext` with `effect(disposer, options?)`,
  `registerModel(model)`, `registerController(controller)`, `config`,
  `onConfigChange`, `services` (`provide`/`resolve`/`require`/`replace`),
  `inject`, optional logical `scope`, the decaf services, and an optional server
  surface (`enableSse`, not for new code: a source of `harness-update-sources`). Models and controllers mount live through the gateway;
  tools/prompts/events/services/config toggle live. Plugin event dispatch is
  confined to the plugin's own `plugin:<id>/*` namespace (`PluginChannelError`
  otherwise); subscriptions to any channel are allowed and disposed with the
  plugin.

## Tests

Server tests live in `tests/integration` and use real adapters and real HTTP
loopback (SSE contract, plugin fixture package, agent turn with the `mock`
provider). Reporting uses `@decaf-ts/utils/tests` helpers.
