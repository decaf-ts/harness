# `src/client` — harness web client

Angular standalone front end for `@decaf-ts/harness`: it talks to the harness
server over REST + SSE and renders agent conversations on top of
`@decaf-ts/for-angular/agent`. This file records the module's current
architecture and rules only — no history.

## Layout

- `main.ts` — standalone bootstrap; imports `AppComponent` and `appConfig`.
- `index.html` — app host element plus the pre-bootstrap `globalThis.ENV` /
  `globalThis.process.env` shim required by the decaf logging environment in a
  browser.
- `styles.scss` — single global entry: the copied `theme/index` token layer,
  Ionic core CSS (used by the model renderer's `ion-input` fields), and
  `@decaf-ts/styles`.
- `angular.json` / `tsconfig.app.json` — self-contained Angular application
  build for this source tree. The harness package itself remains a library
  build (`build-scripts`); the client bundle is produced with the local Angular
  CLI from this directory.
- `assets/i18n/{en,pt}.json` — harness-owned translation resources.
- `app/app.config.ts` — Ionic, rendering-engine, HTTP, router, decaf i18n, and
  the `AGENT_CHAT_TRANSPORT` override; provides
  `HARNESS_DYNAMIC_COMPONENTS_TOKEN` with the pinned dynamic-component list.
- `app/app.routes.ts` — `/chat`, `/chat/:sessionId`, `/settings`, `/plugins`.
- `app/dynamic-components.ts` — runtime-pinned list of the 16 `@Dynamic()`
  for-angular component constructors (`HARNESS_DYNAMIC_COMPONENTS`) plus
  `HARNESS_DYNAMIC_COMPONENTS_TOKEN`. `@decaf-ts/for-angular` is marked
  side-effect-free although its components self-register with
  `NgxRenderingEngine` on evaluation, so production tree-shaking would drop the
  unreferenced exports; pinning them in a runtime value keeps the registrations
  and the renderer's component map intact.
- `app/shell/` — `AppShellComponent`: collapsible
  `ngx-decaf-dsw-sidebar` (sessions, plugin status, settings/plugins/language
  actions) around the routed main surface.
- `app/pages/chat/` — `DswSessionHeader` + `ngx-decaf-agent-chat` (history and
  composer footer hidden) + `ngx-decaf-dsw-composer-shell` bound to the chat
  instance, plus chat styles that flatten the generic card into the harness
  surface and centre the transcript column.
- `app/pages/settings/` — `ngx-decaf-dsw-settings-drawer` (`panel` variant)
  rendering `HarnessSettingsModel` through the model renderer; the save action
  merges the decorated model back through `PUT /settings`.
- `app/pages/plugins/` — installed plugins and catalogued skills rendered as
  decorated models through `ngx-decaf-model-renderer`, with plugin
  enable/disable actions.
- `app/transport/` — `HarnessAgentChatTransport` and the pure
  `HarnessTurnFolder` frame mapper.
- `app/services/harness-api.client.ts` — REST client, `fetch`-based SSE reader,
  and the SSE chunk parser.
- `app/models/` — client projections (`HarnessSettingsModel`,
  `HarnessPluginModel`, `HarnessSkillModel`) decorated with
  `@uimodel("ngx-decaf-crud-form")` and `@uielement("ngx-decaf-crud-field")`.
- `theme/` — `--dsw-*` token SCSS copied from the reference design system.

## Boundaries

- **Extend, do not re-implement, for-angular.** `ngx-decaf-agent-chat`,
  `AgentChatService`, the message models, and the envelope fold are owned by
  `@decaf-ts/for-angular/agent`; this app supplies data, transport, and page
  composition only.
- Import `@decaf-ts/*` and `@nestjs/*` peers from their published entry points.
  There is no source-level reach into sibling submodule sources.
- The client needs the for-angular build that contains the `dsw-*` components
  and its Ionic/Angular peers in `node_modules`; the harness `package.json` is
  the scaffold owner's file, not this module's.
- **Upstream independence.** Nothing under `src/` may reference
  `harness/upstream/deepseek`. Theme files and assets are copies, not imports.
  Upstream is only an optional reference app for `workdocs/comparison/`.

## Plugin UI

Plugin UI is compiled into the client build, never runtime-loaded: a plugin
ships Angular components as a `@decaf-ts/for-angular/<name>` subpath export
(`@decaf-ts/for-angular/terminal`, `/files`, `/gen-ui`) that the client imports
at build time. Anything rendered dynamically must be pinned in
`app/dynamic-components.ts` through `HARNESS_DYNAMIC_COMPONENTS_TOKEN`, or
production tree-shaking drops the self-registering `@Dynamic()` constructors
and the renderer's component map. The generic model-emitted UI path is the
genui fence renderer (`@decaf-ts/for-angular/gen-ui`), which renders fenced
specs inside the transcript without per-plugin client code.

## Transport contract

- `HarnessAgentChatTransport` implements for-angular's `AgentChatTransport`
  (`send`, `replay`, `cancel`) and is provided under `AGENT_CHAT_TRANSPORT`.
- `send` ensures the session row, opens the session SSE stream first, enqueues
  the user message over REST, then streams frames until a terminal envelope.
- `HarnessTurnFolder` is the AI-SDK-compatible boundary: harness frames
  (`turn/start`, `llm/stream`, `assistant/message`, tool events, `turn/end`)
  become standard `GraphRunEventEnvelope` values; the UI never sees harness wire
  shapes. `session/event` frames are ignored during live streaming because the
  same turn is already published on its dedicated channel.
- `replay` reads `GET /sessions/:id/events` and folds the durable log.
  `cancel` aborts the stream and settles the roundtrip locally; the server has
  no out-of-band turn-cancel endpoint yet, so the turn may finish server-side.
- Transport failures surface through `onError`; REST failures map to the
  harness `BaseError` hierarchy. `Logging.for(...)` is used everywhere — no
  `console.*`.

## UI and theming

- Feature styles consume semantic `--dsw-alias-*` tokens only — no raw palette
  values, hex, or `white`/`black` literals.
- Radius, elevation, hairline, scrollbar, corner-shape, and motion behavior come
  from the copied theme, not local overrides.
- Light and dark are both first-class (`body[data-ds-dark-theme]`); any visual
  change is inspected in both.
- Every user-facing string goes through for-angular's `DecafTranslatePipe`
  (harness-owned keys) or the agent fallback pipe (for-angular-owned keys); no
  hard-coded copy in templates.
- The shell language button calls `TranslateService.use("pt"|"en")`; the i18n
  screenshot test drives that same control. `DECAF__I18N__ENABLED=false` is read
  before bootstrap so report mode renders the raw harness keys.
- Responsive and accessible by default: semantic roles, keyboard focus,
  reduced-motion support, and the company 95–100 accessibility target.

## Services, logging, errors

- Angular-facing services use `@Injectable({ providedIn: "root" })`; harness
  runtime services keep the core `@service(...)`/`logCtx` contract.
- Never `console.*`; never throw raw `Error` — use the harness/core error
  subclasses or the API client's mapped `HarnessError`.

## Testing and evidence

- Tests are not authored in this directory. Component specs, e2e specs, the
  mandatory i18n screenshot test (plain view plus bordered/numbered localization
  screenshots driven by `#harness-language-toggle`), and the transport contract
  test against a real loopback HTTP server belong to the Tester role under
  `tests/`.
- `workdocs/comparison/compare.mjs` boots the built server with the mock LLM,
  serves the built client, drives one real turn, and writes light/dark
  side-by-side composites for the chat surface and the settings drawer. It lives
  outside the published package.

## Git

- The parent issue owns the single commit for this work; do not commit from this
  module.
