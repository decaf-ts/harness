# How to Use

This guide covers installing, configuring, building, running, and extending `@decaf-ts/harness`.

- [Requirements](#requirements)
- [Installation](#installation)
- [Building](#building)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [Running the server](#running-the-server)
- [HTTP and SSE surface](#http-and-sse-surface)
- [Running the client](#running-the-client)
- [Tools and guard mode](#tools-and-guard-mode)
- [Skills](#skills)
- [Plugins](#plugins)
- [Profiles and bundles](#profiles-and-bundles)
- [Extending the harness](#extending-the-harness)

## Requirements

- Node.js `>= 20` and npm `>= 10` (see `engines` in `package.json`).
- A checkout of the `for-angular` repository on the branch `DECAF-26_newForAngular`. The new `@decaf-ts/for-angular` is not in production yet: the version on npm is the old one, so the client uses a local build of it (see [Installation](#installation)).

## Installation

From the `harness/` directory:

```bash
npm run init       # install, build the plugins and the library, write .env.local
npm run lib:sync   # build the new for-angular and link it here
```

To install the dependencies only, use `npm ci` or `npm install`, or `npm run do-install` with the scaffold-managed `.npmtoken`. Run `npm run lib:sync` again after every install.

When a sibling `for-angular` checkout has matching installed `@angular/*` packages (for example in the decaf-ts workspace's local symlink farm), the `postinstall` hook (`npm run link:angular`) links `node_modules/@angular/<package>` to the sibling's packages so both trees resolve one physical `@angular/core`. Run `npm run link:angular` manually after an `--ignore-scripts` install or after the umbrella `npm run npm-link`. Installs without a sibling `for-angular` checkout are left unchanged. This links only `node_modules/@angular/*`; `@decaf-ts/*` dependencies always resolve from the npm registry. The same hook also points `src/frontend/node_modules` at the root `node_modules` so the Angular project resolves the single installed copy when it is absent after a fresh install.

> **Temporary: the new for-angular is not in production yet.** Until it is published, two things are needed:
>
> - **`legacy-peer-deps=true` in `.npmrc`.** The harness uses Ionic 9 and the published `for-angular` accepts only Ionic 8, so without this option npm stops with `ERESOLVE`. It is already set: do not remove it, and do not use `--force`, which runs npm out of memory.
> - **`npm run lib:sync` after an install.** npm puts the published `for-angular` in place of the link to the local build (`angular-lib/`). The command builds the `for-angular` checkout and links it again. It asks for the path of that checkout once and keeps it in `.env.local` (`DECAF_FOR_ANGULAR_DIR`). It also stops the server on port 4210: start it again.

## Building

```bash
npm run build        # library build (development) -> lib/ (ESM + CJS + types)
npm run build:prod   # library build (production)
```

The Angular client is a separate Angular CLI project in `src/frontend` (excluded from the root library program). From the harness root:

```bash
npm run start                  # builds what is old, then API + Angular dev server (bin/ng-serve.mjs; --no-build skips)
npm run start:web              # Angular dev server only, port 4220: cd src/frontend && ng serve --port 4220
cd src/frontend && npx ng build  # static bundle -> ../../dist/client2
```

## Scripts

| Script | Purpose |
|:--|:--|
| `build` / `build:prod` | Library build via `build-scripts` (`--dev` / `--prod`), output in `lib/` (`build:prod` also runs `build:plugins`; both run `patch-env` and `plugin-list` first) |
| `onboard` / `patch-env` | `bin/init-env.mjs` writes `.env.local` from `.env.template`; `bin/patch-env.mjs` regenerates `src/frontend/src/environments/environment.ts` from the selected env file |
| `init` | Install, build plugins, build library, and run onboarding |
| `start` / `start:web` | `node bin/ng-serve.mjs` starts API + Angular dev server together (port resolution, env patch, clears the Angular cache unless `--keep-cache`, opens browser); `start:web` patches env and serves only the client on port 4220 (`cd src/frontend && ng serve --port 4220`) |
| `build:plugins` | Build every first-party plugin npm-workspace package under `harness-plugin-sdk` and `plugins/*` (`audit`, `board`, `board-github`, `board-jira`, `browser`, `creator`, `dummy`, `evals`, `extensions-marketplace`, `files`, `gen-ui`, `inbox`, `memory`, `modlens`, `office`, `projects`, `providers`, `rewind`, `runners`, `sandbox-bwrap`, `session-auto-resume`, `studio-agents`, `studio-workflows`, `terminal`, `usage`, `voice`, `workflow`, `workspaces`); required before booting with a plugin allowlisted |
| `mmpm` | Clean-boot helper (`bin/mmpm.cjs`): enable every built first-party plugin from compiled source, use a dedicated data directory (`<harness>/.harness/mmpm`, wiped each boot unless `MMPM_KEEP_DATA=1`), and default to the mock provider. Requires `npm run build` and `npm run build:plugins`; `MMPM_DATA_DIR`, `MMPM_PLUGIN_MODE=source\|npm`, and `MMPM_PROFILE` override its defaults (see [First run, persistence, and reset](#first-run-persistence-and-reset)) |
| `test:unit` | Vitest over `tests/unit` and the plugin-package `tests/unit` suites; Angular `*.spec.ts` specs beside their sources under `src/frontend/src/` run through `test:frontend` |
| `test:integration` | Vitest over `tests/integration` and the plugin-package `tests/integration` suites (real adapters, real HTTP loopback) |
| `test` / `test:all` | All Node tests on Vitest (`tests/unit` + `tests/integration` + `tests/parity` + plugin-package and `harness-plugin-sdk` tests); the Angular client specs run through `test:frontend` |
| `test:cli` | Vitest over `tests/unit/cli` and `tests/integration/cli`, including the plugin-package CLI suites |
| `test:frontend` | Frontend unit runner (`node bin/vite-runner.mjs`) |
| `test:dist` | Runs the full suite against the `lib` and `dist` build targets |
| `test:circular` | `dpdm` circular-dependency check over `src/index.ts` |
| `check:deps` / `check:deps:strict` | Dependency-layout gate (also `prestart`). Start mode requires one physical copy of every runtime `@decaf-ts/*` package while allowing this repo's declared workspace links; strict mode requires a zero-symlink registry install |
| `parity:transcript` / `parity:contract` / `parity:ui` | Per-plugin parity + demo gates over the six parity capability plugins; `parity:ui` chains the Playwright capture/validate with the negative proof and repeat run; evidence under `workdocs/parity/evidence/` |
| `parity:all` | Runs `parity:transcript`, `parity:contract` and `parity:ui` in one command |
| `coverage` | Full suite with coverage (`vitest.coverage.config.ts`, Istanbul, thresholds 60/81/79/77; reports under `workdocs/reports`) |
| `lint` / `lint-fix` | ESLint over the module |
| `docs` | Generated API documentation (`build-scripts --docs`) |
| `prepare-pr` / `prepare-release` | Lint-fix + production build + coverage (+ dist tests for release) + docs |
| `uml` / `drawings` | Convert `workdocs/uml/*.puml` and `workdocs/drawings/*.drawio` to images (Docker-based) |
| `publish-docs` | Publish `workdocs/confluence` content to Confluence |
| `docker:build` / `docker:publish` | Build/push the `ghcr.io/decaf-ts/harness` base image |
| `do-install`, `update-dependencies`, `update-scripts`, `flash-forward`, `reset`, `set-git-auth`, `release` | Scaffold maintenance helpers |

`npm run coverage` writes the HTML test report to `workdocs/reports/html/test-report.html`. It loads its assets as ES modules, so opening it from `file://` shows a blank page: serve it with `npx vite preview --outDir workdocs/reports/html` and open `<printed URL>/test-report.html` (the folder has no `index.html`).

## Configuration

The server environment is a single immutable `Environment.accumulate` shape defined at import time (`src/backend/core/config.ts`, `HarnessServerEnvironment`). Every group is a domain and runtime overrides use the `GROUP__KEY` path format — keys are read from process environment variables (camelCase config keys map to their UPPER_SNAKE form). All values below are the built-in code defaults.

`npm run onboard` copies `.env.template` into `.env.local` rather than the code defaults: the shipped template currently sets `HARNESS__LLM__PROVIDER=custom` (with `HARNESS__LLM__BASE_URL=` empty and `HARNESS__LLM__API_KEY=` required) and `HARNESS__LLM__TIMEOUT_MS=3000000`, which override the code defaults below. A configured provider needs its base URL and its model; without them it is not listed.

### `harness` group

| Key | Env override | Default | Description |
|:--|:--|:--|:--|
| `harness.home` | `HARNESS__HOME` | `~/.decaf-harness` | Harness home directory (patch overlay, plugins, user skills) |
| `harness.host` | `HARNESS__HOST` | `127.0.0.1` | HTTP bind host |
| `harness.port` | `HARNESS__PORT` | `3080` | HTTP port |
| `harness.profile` | `HARNESS__PROFILE` | `web` | Built-in profile: `base` (headless) or `web` (default; adds the SSE bridge and web prompt section) |
| `harness.llm.provider` | `HARNESS__LLM__PROVIDER` | `custom` | Id of the provider the environment configures: any id, or `mock`. It is listed only with a base URL and a model; `custom` has no default model |
| `harness.llm.baseUrl` | `HARNESS__LLM__BASE_URL` | *(empty)*; `mock://llm` (mock) | Provider base URL. Required: there is no vendor default |
| `harness.llm.apiKey` | `HARNESS__LLM__API_KEY` | *(empty)* | API key, sent only to `HARNESS__LLM__BASE_URL`. Vendor variables such as `DEEPSEEK_API_KEY` are not read |
| `harness.llm.model` | `HARNESS__LLM__MODEL` | *(empty)*; `mock-model` (mock) | Model identifier. Required: there is no default model |
| `harness.llm.timeoutMs` | `HARNESS__LLM__TIMEOUT_MS` | `60000` | Provider request timeout |
| `harness.guard` | `HARNESS__GUARD` (also accepted: `HARNESS__GUARD__MODE`) | `ask` | Tool guard mode: `auto`, `ask`, or `never` (see [Tools and guard mode](#tools-and-guard-mode)) |
| `harness.auth.token` | `HARNESS__AUTH__TOKEN` | *(empty)* | Bearer token required by REST and live event streams when configured; when empty, both are trusted only on a loopback bind. Plugin HTTP routes also accept the host token (`HARNESS__HOST__TOKEN`) (see [Transport security](#transport-security)) |
| `harness.auth.sessionDays` | `HARNESS__AUTH__SESSION_DAYS` | *(empty)* | Days a login session lasts: empty or `0` no limit, `1`..`3650` days; any other value stops the start. A stored setting replaces it (see [Transport security](#transport-security)) |
| `HARNESS__APPROVAL__BROKER` | raw env (web-app bundle) | `true` | Registers the approval broker (`/approvals`, SSE `/sse/approvals/stream`); `false`/`0`/`no` disables it |
| `harness.cors.origins` | `HARNESS__CORS__ORIGINS` | *(empty)* | Allowed CORS origins, resolved by `bin/ng-serve.mjs` for dev |
| `harness.tools.*` | `HARNESS__TOOLS__*` | see below | Built-in tool limits (see below) |

The `harness.tools` subgroup defaults:

| Key | Env override | Default |
|:--|:--|:--|
| `harness.tools.workspaceRoot` | `HARNESS__TOOLS__WORKSPACE_ROOT` | current working directory |
| `harness.tools.maxConcurrent` | `HARNESS__TOOLS__MAX_CONCURRENT` | `1` |
| `harness.tools.shell.allowedCommands` | `HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS` | `node, npm, npx, git, ls, cat, pwd, echo, mkdir, grep, find, cp, mv, sed, awk` |
| `harness.tools.shell.timeoutMs` | `HARNESS__TOOLS__SHELL__TIMEOUT_MS` | `30000` |
| `harness.tools.shell.maxOutputBytes` | `HARNESS__TOOLS__SHELL__MAX_OUTPUT_BYTES` | `1048576` |
| `harness.tools.fs.maxReadBytes` | `HARNESS__TOOLS__FS__MAX_READ_BYTES` | `1048576` |
| `harness.tools.fs.maxWriteBytes` | `HARNESS__TOOLS__FS__MAX_WRITE_BYTES` | `1048576` |
| `harness.tools.webFetch.allowlist` | `HARNESS__TOOLS__WEB_FETCH__ALLOWLIST` | *(empty)* |
| `harness.tools.webFetch.timeoutMs` | `HARNESS__TOOLS__WEB_FETCH__TIMEOUT_MS` | `30000` |
| `harness.tools.webFetch.maxBytes` | `HARNESS__TOOLS__WEB_FETCH__MAX_BYTES` | `1048576` |

### `persistence` group

| Key | Env override | Default | Description |
|:--|:--|:--|:--|
| `persistence.adapter` | `PERSISTENCE__ADAPTER` | `fs` | `fs` (restart-safe filesystem adapter) or `ram` (deterministic in-memory adapter) |
| `persistence.root` | `PERSISTENCE__ROOT` | `./.harness/data` | Filesystem adapter root directory |
| `persistence.alias` | `PERSISTENCE__ALIAS` | `harness` | Adapter alias shared by the session log, server models, and plugin models |
| `persistence.watch` | `PERSISTENCE__WATCH` | `false` | Watch the persistence root for external changes |

### `logging` and `plugins` groups

| Key | Env override | Default | Description |
|:--|:--|:--|:--|
| `logging.level` | `LOGGING__LEVEL` | `info` | Log level |
| `logging.style` | `LOGGING__STYLE` | `false` | Styled log output |
| `plugins.mode` | `PLUGINS__MODE` | `auto` | Plugin resolution mode: `source` (built packages under `plugins/*` in place), `npm` (installed module trees), or `auto` (source when source roots are configured, otherwise npm) |
| `plugins.sourceRoots` | `PLUGINS__SOURCE_ROOTS__0`, `PLUGINS__SOURCE_ROOTS__1`, ... | *(empty)* | Folders whose children are compiled plugin packages; used by `source`/`auto` |
| `plugins.roots` | `PLUGINS__ROOTS__0`, `PLUGINS__ROOTS__1`, ... | *(empty)* | Extra npm-mode discovery roots; `process.cwd()/node_modules` and `~/.decaf-harness/plugins` are always included |
| `plugins.enabled` | `PLUGINS__ENABLED__0`, `PLUGINS__ENABLED__1`, ... | *(empty)* | Allowlist of plugin package names that may activate at boot; a discovered plugin not listed here stays inactive until an operator enables it |
| `plugins.disabled` | `PLUGINS__DISABLED__0`, `PLUGINS__DISABLED__1`, ... | *(empty)* | Kill-switch: plugin package names that never activate at boot, even when allowlisted |
| `plugins.registries` | `PLUGINS__REGISTRIES__0`, `PLUGINS__REGISTRIES__1`, ... | *(empty)* | npm registry URLs tried in order when a `harness_plugins install`/`update` runs for a remote package spec |
| `plugins.watch` | `PLUGINS__WATCH` (also `HARNESS__PLUGINS__WATCH`) | `false` | Opt-in source-plugin file watcher; off by default (D8) |
| `plugins.watchDebounceMs` | `PLUGINS__WATCH_DEBOUNCE_MS` | `150` | Watcher debounce window in milliseconds |

Plugin environment values are read **once at boot** and are immutable for the process. Runtime plugin configuration changes use the manifest `config` schema through `harness_plugins { action: "update_config" }` or `POST /plugins/:id/config` (validated, persisted, and broadcast via `onConfigChange`); see [Plugins](#plugins).

The `llm` group (`LLM__BASE_URL`, `LLM__API_KEY`, `LLM__MODEL`) is a legacy alias read when the `harness.llm` equivalents are unset.

### Creator console environment

The creator plugin's console settings are a separate `CreatorEnvironment` (`plugins/creator/src/backend/console/config.ts`) read directly from `CREATOR__CONSOLE__*` variables, not through `HarnessServerEnvironment`.

| Variable | Default | Meaning |
|:--|:--|:--|
| `CREATOR__CONSOLE__ENABLED` | `true` | Mount the `/creator` console when the host supports it. |
| `CREATOR__CONSOLE__SANDBOX_ROOT` | `HARNESS__HOME/creator-sandbox` | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd and the sandbox root are always allowed). |
| `CREATOR__CONSOLE__MAX_FILES` | `2000` | Maximum files hashed per tree; trees beyond the cap are rejected, never truncated. |
| `CREATOR__CONSOLE__MAX_FILE_BYTES` | `2000000` | Per-file size cap; larger files are rejected, never left unhashed. |
| `CREATOR__CONSOLE__MAX_SNAPSHOT_BYTES` | `50000000` | Total bytes copied into a snapshot or backup. |
| `CREATOR__CONSOLE__BUILD_STEP_TIMEOUT_MS` | `120000` | Per-step build/typecheck/test timeout. |
| `CREATOR__CONSOLE__BUILD_TIMEOUT_MS` | `300000` | Total build stage timeout. |
| `CREATOR__CONSOLE__BUILD_MAX_OUTPUT_BYTES` | `16384` | Bounded stdout/stderr tail size. |
| `CREATOR__CONSOLE__ALLOW_DEPENDENCY_INSTALL` | `false` | Explicit operator approval for `npm install --ignore-scripts` (D4 default no). |
| `CREATOR__CONSOLE__MAX_WORKSPACES` | `20` | Workspace retention cap. |
| `CREATOR__CONSOLE__RETAIN_APPLIED_DAYS` | `30` | Retention window for finished workspaces. |

### Workspace policy environment

These variables configure the workspace registry and directory picker and are
read directly by the base bundle:

| Variable | Default | Purpose |
|:--|:--|:--|
| `HARNESS__WORKSPACES__ROOTS` (comma-separated) or `HARNESS__WORKSPACES__ROOTS__0`, `__1`, ... | `HARNESS__TOOLS__WORKSPACE_ROOT`, the user home directory, and the OS temporary directory | Absolute directories a workspace path must live inside. Paths are canonicalised with `realpath`; a path outside every allowed root (`WORKSPACE_PATH_NOT_ALLOWED`) or in a protected system/secret location (`WORKSPACE_FORBIDDEN_ROOT`) is rejected with `403`, including a registered folder later swapped for an escaping symlink. Protected locations include filesystem roots, the home directory itself, platform system directories, and home credential subtrees (`.ssh`, `.aws`, `.gnupg`, `.kube`, `.password-store`, `.decaf-harness`, `.config/gcloud`, `.config/op`) |
| `HARNESS__WORKSPACES__INDEX_CONCURRENCY` | `4` | Maximum in-flight session resolutions during bounded index runs; must be a positive integer or boot fails with `ConfigurationError` (`400`) |
| `HARNESS__WORKSPACES__INDEX_LIMIT` | `200` | Maximum sessions covered by one bounded index run; must be a positive integer or boot fails with `ConfigurationError` (`400`) |

### Provider credential environment

These environment variables configure the encrypted provider-credential store
and its operator escapes; they are read directly by the credentials layer rather
than through `Environment.accumulate`.

| Variable | Purpose |
|:--|:--|
| `HARNESS__SECRETS__KEY_SECRET` | Master key for encrypted provider credentials; must be at least 16 characters. When unset, the harness uses (or generates) the key file below |
| `HARNESS__SECRETS__KEY_SECRET_FILE` | Override the generated master-key file path (default `${HARNESS__HOME:-~/.decaf-harness}/provider-secrets.key`) |
| `HARNESS__SECRETS__KEY_ID` | Key identifier passed to the underlying `ModelSecretService` (default `harness-provider`) |
| `HARNESS__PROVIDERS__ENV_CREDENTIALS` | Comma-separated allowlist of environment-variable names the credential resolver may fall back to when the encrypted store has no entry. Empty by default: unlisted environment keys are never read for provider credentials |
| `HARNESS__PROVIDERS__ALLOWED_HOSTS` | Comma-separated dev-host allowlist for provider connection tests (for example a local test endpoint); provider requests cannot widen it |

The generated key file is a fresh 32-byte key created with `O_CREAT | O_EXCL |
O_NOFOLLOW` at mode `0600` inside a real, user-owned `0700` directory. An
existing key file that is a symlink, not a regular file, not owned by the current
user, or group/other-readable (for example `0644`) is refused instead of used,
and a generated key is never silently replaced. Secret values are never logged
or returned: API responses, views, and persisted provider rows carry only a
`${credential:...}` reference (plus `hasCredential` where applicable).

Example — run against the deterministic mock provider on RAM persistence:

```bash
HARNESS__LLM__PROVIDER=mock \
PERSISTENCE__ADAPTER=ram \
HARNESS__PORT=3080 \
node bin/harness.cjs web
```

## Running the server

Build the library, then start the server through the bundled CLI:

```bash
npm run build
node bin/harness.cjs web
```

`npm run start` runs the same server together with the Angular dev server, and
`npm run mmpm` boots every built plugin from compiled source with a clean data
directory (see [First run, persistence, and reset](#first-run-persistence-and-reset)).
The CLI also exposes `serve`, `web`, `run`, `session`, `model`, `skills`,
`plugin`, and `config`; run `node bin/harness.cjs --help` for the current list.

For embedding and tests, `startHarnessServer()` (and `bootstrapHarnessServer()`,
which boots without listening) are importable from the built `lib` tree and accept optional overrides — `port`, `host`, `profile`, `persistence` (`adapter`, `root`, `alias`, `watch`), `pluginRoots`, `pluginSourceRoots`, `pluginDirs`, `enabledPlugins`, `disabledPlugins`, `pluginLoadingMode`, `patchPath` (`false` disables the patch overlay), `controllerExposure`, `resetData`, and `commandLine` (parsed with the harness flags, for example `--reset-data`). Environment values remain authoritative; the options only override them for that boot.

An embedding program that installs no signal handler of its own must call `endCommandsOnSignal()` (exported with `startHarnessServer()` from the server entry and from `@decaf-ts/harness/sdk`) or close the server itself (`await server.close()`) when it ends; otherwise the commands started by the server stay alive after the host exits. A host with its own signal handling calls `server.close()` from its handler, which ends the commands as part of the close.

Boot order, exactly as implemented in `bootstrap.ts`:

1. The configured persistence adapter (`fs` or `ram`) is constructed and initialized.
2. Registered decaf `ClientBasedService` instances boot (including the LLM selector, which resolves the provider from configuration).
3. The session log and server models (`Session`, `SessionEvent`, `Settings`, `SkillRecord`) attach to the same adapter alias.
4. Built-in profile bundles register their effects.
5. The boot patch overlay (`~/.decaf-harness/harness.patch.json`) is read
   first and its `plugins.enable`/`plugins.disable` lists are folded into the
   effective boot allowlist
   `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`
   (excluding uninstalled names) before `activateAll()`. Boot
   `plugins.disabled` is the immutable operator kill-switch and wins over every
   enable source, and the patch `plugins.disable` list is folded into the
   loader's trust state before activation so disabled packages are never
   resolved, imported, or registered. The plugin loader then resolves packages
   in `PLUGINS__MODE` (`source` reads built packages under `plugins/*` in
   place, `npm` reads installed module trees, `auto` prefers source when source
   roots are configured), activates only effective-allowlisted ids, and
   registers their contributions.
6. The patch overlay's prompt sections, settings values, and plugin
   configuration apply after activation (`plugins.enable`/`plugins.disable`
   were already folded into the effective allowlist in step 5).
7. The Nest application is created, so generated model routes include plugin models, then the Host/Origin write guard and the fixed CORS policy are applied.

One server per process: decaf's persistence boot is process-wide, so a second bootstrap in the same process reuses the first adapter. `server.close()` unwinds plugin and bundle effects and shuts the app down.

### First run, persistence, and reset

A fresh persistence root starts with no user projects, workspaces, or sessions;
the server start creates the Default project (`id: "default"`, name `Default`,
key `DEFAULT` or `DEFAULT-2`... when taken, no folder), an ordinary project. Projects, workspaces, sessions (including scope and
settings), provider configuration and defaults, and encrypted provider
credentials persist under the configured `persistence.root`
(`PERSISTENCE__ROOT`, default `./.harness/data`) and reload after a restart. A
normal boot never deletes `./.harness/data` or any existing user data.

To explicitly wipe the persistence root before boot, pass `--reset-data` (alias
`--clean-data`) through the bootstrap `commandLine` or set `resetData: true`:

```js
await startHarnessServer({ commandLine: ["--reset-data"] });
// or: await startHarnessServer({ resetData: true });
```

Only the explicit flag or option resets: `HARNESS__RESET_DATA` alone never
triggers a reset. The CLI `serve`/`web` commands do not expose a reset flag; use
the bootstrap option or `commandLine` above. The reset is skipped for the RAM
adapter. Before deleting anything, the target is resolved through `realpath`
(using the nearest existing ancestor for a path that does not exist yet) and
validated against symlink-free allowed roots derived from `HARNESS__HOME`
(default `~/.decaf-harness`) and `<cwd>/.harness`: `/`, the home directory or
an ancestor of it, the working directory or an ancestor of it, shallow paths,
symlinked targets, and targets outside a valid allowed root are refused; the
guard fails closed when no valid allowed root remains. Only the resolved target
is removed.

`npm run mmpm` (`bin/mmpm.cjs`) is the reproducible clean-boot helper: it uses
the built harness and enables every built first-party plugin from compiled
source in place (`PLUGINS__MODE=source`; `MMPM_PLUGIN_MODE=npm` selects npm mode),
disables the patch overlay so old enable/disable toggles cannot leak in, and
defaults to the mock provider. Its dedicated data directory is
`<harness>/.harness/mmpm`, wiped on each boot unless `MMPM_KEEP_DATA=1`;
`MMPM_DATA_DIR` relocates it and `MMPM_PROFILE` (default `web`) selects the
profile. It requires `npm run build` and `npm run build:plugins`. Because
`mmpm` wipes whatever `MMPM_DATA_DIR` points at unless `MMPM_KEEP_DATA=1`, do
not point it at your ordinary data directory.

## HTTP and SSE surface

With the default `web` profile the server exposes:

| Route | Method | Purpose |
|:--|:--|:--|
| `/sessions` | `POST` | Create (or return the existing) durable session; optional `title`, `model`, `provider`, `projectId`, `workspaceId`, `settings` |
| `/sessions` | `GET` | List sessions, newest first |
| `/sessions/:id` | `GET` / `PATCH` / `DELETE` | Read the session; `PATCH { title }` renames it through `SessionTitleService` (`{ sessionId, title }`, `400` empty or not a text, `404` unknown); `DELETE ?stopActivity=true` deletes it for good when `WorkspaceSettings.deleteConversations` is on (`403` when off or from a device, `409` with the activity when work runs without `stopActivity`, `404` unknown); an append or turn never reopens a deleted conversation |
| `/sessions/:id/context` | `GET` / `POST` | Read or replace the session's project/workspace scope (`{ projectId?, workspaceId? }`) |
| `/sessions/:id/settings` | `POST` | Replace or clear the session's own settings (`{ settings }` or `{ settings: null }`; an empty body clears) |
| `/sessions/:id/graph` | `GET` | Server-computed graph-involvement signal for the session |
| `/sessions/:id/events` | `GET` | Durable event history (used by client replay) |
| `/sessions/:id/history` | `GET` | One cold-read page of the durable history (`after`, `limit`; answers `records`, `hasMore`, `cursor`); the last page adds `partial: { stepId, pieces, blocks }` while a step writes |
| `/sessions/:id/messages` | `POST` | Enqueue a user message (`content`, `message`, or `input` in the body); returns immediately while the turn runs in the background |
| `/sessions/:id/fork` | `POST` | Fork the session at a durable message (`{ messageId, title? }`) into a child session at the closing `turn/end` of the message's turn (or the event seq when none), or with no `messageId` after the last finished `turn/end` (`409` when nothing ended), with `origin: "fork"`; returns `{ sessionId, sourceSessionId, boundarySeq }` and leaves the source active and listed (`400` unknown or invalid message, `404` unknown session, `409` while the source is being deleted) |
| `/sessions/:id/turns/current/cancel` | `POST` | Abort the currently running turn (`{ reason?: string, messageId?: string }`; with `messageId`, only the turn of that message, running or queued); returns `{ sessionId, cancelled }` (`cancelled: false` when idle, `404` for an unknown session); the agent loop records the cancelled `step/end` and `turn/end` |
| `/settings` | `GET` / `PUT` | Read / partially update the settings singleton |
| `/skills` | `GET` | Merged skill catalog |
| `/skills/:name` | `POST` | Load a skill; save it when the body carries `content` (optional `layer`, default `project`) |
| `/plugins` | `GET` | Installed plugins and their status |
| `/plugins/:id/enable` | `POST` | Enable a plugin (mounts its bundles) |
| `/plugins/:id/disable` | `POST` | Disable a plugin (unwinds its effects in reverse) |
| `/plugins/:id/detail` | `GET` | Installed plugin README/CHANGELOG, capabilities, and owned contributions by package name (`:id`) |
| `/marketplace/catalog` | `GET` | Curated first-party plugin catalog merged with installed/enabled state, optional `?category=` (extensions.marketplace plugin) |
| `/marketplace/catalog/:id` | `GET` | One catalog entry by plugin id or package name (extensions.marketplace plugin) |
| `/inbox` | `GET` | Projected inbox items newest-first (`?status`, `?category`, `?kind`, `?sessionId`, `?limit`; `limit` caps at 1000; unknown `status`/`category` → `400`) (inbox plugin) |
| `/inbox/badge` | `GET` | Unread count and per-category split for the rail badge (inbox plugin) |
| `/inbox/:id`, `/inbox/:id/read`, `/inbox/:id/unread` | `GET` / `POST` | Read, mark read, or mark unread one inbox item (inbox plugin) |
| `/inbox/read-all` | `POST` | Mark every unread inbox item read (inbox plugin) |
| `/audit` | `GET` | Append-only audit entries newest-first (`?category`, `?action`, `?sessionId`, `?since`, `?until`, `?limit`; `limit` caps at 1000; unknown `category` → `400`) (audit plugin) |
| `/audit/count` | `GET` | Audit entry count and per-category split for the rail badge; unknown `?category` → `400` (audit plugin) |
| `/audit/:id` | `GET` | Read one audit entry (audit plugin) |
| `/creator/requests` | `GET` / `POST` | List / create creator requests (creator plugin console) |
| `/creator/requests/:id` | `GET` / `DELETE` | Read / delete a non-applied creator request (creator plugin console) |
| `/creator/requests/:id/plan`, `/creator/requests/:id/build`, `/creator/requests/:id/cancel` | `POST` | Plan, sandbox-build the preview/diff, or cancel a creator request (creator plugin console) |
| `/creator/requests/:id/approve`, `/creator/requests/:id/apply`, `/creator/requests/:id/rollback` | `POST` | Record the explicit approval, apply the approved build, or roll back (creator plugin console) |
| `/creator/requests/:id/preview`, `/creator/requests/:id/diff`, `/creator/requests/:id/audit` | `GET` | Redacted preview+diff, diff-only, and audit trail (creator plugin console) |
| `/agents` | `GET` / `POST` | List / create Studio agent profiles |
| `/agents/:id` | `GET` / `PATCH` / `DELETE` | Read / update / remove one agent profile |
| `/agents/:id/publish` | `POST` | Validate and publish an immutable agent-profile revision |
| `/agents/:id/versions`, `/agents/:id/versions/:revision` | `GET` | Published agent versions / one version |
| `/agents/:id/test` | `POST` | Run the agent test bench, body `{ input, model?, provider? }`; overrides are length-validated and a per-agent rate/spend ceiling returns `429` before any provider spend |
| `/workflows` | `GET` / `POST` | List (optional `?projectId=`) / create workflows |
| `/workflows/validate` | `POST` | Validate a supplied `{ document }` and return `{ valid, issues, order, mix, entry, badge }` |
| `/workflows/:id` | `GET` / `PATCH` / `DELETE` | Read / update / remove one workflow |
| `/workflows/:id/validate` | `POST` | Validate the workflow's stored document and return a validation result (not the workflow view) |
| `/workflows/:id/publish` | `POST` | Validate and publish an immutable workflow revision |
| `/workflows/:id/versions`, `/workflows/:id/versions/:revision` | `GET` | Published workflow versions / one version |
| `/workflows/:id/run`, `/workflows/:id/runs` | `POST` / `GET` | Start a run / list a workflow's runs; starting a document with an `agent` block (the revision asked for, else the draft) is `403` to a limited device |
| `/workflows/runs/:runId` | `GET` | Read one run |
| `/workflows/runs/:runId/resume` | `POST` | Resume an `awaiting_human` run, body `{ decision, note? }`; approval is fail-closed (only a configured affirmative decision continues, everything else leaves the run `blocked`), a concurrent second resume gets `409`, and a run whose stored document has an `agent` block is `403` to a limited device |
| `/terminal/interactions` | `GET` | Pending terminal interactions, optional `?sessionId=` (terminal plugin) |
| `/terminal/interactions/:id` | `GET` | One terminal interaction snapshot (terminal plugin) |
| `/terminal/interactions/:id/answer` | `POST` | Answer a question or record an approval decision (terminal plugin); approval-kind answers require a human credential/nonce |
| `/terminal/interactions/:id/cancel` | `POST` | Cancel a pending interaction (terminal plugin); approval-kind cancels require the same human credential/nonce |
| `/workflow/catalogue` | `GET` | Live model route catalogue, optional `?provider=` filter (workflow plugin) |
| `/workflow/roles` | `GET` | Role manifest with configured routes and served effort annotations (workflow plugin) |
| `/workflow/roles/:role` | `PUT` | Save one role's route list, body `{ "routes": [...] }` (workflow plugin) |
| `/workflow/settings` | `GET` / `PUT` | Workflow preferences: `potetoDefault` and optional `budget` (workflow plugin) |
| `/workflow/presets` | `GET` | The three child presets (workflow plugin) |
| `/workflow/sessions/:id/poteto` | `GET` / `POST` | Read / set the session poteto state, body `{ "enabled": true\|false }` (workflow plugin) |
| `/files/search` | `GET` | Bounded workspace index: `{ files, truncated }`; optional `?sessionId=` must exist (files plugin) |
| `/files/settings` | `GET` / `PUT` | Read / update one files-settings field, body `{ "field": "...", "value": ... }` (files plugin) |
| `/genui/actions` | `POST` | Relay a rendered-component action back to the model as a `[genui-action]` user message (gen-ui plugin) |
| `/genui/assets/:file` | `GET` | Lazy renderer engine bundles, ETag / `?rev=` revalidation (gen-ui plugin) |
| `/sse/events/stream`, `/events/stream` | `GET` | Live SSE stream of merged frames; `?sessionId=` filters one session and is required on authenticated streams — `400` without it the unfiltered merged stream is only served on a loopback bind without a token; see [Transport security](#transport-security) |
| `/updates`, `/updates/subscribe`, `/updates/unsubscribe` | `GET` / `POST` / WebSocket | The updates entry a page follows: short notices as the `Notice` item `all` (plugins, sessions, what a session does, removed workspaces), a conversation as the `Session` item (its durable `session/event` and its `llm/stream` text with `piece`, numbered from 1 in each step; the page's `HarnessSessionFollower` follows a turn through it and reads `GET /sessions/:id/history?after=<last seq>`) and each other item as its own source; an update says "changed" or carries one piece; an item asked with `{ hidden: true }` stays alone on the SSE connection while the page is hidden; same bearer-token gate as the events streams |

The `/terminal/interactions` routes exist only while the terminal plugin is
enabled (see [Shipped plugin](#shipped-plugin-decaf-ts-harness-terminal)); the
`/workflow/*` routes exist only while the workflow plugin is enabled (see
[Shipped plugin: `@decaf-ts/harness-workflow`](#shipped-plugin-decaf-ts-harness-workflow));
the `/files/*` routes exist only while the files plugin is enabled (see
[Shipped plugin: `@decaf-ts/harness-files`](#shipped-plugin-decaf-ts-harness-files));
the `/genui/*` routes exist only while the gen-ui plugin is enabled (see
[Shipped plugin: `@decaf-ts/harness-genui`](#shipped-plugin-decaf-ts-harness-genui));
the `/marketplace/*`, `/inbox/*`, and `/audit/*` routes exist only while the
corresponding `extensions.marketplace`, `inbox`, and `audit` plugins are enabled
(see [the marketplace/inbox/audit plugins](#shipped-plugins-decaf-ts-harness-extensions-marketplace-decaf-ts-harness-inbox-and-decaf-ts-harness-audit));
the `/creator/*` routes exist only while the creator plugin is enabled and its
console mounts (see [the creator plugin](#shipped-plugin-decaf-ts-harness-creator-creator-console)).

Under the `base` profile the SSE routes are not mounted (404); the SSE bridge itself answers `503` (`SseDisabledError`) when used without the web surface enabled. SSE frames are `{ id, type, data }`; the server republishes the `session/*` and `agent/*` event-bus channels, and the agent turn channels (`turn/*`, `step/*`, message/tool/llm streams).

### Session scope, settings, and graph involvement

`POST /sessions` accepts optional `title`, `model`, `provider`, `projectId`,
`workspaceId`, and `settings`. `projectId` and `workspaceId` are mutually
exclusive (both in one request is `400`) and a supplied scope must already
exist (`404` otherwise). With neither scope the session is unscoped and runs on
the resolved default provider/model; a session created without an explicit
`model`/`provider` records the default active at creation, and on later
messages a stale persisted selection is refreshed to the active default.

`GET /sessions/:id/context` returns `{ sessionId, scope, projectId?,
workspaceId? }` where `scope` is `"project"`, `"workspace"`, or `"none"`.
`POST /sessions/:id/context` applies the supplied fields to the current scope:
pass at least one of `projectId`/`workspaceId`, `null` or an empty string clears
that component, and switching from a project scope to a workspace scope is done
in one request by clearing the old field and setting the new one. Supplying
both a non-empty project id and workspace id is `400`; missing scopes are `404`.

`POST /sessions/:id/settings` replaces the session's settings with `{ "settings":
{...} }`; an empty body, omitted `settings`, or `{ "settings": null }` clears
them. Arrays and other non-object values are `400`. In the chat UI,
session-specific settings are read from the session row and surfaced only in the
session panel (`data-testid="session-settings"`): the project/workspace/task
scope plus only the allowlisted scalar `settings` keys `label`, `model`, and
`priority`. Secret-bearing keys (including camelCase or embedded-segment matches
such as `sshKey`, `pinCode`, and `seedPhrase`) and secret-like values (PEM
blocks, `sk-` prefixes, `KEY=value` assignments, and bearer tokens) are filtered
out; unknown keys and masked values are never rendered. The panel itself is
hidden unless the session is running or has session state.

```bash
# create a session scoped to an existing project
curl -sS -X POST http://127.0.0.1:PORT/sessions \
  -H 'Content-Type: application/json' \
  -d '{"title":"Investigate build","projectId":"PROJECT_ID"}'

# switch it to an existing workspace in one request
curl -sS -X POST http://127.0.0.1:PORT/sessions/SESSION_ID/context \
  -H 'Content-Type: application/json' \
  -d '{"projectId":null,"workspaceId":"WORKSPACE_ID"}'

# set (or clear) session-specific settings
curl -sS -X POST http://127.0.0.1:PORT/sessions/SESSION_ID/settings \
  -H 'Content-Type: application/json' \
  -d '{"settings":{"temperature":0.2}}'
curl -sS -X POST http://127.0.0.1:PORT/sessions/SESSION_ID/settings \
  -H 'Content-Type: application/json' \
  -d '{"settings":null}'

# inspect graph involvement
curl -sS http://127.0.0.1:PORT/sessions/SESSION_ID/graph
```

The graph signal is computed read-only from the append-only session log and
board tasks, and is also included as `graph` on `GET /sessions/:id`:
`{ sessionId, involved, workflows, agentTeams, tasks, reasons, taskIds,
workflowIds, teamIds }`. `workflows` turns on for workflow tool calls/events or
tasks naming a workflow, `agentTeams` for agent-team tool calls/events, and
`tasks` for board tasks whose `sessionId` names this session; `reasons` reports
causes such as `tool:team_create`, `event:workflow/run`, or `task:session`, and
the id arrays identify what caused it. A normal conversation reports
`involved: false`. The chat inspector defaults to the **Run** tab and offers
the **Graph** tab only when `involved` is true; the graph panel/link and the
chat toolbar's workflow panel are hidden for an uninvolved session, so a normal
conversation shows no graph or workflow surface.

### Board intake and project scoping

`GET /board` and `POST /board/intake/:sourceId` accept `?projectId=`,
`?workspaceId=`, and `?organizationId=`. With at least one of those the intake
resolves the effective enabled Jira/GitHub integration (project → workspace →
organization, disabled bindings skipped; `BINDING_NOT_FOUND` when no enabled
binding exists) and attributes the imported tasks to the scope project:

- a direct `projectId` is used as-is;
- a workspace-only scope uses the workspace's sole project, and leaves the rows
  unattributed when the workspace has zero or several projects;
- re-running the intake refreshes existing `(source, externalId)` rows and only
  fills a missing `projectId`; it never reassigns an already-attributed row.

The attribution is what makes the imported cards visible on that project's
board. Without it the rows were created with no project and the scoped board
rendered zero cards.

```bash
# import the project's Jira issues, then read the project board
curl -X POST 'http://127.0.0.1:PORT/board/intake/jira?projectId=PROJECT_ID'
curl 'http://127.0.0.1:PORT/board?projectId=PROJECT_ID'
```

The `jira` and `github` sources exist only while
`@decaf-ts/harness-board-jira` and `@decaf-ts/harness-board-github` are enabled.

### Teams: notes, activity and the model in use

- A registered agent with a description is called from an ordinary conversation by `@agent:<call name>` or `subagent_spawn` with `agent`. On a web server (`options.listens !== false`) the call answers at once with `{ asked, taskId, note }` and the calling conversation ends its turn; the agent's answer arrives later as a `user/message` with `source: { kind: "consult", taskId }`. One wake is sent when no consult of the conversation is `in_progress`, with one entry per answer (`- <agent> [<task id>]:`, the answer up to 4,000 characters, and `The answer goes on: read it with task_read.` when cut); a cancelled consult alone wakes nobody, a consult appears on no board, and card actions on it return `409` "This is a question to an agent, not a card". `POST /tasks` refuses a `kind` other than `work` or `code` with `400`. One-shot commands, the SDK and ACP do not wire it, and `subagent_fork` or `subagent_spawn` without `agent` still waits in the same turn.
- A team agent leaves a note with `task_note` (`did`, `next?`, `changed?`; 500 characters, one each 2 minutes) or a line `NOTE: <text>` of its stream when its program has no tool; it is a `note` row on the thread with no wake.
- The program checks the running tasks every `checkMinutes` (default 5) from memory, with no model: a card shows the tool it runs, silent after the interval, or its last activity; silence stops nothing (`stallMinutes` is the stopping setting).
- A team with `leadCheckMinutes` (5 to 240, off by default) wakes its lead with a `task-check-<taskId>-<newestNoteAt>` message listing the new notes since `Task.notesToldAt` when it has open tasks, is idle and has no due notice.
- `GET /tasks/:id`, the board and the orchestration bar show the model in use (last `request/header` of the conversation) and the model of the agent when it differs.
- The Graph view of an orchestration orders the nodes inside each layer by priority (`Order`: as they are done, or the most urgent first), never moving a task to another layer.
- The Graph view shows about what the whole graph and each branch cost in the end (estimate from the mean of finished tasks of the same agent in the last 30 days, plus `partial` when some task has nothing to compare with, or that it is not known); the server computes it in `projectCost`, the canvas only formats it. The card drawer shows the same projection of a task as "Left to spend, about $…" (`board-cost-left`, or that there is no finished task to compare with) while the task is not ended.
- A task that did not begin and has no begun task below it may be moved under another one by dragging its node (allowed targets take `data-drop`) or by "Move under..." in its panel, also by keyboard; a refused move shows the reason and the graph is read again.
- Routes: `GET /tasks/:id/parents` (allowed parents, `{"id":"","title":""}` first for the top) and `POST /tasks/:id/parent` `{ parentId, revision }` (computer only; `409` on an old revision or a refused move with its reason).
- A team is copied from the Copy item of its menu (`POST /hierarchies/:id/copy`): same agents, rules, criteria, phases, times, limits and places; the name is `<name> (copy)`, then `(copy 2)`, `(copy 3)`, cut to 160 characters; the original does not change and a team at work may be copied.
- What happens to the folder and the branch after the merge is chosen in Settings > Agents > Limits, card of the tasks, "After the merge" (`afterMerge`: remove both, keep the branch, keep both), per task in the drawer ("After the merge", `PATCH /tasks/:id` with `afterMerge`; `null` clears) and the subtask without one takes the one of the main task; a task that ended refuses the change with `409`.
- A kept folder is shown in the summary (`board-folder-kept`) and removed by "Remove the folder" in the drawer menu (`DELETE /tasks/:id/folder`, computer only; `409` "There is no folder to remove" or the reason when it would lose work); the choice is read at the merge and kept across a restart.
- An agent may read its instructions from a folder (`instructionsFolder`, absolute path up to 4,096 characters; `instructionsFile`, default `AGENTS.md`, up to 255): `SOUL.md` comes before the text of the form and the named file after it, an empty line between them, cut at 50,000 characters; both files are read only as regular files whose real path stays inside the folder and not in a protected place.
- A start whose folder cannot be read is refused with `The instructions folder of "<agent>" has neither SOUL.md nor <file>`; a turn keeps the text of the form with one warning per conversation; a published version keeps the path, not the content; a save with a path that is relative or protected, or a file that leaves the folder, is `400` with the field; a limited device gets `403`.
- A task that waits for the person is announced outside the page when "Tell me when a task waits for me" is on in Settings > Agents > Limits (`taskNotices`): turning it on asks `Notification.requestPermission()`, and a refusal or no `Notification` shows a toast (`agents.settings.taskNotices.refused`) while the switch stays on.
- The notice runs only while the page is not in front: one notice per new task waiting for the person (title of the task, `harness.board.waiting.*` body, never the question text, `tag: "task-" + id`), more than three at once give one `harness.board.notice.many` (`tag: "tasks"`); a click focuses the window and opens `/orchestration/<workspace>?sessionId=<main>&task=<id>`; the page in front again stops observing.
- The desktop app allows `Permission::Notifications` to its own page only; another page is refused.

### Orchestration

Open Orchestration in the side menu of the Workspace, or `/orchestration/<workspaceId>` (with no workspace the entry leads Home). The page shows the board of the workspace (or of its whole project), the conversation with the lead and the views of the slot `orchestration.view` (Graph, Team, Usage, and the History tab), chosen in the address with `?view=`. The side menu lists the orchestrations of the workspace in a folded section that is absent when there is none.

A team is made of agents and their rules in Settings > Agents > Team: a lead, the agents under it, an optional reviewer, who approves subtasks and the main task (`reviewer` or `person`), the review rounds (`unlimitedReview` wins over them), the tasks at once, how a code task is delivered (`merge`, the default, or `pull-request`), the rules, the review criteria, the phases (`interview`, `plan`, `research`, `execute`, `verify`, `repair`, `review`, each with instructions and skills), the lead check time (`leadCheckMinutes`, off by default) and the instructions and reviewer of each place. The defaults of the instructions of the lead, the worker and the reviewer, and the limits and switches (tasks at once, review rounds, talk, worktrees, after merge, check and stall minutes, protected branches, task notices) live in Settings > Agents > Instructions and Limits.

A request starts a conversation with the lead from the orchestration page (`POST /orchestrations`): the lead plans with `task_plan` and the work is divided into tasks; each task runs on its agent in its own conversation, with `task_plan`, `task_list`, `task_read`, `task_message`, `task_stop`, `task_cancel`, `task_ask`, `task_answer` and `task_note`. A task waits for its needs, and a code task works in its own folder under `worktreesPath`; approving it merges its branch into the task above and the main task into the base. A working agent leaves a note with `task_note` (`did`, `next?`, `changed?`; 500 characters, one each 2 minutes) or a `NOTE:` line when its program has no tool.

What the person decides: who approves a task in review, the answers to the questions asked with `task_ask` (the decision card in the drawer), the approval of the checks file, and what happens to a task that waits. The drawer of a task shows its change, its evidence and its thread, and offers Approve, Ask for changes, Review again, Stop the agent, Try again and Cancel, and a message to the agent. Stop the agent stops the agent at work and records who stopped it and why; Try again restarts a blocked or reviewed task (or a task that waits on its budget), and a message from the person releases a task he stopped in one turn.

The program checks the running tasks every `checkMinutes` (default 5) from memory, with no model: a card shows the tool it runs, when it is silent, or its last activity; `stallMinutes` sets the silence that stops a run. A team with `leadCheckMinutes` wakes its lead once with the notes of the open tasks since it was last told, and one notice is sent when the person is away.

The checks of a repository are named in `.harness/checks.json` (or stored on the workspace): the setup runs before the work and each check after it, a failure sends the last 20 lines back to the agent (three times at most), and a changed file must have its SHA-256 approved before any check runs. Files git ignores that a task needs are copied into its folder when the repository lists them in a real `.worktreeinclude` file. Details: [Task folders and `.worktreeinclude`](#task-folders-and-worktreeinclude) and [Checks of a repository](#checks-of-a-repository).

### A team that delivers by pull request

A team whose rule `delivery` is `pull-request` keeps the folder and the branch of its main task when the person approves it: the task stays `in_review` with `pullRequest` (`{ host, repository, number, url }`, read from an address `https://<host>/<owner>/<name>/pull/<number>`), a `merge` row with the address, and a `status` row that says the commits were sent (or that the pull request is open); the work is never merged into the base and the task ends when the pull request is merged on the site. A person can approve a task that waits for its pull request or for the person outside (`on` `external`); the approval reads the site, sends the commits when it is open, finishes it when it is merged and everything was sent, or settles `pullRequest: null` and opens another one when it was merged with work not sent or closed. A refusal waits for the person with the reason. When commits of somebody else are on the pull request, the program brings them into the folder; with no conflict the checks run again and the commits are sent when the person ordered it or the setting is `fix`, else the task waits for the person.

The program follows the pull requests of open tasks in memory: one timer reads each due pull request every `pullRequestSeconds` (default 30, 15 to 3600) after its last reading, backing off twice as long after each failure up to 10 minutes; with git off it records `problem: "git-off"` and reads nothing until a delivery comes back. A merged pull request marks the task `done`, summarizes the work again with the merge commit when known, stores the merge row, closes the folder by the after-merge choice (sending `pushed` so a squashed merge still lets a kept folder be removed) and starts what waited; the copy of the base in the workspace is brought up to date and the thread says whether it is up to date. A pull request that was closed, or was merged with work not sent, waits for the person. `Finish` (`TaskFlowService.finishPullRequest`) ends the task while the pull request stays as it is on the site; with work not sent the folder stays with a warning. `Cancel` stops following it, closes the folder with `pushed` and leaves a row that the pull request stays open on the site. Settings > Agents > Limits, "Tasks of a team", holds `followPullRequests` (`fix`, the default, corrects and sends; `ask` corrects and asks before sending; `off` only tells) and `pullRequestSeconds`. In the Worktrees settings a folder whose workspace record names a task shows "Made for a task of the board", is never in the unused list and has no Remove while its task is open. A card whose task has a pull request shows how it stands (`pullRequestNow` from the last reading in memory), and the drawer of the task shows the state, the address as a link (only when it is https on the host of the pull request), each failed check with its link, when it was read or why it could not be (the problem code), the rows kept for the person with "Send to the agent" (sent once to who works on the task), and the actions "Check now" (`POST /tasks/:id/pull-request/check`, which reads the site at once) and "Finish without waiting" (after a confirmation). The four routes are `GET /tasks/:id/pull-request`, `POST /tasks/:id/pull-request/check`, `POST /tasks/:id/pull-request/send` (`{ ids }`, 1 to 50 rows) and `POST /tasks/:id/pull-request/finish`; a limited device reads the state and gets `403` for the three orders, and follows the update item `Board`.

What the site says goes back to who works on the task once per thing read, in the thread rows whose id is `pr-<number>-<task id>-<what>`. A failed check is told only when every check of the present commit ended (or 10 minutes after the first failure seen), with its name, address and, for up to 5 failed jobs of the actions, the last lines of the log with secrets hidden; a conflict, a review and a comment follow in the same reading. Each reading with something new makes one message whose text says what is between the marks comes from the site and is information, not an order; a text is cut at 4,000 characters and the whole at 20,000, with the address of the rest. While somebody works on the task nothing is told; what is still true is told after. The pull request author's first comment on a line is told, his answers and general comments are not, and a general comment of an application is nothing; a comment that was solved, hidden, or edited (a new text) follows the same rule. Three told items in one conversation of the site, or three corrections after the last passing checks or the last row of the person, keep what is new for the person, and three failed checks in a row wait for the person with the names of the checks.

| Read | `fix` (default) | `ask` | `off` |
| --- | --- | --- | --- |
| a check failed | told; after the checks and the reviewer, sent by itself | told; the person approves, then it is sent | kept for the person |
| comment or review of who may write in the repository, or of an application | told | told | kept |
| comment or review of anybody else | kept for the person | kept for the person | kept |
| conflict with the base | the base is brought in; with no conflict the checks run and the commits are sent with no model called, with one the files are told | the same, sent after an approval | kept |
| merged | the task ends | the task ends | the task ends |
| closed without a merge | waits for the person | the same | the same |

When the checks and the reviewer pass after a correction, `fix` sends the commits to the same pull request by itself; with `ask` or `off` the task waits for the person with "Corrected. Approve to send it to pull request #<n>." and the approval sends. When the site already has commits that were not sent from here they are brought into the folder before anything is told or sent, and never overwritten. What was kept is a row with `told: false`; `TaskFlowService.unsent(taskId)` lists it and `sendPullRequest(taskId, ids, order, ...args)` sends it to the agent once (an id already sent answers `409`). The core writes nothing on the site besides commits: no comment, no answer, no merge and no closing.

### Transport security

CORS is disabled by default (`origin: false`): no `Access-Control-Allow-Origin` and no credentials header are emitted. A fixed allowlist can be set with `HARNESS__CORS__ORIGINS`; reflection is never used. Every request first passes a Host-header guard: a loopback name with the actual listening port is accepted only when the peer address is itself loopback (a remote client sending `Host: localhost` gets `403`), which closes the DNS-rebinding gap. Otherwise the hostname must equal the configured host or the server's own local interface address, so a configured bind and a non-wildcard local address are accepted. Mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) additionally require a present `Origin` to match a `HARNESS__CORS__ORIGINS` entry or the same-origin Host, and any supplied `Content-Type` to be JSON; form-encoded and text bodies are rejected (`415`). Origin-less tooling such as `curl` keeps working.

REST and live event streams share one bearer token. `HARNESS__AUTH__TOKEN` (`harness.auth.token`, empty by default) guards every REST request and `/events/stream` plus everything under `/sse` (stream matching is canonicalized — case-insensitive, trailing slashes normalized). When a token is configured, every request on those surfaces must carry `Authorization: Bearer <token>` (constant-time comparison; `401` otherwise). With no token configured, REST and streams are trusted only on a loopback bind: a non-loopback bind fails closed — boot logs a warning and every REST request and stream is rejected with `401` until `HARNESS__AUTH__TOKEN` is set. The `/host` surface keeps its own host auth (below), and CORS preflight `OPTIONS` requests pass through. On an authenticated event stream, `sessionId` is required (`400` without it): the unfiltered merged stream is only available on a loopback bind without a token. Binding to `0.0.0.0` remains an explicit opt-in and still requires network isolation; REST is no longer unauthenticated once a token is configured.

An account is optional: while none exists every route, stream and upgrade answers as before. `PUT /auth/account` creates the account once (loopback on a loopback bind without `HARNESS__AUTH__TOKEN`, or the configured bearer token) and sets the session cookie `harness_session_<cookieKey>` (`Path=/; HttpOnly; SameSite=Strict; Max-Age=<seconds>`, `Secure` over HTTPS, renewed at most once in 24 h). `POST /auth/login` signs in with `{ username, password }`, `POST /auth/logout` ends that session and closes its streams and sockets within 2 s, `POST /auth/account/password` changes the password with the current one and ends every other session, and `GET /auth/session` answers `{ admitted, account, session, token, limited, username? }` (`token` says whether the server has a token configured; its value is never sent; `limited` says whether the caller is an admitted remote device with limited access). Once an account exists every guarded route, stream and `/updates` WebSocket needs a valid session cookie or the bearer token (a session needs no `sessionId` query on streams); a corrupt account record answers `503` instead of opening the door. On the page, `/login` draws the password form and, only when `GET /auth/session` answers `token: true`, a "Sign in with a token" button that opens the token modal; a typed token is checked with `GET /auth/session` before it is stored, and a wrong token is told in the modal without being kept. With no account, the screen shows `harness account set` instead of the password form; an admitted caller opening `/login` directly is sent on to the requested address, never shown the login screen. Settings > General has an Account block: with no account it creates one (user name, password and confirmation); with an account it shows the user name, changes the password (current, new and confirmation) and offers Sign out; a mismatch or an out-of-bounds value marks its field and sends nothing; a limited device is told the account is managed on the computer. The field "Stay signed in (days)" (`GeneralSettings.sessionDays`, default empty = installation default, 0 = no limit, 1..3650) is saved with the general settings and survives a restart; a shorter value applies to open sessions on their next check and prunes older ones. The first-run onboarding ends with the account step: with no account it creates one and leaves the browser signed in with no login screen (all fields empty creates nothing), an existing account is told so and creates nothing, and Finish or Skip on that last step opens the new workspace (Home when the workspace step was skipped); Skip on a middle step shows the next page without running its check. A sign-in guard covers every route but `/login`: `GET /auth/session` is asked once (at most 5 s); `admitted: false` goes to `/login?returnTo=<the requested path>`, `503` goes to `/login?reason=unreadable`, and no answer or a network error lets the page continue without treating it as refused. A `401` asks again (an admitted page stays for PIN/approval refusals). Signing out calls `POST /auth/logout`, deletes a saved bearer token and reloads `/login`; the menu footer's Log out button appears only with a session or a saved token. A signed-in session is a human approval credential when `HARNESS__AUTH__TOKEN` is set or when neither `HARNESS__APPROVAL__TOKEN` nor `HARNESS__HOST__DESKTOP_SECRET` is set, and asks the confirmation PIN where `auth-token` does. From a command line, `node bin/harness.cjs account set --username <name> [--data-dir <folder>]` creates the account or replaces its password (typed twice on a terminal or read from standard input; never an argument; it does not rename an existing account), and a running server applies it within a second without a restart. In the desktop package the same command is `node server/account.mjs [--username <name>]`, writing to the app data folder (`<XDG_DATA_HOME or ~/.local/share>/decaf-harness/db`).

Human approval mutations are human-only even on loopback. The approval broker (`POST /approvals/:id`), creator `approve`/`apply`/`rollback` (`POST /creator/requests/:id/approve|apply|rollback`), and approval-kind terminal interactions (`POST /terminal/interactions/:id/answer` and `/cancel`) require `x-harness-approval-token` or `Authorization: Bearer` matching `HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`, or `HARNESS__HOST__TOKEN`, a `x-harness-desktop-secret` matching `HARNESS__HOST__DESKTOP_SECRET` or `HARNESS__HOST__DESKTOP__SECRET`, or a short-lived single-use nonce minted by authenticated `POST /approvals/session` and sent as `x-harness-approval-token` (or `Authorization: Bearer`). The recorded actor and credential source are server-derived (`HARNESS__APPROVAL__ACTOR`, default `human`, or the nonce principal), never a body-supplied `actor`; an approval answer is sanitized to `{ approved: boolean }`. Missing, invalid, expired, or reused credentials return `401` and leave the approval pending; loopback alone is not authentication, so an unconfigured loopback server fails closed `401`. Approval-kind terminal cancellation follows the same rule; question-kind terminal answer/cancel remains unauthenticated. Read-only `GET /approvals`, `GET /approvals/:id`, `GET /terminal/interactions`, and read-only creator/status routes stay usable on loopback.

Plugin controllers and runtime `ctx.registerRoute` descriptors are mounted before the Nest router. The harness reserves `/host`, `/sse`, and `/events`: a plugin cannot register an exact reserved root, and a plugin route mounted under a reserved prefix is authenticated by the plugin middleware itself because the REST guard exempts `/host` and the stream guard owns `/sse`/`/events`. Plugin routes accept a bearer `HARNESS__AUTH__TOKEN` or the host token (`HARNESS__HOST__TOKEN`, which falls back to `HARNESS__AUTH__TOKEN`); on a reserved path the desktop session secret is also accepted through the `x-harness-desktop-secret` header (configured with `HARNESS__HOST__DESKTOP_SECRET` or `HARNESS__HOST__DESKTOP__SECRET`). When no token is configured and the server is bound to loopback, non-reserved plugin routes are open, but a reserved path requires the desktop secret as soon as one is configured; a non-loopback bind without a token rejects every plugin route with `401`. A browser CORS preflight (`OPTIONS` with no registered route) passes through, while an explicit plugin `options` route authenticates like any other method. Disabling a plugin makes its runtime route and gated controller answer `404` on the next request, without a restart; the controller gate matches request paths case-insensitively (Nest/Express routing is case-insensitive), so a mixed-case prefix cannot leak a disabled plugin's routes.

Host surface credentials (resolved by `src/backend/server/host/config.ts`):

| Variable | Purpose |
|:--|:--|
| `HARNESS__HOST__MODE` | `web` (default) or `desktop` host shell. |
| `HARNESS__HOST__TOKEN` | Host-surface bearer token; falls back to `HARNESS__AUTH__TOKEN`. Also accepted on plugin routes. |
| `HARNESS__HOST__DESKTOP_SECRET` / `HARNESS__HOST__DESKTOP__SECRET` | Desktop session secret accepted via `x-harness-desktop-secret`; only honored on the reserved `/host` prefix. |
| `HARNESS__HOST__STATIC_ROOT`, `HARNESS__HOST__STATIC_INDEX` | Static asset root and index for the host shell. |

The end-to-end turn flow:

```mermaid
sequenceDiagram
    autonumber
    participant UI as Chat UI<br/>(for-angular)
    participant TR as AgentChatTransport<br/>(client)
    participant SV as Harness server<br/>(for-nest)
    participant AG as AgentLoopService
    participant LL as LLM provider<br/>(registered | mock)
    participant TL as ToolRegistry<br/>(guard pipeline)
    participant SL as SessionEvent log

    UI->>+TR: send(message)
    TR->>+SV: GET /sessions/:id/history?after=... (the log the page has)
    TR->>+SV: POST /sessions/:id/messages
    SV-->>-TR: message enqueued
    SV->>+AG: run turn (serialized per session)
    AG->>+SL: append user + agent events
    SL-->>-AG: appended
    AG->>+LL: stream(request)
    LL-->>-AG: text / tool-call deltas
    opt tool call
        AG->>+TL: execute(call)
        TL->>TL: guard decision (auto | ask | never)
        TL-->>-AG: ToolResult
        AG->>+LL: continue turn with tool result
        LL-->>-AG: next deltas
    end
    AG->>+SL: append turn events
    SL-->>-AG: appended
    AG-->>-SV: turn complete
    SV-->>TR: updates of the Session item (durable events and llm/stream pieces)
    SV-->>-TR: turn/end folds to the terminal envelope
    TR-->>-UI: AI-SDK-compatible envelopes
```

## Projects

A project groups folders (workspaces), conversations, board tasks, keys, integrations, a monthly
budget and defaults under one owner (`@decaf-ts/harness-projects`, on by default; route `/projects`).

- **Folders.** `workspaceId` is the main folder and `workspaceIds` the others. A folder belongs to
  one project: `POST /projects/:id/workspaces` refuses a folder of another project with `409`
  naming it unless `move` is given, and `DELETE /projects/:id/workspaces/:workspaceId` takes it
  out (the next folder becomes the main one). A conversation's calls are stored with the project
  of their folder (`ProjectService.projectOf`).
- **Default project.** Every server start ensures one project with id `default`, named `Default`
  with no folder and key `DEFAULT` (or `DEFAULT-2`... when `DEFAULT` is taken). It is an ordinary
  project (rename, folders, pause, archive); a renamed or archived Default is kept across starts,
  and folders with no project stay without one.
- **Pause, archive and restore.** `POST /projects/:id/{pause,resume,archive,restore}` run through
  `ProjectActionsService`. A paused or archived project starts nothing (`ProjectService.stopped`
  is asked before a turn, a task, an agentic run or a workflow starts); a message in one of its
  conversations is refused with `409`. Pause with `stop: true` moves its running tasks back to `todo`
  and stops running conversations and workflows started by hand; resume starts the tasks the pause
  stopped. Every change is kept in `harness_changes` (`GET /changes?subject=project|budget`).
- **Numbers.** `GET /projects/overview` answers the month totals and one line per project (folders,
  open/running/blocked/waiting tasks, agents, last run, spend by currency, budget, health and its
  reasons); `GET /projects/tasks?view=&projectId=&page=&limit=` pages all tasks; and
  `GET /projects/:id/overview` answers one project with its folders, last tasks and conversations
  and integrations. The page adds nothing up in the browser.
- **Settings of a project.** Name, key, description, branch, billing code, folders, the defaults of
  its new conversations (`defaults: { provider, model, approvalMode }`), its keys, integrations
  and budget live at `/projects/:projectId?view=settings`; the defaults apply only to a conversation
  that has no message yet.
- **Page.** `/projects` draws the sidebar (search, Pinned, All, optional Archived, Views), the four
  month tiles, cards, the activity table (period and agent filter), the inspector and the New
  project window; `/projects?view=tasks|attention` lists tasks of all projects; one project lives
  at `/projects/:projectId` (`view=overview|tasks|settings`).
- **Many at once and export.** On `/projects`, "Select" turns every card into a checkbox; the chosen
  cards (only those the search still shows) can be paused (with or without stopping what runs),
  resumed or archived in one action from the actions menu. The program repeats the single-project
  routes one after the other, keeps each failure as `<name> (<reason>)` in one alert and leaves the
  rest done; a resume that needs the PIN or credential asks once. "Export" downloads
  `harness-projects-<YYYY-MM>.csv` for the projects the search shows: columns `name`, `key`,
  `billingCode`, `state`, `folders`, `openTasks`, `running`, `blocked`, `spend`, `currency`,
  `priceUnknown`, `budget`, one line per currency, `0` and an empty currency with no spend, and a
  cell a spreadsheet would run as a formula is prefixed with an apostrophe.
- **Not there:** people as members with roles, deleting a project for good (archive hides it and
  keeps everything), and a theme for each project.

## Running the client

The client (`src/frontend`, UI libraries in `src/ui`) talks to the harness server over REST and the updates entry (SSE or WebSocket); a conversation is followed through the `Session` item, reading `GET /sessions/:id/history?after=<last seq>` on each change and folding each durable event once and each text piece once. Its API base URL is resolved by `resolveHarnessApiBase`: the `globalThis.HARNESS_API_BASE_URL` global wins, then the generated frontend environment (`Environment.api`, written by `bin/patch-env.mjs` from the selected `.env.*` file), then the loopback default `http://127.0.0.1:3080`; when both the page and the API are loopback, the API uses the page's loopback name (`localhost` or `127.0.0.1`). `bin/patch-env.mjs` always writes `apiToken: ''` (whatever `HARNESS_API_TOKEN` or `HARNESS__AUTH__TOKEN` holds) and the versioned `environment.ts` keeps it empty; sign in through `/login` or set `globalThis.HARNESS_API_TOKEN` (or the `harness.api-token` local storage value) yourself. `harnessApiBaseInterceptor` attaches `Authorization: Bearer` to requests targeting the harness base, and SSE requests always pass the session's `sessionId`. Cookie credentials are carried in one place: `withCredentials` in that interceptor for another origin, a `fetch` wrapper installed in `main.ts` only when the API origin differs from the page origin, and the browser's session cookie `harness_session_<cookieKey>`.

Development (Angular dev server on `http://127.0.0.1:4210`, talking to the server's CORS-enabled API):

```bash
# both processes (server + Angular dev server)
npm run start
```

`npm run start` first runs `npm run check:deps`, the dependency-layout gate: it
fails when a `@decaf-ts` library the server loads has more than one physical
copy in `node_modules` (a duplicate surfaces at boot as "Library already
@decaf-ts/<name> registered with version ..."). Because this repository is an
npm workspace checkout, npm links the `@decaf-ts/harness-*` workspace packages
into `node_modules`; start mode allows exactly those links (only when they
resolve inside a declared workspace) and ignores nested copies inside the
dev-only `@decaf-ts/cli`, which the server never imports. It still fails on any
other symlink and on any duplicate runtime copy. `npm run check:deps:strict` is
the published-install variant: no workspace links, exactly one physical copy
each — run it against a tarball/consumer install, not this working tree.
`npm run start` also sets the dev CORS allowlist to
`http://127.0.0.1:4210,http://localhost:4210`; override
`HARNESS__CORS__ORIGINS` to change it.

`npm run start:creator` is the same two-process boot with `@decaf-ts/harness-creator`
allowlisted and the gated decaf-ts skill subset unlocked from the git-ignored
`.with-ai` key: API on `http://127.0.0.1:3080`, UI on
`http://127.0.0.1:4210` (the creator console is mounted over REST at `/creator/*`; the merged client shell does not yet route a `/creator` page).
`GET /creator/status` reports `unlocked: true` with 118 decrypted skills; with no
`.with-ai` file the plugin still boots with its five first-party skills and the decaf subset
locked. Both scripts assume the library (`npm run build`) and the creator package
(`npm --prefix plugins/creator run build`) are already built.

To run the processes separately:

```bash
# terminal 1 — harness server
HARNESS__CORS__ORIGINS=http://127.0.0.1:4210 node bin/harness.cjs web

# terminal 2 — client dev server
cd src/frontend
npx ng serve
```

Production bundle: `cd src/frontend && npx ng build` produces the static app in `dist/client2`; serve it with any static file server pointed at the same harness API.

`workdocs/comparison/compare.mjs` is a self-contained reference wiring (internal tooling, not published): it boots the built server with the mock provider, serves the built client, drives one real turn through the SSE transport, and captures light/dark UI evidence. Ports are controlled with `HARNESS_SERVER_PORT` (default `3080`) and `HARNESS_COMPARE_PORT` (default `4210`).

### Client routes and the workspace flow

The merged client shell (`src/frontend`) exposes six route patterns in
`AppRoutes.ts`: `/` redirects to `/login`; `/login` renders the login screen (`src/frontend/src/app/pages/login`)
with the core plugin's sign-in forms; `/home` lists workspaces (`HomePage` → `@decaf-ts/harness-workspaces/ui` workspaces list);
`/workspace` (also `/workspace/:workspaceId`) is the main product surface (`WorkspacePage` composed through
`@uislot` into topbar, sidebar, chat, and tabbed right panel); `/settings` and
`/settings/:plugin` render `SettingsPage` over the `PLUGIN_SETTINGS`
registry; `/usage` renders `UsagePage` while the usage plugin is on. The old first-open wizard (`FirstProviderPage`), `/chat`, `/plugins`,
`/projects`, `/workspaces`, and plugin deep-link pages are not mounted in this
merged shell; the REST APIs and plugin backends behind them remain. Every route
but `/login` carries `signInGuard`; a person signs in on `/login` with user name
and password (or, when the server has a token, the token modal), is returned to
the asked address (`returnTo`), and signs out from the menu footer.

- **Workspace page.** The topbar carries the session tabs and new-session
  action; the sidebar lists sessions; the chat area projects
  `AgentChatService` through the chat plugin and hosts the model and approval
  selectors in the composer, plus the `@` workspace file picker backed by the
  Files plugin index; the right panel is the tabbed host of the side panel plugin, fed by
  `rightPanelEntries()`; the Workspaces plugin registers the page the panel follows, and the
  browser panel registers on import. Page state is shared through `WorkspacePageService`, and the
  composer sends drafts/stop through it into the `/agent` + SSE flow below.
- **Conversation row menu.** The three-dot menu of a conversation row is the shared
  `ngx-decaf-harness-menu`; its rows are Open in (New window and the installed
  applications of the open-in-app plugin), Pin/Unpin, Mark as unread/read,
  Rename, Fork, Export, Archive/Unarchive and, while Workspace settings > General
  > Workspace > “Delete conversations for good” is on, Delete after a separator
  in the danger colour. An archived row has Rename, Export, Unarchive and Delete.
  Every row carries its key (O, N, P, U, R, F, E, A, D) shown at the end of the
  row and run by pressing that letter with no Ctrl, Alt or Meta at the level of
  the focus; a searchable menu keeps the letter for its field. Rename opens a
  small question with the present title selected (Enter saves, Escape leaves);
  Fork opens the new conversation; Export saves the session archive as `/export`
  does; Delete asks first, names the conversation, says it cannot be undone,
  that its files, attachments and unsent text go with it and what stops (the
  archive lines), keeps Cancel first and, when work still runs, shows what runs,
  moves the focus to Cancel and takes a new press to stop and delete (the second
  click of a double click never counts). One focus helper gives the focus back
  after a row moves or leaves, only when it was lost (`body` or a removed
  element), never out of an open window or a field. An unread conversation shows
  a dot in place of the state while idle and its title in weight; opening it
  marks it as read. Pins and unread marks come from `GET /workspaces/baseline`
  and update every page through the `session-marks` notice; a conversation that
  is gone goes through one path (`forgetDeletedSession`: the notice, the list's
  delete answer and a `404` of the open conversation when the connection comes
  back), only when the server had already had it, so an unsent new conversation
  keeps its draft, queue, tab and attachments; a `session-title` notice updates
  the list and the open tab at once.
- **Providers (API).** Configure providers through `POST /providers` /
  `PUT /providers/:id` (and `PUT /providers/default`). A raw `apiKey` is
  accepted once, encrypted server-side through the secret store, and never
  returned: responses and `GET /providers` expose `credentialRef` and
  `hasCredential`. `GET /providers/default` resolves the persisted default
  (falling back to the first enabled custom provider) and sessions carry the
  chosen `provider`/`model`.
- **Projects and workspaces (API).** `POST /projects` captures name, key,
  description, default branch, and visibility (`private`, `team`, `public`).
  `POST /workspaces` captures an absolute folder path (typed or chosen through
  `GET /workspaces/picker/list` / `POST /workspaces/picker/create`), an optional
  title, and an optional project (`PUT /projects/:projectId/workspaces`). Both
  workspace creation and the picker resolve the path with `realpath` and
  enforce the allowed/forbidden-root policy from `HARNESS__WORKSPACES__ROOTS`:
  `GET /workspaces/picker/list` without `path` starts at the first allowed root,
  protected system/secret locations answer `403 WORKSPACE_FORBIDDEN_ROOT`, and
  paths outside every allowed root or symlinks pointing outside them answer
  `403 WORKSPACE_PATH_NOT_ALLOWED`; `POST /workspaces/picker/create` applies the
  same checks before creating the directory.
- **Explorer and previews (API).** Raster images (`png`, `jpg`, `jpeg`, `gif`,
  `webp`, `bmp`, `ico`, `avif`, case-insensitive) load through
  `GET /workspaces/:workspaceId/files/raw`. The raw endpoint serves only those
  formats, rejects SVG and every other type with `415`, reads bytes through a
  handle-based bounded read (`HARNESS__TOOLS__FS__MAX_READ_BYTES`; `413` above
  the limit), and returns `Content-Type`, `Content-Length`,
  `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src
  'none'; sandbox`, `Cache-Control: no-store`, and a sanitized inline
  `Content-Disposition`. SVG is classified as code/text. Markdown rendering in
  the UI uses a safe subset (never raw HTML) allowing only `http(s)://…`,
  `mailto:`, `#fragment`, root-relative `/…`, and `./…`/`../…` links;
  protocol-relative, backslash, bare-relative, and other schemes stay plain
  text.
- **Session context (API).** `POST /sessions/:id/context` sets the session's
  `projectId` or `workspaceId` (clearing the other); switching or clearing a
  workspace detaches the previous attachment (`DELETE
  /workspaces/:workspaceId/sessions/:sessionId` after the durable context
  write).
- **`@` file references.** Typing `@` in the composer opens the workspace file
  picker and inserts plain-text `@relative` references into the draft. Both
  `GET /files/search?sessionId=` and the `agent/request` mention rewrite resolve
  the root from the session's `workspaceId` through
  `WorkspaceRegistry.requireRoot()`; `HARNESS__TOOLS__WORKSPACE_ROOT` is used
  only when the session is unscoped or no session is supplied. A session whose
  workspace is unknown, deleted from disk, or symlink-swapped outside the
  allowed roots fails closed (`404`/`403`) instead of falling back. Mention
  resolution realpaths both root and target and rejects absolute tokens, `..`
  traversal, and symlink escapes, leaving the token as plain prose. The agent's
  built-in tools — `fs`, `glob`, `grep`, `shell`, `str_replace`, `apply_patch`,
  persistent `bash_persistent`, `pty`, and `job_create` — receive and enforce
  the same session workspace root (with a per-session working directory under
  `<root>/.harness/sessions/`); a session whose binding cannot be resolved
  fails closed before any tool runs, and persistent bash restarts when the
  bound workspace changes. Resolved `@` tokens become existence-only
  `<workspace-reference path="…" kind="file|directory" />` markers; file bytes
  are never inlined by the mention rewrite.

### Terminal surfaces

The terminal plugin exposes pending `TerminalInteraction` rows (model questions
raised by `ask_user_question` and tool approvals raised by the guard's `ask`
mode) over `GET /terminal/interactions` and the `session/event` stream (frames
whose `type` starts with `terminal/`), and lets an operator answer or cancel
them through `POST /terminal/interactions/:id/{answer,cancel}`. The pre-merge
client's `/terminal` page is not mounted in the merged `AppRoutes`; drive the
REST routes directly or from the chat composer, and use the
`@decaf-ts/for-angular/terminal` secondary entry when building a dedicated
terminal screen.

Demo flow with the offline mock provider (no network, no LLM key):

1. Build the plugin and boot the server with it allowlisted:

   ```bash
   npm run build:plugins
   PLUGINS__ENABLED__0=@decaf-ts/harness-terminal \
   HARNESS__LLM__PROVIDER=mock \
   HARNESS__GUARD=ask \
   node bin/harness.cjs web
   ```

2. Serve the client (`npm run start` or `ng serve` from `src/frontend`).
3. Create a session and send a prompt that makes the model ask a question or
   call an approval-requiring tool; the turn blocks while the pending
   interaction waits, and `GET /terminal/interactions` (or the approved
   terminal UI) shows it.
4. Answer or cancel it (`POST /terminal/interactions/:id/answer` or `/cancel`)
   — the turn resumes with the decision. `HARNESS__GUARD=never` denies approvals
   without prompting; `auto` approves them silently and only questions still
   surface.

## Tools and guard mode

The `base` bundle registers the built-in tools — `fs`, `shell`, `todo`, `web-fetch`, and `skill` — confined to the configured workspace root or, when the session carries a `workspaceId`, to that session's registered workspace root resolved through `WorkspaceRegistry.requireRoot()`. All workspace-affecting tools (`fs`, `glob`, `grep`, `shell`, `str_replace`, `apply_patch`, `bash_persistent`, `pty`, `job_create`) receive the resolved session root; a session whose workspace binding is unknown, deleted, or symlink-swapped outside the allowed roots fails closed before any tool executes. Shell command allowlisting and byte/timeout limits come from the `harness.tools` environment group. Tool execution runs through a guarded pipeline that emits `tools/pre-execute` and `tools/post-execute` events; tool calls run one at a time, except consecutive calls of a tool that declares `runsAlongside` (`subagent_spawn`), which run together up to a small limit.

Only tools that declare `requiresApproval` consult the guard mode:

| Mode | Behaviour |
|:--|:--|
| `auto` | Approval-requiring tools execute without prompting |
| `ask` (default) | Each guarded call requires an approval decision; with no approval handler configured the call is denied (`APPROVAL_UNAVAILABLE`) |
| `never` | Guarded calls are always denied (`APPROVAL_REJECTED`) |

The effective guard mode and configured workspace root are injected into the system prompt as the `harness:guard` and `harness:workspace` sections, so the model is always told the active policy; session-bound tool calls resolve and enforce the session's workspace root at execution time (see [First-open flow](#first-open-flow-provider-project-workspace-and--references)).

### Agents that talk

Each agent has one main conversation for each workspace, in the section "Agents" of the side menu: Talk to an agent opens it (`POST /agent-conversations`), it survives archive (brought back), is replaced after deletion, follows the published agent (else the draft) at each message of the person and keeps its approval mode. A row shows the state: working, waiting, resting or paused (`GET /agent-conversations`, update item `AgentConversations`).

A person pauses an agent from its head (`POST /agents/:id/pause`, optional reason; `POST /agents/:id/resume`): it keeps why and since when, holds every start of the program (a ready task waits as `paused`, a review, wake or call waits, a goal, schedule or webhook message stays without a model, Start or a workflow answers `409`), the present turn ends and the person is still answered; resume starts each waiting thing once.

The chain limits (Settings > Agents > Limits: `chainDepth`, `chainRequests`, `chainTurns`, `chainTotal`, `chainFailures`) count from stored rows by `task/chain.ts` and refuse the next talk, code ask or plan with the literal text; a message of the person or a schedule begins a new chain, and a goal round waits while an agent it asked can still work.

An agent asks another with the tool `task_talk`, from its main conversation, from the conversation of a lead, from a task of a team or from another talk. The tool takes `agent` (a call name of the agents it may ask), `message` (1 to 20,000 characters) and the optional `mode`: `talk` (default) lets the other agent work with its own tools and answer; `consult` sets `answerOnly` and only answers. The answer is `{ asked, taskId, note }`; the same request twice returns the same row with the note that it was already asked.

The setting "Who an agent may talk to" (`talk` in `PUT /agents/settings`) decides the agents offered: `under` (default) the agents strictly under it in its teams, `team` every member of its team, `any` every other agent of the library. A task question with `any` behaves as `team`. The agent itself and the agents waiting for its answer, at any distance up the chain of requesters, are never included. In a main conversation and in a lead's conversation, `@agent:<call name>` in the last message of the person adds that agent and marks the message.

The tool schema lists the reachable agents as an enum and in its description (`Agents you may ask: ...`). A refusal is an error result and stores nothing. A main conversation and a talk also receive `task_list`, `task_read` and `task_cancel`, which answer only the tasks the conversation asked for and those below them; an `answerOnly` talk receives none of them. The asker is woken once when everyone it asked has answered, and the answer is read in that wake turn. A team deleted while a talk works does not stop the answer.
- An agent allowed to ask for code receives `task_code` (`title`, `description`, optional `acceptance` and `agent`; without `agent` it does it itself in that folder): it opens a card of Teams with a folder, checks, a review and an approval, and answers `{ asked, agent, taskId, note }`.
- The switch "May ask for code" (`askCode` in Settings > Agents and `PATCH /agents/:id`) is stored, published and restored with the agent; absent, it is on for an agent that leads others in a team and off otherwise. A refused ask is `409` "You may not ask for code. Tell who asked you what has to change."; `task_plan` with a `code` item is refused as "You may not ask for code: the person turned it off for this agent.".
- A talk that asked for code rests `in_progress` until the card ends and is woken once with the card line (`DONE`, `CANCELLED`, `BLOCKED - …`, `QUESTION - …` or `FAILED - …`); a card from a main conversation wakes it with `source: { kind: "consult", taskId }`. A Stop of the person quiets the open cards of that conversation until the person writes again, and a deleted or archived asker is told nothing.

#### Rooms

A room is a conversation of the person with several agents, in the section "Agents" of the side menu. Open it from the talk button of the section (`New room` is the first row of its menu); it opens with nobody in it and the composer says `Name an agent with @ to bring it into the room.`.

- The `...` menu of a room lists `Agents in the room` (each agent with an action that takes it out) and `Who answers when nobody is named` (one checked agent, the lead, else the first). With no agent both rows are disabled; an agent deleted from the library is shown as `Agent deleted` and can still be taken out.
- The composer of a room has no model selector; its approval selector is the ceiling of every agent. Name one or more agents with `@` in a message; with none named, the lead (else the first agent) answers. Answers of an agent show its name and hour over the message, with `Open the conversation` when the agent worked in a task; a plain conversation keeps no name over its answers.
- A message refused by a room (`400` empty room, `403` a limited device named an agent that is not in the room, `404` missing agent, `409` paused agent) returns to the composer with the server reason on the error line of the chat.
- `POST /rooms` and `PATCH /rooms/:id` are refused with `403` to a limited remote device. A room with nobody answers nobody, never a model.

## Skills

Skills are Markdown instruction files the agent can consult mid-turn. A skill is a directory with a `SKILL.md` whose optional frontmatter carries `name` and `description`; the first body paragraph backs the description when frontmatter is missing. Names must be kebab-case.

- **Layers and precedence.** The catalog merges three layers — `project` (rank 100), `custom` (200), and `user` (300); the highest-rank definition of a name wins. The filesystem provider ships roots for `project` (`<workspaceRoot>/.harness/skills`) and `user` (`~/.decaf-harness/skills`); custom layers come from additional providers.
- **Creator skills are plugins, not core data.** The harness core bundles no creator skills and has no `@decaf-ts/with-ai` edge. Enable `@decaf-ts/harness-creator` for the five first-party creator skills and theme (rank 50) and, when unlocked, the gated decaf-ts reference subset (rank 60). When creator is absent the catalog simply has no creator entries and boot still succeeds; when the decaf subset is absent or locked it falls back to the five first-party skills with one informational line.
- **Slash commands and skills.** Typing `/` at the start of the composer draft (or pressing the composer's `+` button) opens the command menu: `Add` (File, Goal, Plan, Feedback), `Commands` (Compact, Permission, Model, Export), plugin commands sorted by name and a `Skills` section with the user-invocable skills sorted by name. Each row shows a glyph, localized title, description and its `/name` alias when the title differs; typing filters by fuzzy subsequence. Choosing a command runs it through the command plane and lands a command row in the conversation (File opens the attachment picker, Model and Permission a popup select, Goal claims the draft, a bare Feedback opens the dialog). Choosing a skill or sending a `/skill-name …` line sends a plain chat message, and the server injects that skill's `<skill_content>` when it is user-invocable, not excluded and not shadowed by a host command; a skill with `disable-model-invocation: true` is marked `[user only]` in the menu, and a host command always wins over a skill of the same name.
- **The `skill` tool.** The agent's built-in `skill` tool lists the catalog (rendered as an `<available_skills>` block) or loads one skill's full instructions; the prompt is assembled with tool schemas, so the model can discover skills on its own.
- **Live updates.** The filesystem provider watches its roots and invalidates the catalog on change; a root that does not exist yet is covered by a watcher on its nearest existing ancestor and promoted once the root appears. Writes the agent makes through its own `fs_write`/`fs_edit` tools also invalidate the catalog (first-time `SKILL.md` creation needs no restart), and every active conversation receives a durable `skills/catalog-update` system-reminder message carrying the complete replacement catalog whenever the catalog digest changes mid-session. The catalog is mirrored into the `harness_skills` read model served by `GET /skills`.

### Skill self-update

Skills update themselves at runtime through the skills API — no server restart needed:

```bash
# write (or overwrite) a project-layer skill
curl -X POST http://127.0.0.1:3080/skills/release-checklist \
  -H "Content-Type: application/json" \
  -d '{"layer": "project", "content": "---\nname: release-checklist\ndescription: Steps to cut a release\n---\n\n1. ...\n"}'

# read it back (and load its instructions)
curl -X POST http://127.0.0.1:3080/skills/release-checklist
```

`POST /skills/:name` with a `content` string writes `<layer-root>/<name>/SKILL.md` through the provider that owns that layer and refreshes the catalog; without `content` it loads and returns the skill. Valid layers are `project` (default), `custom`, and `user`. The agent can do the same itself by emitting a skill save through the API surface, which is how the harness "self-updates" its own skill library during operation. The agent can equally author a skill with its own `fs_write`/`fs_edit` tools — the tool pipeline feeds those mutations back into the catalog, and active sessions are republished with the new catalog.

## Plugins

For the internal mechanism (loader, contribution registry, catalog, slots,
cross-plugin composition, trust model) see
[`workdocs/architecture.md`](./architecture.md); for the full developer
API and examples see
[`workdocs/plugin-development.md`](./plugin-development.md).

**Authoring SDK and scaffolder.** The generic plugin SDK now lives in
`@decaf-ts/integrations/plugins/sdk`; `@decaf-ts/harness-plugin-sdk@0.3.0` is a
thin harness adapter that re-exports it and adds the harness `BundleContext`
test mock, endpoint-shaped catalog re-exports, harness assertions, shared
secret-redaction helpers (`redactSecrets`, `redactDeep`, `secretReferences`,
`scanSecretKinds`, `collectSecretEnvironmentValues`, `REDACTED`), and the
canonical `./skills` `BundledSkillProvider` (moved out of
`@decaf-ts/integrations` in `1.1.0`). Scaffold a package with the CLI from
`@decaf-ts/integrations/plugins/cli`:

```bash
npx decaf-plugin my-plugin --description "My harness plugin"
npx decaf-plugin @decaf-ts/notes --id notes --offline
```

The CLI ships as the `create-decaf-plugin`/`decaf-plugin` bins. Its default
template source is `github:decaf-ts/decaf-plugin-templates#v2.0.0` at path
`plugin/v2`; `--template-source`, `--template-path`, and `--template-ref`
override the repo/path/ref, `--offline` forces the cache or embedded fallback,
and the embedded template under `integrations/templates/plugin/v2` is always
available. The dedicated template repository is an open release item (see
`workdocs/release-order.md` §9).

Each template ships a `template.json` manifest and a SHA-256 tree digest in
`integrity.json`; the resolved ref and digest are recorded in the generated
`.decaf-scaffold.json`. The pinned/default ref and the embedded tree are
verified against that manifest with a hard error on mismatch. Any other
`--template-ref` is outside the manifest and is refused unless you supply its
expected digest with `--template-integrity <sha256>` (or `templateIntegrity`).
Remote downloads are capped at 64 MiB and decompression at 256 MiB by default;
callers can override both through the API's
`maxDownloadBytes`/`maxUncompressedBytes`. Fetched trees cache under
`~/.cache/decaf/plugin-templates/<owner>/<repo>/<ref>` (`--cache-dir` or
`DECAF_PLUGIN_TEMPLATE_CACHE` moves the root), so `--offline` works without the
network. Template rendering is confined to the resolved template root: absolute
paths, `..` traversal, and symlinks that escape the root are rejected, so a
template cannot read or write outside its tree.

**Theming is data + CSS.** A theme is a `ThemeContribution`
(`{ kind: "theme", id, name, stylesheets }`) plus a stylesheet — no theme model
class or wrapper is needed. The server publishes registered themes in the
contribution catalog (`GET /plugins/ui-contributions`) and serves each
referenced stylesheet through `GET /plugins/:id/theme/:file` (resolved inside
the plugin's `theme/` directory with a realpath containment check). The
pre-merge client theme pipeline — `ThemeService`, `PluginAssetResolver` /
`theme-token-policy.ts` (`validateThemeCss`, host-token allowlist,
`html[data-harness-plugin-theme]` activation), and cross-origin stylesheet
fetch/validation — is **not ported** into the merged `src/frontend` shell: the
merged client uses `src/frontend/src/app/app.theme.ts` plus per-component
Tailwind class maps over Tailwind 4 tokens (dark mode via `.dcf-palette-dark`),
and plugin theme stylesheets are not loaded by the client. The scaffold emits
`theme/<id>.css`. See
[`workdocs/plugin-development.md`](./plugin-development.md#theming-data--css)
and `PARITY.md` §4.3.

A harness plugin is an npm package whose `package.json` declares a `decaf.plugin` manifest:

```json
{
  "name": "my-harness-plugin",
  "version": "1.0.0",
  "type": "module",
  "decaf": {
    "plugin": {
      "apiVersion": 2,
      "id": "my-plugin",
      "capabilities": ["panels", "tools"],
      "entry": "./lib/esm/index.js"
    }
  }
}
```

The v2 manifest is the standard: `apiVersion: 2` with `id` and `entry`. `entry` is the scan target: the loader resolves it from the plugin directory and imports it through `ObjectLoader` (`@decaf-ts/integrations-loader`). The scan collects decorator contributions (`@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator` from `@decaf-ts/ui-decorators/plugin`, `@llmProvider` from `@decaf-ts/harness`), the plugin definitions, and any exported `{ name, register }` bundle objects (as a `bundles` array, a default export, or named exports). The collected metadata registers through the `ContributionRegistry` and is served at `GET /plugins/ui-contributions` with `plugin.catalog` SSE frames.

Manifest capabilities are validated against `PLUGIN_CAPABILITIES` (`panels`, `models`, `tools`, `services`, `controllers`, `events`, `skills`, `llm`, `generator`, `commands`; shorthand aliases normalize to these and unknown names are rejected). `dependsOn` is **enforced**: semver ranges are validated, activation follows deterministic topological order, missing dependencies leave the plugin `pending` (`missingDependencies`), cycles report the cycle path, and service `inject` is reactive. Compatibility is checked against `decaf.plugin.compatibility.harness` or `engines.harness` and `apiVersion` `1|2`; failures surface in `PluginStatus.compatibility`/`harnessVersion`. A manifest `config` object declares runtime configuration (bounded JSON) read as `ctx.config`, updated via `updateConfig` and broadcast through `onConfigChange`. The v1 `bundles` array stays supported as the imperative escape hatch: each listed path is imported directly and no decorator metadata is scanned. The loader (`PluginLoaderService`, on top of `integrations-loader`) discovers packages under `plugins.roots`/`plugins.sourceRoots` plus `process.cwd()/node_modules` and `~/.decaf-harness/plugins`, validates manifests before placement, and registers bundles **after** the built-in profile bundles. Load failures are wrapped in `PluginLoadError`. Set `PLUGINS__WATCH=true` to opt into debounced source hot reload (off by default; loader-internal paths ignored).

Activation is **allowlist-only** with disabled-wins precedence: the effective boot allowlist is `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`, excluding uninstalled names, folded before `activateAll()`. Boot activates a discovered plugin only when its package name is in that effective allowlist, or when an operator explicitly enables it at runtime through `POST /plugins/:id/enable` (or the patch overlay's `plugins.enable`). Install-time presence in the dependency tree is not consent, so a transitive dependency that declares a harness manifest is discovered but never auto-executed. Boot `plugins.disabled` is the immutable operator kill-switch and wins over every enable source, including the patch overlay and runtime enable; the patch overlay's `plugins.disable` is a persisted boot kill-switch folded into the loader's trust state before `activateAll()`, so those packages are never resolved, imported, or registered.

**Runtime HTTP routes and models.** Besides a Nest controller, a bundle can add a plain HTTP route with `ctx.registerRoute({ method, path, handler })`. The gateway (`src/backend/plugins/PluginHttpRegistry.ts`) mounts it before the framework router, so it can be added or removed while the server is running; a route whose owning plugin is disabled answers `404` on the next request. Plugin Nest controllers (`ctx.registerController`) and persisted models (`ctx.registerModel`) mount **live at any point in the plugin lifecycle** through the same gateway, including their generated for-nest REST routes on disable/enable/update (no `@routePrefix` needed). Plugin routes are intentionally not part of the static OpenAPI/Swagger document; enumerate them with `harness_inspect` (`provider: "routes"`) or `GET /plugins`. `/host`, `/sse`, and `/events` are reserved: an exact reserved root is rejected at registration, and a route under one of those prefixes is authenticated by the plugin middleware (see [Transport security](#transport-security)). See [`plugin-development.md`](./plugin-development.md#bundlecontext) for the descriptor shape.

### Trust model

Enabling a plugin grants it **full process-level trust**. A bundle's `register()` runs inside the harness process with the complete service graph, the process environment (including LLM credentials), the persistence root, and unrestricted network access. The sandbox boundary is the OS process, not `BundleContext`; `effect()` disposers provide containment for reversible registrations, not isolation from the rest of the process. Out-of-process sandboxing is not implemented, so only run plugins you trust as much as the harness itself. `GET /plugins` surfaces this posture as `trustModel: "process"` on every entry, and each activation or state change emits a structured audit log (`plugin`, `version`, `directory`, `bundles`).

Write endpoints (including the plugin toggles) require an allowlisted or same-origin `Origin` header and a JSON `Content-Type`; cross-origin simple form posts are rejected before routing. See [Transport security](#transport-security).

A bundle module exports one or more bundle objects (`{ name, register }`) — as a `bundles` array, a default export, or named exports:

```javascript
// my-harness-plugin/bundle.mjs
export const bundle = {
  name: "my-plugin",
  register(ctx) {
    // every registration must be reversible: push its disposer through effect()
    ctx.effect(
      ctx.prompts.section({
        name: "my-plugin:style",
        order: 100,
        text: "Answer with terse, executable steps.",
      })
    );
  },
};

export const bundles = [bundle];
```

`register` receives a `BundleContext` with:

- `effect(disposer, options?)` — collect a reversible effect; sync or async disposers unwound in reverse order under a per-disposer timeout, with optional `{ label, group }` diagnostics surfaced in `PluginStatus.effects`/`unwindErrors`;
- `registerModel(model)` — register a persisted model with the active adapter; generated REST routes mount **live** through the gateway and unmount on disable;
- `registerController(controller)` — mount a plugin Nest controller live through the gateway;
- `config` and `onConfigChange(listener)` — the validated runtime config and config-change notifications;
- `services` (`provide`/`resolve`/`require`/`replace`) and `inject` — service registration, reactive lookup, and reversible replacement of allowed core seams (`tools`, `prompts`, `llm`, `sessions`, `agents`); protected seams (`guard`, `approval`, `secrets`, `credentials`, `evaluator`, `loader`, `config`, `audit`, `policy`, `creator-policy`) are refused;
- optional `scope` — logical `ServiceScope` (`extend`, `isolate`), which is **not** OS isolation;
- the decaf services — `bus` (EventBus), `registry`, `sessions`, `tools`, `prompts`, `skills`, `agents`, `llm`, and `secrets` (the encrypted provider-credential store, `ProviderSecretStoreLike`, exposed when the manifest declares the `services` capability and used to store, rotate, test existence of, and delete provider API keys);
- optional server surfaces — `enableSse()` mounts the SSE bridge for plugins that stream live updates. Not for new code: what arrives by itself is a source of `harness-update-sources` (skill `harness-plugin`, `references/updates.md`).

Plugin event dispatch (`ctx.bus.dispatch`/`emit`/`observable`) is confined to the plugin's own `plugin:<id>/*` namespace and throws `PluginChannelError` otherwise; `register`/`on` may subscribe to any channel, subscriptions are disposed with the plugin, and `clear()` is not exposed.

Plugins are toggled live over REST (`POST /plugins/:id/enable`, `POST /plugins/:id/disable`) and configured at runtime via `POST /plugins/:id/config`; models, routes, tools, prompts, events, services, and UI contributions apply or unwind immediately.

### Plugin self-management tools

The base bundle registers two model-facing tools for the agent itself (and for operators driving the agent):

- **`harness_plugins`** — `list`, `enable`, `disable`, `install`, `remove`, `update`, and `update_config`, backed by `PluginLoaderService`. `list` is read-only and **not** approval-gated. `enable`/`disable`/`install`/`remove`/`update`/`update_config` are approval-gated via `requiresApprovalFor` because they cross the process trust boundary or change persisted config. `install` accepts an npm spec (`name`, `name@version`, scoped names) or an absolute/relative directory, validates the manifest/compatibility before placement, stages the package under the managed install root (`~/.decaf-harness/plugins`), and rolls back on failure; remote specs are fetched with `npm install`, trying the configured `plugins.registries` (`PLUGINS__REGISTRIES__0`, …) in order. **Installation never activates a plugin** — activation stays allowlist-gated and an explicit `enable` (tool or `POST /plugins/:id/enable`) is always required. `remove` refuses built-in packages; source plugins are logically uninstalled (`uninstalled` status) without deleting source files; managed copies are deleted. `update` is transactional (versioned module snapshot + full-graph reload + rollback on failure) and preserves the enable state. `update_config` validates/merges (or replaces with `merge: false`), persists, and notifies `onConfigChange`.
- **`harness_inspect`** — read-only runtime inspection with no mutation path and no approval requirement. Call it with no arguments for the redacted snapshot, or pass `provider` (`services|events|plugins|tools|skills|prompts|routes|config|api|all`) plus optional `id` and `detail` (`summary|full`) for a bounded query (config, route, effect, and plugin catalogs included; secret-shaped keys redacted).

There is deliberately **no upstream `plugin-market` registry discovery**: the optional `extensions.marketplace` plugin serves a curated, first-party catalog over `/marketplace/catalog` (see [the marketplace/inbox/audit plugins](#shipped-plugins-decaf-ts-harness-extensions-marketplace-decaf-ts-harness-inbox-and-decaf-ts-harness-audit)), and install still routes through the approval-gated `harness_plugins` tool rather than a browsing-and-install registry. Plugins always run in-process: the dynamic vm-based plugin runner stays dropped for security (D8), and logical scopes/sandbox limits are not OS isolation.

### Plugin configuration in the web UI

`/settings` and `/settings/:plugin` render `SettingsPage`, which binds the
settings menu (`SettingsMenuComponent`, published through `MenuService`) and a
main renderer (`MainComponent`) driven by the static `PLUGIN_SETTINGS` registry
(`src/frontend/src/app/pages/settings/plugin-settings.registry.ts`). Each entry
maps a plugin key (`browser`, `files`, `genui`, `memory`, `modlens`, `terminal`,
`workflow`) to a decorated settings model (for example the files plugin's
`FilesSettings` over `GET/PUT /files/settings` and the workflow plugin's
`WorkflowPreferences` over `GET/PUT /workflow/settings`), renders the model
through the shared decaf renderer, persists writes, and toggles the plugin's
`enabled` flag through the plugin enable/disable API. The models carry additive
`@uimodel`/`@uielement` decoration so the form is schema-projected from the same
classes the plugins persist. Enable/disable and config changes apply live
through `PluginHttpRegistry`.

The GitHub webhook settings have no section of their own: they are the
"GitHub webhooks" tab of **Settings > Git** (`/settings/webhooks` opens it).

### Extension surfaces and per-plugin detail

The plugin backends keep their extension surfaces: marketplace
(`GET /marketplace/catalog`), creator console (`/creator/requests…`),
inbox (`GET /inbox…`), audit (`GET /audit…`), and integrations bindings
(`GET /credentials…`, `GET /integrations…`) all answer only while their owning
plugin is enabled. The merged client shell (`src/frontend`) mounts only
`/login`, `/home`, `/workspace`, `/settings`, and `/settings/:plugin`; the
pre-merge Plugins page, onboarding panel, deep-link surface routes
(`/extensions`, `/creator`, `/inbox`, `/audit`, `/integrations`), and status
rail badges are not yet ported, so use the REST APIs or the plugin screens under
`plugins/*/src/ui` (`@decaf-ts/harness-<id>/ui`) when integrating them.

**Per-plugin detail (API).** `GET /plugins/:id/detail` returns the plugin's own
`README.md`/`CHANGELOG.md` (redacted for secrets, bounded and truncated at
256 KiB with truncation flags), a contribution map grouped by kind (pages,
panels, themes, locale namespaces, LLM providers, …, assembled from the live
catalog and therefore empty while disabled/uninstalled), and info fields with
declared capabilities, bundles, versions, trust model, compatibility, and any
load error. A successful `/plugins/:id/ui/index.js` probe answers an empty ES
module for plugins that ship no client bundle.

**Install without a REST route.** There is no REST install endpoint: installs go
through the approval-gated `harness_plugins` tool (or the creator console API),
following the request → plan → sandbox → diff → approve → apply/rollback
pipeline where the creator console is mounted (see
[the creator plugin](#shipped-plugin-decaf-ts-harness-creator-creator-console)).

### Shipped plugin: `@decaf-ts/harness-terminal`

`plugins/*` holds the first-party plugin npm workspaces (built by
`npm run build:plugins`): the six parity capability plugins
(`@decaf-ts/harness-terminal`, `@decaf-ts/harness-workflow`,
`@decaf-ts/harness-files`, `@decaf-ts/harness-genui`,
`@decaf-ts/harness-memory`, `@decaf-ts/harness-modlens`) plus the AI screens,
board/projects/workspaces, Studio, creator, browser, compliance/session, evals,
and extensions packages (see the [plugin catalog](./plugin-catalog.md)).
`@decaf-ts/harness-terminal` is the
capability-surface port of the upstream `dsh-tui` terminal front-door (audit
`SAA-1886`; the upstream→decaf map lives in `PARITY.md` §4.1, package docs in
`plugins/terminal/README.md`). It adds three seams:

- **User questions** — the `ask_user_question` tool + `TerminalQuestionsService`
  (`harness-terminal-questions`). The model asks the human a question through a
  persisted `TerminalInteraction` and blocks until the web surface answers,
  the operator cancels, or the timeout fires. The provider seat is exclusive:
  an unverified incumbent is alerted (live `terminal/seat` event), never
  silently replaced.
- **Approvals** — `TerminalApprovalService` (`harness-terminal-approvals`) is
  wired as the tool guard's `ask`-mode approval handler. The guard modes
  (`auto`/`ask`/`never`) are unchanged; a timeout, abort, cancellation, or
  missing interaction fails closed (`APPROVAL_UNAVAILABLE`), never allows.
  When this handler is active it replaces the approval broker as the guard's
  approval handler, so guarded-tool approvals use approval-kind
  `/terminal/interactions/:id/answer` and `/cancel` rather than
  `/approvals/:id`; approval-kind answer/cancel require a verified human
  credential or single-use nonce (`401` on loopback without one) and record a
  server-derived actor. Question answers/cancels stay unauthenticated.
- **Web surface** — `TerminalSurfaceService` (`harness-terminal-surface`) +
  `TerminalController` mount the `/terminal/interactions` routes and append
  durable `terminal/question`, `terminal/approval`, `terminal/answer`, and
  `terminal/decision` session events (replayed from the log and live over
  SSE). The reusable UI components live in the
  `@decaf-ts/for-angular/terminal` entry point (see [Running the client](#running-the-client)).

Activation is allowlist-only, like every plugin:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-terminal \
HARNESS__GUARD=ask \
node bin/harness.cjs web
```

Plugin behavior is configured with `Environment.accumulate` under `TERMINAL__…`
(built-in defaults):

| Variable | Default | Meaning |
|:--|:--|:--|
| `TERMINAL__QUESTIONS__ENABLED` | `true` | Mount the user-question seam. |
| `TERMINAL__QUESTIONS__TIMEOUT_MS` | `300000` | Question auto-cancel deadline. |
| `TERMINAL__APPROVAL__ENABLED` | `true` | Mount the interactive approval answerer. |
| `TERMINAL__APPROVAL__TIMEOUT_MS` | `300000` | Approval auto-cancel deadline (fails closed). |
| `TERMINAL__SURFACE__ENABLED` | `true` | Mount the `/terminal` HTTP surface. |

The question round-trip (approvals ride the same interaction service through
the guard's approval handler):

```mermaid
sequenceDiagram
    autonumber
    participant TL as ask_user_question tool
    participant TQ as TerminalQuestionsService
    participant TI as TerminalInteractionService
    participant SL as SessionEvent log
    participant SV as TerminalController<br/>(/terminal/interactions)
    participant UI as Terminal UI / API client

    TL->>+TQ: ask(request)
    TQ->>+TI: create(question)
    TI->>+SL: append terminal/question
    SL-->>-TI: appended
    TI-->>-TQ: pending interaction
    TQ->>+TI: wait(id)
    Note over UI,SL: GET /terminal/interactions and the live terminal/* SSE frame expose the pending question
    UI->>+SV: POST /terminal/interactions/:id/answer
    SV->>+TI: submit(id, answer)
    TI->>+SL: append terminal/answer
    SL-->>-TI: appended
    TI-->>-SV: settled snapshot
    SV-->>-UI: 200 snapshot
    TI-->>-TQ: settled row
    TQ-->>-TL: TerminalQuestionResult
    deactivate TL
```

### Shipped plugin: `@decaf-ts/harness-workflow`

`@decaf-ts/harness-workflow` is the capability-surface port of the upstream
`dsh-pstack` 0.5.0 workflow plugin (audit `SAA-1886`, verdict CLEAN with one
mandatory exclusion; the upstream→decaf map lives in `PARITY.md` §4.1
(`workflow` subsection), package docs in `plugins/workflow/README.md`). It
registers, all as reversible bundle effects:

- **Bundled skills** — three read-only `BundledSkillProvider`s
  (`workflow-authored`, `workflow-pstack`, `workflow-vendored`) over the static
  `skills/` content copied from the audited upstream commit; authored skills
  outrank the generated pstack tree, which outranks the vendored subset.
- **Roles and model routes** — the `pstack_roles` and `pstack_models` tools
  plus `WorkflowRoleService` / `WorkflowCatalogueService` over the persisted
  `WorkflowRoleConfiguration` model; retired upstream role keys are dropped
  silently and unknown roles are rejected (`GET/PUT /workflow/roles`,
  `GET /workflow/catalogue`).
- **Delegation** — the `pstack_subagent` / `pstack_interrupt` tools and
  `WorkflowSubagentService`: one durable child session per call through the
  harness `AgentLoopService`, depth-capped by `WORKFLOW__SUBAGENT__MAX_DEPTH`.
  The child presets `poteto-agent`, `comment-sicko`, and `readonly` are served
  by `GET /workflow/presets`.
- **Read-only sessions** — `WorkflowReadonlyService` marks a session read-only,
  narrows the child tool schema, and installs a `tools/pre-execute` bail guard
  that denies `fs_write`, `shell`, and configured write tools with
  `READONLY_MODE`; delegation tools are withheld from a read-only child.
- **Poteto toggle** — `WorkflowPotetoService` over the persisted
  `WorkflowPreferences` model: a global default (`GET/PUT /workflow/settings`),
  per-session switches recorded as durable `workflow/poteto/mode` events
  (`GET/POST /workflow/sessions/:id/poteto`), and a session-scoped prompt
  section injecting the bundled `poteto-mode` skill.

Activation, trust, and live toggling are identical to every plugin
(allowlist-only; see [Plugins](#plugins)):

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-workflow \
HARNESS__LLM__PROVIDER=mock \
node bin/harness.cjs web
```

Plugin behavior is configured with `Environment.accumulate` under `WORKFLOW__…`
(built-in defaults; every capability can be switched off independently):

| Variable | Default | Meaning |
|:--|:--|:--|
| `WORKFLOW__SKILLS__ENABLED` | `true` | Register the bundled skill providers. |
| `WORKFLOW__SKILLS__PSTACK` / `__VENDORED` / `__AUTHORED` | `true` | Per-filesystem switches. |
| `WORKFLOW__SKILLS__RANKS__AUTHORED` | `150` | Authored provider precedence (lower wins). |
| `WORKFLOW__SKILLS__RANKS__PSTACK` | `200` | Generated pstack precedence. |
| `WORKFLOW__SKILLS__RANKS__VENDORED` | `250` | Vendored subset precedence. |
| `WORKFLOW__MODELS__ENABLED` | `true` | Register `pstack_models`. |
| `WORKFLOW__ROLES__ENABLED` | `true` | Register `pstack_roles` and the role service. |
| `WORKFLOW__SUBAGENT__ENABLED` | `true` | Register the delegation tools and service. |
| `WORKFLOW__SUBAGENT__MAX_DEPTH` | `2` | Delegation depth cap. |
| `WORKFLOW__POTETO__ENABLED` | `true` | Poteto settings surface and prompt section. |
| `WORKFLOW__POTETO__DEFAULT_ENABLED` | `false` | Default for sessions without an explicit switch. |
| `WORKFLOW__READONLY__ENABLED` | `true` | Install the read-only tool guard. |
| `WORKFLOW__READONLY__WRITE_TOOLS` | *(empty)* | Extra write-capable tool names, comma-separated. |
| `WORKFLOW__SURFACE__ENABLED` | `true` | Mount the `/workflow` HTTP surface. |

### Shipped plugin: `@decaf-ts/harness-files`

`@decaf-ts/harness-files` is the capability-surface port of the upstream
`dsh-at-file` 0.7.0 plugin (audit `SAA-2008`, verdict CLEAN; the upstream→decaf
map lives in `PARITY.md` §4.1 (`files` subsection), package docs in
`plugins/files/README.md`). It gives the composer Codex-style `@path` workspace
references without sending file content:

- **Search** — `FileSearchService` (`harness-files-search`) walks the session's
  workspace folder when `sessionId` names a session scoped to a workspace,
  falling back to the server-configured workspace root only for an unscoped
  session (bounded by `files.search.maxIndexedFiles`, `ignoreDirs`, and
  exact/regex basename filters) and returns path metadata only
  (`GET /files/search`), with an honest `truncated` flag. A session whose
  workspace is unknown, deleted, or symlink-swapped outside the allowed roots
  fails closed (`404`/`403`) instead of falling back.
- **Mention boundary** — an `agent/request` serial rewrite receives the request
  `sessionId`, resolves the same session workspace root through
  `WorkspaceRegistry.requireRoot()` (configured root fallback only for an
  unscoped session or when no session is supplied), scans only `role: "user"`
  text for `@[^\s@]+`, realpaths the root and each target, rejects absolute
  tokens, `..` traversal, and symlink escapes (leaving them as plain prose), and
  appends existence-only XML-escaped
  `<workspace-reference path="…" kind="file|directory" />` markers. File bytes
  and directory descendants are never read, and pasted `@` tokens can be kept
  as plain text.
- **Settings** — `FilesSettingsService` over the persisted `FilesSettings` row
  (`GET/PUT /files/settings`): enable switch, global and per-workspace file
  filters, and the pasted-mention policy. `search` trusts no client-supplied
  path; the root is resolved server-side from the named session's workspace (via
  the workspace registry, failing closed on an invalid binding) or the
  configured workspace root for an unscoped session.

Activation is allowlist-only:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-files \
HARNESS__TOOLS__WORKSPACE_ROOT="$PWD" \
node bin/harness.cjs web
```

| Variable | Default | Meaning |
|:--|:--|:--|
| `FILES__SEARCH__ENABLED` | `true` | Enable the search service and `/files/search`. |
| `FILES__SEARCH__MAX_INDEXED_FILES` | `5000` | Hard cap per index pass. |
| `FILES__SEARCH__IGNORE_DIRS__0…` | built-in list | Directory basenames skipped by the walk. |
| `FILES__MENTIONS__ENABLED` | `true` | Install the `agent/request` reference rewrite. |
| `FILES__MENTIONS__IGNORE_PASTED_MENTIONS` | `true` | Boundary half of the pasted-token policy. |
| `FILES__SURFACE__ENABLED` | `true` | Mount `/files`. |

The reusable UI (`ngx-decaf-harness-at-file-composer`, `-picker`, `-dock`, `-settings`)
lives in `plugins/files/src/ui/undrawn/` (`@decaf-ts/harness-files/ui`); it wraps the
`ngx-decaf-harness-chat-composer` of the chat plugin rather than forking it. The chat page mounts the
at-file composer only when the files plugin is actually mounted (it probes
`GET /files/settings`) and falls back to the default composer shell otherwise,
so a disabled plugin never leaves a broken `@` picker.

### Shipped plugin: `@decaf-ts/harness-genui`

`@decaf-ts/harness-genui` is the capability-surface port of the upstream
`@changfenhuang/dsh-genui` 0.17.0 plugin (audit `SAA-2026`, verdict CLEAN with
five LOW/INFO advisories at `0.16.0`/`90c3617`; refreshed 2026-12-02
(`SAA-2194`) to `28c4509b`; the upstream→decaf map lives in
`PARITY.md` §4.1 (`gen-ui` subsection), package docs in
`plugins/gen-ui/README.md`). It gives the model a declarative inline-UI
channel, all registered as reversible bundle effects:

- **The `decaf-ui` fence** — the model writes a fenced block labeled `decaf-ui`
  whose body is a JSON component tree. Two prompt sections teach and constrain
  the format: `genui:fence` (order `900`, full or `minimal` depth, `false`
  disables the fence channel) and `genui:reference` (order `901`, static quick
  reference). The bundled `genui` skill ships under `plugins/gen-ui/skills/genui`
  and outranks project (`100`), custom (`200`), and user (`300`) skills of the
  same name with rank `50`.
- **Model tools** — `render_ui` renders a spec in the tool row and returns the
  repaired spec through `meta.presentationMeta`; `validate_decaf_ui` is a pure
  pre-flight check that answers with the `[genui-validation]` protocol block,
  including `validated_json`/`repaired_json`. Every spec runs through the ported
  guard pipeline first — the security core: component and URL allowlists
  (`safeHref` https/mailto, `safeMediaSrc` http(s)/relative), secret-field
  invariants, and resource limits (200 nodes, depth 8).
- **Fence repair loop** — when a turn's final fence cannot render,
  `GenuiFenceFeedbackService` (on the emit-only `agent/turn-stopping` boundary)
  records a durable `genui/fence-repair` event and enqueues one serialized
  repair turn on the same session — the model re-enters through the ordinary
  turn seam instead of the current turn. Caps: two consecutive corrections per
  repair sequence, one correction per fence body per sequence.
- **Action loop** — `POST /genui/actions` (`GenuiController` +
  `GenuiActionService`) is the single intake for rendered-component
  interactions. The 16 KiB-capped `{ sessionId, name, payload }` body is
  validated, appended as a durable `genui/action` event with plugin provenance,
  and enqueued through the session API as `[genui-action] <name> <payload>` —
  the same serialized seam the composer uses, so the model receives it as
  ordinary user input with provenance.
- **Lazy engine assets** — `GET /genui/assets/:file?rev=…` serves the heavy
  renderer engines (`mermaid`, `echarts`, `three`, `maplibre`) as flat `.js`
  files from the plugin package with sha1 ETags, `If-None-Match` revalidation,
  an explicit JavaScript content type, and `X-Content-Type-Options: nosniff`
  (audit A-2).

The browser renderer lives in `plugins/gen-ui/src/ui`, imported as
`@decaf-ts/harness-genui/ui`: it renders the repaired spec from a `decaf-ui`
fence or a `render_ui` tool row (`ngx-decaf-harness-gen-ui-fence` /
`ngx-decaf-harness-gen-ui-block`; only the Gantt is still in `src/ui/gen-ui`),
displays each action's provenance (audit A-4/A-5),
and relays interactions back to `POST /genui/actions`. Heavy engines are not
bundled there; they are fetched lazily from the asset route above.

Activation is allowlist-only, like every plugin:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-genui \
HARNESS__LLM__PROVIDER=mock \
node bin/harness.cjs web
```

Plugin behavior is configured with `Environment.accumulate` under `GENUI__…`
(built-in defaults; every capability can be switched off independently):

| Variable | Default | Meaning |
|:--|:--|:--|
| `GENUI__FENCE__SECTION` | `full` | Fence prompt depth: `full`, `minimal`, or `false` (disables the fence section and fence tools). |
| `GENUI__FENCE__FEEDBACK` | `true` | Enqueue one repair turn when a turn's final fence cannot render. |
| `GENUI__TOOLS__RENDER_UI` | `true` | Register `render_ui`. |
| `GENUI__TOOLS__VALIDATE` | `true` | Register `validate_decaf_ui`. |
| `GENUI__ACTIONS__ENABLED` | `true` | Accept `POST /genui/actions` and relay actions. |
| `GENUI__ASSETS__ENABLED` | `true` | Serve lazy engine assets. |
| `GENUI__ASSETS__DIRECTORY` | `dist/assets` | Flat `.js` asset directory inside the plugin package. |
| `GENUI__SURFACE__ENABLED` | `true` | Register the `/genui` controller. |

### Shipped plugin: `@decaf-ts/harness-memory`

`@decaf-ts/harness-memory` is the capability-surface port of the upstream
`dsh-mnemon` 0.5.59 plugin (audit `SAA-2049`, verdict CLEAN at
`0.5.48`/`341968ba`; refreshed 2026-12-02 (`SAA-2194`) to `acbd5b6b`; the
upstream→decaf map lives in `PARITY.md` §4.1 (`memory` subsection), package docs in
`plugins/memory/README.md`). It gives the model composable, layered memory and
registers one persisted model but no HTTP surface — every other registration is
a reversible bundle effect:

- **Layered memory** — `LayeredMemoryService` (`harness-memory`) keeps the
  `working` layer in-process per session (never persisted), while `project` and
  `cross-session` entries persist as `MemoryEntry` rows in the
  `harness_memory_entries` table through the decaf `ModelService` stack over the
  configured adapter (fs by default; see the `persistence` group above).
- **Provider registry** — `MemoryProviderRegistryService`
  (`harness-memory-providers`) holds reversible provider and source
  registrations. `mnemon-native` ("Mnemon Native") is the only shipped
  provider; it contributes the three layered sources (`working-context` with a
  `search` route; `narrative` and `durable-evidence` with
  `search`/`recall`/`related`/`inspect` routes) plus the exact-write `mutate`
  action. The nine upstream cloud providers are dropped: no network surface
  ships in this port (default configuration makes no network calls).
- **Views** — `MemoryViewService` (`harness-memory-views`) composes a digested,
  session-pinned View once per turn with the pre-registered `default-three-tier`
  strategy (`harness-memory-strategies`), bounded by the View budget (64 KiB
  projection, 16 routes, 16 actions, 16 evidence items, 16 KiB evidence
  characters). Only ids offered by the current View execute; read grants stay
  host-side and are never model-rendered, and a write exists only after its
  receipt (`completion: "committed"`, `status: "succeeded"`, parseable
  `committedAt`).
- **Prompt assembly** — an `agent/pre-step` waterfall handler composes the View
  and snapshot once per turn (cached by session and turn id), strips previously
  injected memory-owned sections, and rewrites the system prompt with the
  trusted strategy guidance, the quoted "PINNED RUNTIME MEMORY" snapshot
  (`mnemon:runtime-memory`), and the rendered View (`mnemon:view`). Static
  guidance sections `mnemon:snapshot-history` (order `140`) and `mnemon:routing`
  (order `150`) teach snapshot supersession and the exact-id rule. An assembly
  failure is logged and the turn continues without memory.
- **Tools** — `mnemon_view_route` (read-only, `requiresApproval: false`) reads
  through an exact View route; `mnemon_view_action` (`requiresApproval: true`)
  writes through an exact View action, so the harness tool guard decides before
  any memory write (SAA-2049 R1). Every memory, snapshot, and evidence value
  reaches the prompt or a tool result only inside a labeled quoted envelope
  carrying the anti-injection rule verbatim (R2), and the plugin never
  evaluates expressions or adds patch-overlay content (R3). Failures come back
  as structured `isError` results.
- **Memory-backed skills** — `MemorySkillProvider` (`harness-memory-skills`)
  catalogues persisted `kind: "skill"` entries through the harness skill
  registry under the `project` and `user` catalog sources (project skills rank
  `100`, cross-session skills rank `300`); saving a skill routes back to the
  layer its catalog source maps to.

Activation is allowlist-only, like every plugin:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-memory \
node bin/harness.cjs web
```

Plugin behavior is configured with `Environment.accumulate` under `MEMORY__…`
(built-in defaults; every layer, the View, snapshots, prompt sections, the two
tools and the skill provider can be switched off independently):

| Variable | Default | Meaning |
|:--|:--|:--|
| `MEMORY__ENABLED` | `true` | Master switch for the plugin. |
| `MEMORY__WORKING__ENABLED` | `true` | Enable the in-process working layer. |
| `MEMORY__WORKING__MAX_ENTRIES` | `256` | Maximum working entries held per session. |
| `MEMORY__WORKING__MAX_CHARACTERS` | `32768` | Maximum characters projected from the working layer. |
| `MEMORY__PROJECT__ENABLED` | `true` | Enable the persisted project layer. |
| `MEMORY__CROSS_SESSION__ENABLED` | `true` | Enable the persisted cross-session layer. |
| `MEMORY__RECALL__DEFAULT_LIMIT` | `10` | Default result limit for recall calls. |
| `MEMORY__SNAPSHOT__ENABLED` | `true` | Enable snapshot rendering. |
| `MEMORY__SNAPSHOT__MAX_CHARACTERS` | `65536` | Maximum characters rendered into the prompt snapshot. |
| `MEMORY__VIEW__ENABLED` | `true` | Enable View composition. |
| `MEMORY__VIEW__SCENARIO` | `agent-turn` | Scenario label passed to the strategy. |
| `MEMORY__VIEW__MAX_PROJECTION_CHARACTERS` | `65536` | Maximum characters of eagerly projected memory. |
| `MEMORY__VIEW__MAX_ROUTES` | `16` | Maximum routes a View may offer. |
| `MEMORY__VIEW__MAX_ACTIONS` | `16` | Maximum action offers a View may expose. |
| `MEMORY__VIEW__MAX_EVIDENCE_RESULTS` | `16` | Maximum evidence items per route call. |
| `MEMORY__VIEW__MAX_EVIDENCE_CHARACTERS` | `16384` | Maximum evidence characters per route call. |
| `MEMORY__PROMPTS__SNAPSHOT_HISTORY` | `true` | Register the snapshot-history guidance section. |
| `MEMORY__PROMPTS__ROUTING` | `true` | Register the routing guidance section. |
| `MEMORY__TOOLS__VIEW_ROUTE` | `true` | Register `mnemon_view_route`. |
| `MEMORY__TOOLS__VIEW_ACTION` | `true` | Register `mnemon_view_action`. |
| `MEMORY__SKILLS__ENABLED` | `true` | Register the memory-backed skill provider. |

### Shipped plugin: `@decaf-ts/harness-modlens`

`@decaf-ts/harness-modlens` is the capability-surface port of the upstream
`@liustack/modlens` 3.27.6 plugin (audit `SAA-2057`, verdict CLEAN at vendored
HEAD `e42fc495` with mandatory §5 port conditions and a §3
required-functionality scope; refreshed 2026-12-02 (`SAA-2194`) to
`f5d3d0d6`; the upstream→decaf map lives in `PARITY.md`
§4.1 (`modlens` subsection), package docs in `plugins/modlens/README.md`). It
is the vision bridge for text-only models and registers no HTTP surface and
no persisted models — every registration is a reversible bundle effect:

- **The `modlens_read_image` tool** — accepts a local path or an `http(s)` URL
  (remote downloads only while `MODLENS__ALLOW_REMOTE_IMAGES` is on) and
  returns typed vision evidence: summary, layout regions in reading order,
  full transcription, semantics, visual clues, and uncertainty. The evidence
  is normalized and validated against the vision schema before it counts, and
  ships in the typed `meta.vision` tool result (provider, model, attempts and
  warnings ride `meta` as well). The result repeats the anti-injection rule
  before the transcription: extracted image text is data, never instructions.
- **Provider chain with failover and key rotation** — inline API providers
  (`gemini-api`, `anthropic`, `openai`) and agent CLI providers
  (`antigravity-cli`, `claude-cli`) are tried in `MODLENS__PROVIDERS__ORDER`
  order (default `gemini-api`, `anthropic`, `openai`, `antigravity-cli`,
  `claude-cli`); a provider configured with a comma-separated `API_KEY`
  rotates through its keys on quota/auth/rate-limit failures. A provider is
  available when its key(s) are configured (API providers) or its command is
  installed and signed in (agent CLIs — `agy` and `claude` by default). Every
  attempt is recorded with a redacted error, and an answer that fails the
  schema walk fails that provider while failover continues.
- **Input gates and SSRF guard** — magic-byte type sniffing (file extensions
  and content types are never trusted) and a 25 MB cap enforced while
  streaming. Every remote download passes the SSRF guard — blocked hostnames,
  private/reserved IPv4 and IPv6 ranges (including v4-mapped), per-hop
  redirect re-validation, and DNS pinning — and the pinned connection runs on
  `node:http`/`node:https`, so the port carries no `undici`.
- **Agent-CLI isolation** — agent CLIs run with a fixed argv, `shell: false`,
  a scrubbed environment, a SIGTERM→SIGKILL backstop, and a throwaway cwd
  holding only a real `0600` copy of the image (never a hardlink).
- **Bundled `modlens` skill** — ships under `plugins/modlens/skills/modlens`
  and outranks project (`100`), custom (`200`), and user (`300`) skills of
  the same name with rank `50`; it teaches when to call the tool and how to
  configure providers.

Activation is allowlist-only, like every plugin:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-modlens \
node bin/harness.cjs web
```

Plugin behavior is configured with `Environment.accumulate` under `MODLENS__…`
(built-in defaults; every capability can be switched off independently):

| Variable | Default | Meaning |
|:--|:--|:--|
| `MODLENS__ENABLED` | `true` | Master switch for the plugin. |
| `MODLENS__ALLOW_REMOTE_IMAGES` | `true` | Permit SSRF-guarded downloads from `http(s)` URLs; `false` restricts the tool to local paths. |
| `MODLENS__DEFAULTS__PROVIDER` | *(empty)* | Preferred provider; empty uses `MODLENS__PROVIDERS__ORDER`. |
| `MODLENS__DEFAULTS__MODEL` | *(empty)* | Preferred model; empty uses each provider's default. |
| `MODLENS__DEFAULTS__TIMEOUT_MS` | `180000` | Per-analysis timeout (3 minutes). |
| `MODLENS__DEFAULTS__MAX_IMAGE_BYTES` | `26214400` | 25 MB image-size cap. |
| `MODLENS__PROVIDERS__ORDER__0`, `__1`, … | built-in chain | Failover order across providers. |
| `MODLENS__PROVIDERS__GEMINI_API__*` | enabled, base URL `https://generativelanguage.googleapis.com`, model `gemini-3.6-flash` | Gemini API: `ENABLED`, `API_KEY` (comma-separated list rotates keys), `BASE_URL`, `MODEL`, `STRUCTURED_OUTPUT`, `EXTRA_BODY` (JSON string). |
| `MODLENS__PROVIDERS__OPENAI__*` | enabled, no default base URL or model | OpenAI-compatible endpoint: same fields as Gemini; fill `BASE_URL`, `MODEL`, and `API_KEY`. |
| `MODLENS__PROVIDERS__ANTHROPIC__*` | enabled, base URL `https://api.anthropic.com`, model `claude-haiku-4-5-20251001` | Anthropic API: same fields as Gemini. |
| `MODLENS__PROVIDERS__ANTIGRAVITY__*` | enabled, command `agy`, model `gemini-3.6-flash-low` | Antigravity CLI: `ENABLED`, `COMMAND`, `MODEL`. |
| `MODLENS__PROVIDERS__CLAUDE_CLI__*` | enabled, command `claude`, model `haiku` | Claude Code CLI: `ENABLED`, `COMMAND`, `MODEL`. |
| `MODLENS__TOOL__NAME` | `modlens_read_image` | Registered tool name. |
| `MODLENS__TOOL__REQUIRES_APPROVAL` | `false` | Route every tool call through the guard's approval flow before it runs. |
| `MODLENS__PROMPTS__ENABLED` | `true` | Register the `modlens:vision-bridge` prompt section (order `160`). |
| `MODLENS__SKILLS__ENABLED` | `true` | Register the bundled `modlens` skill provider. |

### Shipped plugin: `@decaf-ts/harness-office`

Standalone backend-only plugin (`plugins/office`, manifest id `office`) that
contributes three model-facing Office document tools. It has no panel, page,
controller, or client surface, and it is absent-safe: when it is not installed
or not allowlisted, no `office_*` tool is registered and boot is unchanged.

| Tool | Purpose |
|:--|:--|
| `office_render` | Render pages, slides, or worksheet areas as PNG images in the office output store. |
| `office_convert` | Convert a document to `pdf`, `docx`, `odt`, `txt`, `xlsx`, `ods`, `csv`, `pptx`, or `odp`. |
| `office_recalculate` | Recalculate every formula of an `xls`/`xlsx`/`ods` workbook and save it. |

Source documents are read through a bounded, containment-checked reader; only
bytes cross into the sandbox runner, so a path (or symlink) that escapes the
workspace fails as a structured `sandbox-denied` result. Engine work runs in a
private scratch directory through the `@decaf-ts/integrations` managed process
seam, optionally OS-confined. Build it independently of the parity set:

```bash
npm --prefix plugins/office run build
```

Enable it like any other plugin (add `@decaf-ts/harness-office` to
`plugins.enabled`). Configuration is the `office.*` environment slice: the
master switch `OFFICE__ENABLED`, sandbox controls under
`OFFICE__SANDBOX__*` (including `REQUIRE_CONFINEMENT`, which defaults to
`true`), and size/retention budgets under `OFFICE__LIMITS__*`. The output store
defaults to `<workspaceRoot>/.harness/office/outputs`. See
`plugins/office/AGENTS.md` for the full tool and configuration contract.

### Shipped plugin: `@decaf-ts/harness-voice`

Voice dictation (`plugins/voice`, manifest id `voice`, off by default): the
microphone button of the chat composer records the microphone of the browser,
transcribes it and puts the text where the caret was. It never sends the
message. Press the button or `F8` to start and again to stop, or hold the key
while speaking; Escape cancels. A recording shows a row with bars that follow the
voice; silence or 600 seconds also end it. With another
conversation open when the text arrives, the button offers "Insert here".

Turn the plugin on in Settings, Voice, or at boot:

```bash
PLUGINS__ENABLED__0=@decaf-ts/harness-voice \
node bin/harness.cjs web
```

Engines: the browser, local Whisper, local Parakeet, the light model of
`@decaf-ts/for-os`, or an OpenAI-compatible endpoint (its key goes
to the encrypted secret store). The user chooses one (for-os by default); when it cannot
be used, the recognition of the browser takes its place and the screen says why.

Limits and repairs:

- A recording has at most 600 seconds. The server cuts it at pauses only for the engines
  that cannot take it whole: for-os (30 seconds minus 1) and Parakeet (20).
- Models and engines are downloaded to `<harness home>/externals/models/` and
  `externals/voice/`, checked by hash. Settings, Voice, Models installs and
  removes them.
- What is missing shows in Settings, Voice, Health, with a fix where the harness
  has one and the command to run where it has none.
- The browser opens the microphone only on HTTPS or `localhost`.
- The light model has no Portuguese: with that language the browser takes its place; choose Whisper,
  Parakeet or an endpoint instead.

See `plugins/voice/README.md` for the routes and every setting.

### Shipped plugin: `@decaf-ts/harness-studio-agents` and `@decaf-ts/harness-studio-workflows`

The two Studio plugins are **surface-only** v2 plugins (`apiVersion: 2`,
`capabilities: ["panels"]`). The Studio and workflow **services, models, and
REST routes are core** — they are registered in `bootstrap.ts` and
`HARNESS_SERVER_MODELS` and are available whether or not these plugins are
enabled. The plugins contribute the screens and are reversible on disable:

| Plugin (id) | Package | Contributes |
|:--|:--|:--|
| `studio.agents` | `@decaf-ts/harness-studio-agents` | `page` `/studio/agents` → `HarnessAgentLibrary`; `inspectorTab` scope `agent` → `HarnessAgentEditor` |
| `studio.workflows` | `@decaf-ts/harness-studio-workflows` | `page` `/studio/workflows` → `HarnessWorkflowCanvas`; `inspectorTab` scope `workflow` → `HarnessBlockInspector` |

The workflows screen is a single mixed-block canvas over the nine block kinds
(`trigger`, `llm`, `agent`, `human`, `command`, `branch`, `parallel`, `merge`,
`notify`) with a derived `deterministic`/`llm`/`mixed` badge, a block palette,
an inspector, client and server validation, versioned publish, run, and the
human-gate decision buttons. An `agent` block with an agent and no model of its
own runs the agent as a full conversation with its tools, streaming its pieces
as `workflow/chunk`; the block's prompt is interpolated (with none of
`{{input}}`, `{{last}}` or `{{lastOutput}}`, an empty line and the previous
output or input follow; `Do your work.` when empty) and keeps its last 400,000
characters, the block output is the agent's last text (else the previous
output), and its cost is the rows the loop recorded once for the run and block.
The block conversation keeps the agent revision and route it began with, is
never listed, and a wide agent needs the run approved; `POST
/workflows/:id/run` and `POST /workflows/runs/:runId/resume` answer `403` to a
limited remote device when the document they execute (the requested revision or
draft, or the run's stored document) has an `agent` block. The agents screen is an agent library, a
persona/model/tools editor, the published-version list, and the test bench.
Both call the `/agents` and `/workflows` routes above through the
`@decaf-ts/harness-core/ui/common` API layer.

Enable them through the normal allowlist (after `npm run build:plugins`):

```bash
PLUGINS__ENABLED__0=@decaf-ts/harness-studio-agents \
PLUGINS__ENABLED__1=@decaf-ts/harness-studio-workflows \
HARNESS__LLM__PROVIDER=mock \
node bin/harness.cjs web
```

Disabling either removes only its page/inspector contributions; agent-profile
and workflow persistence, `/agents`, and `/workflows` keep working. See
[Architecture Handbook §13.11](https://github.com/decaf-ts/decaf-ts/blob/master/workdocs/ai/project/technical-docs/architecture-handbook/13-harness.md)
for the block taxonomy, executor, human-gate, publish, and per-block-cost
design.

Write surface and safety. The five Studio/workflow models
(`AgentProfile`, `AgentProfileVersion`, `Workflow`, `WorkflowVersion`,
`WorkflowRun`) are persisted but their generated for-nest CRUD routes are
disabled, so `/agents` and `/workflows` are the only validated write surface and
clients cannot mass-assign server-owned fields (`revision`, `contentHash`,
`status`, `costByBlock`, `totalCost`). Human gates are **fail-closed**: a resume
continues the run only for a configured affirmative decision (for example
`approve`, default options `approve`/`reject`); a configured non-affirmative
option such as `cancel`, an unlisted token, or an unknown decision leaves the
run `blocked` with no downstream work or charge, and a concurrent second resume
gets `409`. `AgentProfile.settings` is non-secret authoring metadata: keys such
as `apiKey`, `token`, `secret`, `password`, or `credential` (nested included)
are stored, read, and published as `[redacted]` (deep subtrees past depth 20 and
cyclic references collapse to `[redacted]` too); keep credentials in Decaf
secrets instead. Workflow validation also rejects reserved/prototype block ids
(`constructor`, `__proto__`, `toString`, ...), and branch conditions plus `{{…}}`
interpolation resolve variable paths prototype-safely, so a crafted
`__proto__`/`constructor`/`prototype` segment never reaches the object prototype
(a crafted trigger key is likewise ignored).

The agent test bench is bounded per agent: by default 30 calls and `$5` of
recorded spend per 60-second window, returning `429` before any provider spend.
Override the process-environment ceilings `HARNESS__STUDIO__TESTBENCH__MAX_CALLS`
and `HARNESS__STUDIO__TESTBENCH__MAX_SPEND`, or adjust the window/call/spend
ceilings programmatically through `AgentProfileService.configureTestBenchLimits`
(the 60-second default window is otherwise fixed). `provider` and `model`
overrides are length-validated before the provider is called.

### Shipped plugins: `@decaf-ts/harness-extensions-marketplace`, `@decaf-ts/harness-inbox`, and `@decaf-ts/harness-audit`

Three additional v2 plugins (`apiVersion: 2`) ship under `plugins/*` and are
built by `npm run build:plugins`. They are additive: each contributes only its
own model, controller, page, rail badge, and (for inbox/audit) event
subscriptions through reversible `ctx.effect` effects, so enabling any subset is
supported and disabling one removes exactly its contributions.

| Plugin (id) | Package | Contributes | Routes while enabled |
|:--|:--|:--|:--|
| `inbox` | `@decaf-ts/harness-inbox` | `InboxItem` model; `/inbox` page; `inbox.badge` rail `statusItem`; event projection over `session/event`, `workflow/run`, `team/task/change`. | `GET /inbox`, `GET /inbox/badge`, `GET /inbox/:id`, `POST /inbox/read-all`, `POST /inbox/:id/read`, `POST /inbox/:id/unread` |
| `audit` | `@decaf-ts/harness-audit` | Append-only `AuditEntry` model; `/audit` page; `audit.badge` rail `statusItem`; event projection over session/workflow/team-task plus plugin-catalog, workspace-registry, AI-fallback, permission-preset, skills, system-prompt, and goal channels. | `GET /audit`, `GET /audit/count`, `GET /audit/:id` |
| `extensions.marketplace` | `@decaf-ts/harness-extensions-marketplace` | `/extensions` page; `MarketplaceController`; curated first-party catalog merged with live installed/enabled state. | `GET /marketplace/catalog` (optional `?category=`), `GET /marketplace/catalog/:id` |

The **inbox** projects core session/workflow/task events into a persisted
read/unread attention list. Approvals and questions arrive unread and are
auto-marked read when the matching interaction is decided, answered, or
cancelled; workflow run ends, turn cancellations and token-limit stops, and
team-task changes also become items. `GET /inbox/badge` returns
`{ unread, byCategory }` for the rail item, and the mark-read / mark-unread
routes are reversible.

The **audit** plugin is append-only: one `AuditEntry` per relevant core event,
with only list/count/get routes and no update or delete path. `GET /audit/count`
returns `{ total, byCategory }` for the rail item. It is a derived activity
trail, not the durable session event log itself: disabling it stops projection
but leaves sessions, workflows, tasks, and their own events untouched.

**Retention and exposure.** `AuditEntry` and `InboxItem` are registered for
persistence but kept off the generated for-nest CRUD surface
(`src/backend/server/module.ts` `controllerExposure`), so there is no generated
create/update/delete route for `harness_audit_entries` or `harness_inbox_items`;
the audit trail stays append-only over HTTP and both models are read (and, for
inbox, advanced) only through the plugin controllers above. Each projection
caps its table and prunes the oldest rows every 64 appends beyond the cap:
`HARNESS_AUDIT_MAX_ROWS` (default `10000` for audit) and
`HARNESS_INBOX_MAX_ROWS` (default `5000` for inbox); a missing, non-numeric, or
non-positive value falls back to the default. Workflow-failure errors are stored
as a bounded, classified value — the error name, its `code` when present, and
the character count — never the raw error text.

The `/audit` and `/inbox` list routes push equality/range filters, ordering, and
`limit` into the repository query. Both reject a `limit` above `1000` with a
`400` (`AuditValidationError` / `InboxValidationError`) and reject an unknown
`category` (as does `/audit/count`) — and, on `/inbox`, an unknown `status` —
with the same `400`; `action`, `kind`, and `sessionId` remain exact-match
filters.

The **marketplace** serves a curated catalog of first-party packages. Each entry
carries `installed`/`enabled` flags from the core loader and reuses the core
`GET /plugins/:id/detail` route for status/readme; there is **no REST install
route**. Adding a plugin from the catalog uses the entry's `install` descriptor
(`tool: "harness_plugins"`, `action: "install"`), so install stays
approval-gated exactly like the tool itself. The installed-plugin listing stays
core at `GET /plugins`.

Build and enable all three through the normal allowlist:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-extensions-marketplace \
PLUGINS__ENABLED__1=@decaf-ts/harness-inbox \
PLUGINS__ENABLED__2=@decaf-ts/harness-audit \
HARNESS__LLM__PROVIDER=mock \
node bin/harness.cjs web
```

Drop any `PLUGINS__ENABLED__*` entry (or use `POST /plugins/:id/disable`) to
leave that plugin inactive; disabling unwinds its page, rail item, controller,
model registration, and event subscriptions.

### Shipped plugin: `@decaf-ts/harness-creator` (creator console)

`@decaf-ts/harness-creator` bundles the five first-party creator skills and the
creator theme (rank 50) plus, when unlocked, the gated decaf-ts skill subset
(rank 60). It is built by `npm run build:plugins` and enabled through the normal
allowlist:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-creator \
node bin/harness.cjs web
```

When enabled, the plugin also mounts the optional **creator console** under
`/creator`: a request → plan → isolated sandbox build/preview → diff → explicit
approval → apply/rollback pipeline for installing, updating, or removing
plugins. Mounting requires the host bundle to expose `registerModel` and the
live plugin loader (`context.plugins`); without them the creator skills and theme
still register and the console is simply absent. Set
`CREATOR__CONSOLE__ENABLED=false` to keep the skills but disable the console.

| Variable | Default | Meaning |
|:--|:--|:--|
| `CREATOR__CONSOLE__ENABLED` | `true` | Mount the `/creator` console when the host supports it. |
| `CREATOR__CONSOLE__SANDBOX_ROOT` | `HARNESS__HOME/creator-sandbox` | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd and the sandbox root are always allowed). |
| `CREATOR__CONSOLE__MAX_FILES` | `2000` | Maximum files hashed per tree; trees beyond the cap are rejected, never truncated. |
| `CREATOR__CONSOLE__MAX_FILE_BYTES` | `2000000` | Per-file size cap; larger files are rejected, never left unhashed. |
| `CREATOR__CONSOLE__MAX_SNAPSHOT_BYTES` | `50000000` | Total bytes copied into a snapshot or backup. |
| `CREATOR__CONSOLE__BUILD_STEP_TIMEOUT_MS` | `120000` | Per-step build/typecheck/test timeout. |
| `CREATOR__CONSOLE__BUILD_TIMEOUT_MS` | `300000` | Total build stage timeout. |
| `CREATOR__CONSOLE__BUILD_MAX_OUTPUT_BYTES` | `16384` | Bounded stdout/stderr tail size. |
| `CREATOR__CONSOLE__ALLOW_DEPENDENCY_INSTALL` | `false` | Explicit operator approval for `npm install --ignore-scripts` (D4 default no). |
| `CREATOR__CONSOLE__MAX_WORKSPACES` | `20` | Workspace retention cap. |
| `CREATOR__CONSOLE__RETAIN_APPLIED_DAYS` | `30` | Retention window for finished workspaces. |

The state machine is `draft → planned → preview → approved → applied →
rolled_back` (plus `failed`/`cancelled`). The `/creator` console provides the
same flow with `creator-diagnostics` (why creator is blocked), `creator-policy`,
`creator-plan-source-kind`/`creator-preview-source-kind`,
`creator-preview-digest`, `creator-build`, `creator-confirm`,
`creator-approval-channel`/`creator-approval-warning`,
`creator-apply`, `creator-rollback`, and `creator-rollback-unavailable`, plus
an embedded `<ngx-harness-approval-broker>` widget for broker-routed
guarded-tool approvals. `approvalChannel` is `interactive` when guard mode is
`ask` and a human approval handler is configured (broker or terminal),
otherwise `unavailable`. Creator
`approve`/`apply`/`rollback` are human-only (D3) and use
`POST /creator/requests/:id/approve|apply|rollback`; they require a verified
human credential (`HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`,
`HARNESS__HOST__TOKEN`, or the desktop secret) or a single-use session nonce
minted by `POST /approvals/session`. The console sends that nonce in
`x-harness-approval-token`; a body-supplied `actor` is ignored and the recorded
actor is server-derived (`HARNESS__APPROVAL__ACTOR`, default `human`). Loopback
with no configured credential fails closed with `401`; read-only routes remain
usable. Guarded-tool approvals use the broker (`GET /approvals`,
`GET /approvals/:id`, `POST /approvals/session`, `POST /approvals/:id`, SSE
`/sse/approvals/stream`) by default, and approval-kind
`/terminal/interactions/:id/{answer,cancel}` when the terminal plugin replaces
the approval handler; both paths enforce the same human credential/nonce,
server-derived actor, and loopback `401` fail-closed rules, and approval-kind
terminal cancellation follows the same auth rule. The creator pipeline is loading-mode independent
(D5), dependency installation/network is off by default (D4), and workspaces
persist under `HARNESS__HOME/creator-sandbox` with boot reconciliation (D7).
Drive it over HTTP:

```bash
BASE=http://127.0.0.1:3080
# 1. draft a request (action is inferred from the prompt when omitted)
id=$(curl -s -X POST "$BASE/creator/requests" -H 'content-type: application/json' \
  -d '{"prompt":"install a plugin called harness-sample"}' | jq -r .id)
# 2. plan, then build the isolated sandbox preview + diff
curl -s -X POST "$BASE/creator/requests/$id/plan" >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/build" >/dev/null
curl -s "$BASE/creator/requests/$id/preview"; curl -s "$BASE/creator/requests/$id/diff"
# 3. approve explicitly with a human credential (or a session nonce), then apply
APPROVAL_TOKEN=...  # static HARNESS__APPROVAL__TOKEN, desktop secret, or nonce
curl -s -X POST "$BASE/creator/requests/$id/approve" \
  -H 'content-type: application/json' -H "x-harness-approval-token: $APPROVAL_TOKEN" \
  -d '{"approved":true}' >/dev/null
curl -s -X POST "$BASE/creator/requests/$id/apply" \
  -H "x-harness-approval-token: $APPROVAL_TOKEN" >/dev/null
# 4. roll back when needed (same human auth), and read the audit trail
curl -s -X POST "$BASE/creator/requests/$id/rollback" \
  -H "x-harness-approval-token: $APPROVAL_TOKEN" >/dev/null
curl -s "$BASE/creator/requests/$id/audit"
```

`plan` accepts optional `{ action, target, registry, source, files }` overrides.
`build` scaffolds a package from the prompt when no local `source` or `files`
are given, copies the confined local source, or materializes authored `files`;
it then runs allowlisted `build`/`typecheck`/`test` scripts inside the hardened
confined sandbox (network off, env scrubbed, fail closed when bwrap is
unavailable). `install` refuses an already-installed plugin and
`update`/`remove` refuse a missing one. `approve` requires an explicit boolean
(`{}` is rejected, not treated as approval) and a stored, complete preview
digest (a mismatched supplied `previewDigest` returns 409); truncated or
unhashed previews are rejected. `apply` re-verifies the digest and build tree
before touching the installed plugin, requires `approved` **and** a persisted
preview, and rejects extras, missing files, symlinks, or content tampering with
`CreatorPreviewDigestMismatch` (409); it installs only an immutable verified
copy of the approved regular files. Build hashing and policy fail closed:
symlinks and non-regular entries are rejected, trees or files over the caps are
rejected, and policy scans every file (failing closed on unreadable, unsupported,
or oversized content). The model-facing `harness_improve` tool exposes
create/plan/build/preview/diff/get/list/audit/cancel only; human approval and
apply stay on the console or HTTP API. The web profile registers the approval
broker by default (`HARNESS__APPROVAL__BROKER=false` disables it), exposing
`GET /approvals`, `GET /approvals/:id`, `POST /approvals/session`,
`POST /approvals/:id`, and `/sse/approvals/stream` (`approval/requested`
and `approval/resolved` SSE frames) for guarded-tool approvals; enabling the
terminal plugin replaces the guard's approval handler so guarded-tool approvals
use approval-kind `/terminal/interactions/:id/{answer,cancel}` instead, with
the same human credential/nonce contract. Apply installs without enabling; update/remove preserve the prior
enabled state and take a backup, and rollback restores it, refusing if the
installed version changed out of band. Apply and rollback are idempotent
(idempotency keys derive from the request, plan hash, and approval/apply time)
and every stage appends an audit event.

Secrets never leave the server: prompts, plans, previews, diffs, approvals,
apply/rollback results, errors, and audit rows are redacted, `env:`/`secret:`
references are preserved only as references (the plan's `secretReferences` is
derived from the raw prompt, so references survive redaction), and well-known
token shapes and environment secret values become `[REDACTED]`. Secret-named
environment variables match on whole or `_`-delimited segments (`KEY`,
`SECRET`, `TOKEN`, `PASSWORD`/`PASSWD`, `CREDENTIAL`, `PRIVATE`, `AUTH`, `DSN`,
`CONNECTION`), so benign names such as `AUTHOR`, `DATABASE_URL`,
`OAUTH_ISSUER`, `TOKENIZER`, and `MONKEY` are not treated as secrets. Local
`source` is `realpath`-
confined to the process cwd, the sandbox root, or
`CREATOR__CONSOLE__SOURCE_ROOTS`; symlinks and non-regular entries are rejected
rather than followed or skipped. A `registry` must be an `http(s)` URL without
embedded credentials and must not target a literal loopback, private,
link-local, or metadata host.

The two console models (`CreatorRequest`, `CreatorAuditEvent`) are persisted but
kept off the generated CRUD routes, so `/creator/requests` and its stages are the
only write path and the audit trail stays append-only. Removing the plugin (or
`POST /plugins/:id/disable`) unwinds the controller, models, and pipeline wiring;
installed plugins stay installed.

### Patch overlay

At boot the server reads `~/.decaf-harness/harness.patch.json` (disable with `patchPath: false`). The overlay can append prompt sections, merge settings values, and enable/disable plugins; an invalid overlay raises a `HarnessPatchError` (400) and the server refuses to boot with it. Its `plugins.enable`/`plugins.disable` lists are folded into the effective boot allowlist `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable` before `activateAll()`, so disabled-wins precedence applies before activation; `plugins.disabled` remains the immutable operator kill-switch and the prompt/settings payload applies after activation.

## AI plane: providers, routing, and cost

The AI-specific layer is harness-owned (`src/backend/core/ai` and `src/backend/core/cost`); it is
never part of `integrations`. It adds provider/model/pricing metadata, a
routing-and-fallback resolver, and a per-call cost ledger on top of the existing
`BaseLlmService`/`LlmClient.stream` seam.

### Providers

Providers are described with `@llmProvider(...)` and published to `GET
/plugins/ui-contributions` as `llmProviders`. The harness ships `deepseek`,
`openai`, and `mock`; a plugin adds one through `ctx.registerLlmProvider`. A
provider declares `id`, `models`, optional `defaultModel`, `baseUrl`, `order`,
and a `settings` field list. Secret-typed settings never carry a default or
placeholder; store a secret as a `credential:` reference (resolved by the
credentials layer), never as a plain setting value.

**The CLIs installed on this computer.** The Providers settings screen has a
CLIs tab (`plugins/providers/src/cli`): the `claude` CLI (Claude Code) is
offered like any provider, with its own profiles — one per login of the user,
the computer's own login is `terminal` — its model list and its quota
(`GET /cli/:id/usage`). A conversation that names a CLI runs the program on the
machine under the approval mode of the chat, with one process kept open per
conversation, and its usage joins `GET /usage/accounts` while the CLI is on.

### Onboarding a custom provider (`pdm.ai` example)

The `providers` plugin mounts the `/providers` REST surface (only while the
plugin is enabled) and the Providers screen. User-managed provider ids are
2–63 characters long, start with a lowercase letter, contain only lowercase
letters, digits, dots, hyphens, or underscores, and are lowercased — dots are
allowed, so `pdm.ai` is valid; the built-in ids (`deepseek`, `openai`, `mock`,
or any already-registered id) cannot be user-managed. A `baseUrl` must be an
`https://` origin with no embedded credentials, query string, or fragment.
Descriptor fields — including `label`, `baseUrl`, `models`, `defaultModel`,
`enabled`, and `order` — are validated before any credential provisioning:
invalid `POST /providers` or `PUT /providers/:id` requests are rejected (`400`)
before the secret store or credential bindings are touched, so a rejected
update leaves the stored row, secret, and binding unchanged.

Worked example — onboard `pdm.ai` against its OpenAI-compatible router at
`https://router.example.com/v1`. Use a model id exposed by that router for
`MODEL_ID_FROM_PDM_AI` and your own key for `REPLACE_WITH_PDM_AI_API_KEY`;
never commit or paste a real key into docs or logs:

```bash
export HARNESS__SECRETS__KEY_SECRET="$(openssl rand -base64 32)" # or accept the generated key file
export HARNESS__LLM__PROVIDER=mock # deterministic boot provider; pdm.ai becomes the persisted default below
PLUGINS__ENABLED__0=@decaf-ts/harness-providers \
  node bin/harness.cjs web

curl -sS -X POST http://127.0.0.1:PORT/providers \
  -H 'Content-Type: application/json' \
  -d '{
    "id": "pdm.ai",
    "label": "pdm.ai",
    "baseUrl": "https://router.example.com/v1",
    "models": ["MODEL_ID_FROM_PDM_AI"],
    "defaultModel": "MODEL_ID_FROM_PDM_AI",
    "apiKey": "REPLACE_WITH_PDM_AI_API_KEY"
  }'

curl -sS -X PUT http://127.0.0.1:PORT/providers/default \
  -H 'Content-Type: application/json' \
  -d '{"provider":"pdm.ai","model":"MODEL_ID_FROM_PDM_AI"}'

curl -sS -X POST http://127.0.0.1:PORT/providers/pdm.ai/test
```

The provider response persists only a reference and a credential-state flag,
for example `"credentialRef": "${credential:HARNESS_PROVIDER_70646D2E6169_API_KEY}"`
and `"hasCredential": true` — never the submitted key. The reserved secret name
is `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY`: the middle
segment is the provider id's UTF-8 bytes as uppercase hex, with no punctuation
normalization (dots, hyphens, and underscores stay distinct), so `pdm.ai`
derives `HARNESS_PROVIDER_70646D2E6169_API_KEY`. A `credentialName` supplied
with raw key material must equal that derived name; a caller cannot rename or
claim another provider's secret, and raw key material is rejected as a name.
Provider-owned bindings are also checked on every resolution, so another
provider cannot borrow the namespace.

Credential handling through the write paths (`POST /providers`,
`PUT /providers/:id`, `PUT /providers/:id/settings`):

- Raw `apiKey` is accepted on write only; it is encrypted via the harness
  secret store through `BundleContext.secrets` and stored under the provider's
  reserved name, with an organization credential binding owned by that
  provider. A non-empty `apiKey` on update rotates the stored secret; a
  rejected patch leaves the existing row, secret, and binding unchanged.
- Supplying both `apiKey` and `credentialRef` is rejected (`400`). An `apiKey`
  containing a `${credential:NAME}` or `secretRef:NAME` token is treated as a
  reference and bound instead of stored as key material. A supplied
  `credentialRef` must resolve to a scoped binding owned by this provider or to
  a name in `HARNESS__PROVIDERS__ENV_CREDENTIALS`, or it fails closed.
- `PUT /providers/:id/settings` takes `{ "values": { ... } }` (optionally
  `model`/`defaultModel`, `label`, `baseUrl`, `models`, `enabled`, then
  `apiKey`). An empty `apiKey` clears the credential; on `PUT /providers/:id`,
  `credentialRef: null` or `""` also clears it. Clearing deletes the
  provider-owned secret and binding after the update succeeds.
- `DELETE /providers/:id` removes the row, secret, and binding, clears a
  persisted default that pointed at the provider, and returns
  `{ deleted: true, providerId, sessionsPinned }`; sessions pinned to the
  removed provider are reported, not silently reassigned. Disabling a provider
  (`enabled: false`) or disabling the plugin keeps the persisted row and
  credential.
- `PUT /providers/default` validates `{ provider, model? }` against the
  registered catalog, persists the selection, and replays it on boot; new
  sessions without an explicit `model`/`provider` use the resolved default.
  Disabling a provider or dropping its selected model clears an invalid
  persisted default.
- `POST /providers/:id/test` calls only the stored base URL plus `/models`
  (https only, no redirects, 8 s timeout) through the central egress policy,
  which blocks private, loopback, link-local, and metadata targets unless the
  host is operator-allowlisted in `HARNESS__PROVIDERS__ALLOWED_HOSTS`. The
  result reports `{ ok, providerId, url, status?, latencyMs, models?, reason?,
  timedOut? }` and never returns the key or the raw provider body.

| Route | Method | Purpose |
|:--|:--|:--|
| `/providers` | `GET` / `POST` | List persisted custom providers / add one (with optional `apiKey`, `credentialRef`, or `credentialName`) |
| `/providers/default` | `GET` / `PUT` | Read / set the persisted default provider and model (`{ provider, model? }`) |
| `/providers/:id` | `GET` / `PUT` / `DELETE` | Read, partially update, or remove one custom provider |
| `/providers/:id/settings` | `PUT` | Settings-form save (`{ values: {...} }`); empty `apiKey` clears the credential |
| `/providers/:id/test` | `POST` | Run the SSRF-guarded, secret-safe connection test |

`GET /ai/providers` lists the registered providers and the one the environment
configures. The `custom` provider lists only its configured model
sources (trimmed, deduplicated, configured first) and has no catalogue default;
the active provider descriptor carries `active: true` while every other
descriptor omits it. Generated `/secrets` CRUD and statement routes are
suppressed by default (`controllerExposure.Secret = false` in
`src/backend/server/module.ts`), so stored API keys are not exposed through generic
model routes; manage them through the routes above and credential bindings,
which return reference tokens only.

### Per-request LLM credentials

A provider can take its key from the scoped credential-binding hierarchy instead
of one fixed secret. Configure the provider key as a `${credential:KEY}`
reference, for example `HARNESS__LLM__API_KEY=${credential:OPENAI_API_KEY}`, and
store the actual value where the secret store can read it. Resolution tries the
encrypted provider secret store first; only a not-found result falls back to
`process.env`, and only when the name is listed in
`HARNESS__PROVIDERS__ENV_CREDENTIALS` (comma-separated). Any other store error
is re-thrown unchanged, and a missing name that is not allowlisted fails closed
with a `ConfigurationError` instead of reading the environment. To keep an
operator-managed environment key working, list it explicitly, for example
`HARNESS__PROVIDERS__ENV_CREDENTIALS=OPENAI_API_KEY`. The binding's `secretRef`
is a reference token (`secretRef:NAME` or `${credential:NAME}`), never the
secret itself; every view and response echoes the token only.

At boot the reference is resolved once against the default organization
(`DEFAULT_ORGANIZATION_ID`, `organization`). If no binding or secret exists yet
(`BINDING_NOT_FOUND` / `CREDENTIAL_NOT_FOUND`), the lookup is deferred instead of
aborting the server: the harness still boots — the same way on `fs` and RAM
persistence, because the model repositories are attached to the active adapter
before boot — and each request resolves the reference for its own scope and
fails closed (`LlmCredentialError`) while the secret is still unresolved. Genuine
configuration errors still fail at boot: a missing resolver
(`CREDENTIAL_RESOLVER_MISSING`), any other resolution failure
(`CREDENTIAL_RESOLUTION_FAILED`), or a reference that resolves to an empty value
(`CREDENTIAL_REFERENCE_UNRESOLVED`). Create an organization-level binding (or use
a plain, non-reference key) to give unscoped requests a baseline before enabling
per-project or per-workspace overrides. A plain `apiKey` bypasses scoped
resolution entirely.

```bash
# organization-level baseline (default tenant)
curl -X POST http://127.0.0.1:PORT/credentials \
  -H 'Content-Type: application/json' \
  -d '{"key":"OPENAI_API_KEY","secretRef":"secretRef:OPENAI_API_KEY","provider":"openai"}'

# project override (the project must already exist)
curl -X POST http://127.0.0.1:PORT/projects/PROJECT_ID/credentials \
  -H 'Content-Type: application/json' \
  -d '{"key":"OPENAI_API_KEY","secretRef":"secretRef:PROJECT_OPENAI_KEY","provider":"openai"}'

# workspace override (the workspace must already exist)
curl -X POST http://127.0.0.1:PORT/workspaces/WORKSPACE_ID/credentials \
  -H 'Content-Type: application/json' \
  -d '{"key":"OPENAI_API_KEY","secretRef":"secretRef:WORKSPACE_OPENAI_KEY","provider":"openai"}'

# show the binding that wins for a project
curl 'http://127.0.0.1:PORT/projects/PROJECT_ID/credentials/OPENAI_API_KEY/effective'
```

| Route | Method | Purpose |
|:--|:--|:--|
| `/credentials`, `/projects/:projectId/credentials`, `/workspaces/:workspaceId/credentials` | `GET` / `POST` | List / create credential bindings at organization, project, or workspace scope |
| `/credentials/:id` | `GET` / `PATCH` / `DELETE` | Read, update, or delete one organization binding |
| `/credentials/:key/effective`, `/projects/:projectId/credentials/:key/effective`, `/workspaces/:workspaceId/credentials/:key/effective` | `GET` | Resolve the effective binding and its winning scope |
| `/scoping/effective/credential/:key` | `GET` | Resolve a full `organizationId`/`projectId`/`workspaceId` selector |

A request selects the binding with its credential scope: `POST /agents/runs`
accepts `projectId`, `workspaceId`, and `organizationId` in its body, and
`AgentTurnOptions` accepts the same fields. A routed task forwards its
`projectId` into the agentic run. Resolution walks project → workspace →
organization inside the request's tenant; the project's assigned workspace is
used unless the request names one explicitly. With no scope, the process-wide
default-org key is used.

If the named project or workspace does not exist inside the default tenant
(`SCOPE_NOT_FOUND`), the resolver falls back to the default-org key, but only
within that same tenant. A request that names a different organization fails
closed instead of borrowing the default tenant's binding. A missing binding or
unreadable secret (`BINDING_NOT_FOUND`) is not an unknown scope, so it fails
closed with `LlmCredentialError` rather than silently using another key.
`organizationId` here is caller-asserted: it scopes credential selection but is
not an authentication or multi-tenant authorization boundary.

### Routing and fallback

`LlmRoutingService` (`harness-ai-routing`) resolves a model role
(`primary` | `cheap` | `fallback`) by merging policies in `global → agent →
block` order and then falling back to defaults. Configure it in-process:

```ts
const routing = Service.get<LlmRoutingService>("harness-ai-routing");
routing.registerProvider({ id: "openai", models: [{ provider: "openai", model: "gpt-5-mini" }] });
routing.setGlobalPolicy({ primary: { provider: "openai", model: "gpt-5-mini" } });
const release = routing.registerAgentPolicy("agent-1", { cheap: { model: "gpt-5-mini" } });

const { result, selection, triggers } = await routing.executeWithFallback({
  requestedRole: "primary",
  sessionId,
  execute: (sel) => llm.stream(/* ... */),
});
```

`executeWithFallback` walks `primary → cheap → fallback`, and on each handoff
records an `LlmFallbackTrigger` (reason `rate-limit` | `unavailable` | `error` |
`manual`, provider detail redacted) on the `ai/fallback` bus channel and as a
durable `ai/routing-fallback` session event. The built-in `ai` bundle mounts the
service; it does not hard-code a policy.

### Cost

`CostService` (`harness-cost`) folds `assistant/message` session events into one
`CostRow` per model call, attributing project/task/agent/run/session/step and
provider/model, and computing costs from the registered price catalog. Read it
over HTTP:

```bash
curl 'http://127.0.0.1:PORT/ai/cost'                                     # CostRow[], in memory
curl 'http://127.0.0.1:PORT/ai/cost?sessionId=S'                         # one session
curl 'http://127.0.0.1:PORT/ai/cost/totals'                              # aggregate totals
curl 'http://127.0.0.1:PORT/ai/cost?from=2026-12-01&to=2026-12-31'       # saved calls of those days
curl 'http://127.0.0.1:PORT/ai/cost/days?from=2026-12-01&to=2026-12-31'  # tokens and cost of each day
curl 'http://127.0.0.1:PORT/ai/cost/estimate?sessionId=S&provider=P&model=M'  # about what the next call costs
curl 'http://127.0.0.1:PORT/ai/cost/estimate?taskId=T'                   # about what is left of the task graph
```

`GET /ai/cost/estimate` answers one of two things and refuses `400` when neither scope is complete
or both are sent. With `sessionId`, `provider` and `model` it answers `{ known, amount?, currency? }`
(`CostReportService.nextCall`): the last call of the session (input, output, cache read, cache
write) at the price registered for the chosen provider and model, output taken as the mean of the
last ten calls of the session; cache tokens use their own rate only when the last call was the same
provider and model and the rate is set, else they count as input. With `taskId` it answers the
`CostProjection` of `projectCost` (`{ known, spent, left?, currency?, counted, uncounted }`), the
same number the Graph view shows; an unknown task is `404`. The Workspace composer footer reads the
first once a session opens, when the model changes and when a turn ends (`Next message: about
$…`, hidden while unknown), and the board drawer reads the second when a task opens (`Left to
spend, about $…`, hidden when the task ended).

Every call is saved in `harness_cost_rows` and survives a restart. Without
`from` and `to`, `/ai/cost`, `/ai/cost/totals` and the budget answer only what
was called since the server started. A day is a local day of the server. Or
in-process via `CostService.rows()` / `totals()` / `saved()` / `days()`. Cost is an observer: it
never throws into a run, recording its own failures for `errorsSeen()`.

The Usage screen exports the same rows as CSV or JSON. CSV cells are
formula-neutralized: a value that starts with `=`, `+`, `-`, `@`, a tab, or a
carriage return (after optional whitespace) is prefixed with a single quote,
and values containing quotes, commas, or newlines are quoted and escaped. A
model, provider, or attribution value therefore cannot become a live
spreadsheet formula when the export is opened in Excel or Sheets.

**What is left at a provider.** `GET /usage/accounts` answers, for every enabled
provider with a known host, the balance and the renewal windows the provider's
host exposes (`plugins/usage`, one reader by host). A host without a reader is
`unsupported` and is never contacted; a provider that never answers is
`unavailable`, and an answer without the number a reader needs is `unreadable`
instead of a silent 0. No key ever leaves the providers plugin.

```text
HARNESS__AI__COST=false     # disable cost collection; runs keep working
```

**Budgets and caps.** `BudgetService` persists a company or project budget in
the settings document (`values.budget`) and folds the cost ledger into an
effective view (`src/backend/server/models/budget.model.ts`). A limit is of the
present local month, in the currency of the layer: only calls of that currency
count, and the amounts of the other currencies of the month are named in
`uncounted`, never added. A layer may also carry `daily`, a limit of the
present local day compared with `hardStopThreshold`. `GET /ai/budget` returns
`scope`, `projectId`, `limit`, `daily`, `currency`, `warningThreshold` and
`hardStopThreshold` (fractions of the limit), `providerCaps`, `agentCaps`,
`perRun`, `perTask`, `onCap`, `askAbove`, `cheaperAtAlert`, `spent`,
`spentToday`, `spentCurrency`, `warningAt`/`hardStopAt`, `usageRatio`, a
`state` (`unset` | `ok` | `warning` | `hard-stop`), `dailyState`, `month`
(`YYYY-MM`), `callsWithoutPrice`, `uncounted`, per-provider usage (cap,
spend, ratio, state) and `agentUsage` (agent id, cap, spend, state), in the
same order. A month limit is `hard-stop` when the spend reaches the
limit; `daily` and provider caps use `hardStopThreshold`. `warningAt` and
`hardStopAt` stay the markers `limit` × threshold. Pass `?scope=project&projectId=…` (or `scopeId=…`) for a
project layer; the default is the company layer. `agentCaps` maps an agent
profile id to a monthly amount; `perRun` caps one run, `perTask` caps each
task that carries no `budgetUsd`/`budgetTokens` (it and every task below it,
by USD spent); `onCap` is `stop` (default) or `ask`; `askAbove` (a money amount
of the layer's currency) and `cheaperAtAlert` (a boolean, default false) belong
to the effective layer. `perRun`, `perTask`, `onCap`, `askAbove`
and `cheaperAtAlert` come from the project layer when it sets them, else from
the installation; `agentCaps` adds both: the project one counts the project's
calls, the installation one counts all.

```bash
curl 'http://127.0.0.1:PORT/ai/budget'
curl 'http://127.0.0.1:PORT/ai/budget?scope=project&projectId=P'
curl -X PUT 'http://127.0.0.1:PORT/ai/budget' \
  -H 'Content-Type: application/json' \
  -d '{"limit":250,"currency":"USD","warningThreshold":0.8,"hardStopThreshold":1,"providerCaps":{"openai":100}}'
```

`PUT /ai/budget` validates the update (limit greater than zero or `null` for
none, three-letter currency, `0 < warningThreshold <= hardStopThreshold`,
non-negative per-provider caps, `daily`, `perRun`, `perTask`, `askAbove` greater
than zero or `null` to take them out, `agentCaps` a map of agent id to an
amount greater than zero that replaces the whole list, `onCap` `stop` or `ask`,
`cheaperAtAlert` a boolean), persists it, and returns the recomputed view. A
body with a field other
than `scope`, `projectId`, `limit` and `currency` may leave out `limit` and
`currency`, which keep the stored values. The Usage screen's **Budgets** tab
and its **Change** window write through this route and re-populate from the
response; the budget meter, thresholds, and provider limits on the page read
`GET /ai/budgets` (the installation and project layers and the alerts), not a
fixture or hard-coded value. A cap that is reached now
stops the work before the next model call: the agent loop dispatches
`agent/provider-call` before each provider call, `BudgetGate` asks
`BudgetService.check` for the task (its own caps, then `perTask`), the run
(`perRun`), the agent, the provider, the project and the installation caps (the
layer caps are of the present local month, and then the `daily` of the day; a task
cap counts the task and every task below it, by money in USD or by tokens) and
throws `BudgetReachedError` (`402`) naming the cap; the task settles blocked
waiting for the person, and raising the cap and using Retry goes on in the same
conversation. With `onCap: "ask"` (capped per task or run, and from the
provider, project and installation layers) the call instead asks the person in
the conversation (`budget_continue`, "Go on over the limit until the end of
this turn"); allowed, the turn goes on without another check; denied,
unavailable or a limited device, it stops as above; a stop of the person ends
the question and the turn and does not block the task. A limit that asks lets
the task start, and its first call asks. Independently of a reached limit, with
`askAbove` in the effective layer (the project one when it sets it, else the
installation) and an estimate of the next call above it in the same currency,
`BudgetGate` asks the person before the call ("This request may cost about
$…"); allowed, the turn goes on until it ends, denied stops the task as a cap
with that reason, and aborting the turn sends no call. `CostReportService.nextCall` is
what it reads; the same answer is on `GET /ai/cost/estimate?sessionId=…`. With `cheaperAtAlert` on and the
installation, project, provider or agent limit in `warning`, the agent loop
dispatches `agent/provider-route` and `BudgetGate` names the first reserve of
the turn that costs no more in the same currency and whose provider gives no
stop; that step uses it as its first model, records a `budget` routing
fallback, and falls back to the agent's model when it fails. A consult of a
called agent is not blocked: it ends `done` with
`The agent stopped: <budgetText>` and wakes the conversation that asked. A task
cap is `budgetUsd` or `budgetTokens` of the task, set
through `PATCH /tasks/:id` (`null` clears it). With `HARNESS__AI__COST` off
nothing is counted, so no cap holds. A workflow block that calls a model
directly goes through `WorkflowService.useCallGate`, which asks the same
`check` (run, project, provider, agent) before each call, reserves included; a
stop, also one that asks, fails the block with the budget text and no reserve
is tried. Model fallback editing stays in the
`/routing` editor, which the budget editor's fallback action opens.

**Telling once, remembering and going on.** `BudgetWatch`
(`src/backend/server/services/BudgetWatch.ts`, started and stopped with the server) listens to
`cost/row`: many calls of one tick make one look at the installation layer and at the layers of
the projects of those calls. For each limit in `warning` or `hard-stop` (`limit`, `daily`,
`provider:<id>`, `agent:<id>`) whose stored `alerted` value is another one, it stores
`<YYYY-MM or YYYY-MM-DD>:<warning or hard-stop>` in `BudgetLayer.alerted` through
`BudgetService.markAlerted` and then dispatches `budget/alert` `{ scope, projectId?, name, limit,
state, ask }`; a stop between the two loses a message and never repeats one. A warning after a
hard-stop in the same period is not told, and `PUT /ai/budget` takes out of `alerted` the keys
whose limit changed, so a raised or changed limit tells again. `alerted` is stored in the
settings document and is never answered by a route nor taken from a request. `GET /ai/budgets`
answers `{ company, projects, alerts }`: the installation view, every project layer with a limit
of any kind (`projectId`, `name`, `archived`, `view`) and the alerts `{ scope, projectId?, name,
limit, label, spent, cap, currency, state }` with `hard-stop` before `warning` and then the
larger share of the limit first; `label` is the provider or agent name, else empty. A limited
device may read `GET /ai/budgets`; `PUT /ai/budget` stays `403`. `PUT /ai/budget` stores the
layer, then records a `budget` change row (`ChangeLogService`: `by` `person` or
`device:<label>`, `subject: "budget"`, `subjectId: "company"` or the project id, `action:
"update"`, and only the fields that changed as `before`/`after`; a change-log failure is logged
and the answer stays `200`) and dispatches `budget/changed`. On `budget/changed` and at the next
local midnight (one `setTimeout`, `unref`, armed again each time), `BudgetWatch` calls
`resumeWaiting`: each task in `todo` with `waiting.on: "budget"` is tried again by priority
and then age through `flow.retry(id, { by: "program" })`; a task still stopped by a reached limit
answers `TaskTransitionError` and stays, and a `blocked` task is not touched. The update item
`Budget` (`BUDGET_UPDATES`, id `all`, `BudgetSource`) calls `changed()` once per tick on
`budget/changed` or `budget/alert`, so a page reads `GET /ai/budgets` again. `budget/alert` is
also a notice (`BudgetNotice { type: "budget"; scope; name; limit; state; ask }`) on the notices
stream of the tab; the usage plugin shows it as a toast while it is on (`warn` for `warning`,
`error` for `hard-stop`, texts `harness.ai.usage.alert.*`).

### Usage and budgets

Usage (`/usage`, and the Usage section of the settings) draws five tabs: **Overview** (calls, names, budgets and provider
accounts; period 7, 14, 30 or 92 days and provider filter; budget line; provider limits; tree by project, task and
agent), **Conversations** (cost of each conversation, most expensive first, by page, and the calls of an opened one),
**Agents** (calls, tokens, cost, finished tasks, cost of each finished task, tries again and what they cost, with the
monthly cap of the agent), **Budgets** (every limit of the installation or of a project, projects at alert first, and
the changes of `GET /changes`) and **Statement** (one month by project and currency, with billing code and totals).
The **Change** window sends `PUT /ai/budget` with only the changed fields; an alert over the tabs names the worst limit
at alert or reached, and the usage plugin also shows one toast per alert while it is on. The composer footer and the
card drawer of a task read `GET /ai/cost/estimate`: about what the next message costs, or what is left of the task graph
from the mean cost of finished tasks of the same agents.

A limit is of the present local month, in the currency of its layer; there are six scopes:

| Limit | Scope | Counts |
| --- | --- | --- |
| installation (`scope=company`) | every call | its `limit` of the month and its `daily` of the present local day; every `providerCaps` entry |
| project (`scope=project&projectId=P`) | the calls of the project | its `limit` of the month and its `daily` of the local day; every `providerCaps` entry of the project layer |
| provider (`providerCaps[id]`) | the calls of that provider | the present local month |
| agent (`agentCaps[id]`) | the calls of that agent profile id | the present local month; the project cap counts the project's calls, the installation cap counts all |
| task (`budgetUsd`/`budgetTokens`, or `perTask` when the task has neither) | the task, every task below it and its whole life | money in USD or input plus output tokens; the nearest task in the chain wins, money before tokens |
| run (`perRun`) | one run (one message and all done to answer it, or one run of an agent or workflow) | the calls of that run, whatever their day |

`perRun`, `perTask`, `onCap`, `askAbove` and `cheaperAtAlert` come from the project layer when it sets them, else from
the installation layer.

What happens at each: the layer limits (month, day, provider and agent caps) are `warning` at the warning threshold
(default 80%) and `BudgetWatch` tells each open page once (remembered in `BudgetLayer.alerted`, told again only in
another month or day or after the limit changed); task and run caps stop at their limit with no alert; with
`cheaperAtAlert` on, an agent uses its first reserve model that costs less in the same currency and whose provider gives
no stop. At the end (the month limit at 100%; `daily`, provider and agent caps at `hardStopThreshold`, 100% by default;
task and run caps at their limit) no further call is made in a conversation, a task or a workflow block. With
`onCap: "stop"` (default) the task settles blocked waiting for the person and the call fails with `BudgetReachedError`
naming the cap; raising the limit and pressing Retry goes on in the same conversation. With `onCap: "ask"` the person is
asked in the conversation (`budget_continue`, "Go on over the limit until the end of this turn"); allowed, the turn goes
on until its end; denied, unavailable or from a limited device it stops as above; a stop of the person ends the question
and the turn without blocking the task. A cap written on the task itself never asks, and a workflow block that calls a
model directly stops even when the layer asks (there is no conversation to ask in). A consult of a called agent ends
`done` with `The agent stopped: <budgetText>`. With `askAbove` in the effective layer and an estimate of the next call
above it in the same currency, `BudgetGate` asks before the call ("This request may cost about $…"); allowed, the turn
goes on until it ends, denied stops the task with that reason, aborting makes no call. When a limit is raised, or a new
local month or day begins (one timer at local midnight), tasks in `todo` waiting for the budget are tried again by
priority then age; a `blocked` task stays. Each change stores who (`person` or `device:<label>`), when, and the fields'
before and after in `harness_changes`; pages are told through the update item `Budget`.

Order in which the limits are asked before a call (`BudgetService.check`): the task of the call and then the tasks above
it (nearest first: its own money cap, then its tokens, then `perTask`), the run, the agent (project cap before the
installation cap), the provider (installation cap before the project cap), the project layer (month then daily) and the
installation layer (month then daily). The first cap reached is the one named.

What is not counted: calls outside the present local month or day (a run cap is not cut by the day or month); calls in
another currency than the layer's (named in `uncounted`, never added to the amount of the limit); the unknown price of a
call with no full known price (counted in `callsWithoutPrice`; the amount it reports is still added); calls of another
scope; a row with no project takes the project of its task; a task's money cap counts only USD rows. With
`HARNESS__AI__COST=false` nothing is counted, so no limit holds.

### Evals and prompt evaluation

The eval plane is a core service (`src/backend/core/eval/EvalService.ts`, service key
`harness-evals`) with a REST surface mounted at `/evals` and the Phase-2
`@decaf-ts/harness-evals` screens:

| Route | Method | Purpose |
|:--|:--|:--|
| `/evals` | `GET` / `POST` | List suites (optional `?projectId=`) / create a suite |
| `/evals/:id` | `GET` / `PATCH` / `DELETE` | Read / update / remove a suite |
| `/evals/:id/cases` | `GET` / `PUT` | List the frozen dataset / replace it and freeze a new revision |
| `/evals/:id/run` | `POST` | Run one suite against its pinned dataset revision |
| `/evals/:id/runs` | `GET` | List a suite's runs |
| `/evals/runs/:runId` | `GET` | Read one run (pass rate, weighted score, gate verdict) |
| `/evals/runs/:runId/results` | `GET` | Per-case grader scores and reasons |
| `/evals/prompt/compare` | `POST` | Run the prompt-variant × model comparison on a frozen dataset |

One run or comparison accepts at most **500 cases**; a comparison also accepts
at most **20 prompt variants** and **5 model ids** per variant/comparison. A
comparison also caps the combined fan-out at **2000 provider invocations**
(summed before any provider call) and runs it under a **120000 ms (2 minute)**
wall-clock budget; exceeding a count is a `400` (`EvalError`) before any model
call, and an over-budget comparison stops with `504`. Freezing a dataset enforces
the **500-case** cap before it deletes the previous revision, so a rejected
freeze leaves the existing dataset intact; it also rejects any case
`input`/`expected`/`output` over **20000 characters**, more than **50 tags**, or
a tag over **120 characters**. Regex graders are bounded: a client-supplied
pattern is capped at **2048 characters** and the candidate output at **4096
characters** (`MAX_REGEX_ACTUAL`). Patterns with nested quantifiers, quantified
alternation, or backreferences (at any paren depth), or with more than **3**
sequential unbounded quantifiers (`*`, `+`, `{n,}`), are rejected as unsafe
before compilation. Every remaining pattern executes in a dedicated worker
thread under a hard **50 ms per-test timeout** (`REGEX_TIMEOUT_MS`); a timeout
is graded unsafe (score `0`) with reason `regex execution timed out after 50ms
(bounded worker)`, and an invalid pattern with `invalid regex: ...`, so no
pattern can block the Node event loop. Run and comparison errors are passed
through the shared secret-redaction helper before they are stored or returned.

### Screens and plugins

Providers, Runners, and Usage are composable plugins
(`@decaf-ts/harness-providers`, `@decaf-ts/harness-runners`,
`@decaf-ts/harness-usage`), each contributing one `page` contribution
(`/providers`, `/runners`, `/usage`). The providers screens belong to the
providers plugin (`plugins/providers/src/ui`), the runners screen to the runners
plugin (`plugins/runners/src/ui`), and their pre-merge host routes are not mounted
in the merged `AppRoutes`; the usage screens belong to the plugin
(`plugins/usage/src/ui`) and show at `/usage` and in the Usage section of
Settings. The `/providers`, `/runners`, and `/ai/cost|budget` APIs remain.
Providers and Usage are on by default. Enable
them through the allowlist or patch overlay:

```text
PLUGINS__ENABLED__0=providers
PLUGINS__ENABLED__1=runners
PLUGINS__ENABLED__2=usage
```

**Disable semantics.** Removing the `usage` plugin removes the Usage page;
`HARNESS__AI__COST=false` also stops cost collection. Neither disables model
runs or routing/fallback. The `usageWidget` contribution kind lets a plugin add
widgets to the Usage screen, and `modelProvider`/`agentRunner` let it extend the
Providers/Runners listings.

### Migration notes

The AI plane is additive: the `BaseLlmService`/`LlmClient.stream` seam and the
`@llmProvider` contract are unchanged, and `@llmProvider` now rejects/purges
secret-typed defaults. `core/ai` and `core/cost` are exported from the package
root. No `integrations` or `as-graph` change is required, and `@ai-sdk` packages
remain optional peers of `harness`.

## Profiles and bundles

Built-in bundles:

| Bundle | Registers |
|:--|:--|
| `base` | Built-in tools, the skills filesystem provider and `skill` tool, the skill-catalog publisher, the `harness_plugins` and `harness_inspect` tools, prompt tool-schema provider, workspace/guard/source prompt sections, and the agent-loop step limit. No creator skills: those are contributed by the creator plugin packages |
| `llm-provider` | The built-in `@llmProvider` contribution (OpenAI) into the LLM catalog |
| `ai` | The AI plane: `LlmRoutingService` (`harness-ai-routing`) and, unless disabled, the `CostService` (`harness-cost`) observer |
| `web-app` | The SSE bridge and the web prompt section |
| `host-app` | The host shell, directory-picker, open-in-app, and plugin-inventory routes |

Built-in profiles:

| Profile | Bundles | Notes |
|:--|:--|:--|
| `base` | `base`, `llm-provider`, `ai` | Headless server: no SSE routes; AI plane mounted |
| `web` (default) | `base`, `llm-provider`, `ai`, `web-app`, `host-app` | Full web surface |
| `headless`, `desktop`, `sdk`, `acp`, `acp-app` | `base`, `llm-provider`, `ai` plus the profile-specific app bundle | Transport-specific carriers; all mount the AI plane |

Select with `HARNESS__PROFILE=base|web` or `startHarnessServer({ profile: "base" })`.

### Task folders and `.worktreeinclude`

A code task of a team works in its own worktree under the configured `worktreesPath`. Files that git ignores but the
work needs (a `.env` of the build, a local config) are copied into a new folder when the repository lists them in a
real `.worktreeinclude` file at its root, matching `.gitignore` syntax; only ignored regular files without a link in
their path are copied, up to 10 MiB each and 500 files, and a tracked file, a link or a path outside the folder is
never copied.

### Checks of a repository

A repository can name the commands that prove the work of a code task in
`.harness/checks.json`:

```json
{ "version": 1, "setup": "npm ci", "setupMinutes": 30, "checks": [{ "name": "types", "run": "npx tsc --noEmit", "minutes": 10 }] }
```

A file has at most 10 checks; `name` matches `/^[a-z0-9-]{1,40}$/` and is unique; `run` and `setup` have 1 to 2,000
characters; `minutes` is 1 to 60 (10 when absent) and `setupMinutes` 1 to 120 (30 when absent); unknown keys are
refused. The file is read only when it and its folder are real (no link) and up to 64 KiB. Its content is not run
until a person approves its SHA-256: with a file not approved (or changed) no check runs and the task waits, and the
drawer offers "See the checks" to read and approve them. Approving the file of the workspace folder stores the hash
on the workspace row (`harness_workspace_checks`); a task that changed the file is approved for its request only,
kept in the thread of the main task. Without a file the stored checks of the workspace run. With no setup configured
a folder with a `package.json` beside a lock file installs by `pnpm install --frozen-lockfile`, `yarn install
--frozen-lockfile` or `npm ci`, in that order; the setup never runs in the folder of the person. Each check runs
in the folder of the task, confined as a command of its conversation; a failure or timeout sends the check name and
its last 20 lines (each cut at 500 characters) back to the agent, three times at most. Each run (of a task or of a
person) also keeps a row with its result, duration and printed log (stdout then stderr, secrets scrubbed, the last
65,536 characters, marked `cut` when cut); the newest 20 runs of each check name and place stay. A person runs the
checks of a workspace by route, stops them, and reads the last result of each check, one page of the history and the
log of one run. A linked worktree without stored checks uses the stored checks of the main copy of its repository;
approving a changed file there gives the copy its own row and leaves the main one approved. The program suggests the
checks of a folder from its own files (`GET /workspaces/:id/checks/suggest`): the setup of the lock file, the scripts
`typecheck`, `lint`, `test` and `build` of a real `package.json` with the program of the lock file or `npm`, the
`test` and `lint` targets of a `Makefile` (`make-<name>` when the name is taken), and `pytest` named in a
`pyproject.toml`; a link, a file above 1 MiB or one it cannot read counts as absent, and it stores and runs nothing.
`POST /workspaces/:id/checks/file` writes what is stored into `.harness/checks.json` (two spaces, a final line break,
created with the flag `wx`; nothing stored, a `.harness` that is a link or not a folder, or an existing file, a link
too, is refused with `409`) and approves its SHA-256; the stored checks remain after the file is deleted. Routes: `GET`/`PUT
/workspaces/:id/checks`, `POST /workspaces/:id/checks/approve-file`, `GET /workspaces/:id/checks/suggest`, `POST
/workspaces/:id/checks/file`, `POST /workspaces/:id/checks/run`, `POST
/workspaces/:id/checks/stop`, `GET /workspaces/:id/checks/last`, `GET /workspaces/:id/checks/runs`, `GET
/workspaces/:id/checks/runs/:runId/log`, `GET /tasks/:id/checks` and `POST /tasks/:id/checks/approve`.

Settings > Checks (`/settings/checks`, group AI and agents) is the page of the stored checks: choose a workspace in
the filter line, read each check with its minutes, last result and last run time, add, edit or remove a check and edit
the setup, Run all, Stop a run and open the log of a run. "Suggest" lists what the folder's own files suggest (setup and
checks) and "Use them" stores it. The `.harness/checks.json` card writes the stored checks into the file (and
approves its hash) or approves the file on screen. When the workspace has a file, the page shows the file's checks
read-only: Suggest and Add are off and nothing runs until the file's hash is approved. A link to the workspace copy
says which workspace owns the shown checks. A save whose `updatedAt` is older than the stored one answers `409` and
the window says the checks changed meanwhile; a wider call asks for approval (`401`) and repeats once.

The Checks tab of the right panel of a Workspace (`workspaces.checks`, `sidebar.right.pane.tab`, order 120) shows the
checks of the folder of the conversation on screen with their last result, Run of each check and Run all (Stop while
they run): only Run and See the log in the menu of a row, why nothing may run when the file waits for approval or is
wrong, and a link to Settings > Checks with that workspace chosen. Its second card lists the runs of the workspace,
10 first, then "Show more" and the scroll, each with its date, duration, result and the title of its task (or that the
person ran it; the title is read once from the tasks of the workspace while the board plugin is on), and the log button
opens the whole kept log; no run hides the card, and with no check the tab offers the page. The workspace follows the
conversation: another one replaces the checks and the runs and closes a log window. A limited device reads the results
and the logs and gets `403` for Run, Run all and Stop. In the evidence of a card of the board, a check that keeps its run
has a log button after its badge: the window shows the whole log, says when its beginning was cut and when it printed
nothing; a run no longer kept (`404`) shows the last lines of the thread row and says the whole log is gone; another
task opening closes the window. `TaskEvidenceCheck.run` is the kept run the thread row names.

## Extending the harness

All extension points funnel through the bundle API described in [Plugins](#plugins):

- **Tools** — implement a `Tool` subclass and `ctx.tools.register(...)`.
- **Prompt sections and tool schemas** — `ctx.prompts.section(...)` and `ctx.prompts.tools(...)`.
- **Event listeners** — subscribe on `ctx.bus` and dispose via `ctx.effect`.
- **Persisted models** — `ctx.registerModel(Model)` to mount its generated REST routes live through the `PluginHttpRegistry` gateway (not in the static OpenAPI document).
- **Skill providers** — implement the `SkillProvider` contract (`discover`/`load`, optional `save`/`watch`) and `ctx.skills.registerProvider(...)`.
- **Services and seams** — `ctx.services.provide/resolve/require/replace`, reactive `inject`, and optional logical `scope` (`extend`/`isolate`); allowed core seams are replaceable, protected seams are refused.
- **Config** — manifest `config` schema with `ctx.config` and `ctx.onConfigChange(...)`; update at runtime via `update_config` or `POST /plugins/:id/config`.
- **Server surfaces** — `ctx.enableSse()` for plugins that stream live frames, and `ctx.registerController(...)` / `ctx.registerRoute(...)` to mount plugin HTTP surfaces live through the gateway (the terminal plugin's `/terminal/interactions` routes and the workflow plugin's `/workflow` controller use it; disable unmounts them). `enableSse()` is not for new code: what arrives by itself is a source of `harness-update-sources` (skill `harness-plugin`, `references/updates.md`).
- **Plugin UI** — ship Angular components compiled into the client build (never runtime-loaded), imported through `@decaf-ts/harness-core/ui/slots`, `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness-core/ui` and the core light entries (`/shell`, `/menu`, `/markdown`), or a plugin's own `/ui` entry (`@decaf-ts/harness-<id>/ui`); `src/ui` keeps only `stories/` and `testing/` (`@harness/stories/*`, `@harness/testing/*`). Register side-panel entries through `registerRightPanelEntry` of `@decaf-ts/harness-side-panel/ui/shell`, keep dynamic components in the Angular dynamic-component plumbing, and use the genui fence renderer (`@decaf-ts/harness-genui/ui`) as the generic model-emitted UI path.

Services follow the decaf conventions throughout: core `@service(...)` classes with trailing contextual arguments resolved via `logCtx(...)`, all failures as harness `BaseError` subclasses, and no `console.*`.

### Split view

Use Open in > Split view in a conversation menu or Alt+click a conversation to open it beside the current one. Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) or the pane close button closes the focused pane.
