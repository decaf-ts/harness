[![Banner](./workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# Decaf TS — AI Harness Package

`@decaf-ts/harness` is a client-server AI harness built on the decaf-ts stack: a `for-nest` backend, a `for-angular` frontend, and a framework-free, back-end-only core runtime (both sides share only `src/shared`). It reproduces the DeepSeek harness experience — session sidebar, conversation/chat with tool and reasoning rendering, composer, and settings — implemented with decaf services, decorated models, and injectable registries. LLM access goes through a pluggable provider seam (`deepseek`, an OpenAI-compatible `custom`, or a deterministic `mock`), durable sessions are an append-only event log over decaf persistence (filesystem or RAM), and the runtime is extended through bundles, profiles, and npm plugin packages.


![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=NPM&query=$.engines.npm&colorB=purple)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)



# AI Harness Package — Detailed Description

`@decaf-ts/harness` packages a complete agent-chat product on top of the decaf-ts building blocks. It is organized in shared contracts plus three runtime layers, plus a plugin system that extends all of them:

| Layer | Location | Responsibility |
|:--|:--|:--|
| Shared contracts | `src/shared` | Pure TypeScript shared by every layer: the harness `BaseError` hierarchy, `Session`/`SessionEvent` models and event-type registry, token/statistics projections, and the `@llmProvider` decoration surface. No `node:*`, `@nestjs/*` or `@angular/*` imports; published at `@decaf-ts/harness/shared` |
| Core runtime | `src/backend/core` | Framework-free, back-end-only runtime (server, CLI, SDK and plugin back ends): event bus, harness registry, append-only session log and state/projection folds, LLM seam, tool contract/registry/guarded pipeline, system-prompt assembly, agent turn/step loop, and the skill registry; the harness-owned AI plane (provider descriptors, pricing, global→agent→block routing/fallback, and the cost ledger) lives in `src/backend/core/ai` and `src/backend/core/cost`; the Studio agent-profile plane and the native typed-block workflow engine live in `src/backend/core/studio` and `src/backend/core/workflow` |
| Server | `src/backend/server` | `for-nest` application layer: HTTP routing, request-scoped decaf contexts, persistence boot order, SSE bridge, settings, and plugin/profile/patch composition; the `PluginHttpRegistry` gateway mounts plugin controllers, runtime routes, and plugin-model REST routes live |
| Client | `src/frontend`, `plugins/*/src/ui`, `src/ui` | `for-angular` Angular CLI application (`src/frontend`, outside the library program): AppRoutes (`/login`, `/home`, `/workspace`, `/usage`, `/settings`, `/settings/:plugin`), root shell regions, `@uislot` page models, workspace chat/transport, settings model renderer, and the side panel plugin's registry. The slot registry and outlet are `@decaf-ts/harness-core/ui/slots` (core plugin); screens live in their plugins (`plugins/<id>/src/ui`, `@decaf-ts/harness-<id>/ui`) and shared UI in `plugins/core/src/ui`; `src/ui` keeps only `agent/` (frozen), `stories/` and `testing/` |
| Plugins | `src/backend/plugins`, `plugins/*`, `harness-plugin-sdk` | Plugin manifest types, bundle loader, contribution catalog, and the built-in bundles/profiles; the 36 npm-workspace packages under `plugins/*` cover the parity capability plugins (`terminal`, `workflow`, `files`, `git`, `gen-ui`, `memory`, `modlens`), AI screens (`providers`, `runners`, `usage`), board/projects/workspaces/integrations (`board`, `board-jira`, `board-github`, `projects`, `workspaces`, `extensions-marketplace`, `inbox`, `audit`), Studio (`agents`, `studio-workflows`), creator, compliance/session helpers (`rewind`, `session-auto-resume`, `sandbox-bwrap`, `browser`, `evals`, `dummy`), the chat (`chat`), voice dictation (`voice`), hooks and webhook ingress (`hooks`, `webhook`), the open-in-app plugin (`open-in-app`, which owns its split button of the Workspace top bar), the side panel (`side-panel`, on and locked), and the standalone backend-only `office` package. The generic authoring SDK is `@decaf-ts/integrations/plugins/sdk` with the `create-decaf-plugin` scaffolder at `@decaf-ts/integrations/plugins/cli`; `harness-plugin-sdk` is a thin harness adapter that also owns the canonical `./skills` `BundledSkillProvider` |

## Design principles

- **Client-server first.** The backend is a `for-nest` module and the frontend is a `for-angular` application; Electron is a later carrier and nothing in the architecture blocks it.
- **The LLM is a service seam, not an adapter.** LLM access is a decaf `ClientBasedService` (`BaseLlmService`) with one adapter by protocol, `ChatCompletionsLlmService`, owned by `@decaf-ts/harness-providers`, and the offline `MockLlmService` (`mock`). Nothing is listed until a provider is added in Settings, AI providers, or set with `HARNESS__LLM__PROVIDER`, `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL`. The client transport keeps the AI-SDK-compatible message/stream vocabulary while SSE frames stay internal.
- **The AI plane is harness-owned and composable.** Provider descriptors, pricing, the `primary`/`cheap`/`fallback` routing resolver with recorded fallback triggers, and the per-call cost ledger live in `src/backend/core/ai` and `src/backend/core/cost` — never in `integrations`. The Providers, Runners, and Usage screens are contributed by the composable `providers`, `runners`, and `usage` plugins; the `providers` plugin also onboards custom OpenAI-compatible providers such as `pdm.ai`, storing submitted API keys encrypted at rest through the harness secret store and persisting only `${credential:...}` references plus a `hasCredential` flag (generated `/secrets` CRUD routes are suppressed by default). Provider descriptor fields are validated before credential provisioning, so an invalid write never touches the secret store or existing bindings. Disabling cost collection (`HARNESS__AI__COST=false`) removes cost collection while model runs keep working. `@ai-sdk` packages, when used, are optional peers of `harness` wrapped behind the existing seam; no `integrations` AI surface, no `as-graph` dependency, no mastra/dagster.
- **Studio and workflows are harness-native and versioned.** A workflow is a typed block graph of nine kinds executed deterministically, with immutable hash-addressed publishes, durable human gates, and per-block cost; Studio agent profiles are publishable, versioned content (`agent` blocks resolve them by id) with a one-shot test bench. Both live in `src/backend/core/{workflow,studio}` and are surfaced through `/agents`, `/workflows`, and the `agents`/`studio.workflows` plugins — never through `as-graph`. Human gates are fail-closed (explicit approve-only, with reserved/prototype block ids such as `constructor`, `__proto__`, and `toString` rejected by validation), resume is single-flight (a concurrent loser gets `409`), branch conditions and `{{…}}` interpolation resolve variable paths prototype-safely (a `__proto__`/`constructor`/`prototype` segment never reaches the object prototype), `/agents` and `/workflows` are the only validated write surface (generated model CRUD is disabled), and `AgentProfile.settings` is non-secret authoring metadata with secret-like keys redacted.
- **Durable, append-only sessions.** Conversations are a `SessionEvent` log written through the decaf `ModelService` stack. The log never updates or deletes an event row; live notifications ride the `EventBus` and the server republishes `session/*` and `agent/*` channels over SSE. A fresh data root starts with no prepopulated sessions or scopes; sessions persist their project/workspace scope and optional per-session settings. The merged client shell routes `/login`, `/home` (workspaces list), `/workspace` (topbar session tabs, sidebar, chat/composer, tabbed right panel), `/settings`, and `/settings/:plugin`; page parts are composed into shell regions with `@uislot` and the `@decaf-ts/harness-core/ui/slots` registry.
- **Onboarding API and workspace exploration.** Providers are configured over `POST /providers` with a raw API key accepted once and encrypted server-side (only `credentialRef` and `hasCredential` are returned); `GET /providers/default` supplies the default for sessions. Projects capture name, key, description, branch, and visibility; workspaces bind to canonical real folders on disk within the allowed-root policy (`HARNESS__WORKSPACES__ROOTS`; protected or outside paths and symlink escapes are refused with `403`) and can be assigned to a project; markdown/code/text and raster previews are served by the workspace APIs (the raw endpoint serves only raster formats, answers `415` for SVG and other types, and SVG is shown as code/text), and `@` file references plus all built-in tools are confined to the session's workspace folder and fail closed when that binding is missing or escaped.
- **Everything is extendable through bundles.** Tools, prompt sections, event listeners, persisted models, skills providers, and server surfaces are registered as reversible effects. Built-in bundles compose into profiles (`base`, `web`), and npm packages with a `decaf.plugin` manifest are loaded at boot by the plugin loader.
- **Configuration is immutable at runtime.** The server environment is defined once via `Environment.accumulate` with grouped `GROUP__KEY` overrides (`HARNESS__PORT`, `PERSISTENCE__ADAPTER`, ...) and only read afterwards.
- **Real persistence, real HTTP.** The filesystem adapter is the restart-safe default and RAM is the deterministic test adapter; integration tests drive real adapters over real HTTP loopback, and all failures are decaf `BaseError` subclasses from the harness error hierarchy.

The vendored `upstream/deepseek` tree is a reference-only copy of the original project used for visual comparison (`workdocs/comparison/`); no runtime, build, or source dependency points at it.

## Architecture and plugin development

> **Before creating or changing a plugin, use the project skills. This is mandatory, for people and for AI agents.**
>
> | Work | Skill |
> |:--|:--|
> | Any plugin: models, persistence, services, routes, tools, registration | [`harness-plugin`](./workdocs/ai/skills/harness-plugin/SKILL.md) |
> | Any screen, panel, menu or form | [`harness-ui-components`](./workdocs/ai/skills/harness-ui-components/SKILL.md) |
> | A settings page or settings model | [`harness-settings`](./workdocs/ai/skills/harness-settings/SKILL.md) |
> | Git plugin screens: components, tooltips, line marking, modal file viewer, flat list | [`harness-git`](./workdocs/ai/skills/harness-git/SKILL.md) |
>
> A feature with data and a screen needs both, read before the first file. The usual mistakes they prevent: a plugin with settings
> and no model, a second settings model where a field was enough, settings kept in a JSON file or in the browser, and a hand-made
> form for what the renderer draws from the model.

- [`workdocs/architecture.md`](./architecture.md) — shared contracts and the three runtime layers, boot order, persistence/SSE topology, and the plugin engine (manifest v2, loader, contribution catalog, slots, cross-plugin composition, trust model).
- [`workdocs/plugin-development.md`](./plugin-development.md) — the developer plugin API: package manifest, the generic `@decaf-ts/integrations/plugins/sdk` and its `@decaf-ts/harness-plugin-sdk` adapter, the `@decaf-ts/integrations/plugins/cli` scaffolder, `BundleContext`, extension points, CSS-only theming, lifecycle, testing, and the panel/slot model.

Code-adjacent references: `PARITY.md` §4.3 (validated extension surfaces and precedence), `src/backend/{core,server,plugins}/AGENTS.md`, and the module READMEs under `plugins/` (`plugins/core/src/ui/slots/README.md`, `plugins/core/README.md`).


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

- Node.js `^22.21.0 || >=24.9.0` (the terminal and the live image need `shouldUpgradeCallback`) and npm `>= 10` (see `engines` in `package.json`).
- A checkout of the `for-angular` repository on the branch `DECAF-26_newForAngular`. The new `@decaf-ts/for-angular` is not in production yet: the version on npm is the old one, so the client uses a local build of it (see [Installation](#installation)).

## Installation

From the `harness/` directory:

```bash
npm run init             # install, build the plugins and the library, write .env.local
npm run lib:sync         # build the new for-angular and link it here
npm run integrations:sync # build the local integrations checkout and copy it into node_modules
```

To install the dependencies only, use `npm ci` or `npm install`, or `npm run do-install` with the scaffold-managed `.npmtoken`. Run `npm run lib:sync` again after every install.

When a sibling `for-angular` checkout has matching installed `@angular/*` packages (for example in the decaf-ts workspace's local symlink farm), the `postinstall` hook (`npm run link:angular`) links `node_modules/@angular/<package>` to the sibling's packages so both trees resolve one physical `@angular/core`. Run `npm run link:angular` manually after an `--ignore-scripts` install or after the umbrella `npm run npm-link`. Installs without a sibling `for-angular` checkout are left unchanged. This links only `node_modules/@angular/*`; `@decaf-ts/*` dependencies always resolve from the npm registry. The same hook also points `src/frontend/node_modules` at the root `node_modules` so the Angular project resolves the single installed copy when it is absent after a fresh install.

> **Temporary: the new for-angular is not in production yet.** Until it is published, two things are needed:
>
> - **`legacy-peer-deps=true` in `.npmrc`.** The harness uses Ionic 9 and the published `for-angular` accepts only Ionic 8, so without this option npm stops with `ERESOLVE`. It is already set: do not remove it, and do not use `--force`, which runs npm out of memory.
> - **`npm run lib:sync` after an install.** npm puts the published `for-angular` in place of the link to the local build (`angular-lib/`). The command builds the `for-angular` checkout and links it again. It asks for the path of that checkout once and keeps it in `.env.local` (`DECAF_FOR_ANGULAR_DIR`). It also stops the server on port 4210: start it again.
>
> **Temporary: `npm run integrations:sync` until the integrations egress fix is released.** It builds the `@decaf-ts/integrations` checkout on branch `fix/egress-embedded-ipv4` (override with `DECAF_INTEGRATIONS_BRANCH`) with `npm run build:prod` and replaces `node_modules/@decaf-ts/integrations` with exactly what npm would publish. It asks for the checkout path once and keeps it in `.env.local` (`DECAF_INTEGRATIONS_DIR`); restart the harness server after syncing. A failed build leaves the installed copy untouched and names the likely cause: that checkout's dependencies are behind its lock file, so run `npm ci` there. A linked `node_modules` or `node_modules/@decaf-ts` parent, a symlinked target, a checkout on another branch or a `package.json` not named `@decaf-ts/integrations` are refused; the short commit is printed and uncommitted changes are warned about. To go back, update the `@decaf-ts/integrations` version in `package.json`, run `npm install`, and remove the script and npm script.

## Desktop app

The desktop app for Linux opens Decaf Harness in its own window, with no repository, Node or terminal installed on the computer. One `.deb` installs the program and a small opening window; the first start downloads the pinned Node (`desktop/runtime.json`), checks its SHA-256, copies the packed server and installs its packages from the lock.

```bash
npm run desktop:release    # runs build, build:plugins, build:client, desktop:pack and desktop:deb in order; prints the .deb path
npm run desktop:install    # runs desktop:release and installs the built .deb through the graphical password box (pkexec)
npm run desktop:pack       # compiled server, plugins, built page and pinned Bubblewrap -> desktop/pack
node desktop/scripts/check-clean-start.mjs   # proves the packed server starts alone, repository and home hidden
npm run desktop:deb        # builds decaf-harness_<version>_amd64.deb
sudo apt install ./decaf-harness_<version>_amd64.deb
```

`desktop:release` (`bin/desktop-release.mjs`) calls the steps above one by one and stops at the first failure, naming the step. It installs nothing: a missing command (`cargo`, `dpkg-deb`, `tar`) or missing `node_modules` is reported before the first step runs.

A successful `desktop:deb` ends with the light clean of `desktop/` (`desktop/pack`, the staging, extraction and smoke folders and `desktop/splash/dist` go; the installer and the download cache stay). A failed build leaves everything to look at. `npm run clean` removes those plus the heavy outputs (the Rust `target/`, `desktop/.cache`, Angular caches), moving finished installers found under `target/*/bundle` into `desktop/` before removing `target/`; `npm run clean -- --dry-run` only lists them with sizes.

**Microphone.** With the voice plugin on (`@decaf-ts/harness-voice`, off by default), the app shows the movable 44 by 44 orb (never taking focus, also on a `--hidden` start) and `F8` records from any program: `desktop/server/start.mjs` sends the shell a `voice` line from `VoiceSettings`; the shell holds the key on X11 (`global-hotkey`), the orb page (`plugins/voice/src/desktop/orb.html`, served as `/desktop/orb.html`) records raw 16 kHz mono PCM16 and sends it to `/voice/transcriptions`; `desktop/src-tauri/src/deliver.rs` puts the text on the clipboard (`arboard`) and pastes it with `Shift+Insert` in terminals or `Ctrl+V` elsewhere (`enigo`, `x11rb`), or copies only on Wayland. The tray has Show window, Voice capture, Settings, Minimize to tray on close, Quit on close, Show logs, Restart server, Restart and Quit; "Voice capture" opens the panel (`/desktop/panel`, 320 by 420, near the top right) on the voice row and "Settings" on the settings row. The panel saves the plugin switch, microphone, key, display, opacity, always-on-top and orb visibility in `VoiceSettings` (`desktopDisplay`, `desktopOpacity`, `desktopAlwaysOnTop`, `desktopX`, `desktopY`) and hides 300 ms after losing focus or on `Escape`. The browser page is unchanged: `/desktop/orb.html` without the Tauri bridge does nothing and the chat button keeps its own capture. `desktop/scripts/smoke-microphone.sh all` proves the checks under Xvfb with a false microphone; `desktop/scripts/check-deb.mjs` checks the package and its notices.

**Folders.** The app keeps its files outside the repository, following the XDG folders:

- `${XDG_DATA_HOME:-~/.local/share}/decaf-harness/{home,db,work,webview,runtime,app,instance.lock}` — server home, persisted sessions and settings, the working folder, the WebView data, the downloaded Node runtime, the prepared code (`app/<id>`) and the instance lock;
- `${XDG_CACHE_HOME:-~/.cache}/decaf-harness/{npm,downloads}` — the npm cache and the downloaded packages;
- `${XDG_STATE_HOME:-~/.local/state}/decaf-harness/log/desktop.log` — the shell log (masked, `0600`, at most 5 MB; the previous log is kept as `desktop.1.log`).

**Carried packages.** Two packages of ours travel in the pack from this repository's `node_modules` until the registry publishes the same build: `@decaf-ts/for-nest` (runtime controller routing, `RuntimeControllerInvoker`, not yet in the published 1.2.0 tarball) and `@decaf-ts/integrations` (the embedded-IPv6 link-local address fix in `web/allowlist.js`, not yet in the published 1.8.1 tarball). `desktop/runtime.json` lists them under `carried`, each with a one-line reason; `pack.mjs` copies each one as npm publishes it (its `files`, licence included, without source maps, nested `node_modules` or `.env` files) into `pack/server/carried/` as a workspace, so the lock and `npm ci` use that copy, and prints a `carried until published: …` line. Every other `@decaf-ts/*` package the pack takes from the registry is compared with the tarball of the lock; a difference that is not in the list makes the pack fail naming the package. To leave the list, when the registry publishes the matching build: remove the entry from `carried` in `desktop/runtime.json`, run `node desktop/scripts/pack.mjs --write-lock` and pack again; the pack refuses a `carried` entry that already matches the registry tarball as no longer needed.

**Update.** Install a newer `.deb` over the old one. A running app keeps the version it started with; after "Quit" the next start prepares the new code, keeps every setting and conversation, and deletes the older code only after the new one answered. When the new code cannot be prepared and the older folder is complete, the older one starts and the log says why.

**Removal.** `sudo apt remove decaf-harness` (or `apt purge`) removes the package files and the AppArmor rule, loaded or on disk; the folders above are never touched.

**Isolation rule.** The confined sandbox modes (`read-only` and `workspace-write`, the sandbox of the presets `read-only`, `ask`, `workspace-write` and `auto`) run commands through Bubblewrap; `danger-full-access` runs them directly, without the sandbox. Ubuntu 24.04 refuses the namespaces Bubblewrap needs to a program with no AppArmor rule, so the package carries its own `bwrap` (`/usr/lib/decaf-harness/bwrap`, root `0755`, no setuid bit) and one AppArmor rule, `/etc/apparmor.d/decaf-harness-bwrap` (source in `/usr/share/decaf-harness/apparmor`). The rule names only that path: the program profile has only the capabilities its set-up needs (`sys_admin`), signals and `/proc` reads of the processes it started, and the child profile has none, mounts nothing and creates no namespace under `no_new_privs`. Another program, a copy of the same `bwrap` included, stays refused as before. Site-specific overrides go in `/etc/apparmor.d/local/decaf-harness-bwrap`, which the rule includes when present; the package never writes or removes that file. The installed rule is loaded only when AppArmor, its parser and ABI 4.0 are present; the installer prints one line saying what it put and where, and skips it otherwise. To see it: `sudo aa-status` lists the profile `decaf-harness-bwrap` (twice, once for the program and once for the stacked `decaf-harness-bwrap-child`); `cat /etc/apparmor.d/decaf-harness-bwrap` shows the text. When the bundled `bwrap` cannot create its namespace, the app opens and shows a notice that commands are refused in the confined modes; the desktop log has the same in one line. To allow it, load the rule with `sudo apparmor_parser -r /etc/apparmor.d/decaf-harness-bwrap`, or reinstall `decaf-harness` when that file is missing, then restart the app.

## Building

```bash
npm run build        # library build (development) -> lib/ (ESM + CJS + types)
npm run build:prod   # library build (production)
```

The Angular client is a separate Angular CLI project in `src/frontend` (excluded from the root library program). From the harness root:

```bash
npm run start                  # API + Angular dev server together (bin/ng-serve.mjs)
npm run start:web              # Angular dev server only, port 4220: cd src/frontend && ng serve --port 4220
cd src/frontend && npx ng build  # static bundle -> ../../dist/client2
```

## Scripts

| Script | Purpose |
|:--|:--|
| `build` / `build:prod` | Library build via `build-scripts` (`--dev` / `--prod`), output in `lib/` (`build:prod` also runs `build:plugins`; both build `harness-plugin-sdk` first and run `patch-env` and `plugin-list` before the build) |
| `onboard` / `patch-env` | `bin/init-env.mjs` writes `.env.local` from `.env.template`; `bin/patch-env.mjs` regenerates `src/frontend/src/environments/environment.ts` from the selected env file |
| `init` | Install, build plugins, build library, and run onboarding |
| `start` / `start:web` | `node bin/ng-serve.mjs` starts API + Angular dev server together (port resolution, env patch, clears the Angular cache unless `--keep-cache`, opens browser); `start:web` patches env and serves only the client on port 4220 (`cd src/frontend && ng serve --port 4220`) |
| `build:plugins` | Build every first-party plugin npm-workspace package under `harness-plugin-sdk` and `plugins/*` (`agents`, `audit`, `board`, `board-github`, `board-jira`, `browser`, `chat`, `commands`, `core`, `creator`, `dummy`, `evals`, `extensions-marketplace`, `git`, `files`, `gen-ui`, `hooks`, `inbox`, `memory`, `modlens`, `office`, `open-in-app`, `projects`, `providers`, `rewind`, `runners`, `sandbox-bwrap`, `session-auto-resume`, `skills`, `studio-workflows`, `terminal`, `usage`, `voice`, `webhook`, `workflow`, `workspaces`); required before booting with a plugin allowlisted |
| `mmpm` | Clean-boot helper (`bin/mmpm.cjs`): enable every built first-party plugin from compiled source, use a dedicated data directory (`<harness>/.harness/mmpm`, wiped each boot unless `MMPM_KEEP_DATA=1`), and default to the mock provider. Requires `npm run build` and `npm run build:plugins`; `MMPM_DATA_DIR`, `MMPM_PLUGIN_MODE=source\|npm`, and `MMPM_PROFILE` override its defaults (see [First run, persistence, and reset](#first-run-persistence-and-reset)) |
| `clean` | Removes logs and temporary folders from one list (`bin/clean.mjs`): light (logs, Playwright, test/coverage output, desktop intermediates and `desktop/pack`, root temp fixtures, old system-temp test folders of this user) and heavy (`desktop/src-tauri/target` keeping installers moved to `desktop/`, `desktop/.cache`, Angular caches); `-- --light` or `-- --dry-run` narrows it |
| `hooks:install` | Sets `core.hooksPath` to `.githooks`; the pre-push hook runs the light `npm run clean` (`bin/pre-push-clean.mjs`, 10 s limit, never blocks a push) |
| `test:unit` | Vitest over `tests/unit` and the plugin-package `tests/unit` suites; Angular `*.spec.ts` specs beside their sources under `src/frontend/src/` run through `test:frontend` |
| `test:integration` | Builds every plugin workspace and the remote client page first through `pretest:integration` (`npm run build:plugins`, then `bin/client-build-if-stale.mjs` builds `build/client/browser` only when missing or older than the frontend and plugin UI sources), then runs Vitest over `tests/integration` and the plugin-package `tests/integration` suites (real adapters, real HTTP loopback). Direct `npx vitest` runs over `tests/integration` skip that hook and still need `npm run build:plugins` first |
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

`npm run test:integration` runs `npm run build:plugins` automatically through its `pretest:integration` hook, so every plugin workspace has its `lib/` build before Vitest starts; the same hook builds the client page served by remote control (`build/client/browser`) through `bin/client-build-if-stale.mjs` only when it is missing or older than its sources. Only that npm script runs the hook: a direct `npx vitest` invocation over `tests/integration` still needs `npm run build:plugins` run first.

`npm run coverage` writes the HTML test report to `workdocs/reports/html/test-report.html`. It loads its assets as ES modules, so opening it from `file://` shows a blank page: serve it with `npx vite preview --outDir workdocs/reports/html` and open `<printed URL>/test-report.html` (the folder has no `index.html`).

## Configuration

The server environment is a single immutable `Environment.accumulate` shape defined at import time (`src/backend/core/config.ts`, `HarnessServerEnvironment`). Every group is a domain and runtime overrides use the `GROUP__KEY` path format — keys are read from process environment variables (camelCase config keys map to their UPPER_SNAKE form). All values below are the built-in code defaults.

`npm run onboard` copies `.env.template` into `.env.local` rather than the code defaults: the shipped template currently sets `HARNESS__LLM__PROVIDER=custom` (with `HARNESS__LLM__BASE_URL=` empty and `HARNESS__LLM__API_KEY=` required) and `HARNESS__LLM__TIMEOUT_MS=3000000`, which override the code defaults below. A configured provider needs its base URL and its model; without them it is not listed.

### `harness` group

| Key | Env override | Default | Description |
|:--|:--|:--|:--|
| `harness.home` | `HARNESS__HOME` | `~/.decaf-harness` | Harness home directory (vault key, patch overlay, plugins, commands, user skills, downloads). The repository development commands (`npm start`, `start:creator`, `mmpm`, `cli`) set `HARNESS__DEFAULT_HOME` to `<home>/.decaf-harness-dev` through `bin/dev-home.cjs` when it is not already set (a value in the selected env file still wins), while `bin/harness.cjs` as the installed `harness` command and `bin/server.cjs` keep `~/.decaf-harness`; `HARNESS__DEFAULT_HOME` only changes the default folder, so Settings > General keeps it editable; `HARNESS__HOME` from the person or env file still wins over it and makes the folder read-only. One owner, `src/backend/core/home/` (`locations.ts` + `harnessHome.ts`): `HARNESS__HOME` wins and is created at start when missing (it stops only when it cannot be created or is not a folder); else the stored record in the OS config folder (`$XDG_CONFIG_HOME/<name>/home.json`, `%APPDATA%`, `Library/Application Support`) is read under one lock beside it; else the default (`HARNESS__DEFAULT_HOME` or `~/.decaf-harness`). The record folder `<name>` is the default folder's name without a leading dot, so the development folder keeps its record beside the installed one (`decaf-harness-dev` beside `decaf-harness`). An absent record is the normal first run. A cut, empty, unreadable or newer record, or a recorded non-default folder that is missing (only the default may be missing), stops the start with a message naming the file or folder and the two ways out (mount/restore, or `HARNESS__HOME`). A steady record is read without a lock and works with a read-only config folder. A pending choice is validated with the stored checks, copied into a record-named staging folder (stream SHA-256, links rewritten into the target, sockets/FIFOs skipped), recorded ready, then switched; the old folder stays. An earlier folder of the record may be chosen again; its older content is renamed beside it as `<folder>.previous-<date>`, never deleted. The config folder, the folder in use, the pending one and earlier folders are protected places. The base bundle still refuses a home inside a workspace, as written or through links. |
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

These variables have no `HARNESS__` prefix. The server and the CLI refuse to start when a
`HARNESS__PERSISTENCE__*` variable is set, because nothing reads it.

### `logging` and `plugins` groups

| Key | Env override | Default | Description |
|:--|:--|:--|:--|
| `logging.level` | `LOGGING__LEVEL` | `info` | Log level |
| `logging.style` | `LOGGING__STYLE` | `false` | Styled log output |
| `plugins.mode` | `PLUGINS__MODE` | `auto` | Plugin resolution mode: `source` (built packages under `plugins/*` in place), `npm` (installed module trees), or `auto` (source when source roots are configured, otherwise npm) |
| `plugins.sourceRoots` | `PLUGINS__SOURCE_ROOTS__0`, `PLUGINS__SOURCE_ROOTS__1`, ... | *(empty)* | Folders whose children are compiled plugin packages; used by `source`/`auto` |
| `plugins.roots` | `PLUGINS__ROOTS__0`, `PLUGINS__ROOTS__1`, ... | *(empty)* | Extra npm-mode discovery roots; `process.cwd()/node_modules` and `~/.decaf-harness/plugins` are always included |
| `plugins.enabled` | `PLUGINS__ENABLED__0`, `PLUGINS__ENABLED__1`, ... | *(empty)* | Allowlist of plugin package names that may activate at boot; a discovered plugin not listed here stays inactive until an operator enables it |
| `plugins.disabled` | `PLUGINS__DISABLED__0`, `PLUGINS__DISABLED__1`, ... | *(empty)* | Kill-switch: plugin package names that never activate at boot, even when allowlisted. It does not reach the core, workspaces, chat and side-panel plugins (`LOCKED_PLUGINS`), which can never be turned off |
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
| `CREATOR__CONSOLE__SANDBOX_ROOT` | `<ctx.harnessHome>/creator-sandbox` (OS temp `harness-creator-sandbox` when no host folder) | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd, the plugin root the cwd sits in when its nearest `package.json` declares `decaf.plugin`, and the sandbox root are always allowed). |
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
| `HARNESS__WORKSPACES__ROOTS` (comma-separated) or `HARNESS__WORKSPACES__ROOTS__0`, `__1`, ... | `HARNESS__TOOLS__WORKSPACE_ROOT`, the user home directory, and the OS temporary directory | Absolute directories a workspace path must live inside. Paths are canonicalised with `realpath`; a path outside every allowed root (`WORKSPACE_PATH_NOT_ALLOWED`) or in a protected system/secret location (`WORKSPACE_FORBIDDEN_ROOT`) is rejected with `403`, including a registered folder later swapped for an escaping symlink. Protected locations include filesystem roots, the home directory itself, platform system directories, home credential subtrees (`.ssh`, `.aws`, `.gnupg`, `.kube`, `.password-store`, `.config/gcloud`, `.config/op`), the config folder of `home.json` and the harness home places (default, folder in use, pending folder, earlier folders of the record); a folder that holds one of those places is refused too |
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
| `HARNESS__PROVIDERS__ALLOWED_HOSTS` | Comma-separated host allowlist for provider connection tests, for hosts the egress policy blocks; this machine and the local network need no entry, and provider requests cannot widen it |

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
The repository scripts that boot the harness (`npm run start`, `npm run
start:creator`, `npm run mmpm`, `npm run cli`) use
`<home>/.decaf-harness-dev` as the default harness home through
`HARNESS__DEFAULT_HOME` (`bin/dev-home.cjs`) unless `HARNESS__DEFAULT_HOME` is
set; the installed `harness` command (`bin/harness.cjs`) and the packaged
server launcher (`bin/server.cjs`) keep `~/.decaf-harness`, so development and
the app never share a home (each default folder keeps its own choice record).
`HARNESS__DEFAULT_HOME` is only a default: `HARNESS__HOME` in the environment
or in the selected env file still wins and locks the folder, and Settings >
General lets the person change the folder in both.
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

A fresh persistence root starts empty: there are no prepopulated projects,
workspaces, or sessions. On such an install the first start at `/` opens the
first-run onboarding (`/onboarding`): the default provider, the plugins and the
first workspace, ending in the chat of the new workspace; the progress is kept
in `GeneralSettings.onboarding`, and Settings > General > First-run setup opens
the window again. First run: the onboarding creates the workspace and may set the work folder
of the AI inside it and the global folder of the harness (Settings > General > Global folder); a new global folder
is copied at the next start and the old one stays. Projects, workspaces, sessions (including scope and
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
| `/sessions/:id/messages` | `POST` | Enqueue a user message (`content`, `message`, or `input` in the body, plus optional `provider`, `model` and `reasoningEffort`, stored on the session; `400` for an unknown or unconfigured one); returns immediately while the turn runs in the background |
| `/sessions/:id/fork` | `POST` | Fork the session at a durable message (`{ messageId, title? }`) into a child session at the closing `turn/end` of the message's turn (or the event seq when none), or with no `messageId` after the last finished `turn/end` (`409` when nothing ended), with `origin: "fork"`; returns `{ sessionId, sourceSessionId, boundarySeq }` and leaves the source active and listed (`400` unknown or invalid message, `404` unknown session, `409` while the source is being deleted) |
| `/sessions/:id/turns/current/cancel` | `POST` | Abort the currently running turn (`{ reason?: string }`); returns `{ sessionId, cancelled }` (`cancelled: false` when idle, `404` for an unknown session); the agent loop records the cancelled `step/end` and `turn/end` |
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
| `/workflows/:id/run`, `/workflows/:id/runs` | `POST` / `GET` | Start a run / list a workflow's runs |
| `/workflows/runs/:runId` | `GET` | Read one run |
| `/workflows/runs/:runId/resume` | `POST` | Resume an `awaiting_human` run, body `{ decision, note? }`; approval is fail-closed (only a configured affirmative decision continues, everything else leaves the run `blocked`) and a concurrent second resume gets `409` |
| `/interactions` | `GET` | Pending core interactions (questions of `ask_user`/`exit_plan_mode` and core approvals), optional `?sessionId=` |
| `/interactions/:id` | `GET` | One core interaction snapshot |
| `/interactions/:id/answer` | `POST` | Answer a core question or record an approval decision; approval-kind answers require a human credential/nonce |
| `/interactions/:id/cancel` | `POST` | Cancel a pending core interaction; approval-kind cancels require the same human credential/nonce |
| `/terminal/interactions` | `GET` | Pending terminal interactions (approvals and legacy question rows), optional `?sessionId=` (terminal plugin) |
| `/terminal/interactions/:id` | `GET` | One terminal interaction snapshot (terminal plugin) |
| `/terminal/interactions/:id/answer` | `POST` | Answer a legacy terminal question or record an approval decision (terminal plugin); approval-kind answers require a human credential/nonce |
| `/terminal/interactions/:id/cancel` | `POST` | Cancel a pending terminal interaction (terminal plugin); approval-kind cancels require the same human credential/nonce |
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

The `/interactions` routes belong to the core and are always mounted; the
`/terminal/interactions` routes exist only while the terminal plugin is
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

### Orchestration

Open Orchestration in the side menu of the Workspace, or `/orchestration/<workspaceId>` (with no workspace the entry leads Home). The page shows the board of the workspace (or of its whole project), the conversation with the lead and the views of the slot `orchestration.view` (Graph, Team, Usage, and the History tab), chosen in the address with `?view=`. The side menu lists the orchestrations of the workspace in a folded section that is absent when there is none.

A team is made of agents and their rules in Settings > Agents > Team: a lead, the agents under it, an optional reviewer, who approves subtasks and the main task (`reviewer` or `person`), the review rounds (`unlimitedReview` wins over them), the tasks at once, how a code task is delivered (`merge`, the default, or `pull-request`), the rules, the review criteria, the phases (`interview`, `plan`, `research`, `execute`, `verify`, `repair`, `review`, each with instructions and skills), the lead check time (`leadCheckMinutes`, off by default) and the instructions and reviewer of each place. The defaults of the instructions of the lead, the worker and the reviewer, and the limits and switches (tasks at once, review rounds, talk, worktrees, after merge, check and stall minutes, protected branches, task notices) live in Settings > Agents > Instructions and Limits.

A request starts a conversation with the lead from the orchestration page (`POST /orchestrations`): the lead plans with `task_plan` and the work is divided into tasks; each task runs on its agent in its own conversation, with `task_plan`, `task_list`, `task_read`, `task_message`, `task_stop`, `task_cancel`, `task_ask`, `task_answer` and `task_note`. A task waits for its needs, and a code task works in its own folder under `worktreesPath`; approving it merges its branch into the task above and the main task into the base. A working agent leaves a note with `task_note` (`did`, `next?`, `changed?`; 500 characters, one each 2 minutes) or a `NOTE:` line when its program has no tool.

What the person decides: who approves a task in review, the answers to the questions asked with `task_ask` (the decision card in the drawer), the approval of the checks file, and what happens to a task that waits. The drawer of a task shows its change, its evidence and its thread, and offers Approve, Ask for changes, Review again, Stop the agent, Try again and Cancel, and a message to the agent. Stop the agent stops the agent at work and records who stopped it and why; Try again restarts a blocked or reviewed task (or a task that waits on its budget), and a message from the person releases a task he stopped in one turn.

The program checks the running tasks every `checkMinutes` (default 5) from memory, with no model: a card shows the tool it runs, when it is silent, or its last activity; `stallMinutes` sets the silence that stops a run. A team with `leadCheckMinutes` wakes its lead once with the notes of the open tasks since it was last told, and one notice is sent when the person is away.

The checks of a repository are named in `.harness/checks.json` (or stored on the workspace): the setup runs before the work and each check after it, a failure sends the last 20 lines back to the agent (three times at most), and a changed file must have its SHA-256 approved before any check runs. Files git ignores that a task needs are copied into its folder when the repository lists them in a real `.worktreeinclude` file.

### Agents that talk

Each agent has one main conversation for each workspace in the section "Agents" of the side menu (`POST /agent-conversations`), listed with its state (working, waiting, resting, paused) and followed through the update item `AgentConversations`. A person pauses an agent from its head (`POST /agents/:id/pause`, optional reason; `/resume`): it holds every start of the program (ready task waits as `paused`, review, wake and call wait, a goal, schedule or webhook message stays without a model, Start or a workflow answers `409`), the present turn ends and the person is still answered; resume starts each waiting thing once.

An agent asks another with `task_talk` (`mode` `talk` or `consult`/`answerOnly`), from its main conversation, a lead conversation, a team task or a talk: one work conversation per pair is reused while free (`sessionId` opened from the tool row), the asked agent rests and wakes who asked once with the answers, and `task_code` from a permitted agent opens a code card. Whom an agent may ask is the `talk` setting (`under` default, `team`, `any`), never itself or one waiting for its answer; `@agent:<call name>` in a main or lead conversation adds that agent. A chain ends at its five limits (`chainDepth`, `chainRequests`, `chainTurns`, `chainTotal`, `chainFailures` in Settings > Agents > Limits), counted from stored rows and reset by a message of the person or a schedule; a goal round waits while an agent it asked can still work.

A room is a conversation of the person with several agents (`POST /rooms`, `PATCH /rooms/:id`): opening the conversation of a room has no model of its own, naming a member with `@` opens one answer at a time in name order and its `...` menu lists "Agents in the room" and "Who answers". A refused message (empty room, agent not in it, paused agent) keeps its text in the composer with the reason.

### Transport security

CORS is disabled by default (`origin: false`): no `Access-Control-Allow-Origin` and no credentials header are emitted. A fixed allowlist can be set with `HARNESS__CORS__ORIGINS`; reflection is never used. Every request first passes a Host-header guard: a loopback name with the actual listening port is accepted only when the peer address is itself loopback (a remote client sending `Host: localhost` gets `403`), which closes the DNS-rebinding gap. Otherwise the hostname must equal the configured host or the server's own local interface address, so a configured bind and a non-wildcard local address are accepted. Mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) additionally require a present `Origin` to match a `HARNESS__CORS__ORIGINS` entry or the same-origin Host, and any supplied `Content-Type` to be JSON; form-encoded and text bodies are rejected (`415`). Origin-less tooling such as `curl` keeps working.

REST and live event streams share one bearer token. `HARNESS__AUTH__TOKEN` (`harness.auth.token`, empty by default) guards every REST request and `/events/stream` plus everything under `/sse` (stream matching is canonicalized — case-insensitive, trailing slashes normalized). When a token is configured, every request on those surfaces must carry `Authorization: Bearer <token>` (constant-time comparison; `401` otherwise). With no token configured, REST and streams are trusted only on a loopback bind: a non-loopback bind fails closed — boot logs a warning and every REST request and stream is rejected with `401` until `HARNESS__AUTH__TOKEN` is set. The `/host` surface keeps its own host auth (below), and CORS preflight `OPTIONS` requests pass through. On an authenticated event stream, `sessionId` is required (`400` without it): the unfiltered merged stream is only available on a loopback bind without a token. Binding to `0.0.0.0` remains an explicit opt-in and still requires network isolation; REST is no longer unauthenticated once a token is configured.

Human approval mutations: with no credential configured, a server listening on loopback only accepts them as they are (so a local process can send them too), and any other bind refuses with `401`. An optional PIN, off by default and created in Settings > General > Approval PIN, is then required in `x-harness-approval-pin` (also when the request carries only the API bearer token). The approval broker (`POST /approvals/:id`), creator `approve`/`apply`/`rollback` (`POST /creator/requests/:id/approve|apply|rollback`), approval-kind core interactions (`POST /interactions/:id/answer` and `/cancel`), and approval-kind terminal interactions (`POST /terminal/interactions/:id/answer` and `/cancel`) require `x-harness-approval-token` or `Authorization: Bearer` matching `HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`, or `HARNESS__HOST__TOKEN`, a `x-harness-desktop-secret` matching `HARNESS__HOST__DESKTOP_SECRET` or `HARNESS__HOST__DESKTOP__SECRET`, or a short-lived single-use nonce minted by authenticated `POST /approvals/session` and sent as `x-harness-approval-token` (or `Authorization: Bearer`). The recorded actor and credential source are server-derived (`HARNESS__APPROVAL__ACTOR`, default `human`, or the nonce principal), never a body-supplied `actor`; an approval answer is sanitized to `{ approved: boolean }`. Missing, invalid, expired, or reused credentials return `401` and leave the approval pending; approval-kind core and terminal cancellation follows the same rule; question-kind core and legacy terminal answer/cancel remains unauthenticated. Read-only `GET /approvals`, `GET /approvals/:id`, `GET /interactions`, `GET /terminal/interactions`, and read-only creator/status routes stay usable on loopback.

The server never creates or prints a token. The page asks for something only when a PIN is set, or when the operator configured `HARNESS__APPROVAL__TOKEN` or `HARNESS__HOST__TOKEN` without `HARNESS__AUTH__TOKEN`. The same check applies to widening the approval mode of a session (`POST /sessions/:id/permission`); narrowing needs none.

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

## Running the client

The client (`src/frontend`, UI libraries in the plugins) talks to the harness server over REST and the updates entry (SSE or WebSocket); a conversation is followed through the `Session` item, reading `GET /sessions/:id/history?after=<last seq>` on each change and folding each durable event once and each text piece once. Its API base URL is resolved by `resolveHarnessApiBase`: the `globalThis.HARNESS_API_BASE_URL` global wins, then the generated frontend environment (`Environment.api`, written by `bin/patch-env.mjs` from the selected `.env.*` file), then the loopback default `http://127.0.0.1:3080`. If the server runs with `HARNESS__AUTH__TOKEN`, define `globalThis.HARNESS_API_TOKEN` with the same value — `harnessApiBaseInterceptor` attaches `Authorization: Bearer` to requests targeting the harness base, and SSE requests always pass the session's `sessionId`.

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
Before anything starts, `npm run start` builds what is missing or older than its
source: the plugin SDK, the server (`src/shared`, `src/backend`) and then each
plugin of `build:plugins` (its `src` except `src/ui`, and its `package.json`), so
no separate build step is needed. A failed build starts nothing;
`npm run start -- --no-build` skips the step.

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
`AppRoutes.ts`: `/` redirects to `/login`; `/login` renders `LoginForm`;
`/home` lists workspaces (`HomePage` → `@decaf-ts/harness-workspaces/ui` workspaces list);
`/workspace` (also `/workspace/:workspaceId`) is the main product surface (`WorkspacePage` composed through
`@uislot` into topbar, sidebar, chat, and tabbed right panel); `/settings` and
`/settings/:plugin` render `SettingsPage` over the `PLUGIN_SETTINGS`
registry; `/usage` renders `UsagePage` while the usage plugin is on. The old first-open wizard (`FirstProviderPage`), `/chat`, `/plugins`,
`/projects`, `/workspaces`, and plugin deep-link pages are not mounted in this
merged shell; the REST APIs and plugin backends behind them remain. The
`LoginForm` submit handler and logout action are still placeholders, so the app
authenticates through the configured `HARNESS_API_TOKEN` interceptor.

- **Workspace page.** The topbar carries the session tabs, the new-session
  action and the actions plugins register for the slot `workspace.topbar.action` (the open-in-app
  split button); the sidebar lists sessions; the chat area projects
  `ngx-decaf-harness-workspaces-chat`, which places the chat of
  `@decaf-ts/harness-chat` and hosts the model and approval selectors in the composer, plus the `@` workspace file picker backed by the
  Files plugin index; the right panel is the tabbed host of the side panel plugin, fed by
  `rightPanelEntries()`; the Workspaces plugin registers the page the panel follows, and the
  browser panel registers on import. Page state is shared through `WorkspacePageService`, and the
  composer sends drafts/stop through it into the `/agent` + SSE flow below.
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

The agent's questions live in the core: `ask_user` and the plan review of
`exit_plan_mode` open interactions on `InteractionService`, exposed over
`GET /interactions` and the `session/event` stream (frames whose `type` starts
with `interaction/`), and answered or cancelled through
`POST /interactions/:id/{answer,cancel}`. No plugin switch turns them off. A
question has no time limit unless its caller sets one, and its end is
visible in the tool result (`The question timed out and was closed.`) and in the
durable `interaction/cancelled` event, so it never disappears silently. Where
nobody can answer (`harness run`, the SDK, ACP) it fails at once and the agent goes
on with what it assumes. The
terminal plugin keeps pending `TerminalInteraction` rows for guarded-tool
approvals raised by the guard's `ask` mode over `GET /terminal/interactions` and
`POST /terminal/interactions/:id/{answer,cancel}`; legacy `terminal/question` and
`terminal/answer` rows still read and settle as before. The pre-merge client's
`/terminal` page is not mounted in the merged `AppRoutes`; drive the REST routes
directly or from the `@decaf-ts/harness-chat/ui` chat composer, and use the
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
3. Create a session and send a prompt that makes the model call an
   approval-requiring tool; the turn blocks while the pending approval waits,
   and `GET /terminal/interactions` shows it. A question of `ask_user` or
   `exit_plan_mode` is listed on `GET /interactions` even with the plugin off.
4. Answer or cancel it (`POST /terminal/interactions/:id/answer` or
   `/interactions/:id/answer`) — the turn resumes with the decision.
   `HARNESS__GUARD=never` denies approvals without prompting; `auto` approves
   them silently and only questions still surface.

## Tools and guard mode

The `base` bundle registers the built-in tools — `fs`, `shell`, `todo`, `web-fetch`, and `skill` — confined to the configured workspace root or, when the session carries a `workspaceId`, to that session's registered workspace root resolved through `WorkspaceRegistry.requireRoot()`. All workspace-affecting tools (`fs`, `glob`, `grep`, `shell`, `str_replace`, `apply_patch`, `bash_persistent`, `pty`, `job_create`) receive the resolved session root; a session whose workspace binding is unknown, deleted, or symlink-swapped outside the allowed roots fails closed before any tool executes. Shell command allowlisting and byte/timeout limits come from the `harness.tools` environment group. Tool execution runs through a guarded pipeline that emits `tools/pre-execute` and `tools/post-execute` events; tool calls run one at a time, except consecutive calls of a tool that declares `runsAlongside` (`subagent_spawn`), which run together up to a small limit.

Only tools that declare `requiresApproval` consult the guard mode:

| Mode | Behaviour |
|:--|:--|
| `auto` | Approval-requiring tools execute without prompting |
| `ask` (default) | Each guarded call requires an approval decision; with no approval handler configured the call is denied (`APPROVAL_UNAVAILABLE`) |
| `never` | Guarded calls are always denied (`APPROVAL_REJECTED`) |

The effective guard mode and configured workspace root are injected into the system prompt as the `harness:guard` and `harness:workspace` sections, so the model is always told the active policy; session-bound tool calls resolve and enforce the session's workspace root at execution time (see [First-open flow](#first-open-flow-provider-project-workspace-and--references)).

## Skills

Skills are Markdown instruction files the agent can consult mid-turn. A skill is a directory with a `SKILL.md` whose optional frontmatter carries `name` and `description`; the first body paragraph backs the description when frontmatter is missing. Names must be kebab-case.

- **Layers and precedence.** The catalog merges three layers — `project` (rank 100), `custom` (200), and `user` (300); the highest-rank definition of a name wins. The filesystem provider ships roots for `project` (`<workspaceRoot>/.harness/skills`) and `user` (`~/.decaf-harness/skills`); custom layers come from additional providers.
- **Creator skills are plugins, not core data.** The harness core bundles no creator skills and has no `@decaf-ts/with-ai` edge. Enable `@decaf-ts/harness-creator` for the five first-party creator skills and theme (rank 50) and, when unlocked, the gated decaf-ts reference subset (rank 60). When creator is absent the catalog simply has no creator entries and boot still succeeds; when the decaf subset is absent or locked it falls back to the five first-party skills with one informational line.
- **Slash commands and skills.** Typing `/` at the start of the composer draft (or pressing the composer's `+` button) opens the command menu: `Add` (File, Goal, Plan, Feedback), `Commands` (Compact, Permission, Model, Export), plugin commands sorted by name and a `Skills` section with the user-invocable skills sorted by name. Each row shows a glyph, localized title, description and its `/name` alias when the title differs; typing filters by fuzzy subsequence. Choosing a command runs it through the command plane and lands a command row in the conversation (File opens the attachment picker, Model and Permission a popup select, Goal claims the draft, a bare Feedback opens the dialog). Choosing a skill or sending a `/skill-name …` line sends a plain chat message, and the server injects that skill's `<skill_content>` when it is user-invocable, not excluded and not shadowed by a host command; a skill with `disable-model-invocation: true` is marked `[user only]` in the menu, and a host command always wins over a skill of the same name.
- **Chat commands and `/export`.** The composer's `/` menu runs the first-party commands (`/goal`, `/plan`, `/feedback`, `/compact`, `/permission`, `/model`, `/export`) without a model turn. `/export` downloads `GET /sessions/:id/export` as `harness-session-<id>.zip`; the archive writer `fflate` is an optional peer dependency loaded on demand, so without it the route answers 501 and `/export` asks you to install `fflate`, while the rest of the harness boots and runs unchanged.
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
`plugins/terminal/README.md`). It adds two seams; user questions moved to the
core (`ask_user` and `exit_plan_mode` over `InteractionService`, `/interactions`,
and the `interaction/*` session events), so no plugin switch controls them:

- **Approvals** — `TerminalApprovalService` (`harness-terminal-approvals`) is
  wired as the tool guard's `ask`-mode approval handler. The guard modes
  (`auto`/`ask`/`never`) are unchanged; a timeout, abort, cancellation, or
  missing interaction fails closed (`APPROVAL_UNAVAILABLE`), never allows.
  When this handler is active it replaces the approval broker as the guard's
  approval handler, so guarded-tool approvals use approval-kind
  `/terminal/interactions/:id/answer` and `/cancel` rather than
  `/approvals/:id`; approval-kind answer/cancel require a verified human
  credential or single-use nonce (`401` on loopback without one) and record a
  server-derived actor. Legacy question rows stay answerable without a credential.
- **Web surface** — `TerminalSurfaceService` (`harness-terminal-surface`) +
  `TerminalController` mount the `/terminal/interactions` routes for approvals
  and legacy question rows and append durable `terminal/approval`,
  `terminal/decision`, and legacy `terminal/question`/`terminal/answer` session
  events (replayed from the log and live over SSE). The reusable UI components
  live in the `@decaf-ts/for-angular/terminal` entry point (see
  [Running the client](#running-the-client)).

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
| `TERMINAL__APPROVAL__ENABLED` | `true` | Mount the interactive approval answerer. |
| `TERMINAL__APPROVAL__TIMEOUT_MS` | `300000` | Approval auto-cancel deadline (fails closed). |
| `TERMINAL__SURFACE__ENABLED` | `true` | Mount the `/terminal` HTTP surface. |

The question round-trip is core, with the same shape the terminal plugin used:

```mermaid
sequenceDiagram
    autonumber
    participant TL as ask_user / exit_plan_mode
    participant IS as InteractionService
    participant SL as SessionEvent log
    participant SV as InteractionsController<br/>(/interactions)
    participant UI as Chat dock / API client

    TL->>+IS: askQuestions(request)
    IS->>+SL: append interaction/question
    SL-->>-IS: appended
    IS-->>-TL: pending interaction
    Note over UI,SL: GET /interactions and the live interaction/* SSE frame expose the pending question
    UI->>+SV: POST /interactions/:id/answer
    SV->>+IS: submit(id, answer)
    IS->>+SL: append interaction/answer
    SL-->>-IS: appended
    IS-->>-SV: settled snapshot
    SV-->>-UI: 200 snapshot
    IS-->>-TL: answers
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
lives in `plugins/files/src/ui/undrawn/` (imported through `@decaf-ts/harness-files/ui`). The
chat has its own `@` file search; `ngx-decaf-harness-at-file-composer`, which wraps
`ngx-decaf-harness-chat-composer`, is on no screen (see
`workdocs/ai/analisys/unused-screens/README.md`).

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
`ngx-decaf-harness-gen-ui-block`),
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

In the Linux desktop app the same plugin also draws the movable orb, the panel opened from the tray and the global `F8` key; see `plugins/voice/README.md` for the five desktop settings and the shell commands.

See `plugins/voice/README.md` for the routes and every setting.

### Shipped plugin: `@decaf-ts/harness-agents` and `@decaf-ts/harness-studio-workflows`

The agents plugin (`@decaf-ts/harness-agents`, id `agents`) is on by default and can never be turned
off (`DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS`; whoever named the old
`@decaf-ts/harness-studio-agents` keeps it on, as the old name is read as the new one). It owns the
`/agents` routes (profiles, versions, publishing, restore, the test bench and the tool roster) and
the one `AgentsSettings` row at `GET`/`PUT /agents/settings`, which holds the limits of a team run
and of the test bench. The operator ceilings (`HARNESS__AGENTIC__MAX_*` and
`HARNESS__STUDIO__TESTBENCH__MAX_CALLS`/`MAX_SPEND`) win over the row and the defaults: `GET` answers
the value that really holds and the effective values reach the core services at the start and after
every save. The
agent record, versions, hierarchy and run engine stay in core; `/agents/runs*` stays with the core
controller.

The Studio workflows plugin is **surface-only** (`apiVersion: 2`, `capabilities: ["panels"]`):
the workflow services, models and REST routes are core and are available whether or not it is
enabled.

| Plugin (id) | Package | Contributes |
|:--|:--|:--|
| `agents` | `@decaf-ts/harness-agents` | `GET`/`POST /agents`, `/agents/:id` (`GET`, `PATCH`, `DELETE`), `/agents/:id/publish`, `/agents/:id/versions`, `/agents/:id/versions/:revision`, `/agents/:id/versions/:revision/restore`, `/agents/:id/test`, `GET /agents/tools`, `GET`/`PUT /agents/settings`; on and locked |
| `studio.workflows` | `@decaf-ts/harness-studio-workflows` | `page` `/studio/workflows` → `HarnessWorkflowCanvas`; `inspectorTab` scope `workflow` → `HarnessBlockInspector` |

The workflows screen is a single mixed-block canvas over the nine block kinds
(`trigger`, `llm`, `agent`, `human`, `command`, `branch`, `parallel`, `merge`,
`notify`) with a derived `deterministic`/`llm`/`mixed` badge, a block palette,
an inspector, client and server validation, versioned publish, run, and the
human-gate decision buttons. It calls the `/workflows` routes through the
`@decaf-ts/harness-core/ui/common` API layer.

Enable the workflows plugin through the normal allowlist (after `npm run build:plugins`):

```bash
PLUGINS__ENABLED__0=@decaf-ts/harness-studio-workflows \
HARNESS__LLM__PROVIDER=mock \
node bin/harness.cjs web
```

Disabling the workflows plugin removes only its page/inspector contributions; workflow
persistence and `/workflows` keep working. See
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
| `CREATOR__CONSOLE__SANDBOX_ROOT` | `<ctx.harnessHome>/creator-sandbox` (OS temp `harness-creator-sandbox` when no host folder) | Root for per-request build/preview/backup workspaces. |
| `CREATOR__CONSOLE__SOURCE_ROOTS` | *(empty)* | Comma-separated extra roots a local `source` may live under (the process cwd, the plugin root the cwd sits in when its nearest `package.json` declares `decaf.plugin`, and the sandbox root are always allowed). |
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
persist under `<ctx.harnessHome>/creator-sandbox` (the harness folder resolved by the owner; OS temp `harness-creator-sandbox` when no host folder) with boot reconciliation (D7).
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
confined to the process cwd, the plugin root the cwd sits in (nearest `package.json`
declaring `decaf.plugin`), the sandbox root, or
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

**The CLIs installed on this computer.** The same settings screen has a CLIs
tab (`plugins/providers/src/cli`): the `claude` CLI (Claude Code) is offered
like any provider, with its own profiles — one per login of the user, the
computer's own login is `terminal` — its model list and its quota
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
  (http or https, no redirects, 8 s timeout) through the central egress policy.
  A provider on this machine or on the local network is reached; link-local and
  other reserved targets are blocked unless the host is operator-allowlisted in
  `HARNESS__PROVIDERS__ALLOWED_HOSTS`. The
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
sources (`HARNESS__LLM__MODEL`, provider override, custom default selection,
resolved environment model; trimmed and deduplicated) and has no catalogue
default. Each descriptor omits `active` except the active provider, which
carries `active: true` so clients default to its model. Generated `/secrets`
CRUD and statement routes are suppressed by default
(`controllerExposure.Secret = false` in `src/backend/server/module.ts`), so stored API
keys are not exposed through generic model routes; manage them through the
routes above and credential bindings, which return reference tokens only.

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
```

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
effective view (`src/backend/server/models/budget.model.ts`). `GET /ai/budget` returns
`scope`, `projectId`, `limit`, `currency`, `warningThreshold` and
`hardStopThreshold` (fractions of the limit), `providerCaps`, `spent`,
`warningAt`/`hardStopAt`, `usageRatio`, a `state` (`unset` | `ok` | `warning` |
`hard-stop`), and per-provider usage (cap, spend, ratio, state). Pass
`?scope=project&projectId=…` (or `scopeId=…`) for a project layer; the default
is the company layer.

```bash
curl 'http://127.0.0.1:PORT/ai/budget'
curl 'http://127.0.0.1:PORT/ai/budget?scope=project&projectId=P'
curl -X PUT 'http://127.0.0.1:PORT/ai/budget' \
  -H 'Content-Type: application/json' \
  -d '{"limit":250,"currency":"USD","warningThreshold":0.8,"hardStopThreshold":1,"providerCaps":{"openai":100}}'
```

`PUT /ai/budget` validates the update (limit greater than zero, three-letter
currency, `0 < warningThreshold <= hardStopThreshold`, non-negative per-provider
caps), persists it, and returns the recomputed view. The Usage screen's
**Budgets** tab and its **Change** window write through this route and
re-populate from the response; the budget meter, thresholds, and provider limits
on the page read `GET /ai/budgets`, not a fixture or hard-coded value. The state
reflects persisted spend against the thresholds and gates the next model call
(`BudgetGate`). Model fallback editing stays in the `/routing` editor, which the
budget editor's fallback action opens.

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
(`/providers`, `/runners`, `/usage`). The screens belong to their plugins
(`plugins/providers/src/ui`, `plugins/runners/src/ui`, `plugins/usage/src/ui`); their pre-merge
host routes are not mounted in the merged `AppRoutes`; the usage screens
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
- **Plugin UI** — ship Angular components compiled into the client build (never runtime-loaded), imported through `@decaf-ts/harness-core/ui/slots` or a plugin's own `/ui` entry; register side-panel entries through `registerRightPanelEntry` of `@decaf-ts/harness-side-panel/ui/shell`, keep dynamic components in the Angular dynamic-component plumbing, and use the genui fence renderer (`@decaf-ts/harness-genui/ui`) as the generic model-emitted UI path.

Services follow the decaf conventions throughout: core `@service(...)` classes with trailing contextual arguments resolved via `logCtx(...)`, all failures as harness `BaseError` subclasses, and no `console.*`.


### Related

[![decaf-ts](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=decaf-ts)](https://github.com/decaf-ts/decaf-ts)
[![for-nest](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=for-nest)](https://github.com/decaf-ts/for-nest)
[![for-angular](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=for-angular)](https://github.com/decaf-ts/for-angular)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)




#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](./workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](./workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...
