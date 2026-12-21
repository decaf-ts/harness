# AGENTS.md — `src/server`

`for-nest` application layer for the harness. This layer owns HTTP routing,
request-scoped decaf contexts, persistence boot order, the SSE bridge, and the
plugin/profile/patch composition. It does not implement runtime capabilities;
those live in `src/core`. Current state only; no changelog.

## Module map

| Path | Responsibility |
|:--|:--|
| `../core/config.ts` | `HarnessServerEnvironment` — immutable `Environment.accumulate` config grouped as `harness` (`home`, `host`, `port`, `profile`, `llm.provider`, `guard`, `cors.origins`), `persistence` (`adapter`, `root`, `alias`, `watch`), `logging` (`level`, `style`), and `plugins` (`roots`, `enabled`, `disabled`, `registries`). Runtime overrides use `GROUP__KEY` (`HARNESS__PORT`, `HARNESS__LLM__PROVIDER`, `HARNESS__GUARD`, `HARNESS__CORS__ORIGINS`, `PERSISTENCE__ADAPTER`, `PLUGINS__ROOTS__0`, `PLUGINS__ENABLED__0`, `PLUGINS__REGISTRIES__0`). `resolveToolGuardMode()` validates `harness.guard` and throws `ConfigurationError` for unknown values. |
| `module.ts` | `HarnessServerModule` plus `createHarnessServerModule({ decaf, flavour, includeWeb })`. Builds `DecafCoreModule.forRoot` and `getModuleFor(flavour).forRoot(...)`, so generated model controllers snapshot `Adapter.models(flavour)` at build time. Custom controllers and `@service` providers are attached here. |
| `bootstrap.ts` | `bootstrapHarnessServer(...)` / `startHarnessServer(...)`. Boot order: adapter constructed + initialized (`DecafCoreModule.bootPersistence` → `PersistenceService.boot`), then `Service.boot()`, then session log + server models attached to the same adapter alias, then built-in profile bundles, then installed plugin bundles, then the patch overlay, then Nest is created with the Host-header guard and CORS policy applied. `close()` unwinds plugin and bundle effects and shuts the app down. |
| `patch.ts` | User overlay at `~/.decaf-harness/harness.patch.json`: append prompt sections, merge settings values, enable/disable plugins. Invalid overlays raise `HarnessError` named `HarnessPatchError` (400). |
| `events/sse.ts` | `harness-sse` service. Merges `session/event` and the agent channels (`turn/*`, `step/*`, `agent/*`, message/tool/llm channels) into one hot stream; disabled until a profile bundle enables it. Frames are `{ id, type, data }`. |
| `models/settings.model.ts` | `Settings` (`harness_settings`, singleton row id `global`) carrying user-tunable values. Decorated for the UI model renderer. |
| `models/skill-record.model.ts` | `SkillRecord` (`harness_skills`) read model mirrored from the live skill catalog. |
| `services/SessionsApiService.ts` | `harness-session-api`. Session create/list/get/history, message enqueue and active-turn cancel (`cancelTurn` validates the session, aborts its running controllers through `SessionLogService.cancelRunningTurns`, returns `{ sessionId, cancelled }` and never appends `turn/end`). Turns run in the background, serialized per session; controller requests return immediately while SSE frames stream. |
| `services/SettingsService.ts` | `harness-settings`. Materializes the settings row from environment defaults and merges partial updates. |
| `services/SkillsApiService.ts` | `harness-skill-api`. Catalog/load/save through `SkillRegistryService`, mirroring the catalog into `SkillRecord`. |
| `controllers/sessions.controller.ts` | `POST /sessions`, `GET /sessions`, `GET /sessions/:id`, `GET /sessions/:id/events`, `POST /sessions/:id/messages`, `POST /sessions/:id/turns/current/cancel`. |
| `controllers/settings.controller.ts` | `GET /settings`, `PUT /settings`. |
| `controllers/skills.controller.ts` | `GET /skills`, `POST /skills/:name` (load, or save when `content` is supplied). |
| `controllers/plugins.controller.ts` | `GET /plugins`, `GET /plugins/ui-contributions` (revisioned client-plane contribution catalog with the served `catalogRevision` short-circuit), `POST /plugins/:id/enable`, `POST /plugins/:id/disable`. Plugin self-management (install/remove/update) is tool-only — the approval-gated `harness_plugins` tool — and has no REST route. |
| `controllers/events.controller.ts` | `GET /sse/events/stream` and `GET /events/stream` as SSE, with optional `?sessionId=` filter. |

## Transport security

- CORS is disabled by default: `app.enableCors({ origin: false })` emits no
  `Access-Control-Allow-Origin` and no credentials header. The intended client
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
- Models must be flavoured for the adapter before the Nest model module is
  built. `bootstrap.ts` creates repositories for `Session`, `SessionEvent`,
  `Settings`, and `SkillRecord`; plugin bundles register their models during
  registration, which happens before `createHarnessServerModule`.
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
- Plugin packages declare `package.json#decaf.plugin.bundles`. The
  loader discovers packages under `plugins.roots` (default: configured roots,
  `process.cwd()/node_modules`, `~/.decaf-harness/plugins`), resolves bundle
  entrypoints with `ObjectLoader`, and registers them after built-ins. Failures
  are wrapped in `PluginLoadError`. Disabling unwinds bundle effects in reverse.
- Boot activation is allowlist-only: `plugins.enabled` (`PLUGINS__ENABLED__0`, ...)
  lists the packages that may activate at boot; `plugins.disabled` remains the
  kill-switch and wins over the allowlist. A discovered plugin that is not
  allowlisted is reported as installed/disabled and is only activated by an
  explicit operator action (`POST /plugins/:id/enable` or the patch overlay's
  `plugins.enable`). Built-in profile bundles are unaffected because they mount
  directly through `registerBundle`, not the loader map.
- Enabling a plugin is full process-level trust: its `register()` runs in the
  harness process with the complete service graph, environment secrets,
  persistence root, and network access. The sandbox boundary is the OS process,
  not `BundleContext`; out-of-process plugin sandboxing is out of scope.
  `GET /plugins` reports this as `trustModel: "process"`, and every activation
  or state change emits a structured log line
  (`{plugin, version, directory, bundles}`).
- The base bundle registers two model-facing plugin tools. `harness_plugins`
  (only when the loader is booted) exposes `list`, `enable`, `disable`,
  `install`, `remove`, and `update`; every call is approval-gated
  (`requiresApproval: true`) because enable/install are trust-boundary changes.
  `install` places a package under the managed install root
  (`~/.decaf-harness/plugins`) or an explicit directory without activating it;
  remote specs are fetched with `npm install`, trying the configured
  `plugins.registries` in order, and a failed placement rolls back. `remove`
  refuses built-in packages; `update` reinstalls while preserving the enable
  state. `harness_inspect` is registered unconditionally and is read-only:
  capabilities, event channels, session event types, tools, skills, prompt
  sections, plugin status, and effective configuration with secret-shaped keys
  redacted. There is no market discovery surface.
- Plugin bundles receive a `BundleContext` with `effect(disposer)`,
  `registerModel(model)`, the decaf services, and an optional server surface
  (`enableSse`). Plugin model routes exist only if the model was registered
  before the Nest module was built; tool/prompt/event effects toggle live.

## Tests

Server tests live in `tests/integration` and use real adapters and real HTTP
loopback (SSE contract, plugin fixture package, agent turn with the `mock`
provider). Reporting uses `@decaf-ts/utils/tests` helpers.
