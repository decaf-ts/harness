# Browser backend

**Approved**: 2026-12-18 - user: "entre em modo time, claudep. peça pra o planner ir a saaskit/harness/dsh e pegar a logica que falta, criar a logica no backend aqui que ainda precisa usar spec lean para gerar a espeficação para podermos implementar" (team mode: plan review waived; verification is the team reviewer's)

**Approved** (amend 1 - owner feedback, verbatim): 2026-12-18 - user: "Mas aí como é que o usuário vai conseguir utilizar sem o instalador? Você vai colocar um aviso, vai deixar o comando da terapia instalar, vai ver o que precisa instalar. E aí, como é que fica isso? Botar o taule, implementador tem que ter consciência que a gente vai se utilizar o detaf por OS. Então fica aqui o ticket, depois pode ficar para lá." (team mode: plan review waived; verification is the team reviewer's; the installer recommendation in this feedback is superseded by amend 2)

**Approved** (amend 2 - owner override, verbatim): 2026-12-18 - user: "Aí você está esperando demais do usuário, velho. O certo era você mesmo ter o botão baixar e fazer a alteração de acordo com o sistema operacional." (team mode: plan review waived; verification is the team reviewer's) - the in-app installer is in scope; the user clicks a Download button and the server downloads and installs the right build for the user's OS and architecture.

**Owner decision** (amend 3 - discovery order only, relayed by the orchestrator): 2026-12-21 - user: "Se o Chrome está instalado, Chrome. Se não tiver, o Chrome. Se não tiver, o Edge. Se não tiver, o Playwright. Por mim, só ficava com esses."

**Approved** (amend 3, verbatim): 2026-12-21 - user: "Aprovo a emenda" (after the four flagged decisions, the omission of the Windows App Paths lookup and the Chromium reading were available to the owner)

**Amendment 3 (2026-12-21, base `97e8125`).** Beyond the discovery order above, the amendment covers the per-OS paths and launch check (`## Chrome discovery`, AC 6, 46, 47), AC 54 restricted to a build that launches, the plugin tree and import boundaries (`## Plugin structure`, AC 65-67), and `config.ts`/`platform.ts` moving to `backend/`.

## Problem

The harness server has no browser backend. `@decaf-ts/harness-browser` ships a finished panel,
shared protocol types, settings validator, URL policy and site-permission table, but
`plugins/browser/src/backend/index.ts` is an `export {}` stub: the panel's
`GET /browser/view/:viewId/stream` answers 404 and renders "Browser viewer unavailable"
(`plugins/browser/src/ui/browser-feed.ts:134-262`), `PLUGINS__ENABLED__N=@decaf-ts/harness-browser`
lists no active `browser` bundle, no agent tool can drive Chromium, no settings row is persisted,
and the viewer's permissions, auth, dialog, select, inspect, tab and cursor events have no
producer. Whoever asks the harness to watch or drive a browser, or asks an agent to work on a real
website, cannot do it; the complete panel is dead UI on every page. Evidence: the stub
(`plugins/browser/src/backend/index.ts:1-8`), the panel feed
(`plugins/browser/src/ui/browser-feed.ts`), the round-1 README
(`plugins/browser/README.md`), and the dsh inventory in `evidence/DSH-MAP.md`. The reference dsh
backend implements the capability in `src/tools/browser/**` and
`src/web-sidebar/extended/services/screencast*.ts`.

Today a user with no Chrome installed is stuck: the panel's no-Chrome notice
(`plugins/browser/src/ui/browser-panel.component.ts:347`) points to "Settings > Browser > Install
Chrome" (`src/frontend/src/assets/i18n/en.json:2121`), a screen and action that do not exist.
Without a browser the panel cannot stream or drive a page, and the user is expected to know
which package or path to install for their OS.

When this ships: a panel on any page streams and controls Chromium through the view-scoped
SSE/REST contract, the plugin boots from the allowlist and stays absent-safe when Chrome is
missing (view closes with 4503), settings and Chrome status round-trip over HTTP, and when no
Chrome is found the status and the 4503 events carry a structured, secret-free OS-aware payload
with a **Download** button in the panel that downloads and installs the portable Chrome for
Testing archive for the user's OS and architecture under `<harness home>/externals` (progress,
cancel, retry, no admin for the download itself), tries the Linux system-library step itself
through `pkexec` (polkit password dialog; the harness never sees the password) while showing the
exact command, and falls back to showing only the command if the privilege step is unavailable or
cancelled; the view then opens with no restart. A user who already has Chrome or Chromium
installed needs no download. The agent gets the 16 `browser_*` tools plus `browser_recall` over a
per-session Chromium with approvals, URL policy, site permissions, dialogs, auth, select popups
and inspection.

## Shape

It reuses the existing shared contracts (`plugins/browser/src/shared/**`: protocol, constants,
errors, `urlPolicy`, permissions, settings validator and the `BrowserSettings` model), the v2
plugin loader/bundle/controller/model registration (`src/plugins/**`, `src/server/bootstrap.ts`),
the `Tool`/`ToolRegistry` pipeline and `SystemPromptService` (`src/core/tools/**`,
`src/core/prompt/**`), the `EventBus` (`src/core/events/**`) and `ModelService`. The rules that
change an outcome run in pure/backend modules under `plugins/browser/src/backend/**` behind a
`BrowserDriver` seam, reachable by unit tests with a fake CDP driver and no real Chromium.

1. `PluginLoaderService` (exists) reads `package.json#decaf.plugin`, imports `browserBundle` (new)
   from the package entry and runs `registerAlways` (registers the `BrowserSettings` (exists)
   model) then `register` (registers services, controller, tools and prompt section through
   `ctx.effect`).
2. `browserBundle` (new) builds `BrowserSettingsService` (new), `ChromeResolverService` (new),
   `BrowserInstallService` (new), `BrowserRuntimeService` (new), `BrowserViewRegistryService`
   (new) and `BrowserController` (new); when the persisted `enabled` setting is true it also
   registers the 17 tools and the `tool:skt-browser` prompt section.
3. `BrowserController` (new) serves the five view/settings routes and the three install routes
   and validates the view id, query `sessionId`, command body, settings patch and install
   start/cancel, delegating to `BrowserViewRegistryService` (new), `BrowserSettingsService`
   (new), `ChromeResolverService` (new) and `BrowserInstallService` (new).
4. `BrowserViewRegistryService` (new) implements `IBrowserViewSource` (door 6) and owns one view
   per `viewId`: a shared view binds the `BrowserRuntimeService` (new) session manager's active
   tab through its own CDP session, an owned view launches its own `BrowserManager` (new) with
   the shared `urlPolicy` (exists) and owned-page hardening; it emits protocol events and paced
   frames to the view's SSE sink. The controller and transport depend only on the seam.
5. `BrowserRuntimeService` (new) maps `sessionId` to `BrowserManager` (new), which launches
   Chromium through `BrowserDriver` (door 1, `playwright-core` adapter), owns the tabs, `CDPClient`
   (new), `DomService` (new), operations and `BrowserObservation` (new); it emits
   busy/closed/restarted events and cleans up on `workspace/session-archived`.
6. `BrowserTool` (new) wraps the 16 operations and `browser_recall` with argument validation,
   session scoping, one-call-per-session, approval policy, access guard and staleness checks,
   persists observations in `meta.browserContext` on the `tool/result` event, and
   `BrowserRecallService` (new) reads the durable log back.
7. out: SSE events and `{"ok":true}` command replies, settings/status JSON, the persisted
   `BrowserSettings` singleton row through `ModelService` (exists), and tool output text plus
   `browserContext` metadata read on the next request or turn.
8. `ChromeResolverService` (new) walks the candidates of `## Chrome discovery` in order, built by
   `platform` (new), and returns the first one that `IChromeProbe` (new) verifies: it exists, is
   executable and launches for CDP through `BrowserDriver`. A failing candidate is recorded in
   `searched` and the next one is tried. When none passes it returns the structured no-chrome
   payload (`state`, `platform`, `arch`, `searched`, `install`) whose command table comes from
   `platform` (new).
9. `BrowserInstallService` (new) owns the single install job
   (`idle|downloading|extracting|verifying|installing-deps|ready|failed`), its SSE progress,
   cancel, retry, timeout and size bounds; it drives `IChromeInstaller` (new) whose Playwright
   implementation spawns `node node_modules/playwright-core/cli.js install chromium` with
   `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>` (door 8) to
   extract the portable Chrome for Testing archive (158.0.8127.18, revision 1254; no official
   `.exe`/`.msi`/`.pkg`/`.dmg` installer). On Linux, when `<exe> --version` fails with a missing
   shared library, it drives `IChromePrivilegeRunner` (new, door 9) with the deps command
   resolved by `platform` (new) from `/etc/os-release` (`pkexec` + Playwright `install-deps
   chromium` on the Debian/Ubuntu family, `dnf`/`pacman` install commands on the others); the
   browser itself still reaches `ready` when the privilege step is declined or unavailable.
10. out: `GET /browser/chrome/status` (ready or no-chrome payload), `POST`/`DELETE
    /browser/chrome/install`, and `GET /browser/chrome/install` SSE `install` events (including
    the `deps` command/status); when the job reaches `ready`, `ChromeResolverService` (new)
    probes again and reports `chrome.source:"externals"` on the next call with no restart, when
    that build launches.
11. out: the panel hosts `DcfHarnessBrowserChromeInstallComponent` (new, door 7), which renders the
    no-chrome Download flow, install progress, the exact `deps` command being run and the manual fallback command, and
    retries the view stream once on `ready`; view `open` launches the browser found in
    `externals` and the 4503 `error`/`close` events carry the same payload.

```mermaid
sequenceDiagram
    participant PL as PluginLoaderService
    participant BB as browserBundle
    participant BS as BrowserSettingsService
    participant CR as ChromeResolverService
    participant BC as BrowserController
    participant VR as BrowserViewRegistryService
    participant RT as BrowserRuntimeService
    participant MG as BrowserManager
    participant DR as BrowserDriver
    participant CD as CDPClient
    participant DS as DomService
    participant OB as BrowserObservation
    participant BT as BrowserTool
    participant RC as BrowserRecallService
    participant MD as ModelService
    participant UP as urlPolicy
    participant ST as BrowserSettings
    PL->>BB: 1. load bundle from decaf.plugin entry
    BB->>ST: 1. registerAlways registerModel
    BB->>BS: 2. register services
    BB->>CR: 2. register services
    BB->>RT: 2. register services
    BB->>VR: 2. register services
    BB->>BC: 2. register controller + tools + prompt
    BC->>VR: 3. SSE attach / POST command
    VR->>RT: 4. shared manager for sessionId
    VR->>MG: 4. owned manager
    VR->>UP: 3. policy-check nav/open
    MG->>DR: 5. launch Chromium
    DR->>MG: browser + pages
    MG->>CD: 5. CDP session per tab
    MG->>DS: 5. DOM service per tab
    DS->>OB: 5. snapshot observation
    BT->>RT: 6. tool call manager
    BT->>OB: 6. read observation
    BT->>MD: 6. persist tool/result meta
    RC->>MD: 6. read durable history
    BC->>BS: 3. settings GET/PUT
```

```mermaid
sequenceDiagram
    participant CL as Client panel
    participant BC as BrowserController
    participant CR as ChromeResolverService
    participant PL as platform
    participant BI as BrowserInstallService
    participant IS as IChromeInstaller
    participant PW as playwright-core CLI
    participant PR as IChromePrivilegeRunner
    participant VR as BrowserViewRegistryService
    participant VS as IBrowserViewSource
    CL->>BC: 8. GET /browser/chrome/status
    BC->>CR: 8. discover
    CR->>PL: 8. system paths, arch, externals layout, commands
    CR->>CR: 8. scan externals versions
    CR-->>BC: 8. ready or no-chrome payload
    CL->>BC: 9. POST /browser/chrome/install
    BC->>BI: 9. start
    BI->>IS: 9. install
    IS->>PW: 9. cli.js install chromium (PLAYWRIGHT_BROWSERS_PATH in externals)
    PW-->>IS: 10. progress and exit
    IS-->>BI: 10. state transitions
    BI->>PL: 10. linux deps command for os-release
    BI->>PR: 10. pkexec deps command
    PR-->>BI: 10. installed, declined, unavailable or failed
    BI-->>CL: 10. GET /browser/chrome/install SSE
    BI->>CR: 10. ready feeds discovery
    CL->>BC: 11. retry view stream
    BC->>VR: 11. attach
    VR->>VS: 11. open, command
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `browser` has no server runtime today; `BrowserSettings` is a shared model with no persisted row, and `BrowserObservation`/`browserContext` become a versioned tool-result metadata contract; no-Chrome becomes a structured, OS-aware state with an in-app installer instead of a bare 4503 close |
| stored data | the first settings read/write creates the singleton `BrowserSettings` row (`id: "browser"`); no existing data migrates; the installer extracts the portable Chrome for Testing archive under `<externals>/chromium/<platform>-<arch>/<version>/` (`externals` defaults to `<HARNESS__HOME or ~/.decaf-harness>/externals`, git-ignored, `INSTALLATION_COMPLETE` marker); session logs stay append-only |
| readers | the browser panel consumes SSE/REST (`plugins/browser/src/ui/browser-feed.ts`) plus the install stream (`plugins/browser/src/ui/transport/browser-install-feed.ts`) and the new translated keys in `src/frontend/src/assets/i18n/{en,pt}.json`; `browser_recall` and the access-failure pre-step read `tool/result` metadata; the settings screen (`src/frontend/src/app/pages/settings/plugin-settings.registry.ts`) can later load/save via `/browser/settings`; `PARITY.md` §4.1 gains the backend and installer rows |

```mermaid
erDiagram
    BROWSER_SETTINGS ||--o{ BROWSER_SESSION : "configures"
    BROWSER_SESSION ||--o{ BROWSER_TAB : "owns"
    BROWSER_VIEW }o--o| BROWSER_SESSION : "optionally associates"
    BROWSER_TAB ||--o{ BROWSER_OBSERVATION : "produces"
    CHROME_INSTALL ||--o| CHROME_BUILD : "writes"
```

New: the persisted `BrowserSettings` singleton row in `harness_browser_settings`, the in-memory
`BROWSER_VIEW`/`BROWSER_SESSION`/`BROWSER_TAB` registry, the `browserContext` tool-result
metadata, the in-memory `CHROME_INSTALL` job and the on-disk `CHROME_BUILD` under
`<externals>/chromium/<platform>-<arch>/<version>/` (harness home `HARNESS__HOME` or
`~/.decaf-harness`; `browser.externalsDir` override). One-way constraints: settings `id` is the
fixed unique `"browser"` value (door 4); `browserContext.version` is `1` (door 3); the
`IBrowserViewSource` seam shape (door 6); the no-chrome payload and install stream shape
(door 7); the externals layout (door 8); the privilege runner seam (door 9).

```mermaid
stateDiagram-v2
    [*] --> Attached
    Attached --> Live : open command accepted
    Live --> Detached : stream closes (owned view, 30 s grace)
    Detached --> Live : stream reattaches within grace
    Detached --> Closed : grace expires
    Live --> Closed : close, too-many, session-gone, no-chrome, launch-failed
    Live --> Restarting : agent browser closed or restarted
    Restarting --> Closed : close 1012, or 4404 when the session is gone
```

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Downloading : POST /browser/chrome/install
    Downloading --> Extracting : download finishes, child creates the build dir
    Extracting --> Verifying : installer child exits 0
    Verifying --> InstallingDeps : Linux --version fails with missing shared libraries
    Verifying --> Ready : marker, executable and --version match
    InstallingDeps --> Ready : deps installed, or declined, unavailable or failed with fallback command
    InstallingDeps --> Ready : DELETE cancels only the privilege step, deps declined
    Downloading --> Failed : child error, timeout, size cap
    Extracting --> Failed : child error, timeout, size cap
    Verifying --> Failed : missing marker, executable or version mismatch
    Downloading --> Idle : DELETE cancel
    Extracting --> Idle : DELETE cancel
    Verifying --> Idle : DELETE cancel
    Failed --> Downloading : POST retry after partial cleanup
    Ready --> Ready : POST returns ready, no download
```

**Config keys**

Backend loop limits live in `plugins/browser/src/backend/config.ts` (`BrowserEnvironment`, via
`Environment.accumulate` under the `browser` group); user-facing browser settings live in the
persisted `BrowserSettings` row and are read per call. The plugin never imports `src/core`: it
resolves the harness home from `HARNESS__HOME` itself, as
`plugins/creator/src/backend/console/config.ts:120-134` does.

| Config key | Env override | Default | Meaning |
| --- | --- | --- | --- |
| `browser.dataDir` | `BROWSER__DATA_DIR` | `<HARNESS__HOME or ~/.decaf-harness>/browser` | Base directory for output files and containment of `BrowserSettings.outputDir`. |
| `browser.externalsDir` | `BROWSER__EXTERNALS_DIR` | `<HARNESS__HOME or ~/.decaf-harness>/externals` | Root of the downloaded Chromium builds (`<externals>/chromium/<platform>-<arch>/<version>/`); the harness home root (`HARNESS__HOME`, default `~/.decaf-harness`) comes from the repo config; the folder is git-ignored. |
| `browser.allowedLoopback` | `BROWSER__ALLOWED_LOOPBACK` | empty string | Server-side comma-separated loopback allowlist; combined with `open.allowedLoopback` and the always-allowed set folded by `urlPolicy`. |
| `browser.maxViews` | `BROWSER__MAX_VIEWS` | `4` | Maximum concurrent owned views (`SCREENCAST_MAX_PAGES`). |
| `browser.graceMs` | `BROWSER__GRACE_MS` | `30000` | Owned view/page detach grace before close (`SCREENCAST_GRACE_MS`). |
| `browser.executablePath` | `BROWSER__EXECUTABLE_PATH` | empty string | Explicit Chrome/Chromium executable path (`exec-path` in `## Chrome discovery`). |
| `browser.installTimeoutMs` | `BROWSER__INSTALL_TIMEOUT_MS` | `600000` | Wall-clock bound of one install job before it fails with `install-timeout`. |
| `browser.installMaxBytes` | `BROWSER__INSTALL_MAX_BYTES` | `1073741824` (raised in the build from `268435456`: the unpacked build takes about 730 MB, see `REPORT.md`) | Size bound (archive or unpacked build) before the install fails with `install-too-large`; also shown in the panel's download confirmation. |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /browser/view/:viewId/stream` (`?sessionId=` optional) | view id path, optional session id query | SSE events `state`, `tabs`, `agent`, `frame`, `dialog`, `auth`, `auth-end`, `select`, `cursor`, `inspect`, `inspect-pick`, `perm-state`, `perm-ask`, `perm-ask-end`, `error`, `close`; the no-chrome `error` and 4503 `close` events carry `noChrome` | `200` stream, `404` plugin disabled or missing route; SSE close codes `4404`, `4503`, `1012`, `1013`, `1011` | harness client (loopback or bearer-auth); others `401`/`403` | 
| `POST /browser/view/:viewId/:command` (`?sessionId=` optional) | `BrowserClientCommand` JSON body, `command` path matching `t` | `{"ok":true}` | `200`, `422` malformed or unknown command, `423` URL blocked, `404` unknown view, `409` too many views | harness client (loopback or bearer-auth); others `401`/`403` |
| `GET /browser/settings` | none | `{settings, defaults, display}` | `200`, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |
| `PUT /browser/settings` | `{settings: patch}` | `{settings}` | `200`, `422` invalid field, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |
| `GET /browser/chrome/status` | none | `{state, chrome: {source, path?, version?}, activeSessions}` plus on `no-chrome`: `{platform, arch, searched, install: {commands, note, download}}` | `200`, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |
| `POST /browser/chrome/install` | none | `{state, progress?, error?, code?, deps?}` | `202` started, `200` already running or ready, `422` unsupported platform, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |
| `DELETE /browser/chrome/install` | none | `{state}` | `200`, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |
| `GET /browser/chrome/install` | none | SSE `event: install` with `{t:"install", state, progress?, error?, code?, deps?}` | `200` stream, `404` plugin disabled | harness client (loopback or bearer-auth); others `401`/`403` |

## Chrome discovery

This section is the only home of the order and of the candidate list. Every other place points
here, so changing the order is one edit in this table and one in `CHROME_DISCOVERY_ORDER`
(`plugins/browser/src/backend/platform.ts`).

| # | Family | `chrome.source` | Candidates |
| --- | --- | --- | --- |
| 1 | explicit path | `exec-path` | `BROWSER__EXECUTABLE_PATH` |
| 2 | downloaded build | `externals` | `<externals>/chromium/<platform>-<arch>/<version>/`, newest version first, marker required |
| 3 | settings | `configured` | settings `chromePath` |
| 4 | environment | `env` | `CHROME_PATH` |
| 5 | Google Chrome | `system` | per-OS list below |
| 6 | Chromium | `system` | per-OS list below |
| 7 | Microsoft Edge | `system` | per-OS list below |
| 8 | Playwright cache | `playwright-cache` | installed `chromium-<rev>` with `INSTALLATION_COMPLETE`, highest revision first (numeric) |
| 9 | none | `none` | no candidate passed |

Assumption (one reading of a dictated sentence): the owner's second "Chrome" means Chromium. The
orchestrator told the owner so. No other family is searched and there is no preferred-browser
setting; this list overrides the longer one in the handoff.

| Family | linux | darwin | win32 |
| --- | --- | --- | --- |
| Google Chrome | names `google-chrome`, `google-chrome-stable`, `google-chrome-beta`; `/opt/google/chrome/chrome`; flatpak `com.google.Chrome` | `Google Chrome.app`, then `Google Chrome Canary.app` | `Google\Chrome\Application\chrome.exe` |
| Chromium | names `chromium`, `chromium-browser`; `/snap/bin/chromium`; flatpak `org.chromium.Chromium` | `Chromium.app` | `Chromium\Application\chrome.exe` |
| Microsoft Edge | names `microsoft-edge`, `microsoft-edge-stable`; `/opt/microsoft/msedge/msedge`; flatpak `com.microsoft.Edge` | `Microsoft Edge.app` | `Microsoft\Edge\Application\msedge.exe` |

- **linux:** each name is looked up in every `PATH` directory (in code, no shell), then in
  `/usr/bin` and `/usr/local/bin`; then the fixed paths; then the flatpak export wrappers in
  `/var/lib/flatpak/exports/bin/` and `~/.local/share/flatpak/exports/bin/`.
- **darwin:** each bundle in `/Applications`, then `~/Applications`, at
  `Contents/MacOS/<bundle name without .app>`.
- **win32:** each path under `%ProgramFiles%`, `%ProgramFiles(x86)%`, then `%LOCALAPPDATA%`; an
  unset variable is skipped.
- **Playwright cache root:** `PLAYWRIGHT_BROWSERS_PATH` when set (the value `0` counts as unset),
  else linux `${XDG_CACHE_HOME:-~/.cache}/ms-playwright`, darwin
  `~/Library/Caches/ms-playwright`, win32 `%LOCALAPPDATA%\ms-playwright`. The executable inside a
  revision follows the `playwright-core` registry table for the platform and architecture.
- A path produced twice is tried once, at its first position.

**Verification.** `IChromeProbe` (`plugins/browser/src/backend/browser/chrome-probe.ts`) checks, in
order, that the file exists, that it is executable (`X_OK`; on win32, that it is a file), and that
it launches headless through `BrowserDriver` with the same pipe transport the plugin uses, answers
CDP `Browser.getVersion`, and closes within 10 000 ms. The probe uses a temporary profile and
removes it. `<exe> --version` is not enough: a confined snap or a flatpak wrapper can answer it and
still fail under CDP.

**`searched`.** One entry `{source, candidate, outcome}` per candidate, in order, with `outcome`
`unset | missing | not-executable | launch-failed | ok`. An env or settings key that is empty is
recorded by its key name as `unset`.

**Cost.** A passing result is cached until the settings change, an install reaches `ready`, or a
launch of that executable fails; a run where nothing passes is never cached. Concurrent callers
share one running probe.

## Plugin structure

Mandatory. A mismatch with this tree or with the import table is a refusing review finding. Sources:
`workdocs/ai/skills/harness-plugin/SKILL.md` section 2, `workdocs/ai/skills/harness-ui-components/SKILL.md`,
`plugins/browser/AGENTS.md`.

```
plugins/browser/src/
  index.ts                         shared + backend (loader entry)
  shared/                          isomorphic: contracts, models, pure rules
    index.ts  constants.ts  errors.ts  permissions.ts  protocol.ts  settings.ts
    url-policy.ts  view-source.ts (new)
    models/BrowserSettings.ts
  backend/                         Node/Nest only
    index.ts  bundle.ts  config.ts  platform.ts
    http/        BrowserController.ts
    services/    BrowserSettingsService.ts  ChromeResolverService.ts  BrowserInstallService.ts
                 BrowserRuntimeService.ts  BrowserViewRegistryService.ts  BrowserRecallService.ts
    install/     installer.ts  playwright-installer.ts  privilege-runner.ts
    browser/     driver.ts  playwright-driver.ts  chrome-probe.ts  manager.ts  ...  operations/
    cdp/  dom/  screencast/  tools/  memory/
  ui/                              Angular only
    index.ts                       the ./ui entry
    components/harness-browser-chrome-install/        (new)
      harness-browser-chrome-install.component.ts / .html / .scss / .spec.ts
      theme.ts  README.md
    transport/browser-install-feed.ts                 (new)
    helpers/                       existing helpers + install-flow.ts (new)
    models/BrowserSettings.ts      existing
    browser-panel.component.ts / .html / .scss / .spec.ts   existing, stays here
    browser-feed.ts  dev-fake-feed.ts  theme.ts             existing, stay here
```

- The plugin owns its UI. `BrowserPanelComponent` keeps its place and name; no other file is added
  to the root of `ui/`. A new component goes to `ui/components/<name>/` with the six files above
  and is named `DcfHarnessBrowser<Name>Component`, selector `ngx-decaf-harness-browser-<name>`,
  exported from `ui/index.ts`.
- `DcfHarnessBrowserChromeInstallComponent` holds the whole no-chrome flow of S11; the panel only
  renders it in the `no-chrome` state and retries its stream when it reports `ready`.
- `IBrowserInstallFeed` is declared in `shared/protocol.ts`; its injection token
  `BROWSER_INSTALL_FEED` and the default HTTP client live in `ui/transport/`.
- `config.ts` and `platform.ts` are backend files: both need Node, and `shared/` is compiled into
  the Angular build.

| Folder | May import | Never |
| --- | --- | --- |
| `shared/` | `shared/`, external isomorphic packages | `node:*` and Node built-ins, `@nestjs/*`, `@angular/*`, `playwright-core`, `../backend`, `../ui` |
| `backend/` | `backend/`, `shared/`, Node, Nest, `@decaf-ts/*`, `playwright-core` (door 1) | `../ui`, `@angular/*`, `@harness/*`, any repository `src/` path |
| `ui/` | `ui/`, `shared/`, `@angular/*`, `@ngx-translate/core`, `rxjs`, `@decaf-ts/*` client packages, `@decaf-ts/harness/shared`, `@harness/*` | `../backend`, `node:*`, `@nestjs/*`, `playwright-core`, another plugin, `src/frontend` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| Chromium control dependency | `plugins/browser/package.json` dependencies add `"playwright-core": "1.65.0"`; imported only inside `plugins/browser/src/backend/**` behind the structural `BrowserDriver` seam (`browser/driver.ts` + `browser/playwright-driver.ts`, dynamic import in the adapter); the installer uses the same package's CLI (`node node_modules/playwright-core/cli.js install chromium`) and registry metadata, with no `@puppeteer/browsers` dependency and no official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) | `puppeteer-core@25.5.0` port (highest fidelity, but the package is not installed and implementer dispatches may not install it); raw CDP over `--remote-debugging-pipe` (reimplements browser driver, target lifecycle, pipe framing and cleanup) |
| View-scoped wire contract consumed by the panel | `GET /browser/view/{viewId}/stream?sessionId=` SSE with `event: <type>` and JSON data (`frame`: `{t:"frame",seq,w,h,jpeg:"<base64>"}`; `close`: `{code,reason,noChrome?}`); `POST /browser/view/{viewId}/{command}?sessionId=` with command JSON and `{ok:true}` | session-scoped path (`/browser/view/:sessionId/:viewId/...`, rejects the finished panel and session-less use); WebSocket `/browser/view/:viewId` + `ws` dependency |
| Tool-result `browserContext` metadata | `tool/result` event `payload.result.meta.browserContext = {version:1, observation?: BrowserObservation, imageRuntimeId?, imageDomId?, imageTabId?, accessFailure?}` with observation `{version:1, runtimeId, tabId, domId, mode, baseDomId?, output, fullOutput, url?, title?, capturedAt?, visitId?, extraction?}` | a separate persisted observations table (splits the evidence trail from the tool result it annotates and adds a migration/cleanup surface) |
| Persisted settings model | `@table("harness_browser_settings") BrowserSettings` singleton row `id: "browser"` read/written through decaf `ModelService` | dsh-style JSON file under the plugin data dir (breaks the repository persistence convention and needs its own locking/atomic write) |
| Model-facing browser tool contract | 16 tool names `browser_start`, `browser_goto`, `browser_refresh`, `browser_restore_state`, `browser_new_tab`, `browser_switch_tab`, `browser_close_tab`, `browser_click`, `browser_input`, `browser_reveal_offscreen`, `browser_scroll_next_screen`, `browser_scroll_to_page`, `browser_execute_script`, `browser_observe`, `browser_view_elements`, `browser_wait`, plus `browser_recall`, with `PARAMETER_SCHEMAS` from dsh `tool-schemas.ts` (recall without legacy `facts`) | a narrower renamed tool set (breaks the dsh prompt/skill guidance and the documented parity map) |
| View source seam (carrier boundary) | `plugins/browser/src/shared/view-source.ts` exports `IBrowserViewSource` (`attach(viewId, sink)`, `detach(viewId)`, `open(viewId, command)`, `command(viewId, command)`, `close(viewId)`, `snapshot()`) consumed by `BrowserController` and the view transport, implemented by `BrowserViewRegistryService`; a future Tauri carrier implements the same contract | controller and transport talk to the Chromium registry directly (couples the wire contract to Chromium and blocks the Tauri carrier without rewriting controllers) |
| No-chrome payload and install wire contract | `IBrowserNoChromeInfo = {state:"no-chrome", platform, arch, searched, install:{commands, note, download?}}` carried by `GET /browser/chrome/status` and the 4503 `error`/`close` events; `GET /browser/chrome/install` SSE `event: install` `{t:"install", state, progress?, error?, code?, deps?: {status, command?, manualCommand?}}`; `POST`/`DELETE /browser/chrome/install`; all `protocol.ts` additions are optional fields or new event/command types so the finished panel keeps compiling unchanged | free-form error text only (panel cannot localize OS-specific guidance or drive the Download button); reusing the view SSE channel (the no-chrome state precedes any view stream and the install job is global, not view-scoped) |
| Externals install layout | Downloaded browsers live under `<externals>/chromium/<platform>-<arch>/<version>/` (`platform` is `linux\|darwin\|win32`, `arch` is `x64\|arm64`, `version` is the registry browser version, e.g. `158.0.8127.18`); `externals` defaults to `<resolveHarnessHome()>/externals` (`HARNESS__HOME` or `~/.decaf-harness`, `BROWSER__EXTERNALS_DIR` override) and the folder is git-ignored; the Playwright CLI child gets `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>` and writes its `chromium-<revision>` directory with the `INSTALLATION_COMPLETE` marker there, so several versions coexist; discovery reads it as the `externals` family of `## Chrome discovery` | `<BROWSER__DATA_DIR>/chromium` (the data dir holds outputs and `outputDir` containment, may be overridden per deployment) or Playwright's default cache (`~/.cache/ms-playwright`, a global cache shared with unrelated Playwright consumers); flat directory without version (cannot keep several versions) |
| Privilege escalation seam | `plugins/browser/src/backend/install/privilege-runner.ts` exports `IChromePrivilegeRunner` (`run(argv, options: {signal})` returning `installed\|declined\|unavailable\|failed`); the default runner spawns `pkexec <argv>` (polkit dialog; the harness never sees or stores the password), and tests inject a fake runner with no real `pkexec` | `sudo` through a shell (needs a TTY and cannot show a polkit dialog), running the package install in-process (no root, no user consent), or leaving the Linux deps step as a printed command only (the owner requires the Download flow to try the root step itself) |

- Nothing else in this change is hard to reverse.

## Carrier awareness

The product ships per OS (Linux, macOS, Windows) and will also ship as a desktop carrier built on
Tauri. This change writes no Tauri code; it keeps these constraints true so the carrier can land
later (`TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`).

- **One platform module.** OS-specific rules live in `plugins/browser/src/backend/platform.ts`
  (pure functions taking `platform`, `arch`, `env`, `homedir`, `osRelease`): the candidates of
  `## Chrome discovery`, arch normalization, the externals path layout with platform/arch/version
  segments, supported Chrome for Testing build selection, the Linux deps command resolved from
  `/etc/os-release` for apt/dnf/pacman, and manual install commands. Paths are joined with
  `path.win32` or `path.posix` chosen by the `platform` argument, never the host's `path`, so one
  host tests every OS. No other module branches on `process.platform`; discovery never invokes a
  shell. Unit tests cover the win32, darwin and linux branches.
- **Portable archive on every OS.** The main path on Linux, macOS and Windows is the portable
  Chrome for Testing archive extracted under `externals` (no administrator, no permission dialog
  for the download itself); the official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) is
  never run in this spec and is recorded in the ticket as an optional alternative.
- **Transport separable from Chromium.** `plugins/browser/src/shared/view-source.ts` defines
  `IBrowserViewSource` (door 6); `BrowserController` and the view transport depend only on that
  seam and `BrowserViewRegistryService` is the Chromium implementation. A Tauri native-webview
  carrier can implement the same contract and feed the same panel protocol without touching
  controllers.
- **Headed/headless is a setting.** `BrowserSettings.headless` stays the only visibility switch;
  no carrier-specific branch.
- **URL policy unchanged.** Nothing hard-codes `localhost` or another origin beyond the existing
  `urlPolicy` rules.
- **What the Tauri carrier will need:** Rust-side commands mirroring dsh
  `src/web-sidebar/extended/client/native-browser.ts` (`browser_supported`, `browser_open`,
  `browser_navigate`, `browser_back`, `browser_forward`, `browser_reload`, `browser_set_bounds`,
  `browser_set_visible`, `browser_set_zoom`, `browser_eval`, `browser_design_drain`,
  `browser_close`, event `skt-browser:state`); a native panel surface (child webview bounds
  instead of the screencast canvas) wired to the panel protocol; dialog/auth/select overlays over
  the native view; per-OS packaging (Windows installer, macOS app bundle, Linux package). Recorded
  in the ticket; not a blocker for this spec.

## Criteria

### S1: Plugin activation, settings and Chrome discovery (P1)

The plugin loads from the allowlist, persists its settings and reports Chrome resolution and the
no-chrome state without failing boot.

**Acceptance Criteria**

1. WHEN the harness boots with `PLUGINS__ENABLED__0=@decaf-ts/harness-browser` THEN the loader SHALL report the plugin enabled with bundle `browser` and zero boot errors, and `GET /plugins` SHALL list it enabled.
2. WHEN the plugin is absent or disabled THEN the harness SHALL boot and every `/browser/*` route SHALL answer HTTP 404.
3. WHEN `GET /browser/settings` is called THEN the response SHALL be 200 with `{settings, defaults, display}` where `settings` equals `DEFAULT_BROWSER_SETTINGS` merged with the persisted row and `display` is false only on Linux with neither `DISPLAY` nor `WAYLAND_DISPLAY`.
4. WHEN `PUT /browser/settings` receives `{settings:{headless:false}}` THEN the singleton `BrowserSettings` row SHALL persist `headless:false` and a later `GET /browser/settings` after a server restart SHALL return `headless:false`.
5. IF a settings patch sets `chromePath:"bin/chrome"`, `outputDir` outside the browser data dir, an unknown `approvalMode`, or `viewportWidth:0` THEN the server SHALL answer 422 naming the failing field and persist nothing.
   - `chromePath: "bin/chrome"` → 422 field `chromePath`; `outputDir: "/outside"` with data dir `/data/browser` → 422 field `outputDir`; `approvalMode: "sometimes"` → 422 field `approvalMode`; `viewportWidth: 0` → 422 field `viewportWidth`; valid `{headless:false}` → 200.
6. WHEN `GET /browser/chrome/status` is called THEN it SHALL return 200 `{state, chrome, activeSessions}` where `chrome.source` and `chrome.path` name the first candidate, in the order of `## Chrome discovery`, that passes its verification; a candidate that is missing, not executable or fails the launch check SHALL be recorded in `searched` and the next one tried; `state` is `ready` when one passes and `no-chrome` otherwise; an installed system browser is reported as `system` and requires no download; a second call after a pass SHALL launch no new probe, and concurrent calls SHALL share one.
   - every family present → `exec-path`; an `externals` build plus Google Chrome → `externals`; two `externals` versions → the newest with marker; Google Chrome, Chromium and Edge present → Google Chrome; Google Chrome failing the launch check plus Chromium → Chromium, with Google Chrome recorded `launch-failed`; only `/snap/bin/chromium`, failing, plus Edge → Edge; only the Playwright cache with revisions 999 and 1254 → `playwright-cache` at 1254; `BROWSER__EXECUTABLE_PATH` pointing to a missing file plus Google Chrome → `system`; none → `no-chrome` with `chrome.source:"none"` and no `path`.
7. IF no Chrome executable resolves THEN the plugin SHALL still load and `GET /browser/settings` SHALL answer 200; a view `open` SHALL emit SSE `{t:"error",code:"no-chrome",message,noChrome}` followed by `{t:"close",code:4503,reason:"no-chrome",noChrome}` where both `noChrome` payloads equal the `GET /browser/chrome/status` no-chrome payload.
8. WHEN the persisted `enabled` setting is false at activation THEN the bundle SHALL register no browser tools and no `tool:skt-browser` prompt section, `GET /browser/settings` SHALL stay 200, and `GET /browser/chrome/status` SHALL report `state:"disabled"`; WHEN a browser tool is invoked while a live settings update has `enabled:false` THEN it SHALL return an error result naming the disabled browser.

### S2: Runtime, lifecycle, identity and window fit (P1)

One Chromium per session with lazy launch, serialized work, safe teardown and headed
identity.

**Acceptance Criteria**

9. WHEN a `browser_*` tool runs for a session with no browser THEN `BrowserManager` SHALL launch Chromium through `BrowserDriver` with `pipe:true`, argument `--disable-blink-features=AutomationControlled`, `--window-size=<w>,<h+143>` when headless, and `--no-sandbox --disable-setuid-sandbox` only when `noSandbox` is true; a headless launch SHALL present a user agent containing `Chrome/` and never `HeadlessChrome/`.
   - headless true, `noSandbox` false, viewport 1280×900 → args include `--window-size=1280,1043` and exclude `--no-sandbox`; `noSandbox` true → includes both `--no-sandbox` and `--disable-setuid-sandbox`; headless false → omits `--window-size`.
10. WHILE a session browser exists, WHEN the session is archived on `workspace/session-archived` or the plugin is disabled THEN the runtime SHALL close Chromium and release every tab's DOM/CDP resources within 5 000 ms, terminating the process when graceful close times out.
11. WHEN two browser tool calls for the same session run concurrently THEN the second SHALL fail with the message `A browser call is already running for this Session` and SHALL dispatch no second browser action.
12. IF Chromium disconnects or is closed externally THEN the next browser tool call SHALL fail with `Browser was closed. Call browser_start again` and the manager SHALL reset `runtimeId`, tabs and active tab.
13. WHEN a headless tab is opened THEN `fitWindow` SHALL resize the window in at most 4 measured rounds toward the configured viewport clamped to 1920×1200; IF no measurement is available THEN the view SHALL call `Emulation.setDeviceMetricsOverride` with the clamped viewport and dpr.
14. WHEN a browser tool call starts and ends for a session with a shared view attached THEN the view SHALL receive `{t:"agent",busy:true}` at start and `{t:"agent",busy:false}` at end.

### S3: CDP/DOM pipeline and observations (P1)

The snapshot pipeline produces versioned observations that the tools and recall consume.

**Acceptance Criteria**

15. WHEN `browser_start` runs with a URL THEN the tool SHALL return status `success` with `meta.browserContext.observation` whose `version` is `1`, `mode` is `full`, `domId` matches `dom\d+`, `runtimeId` and `tabId` are non-empty, and `output` carries `[N]` element markers and `[view:ID]` markers when visual elements exist.
16. WHEN `browser_observe` runs with `format:"markdown"` THEN `observation.output` SHALL contain the pruned accessibility-tree rendering ending with `## Action references`; with the default `html` format it SHALL contain the HTML serializer output.
17. WHEN two consecutive observations see an unchanged representation within the incremental threshold THEN the second SHALL use `mode:"incremental"` or `"nochange"` with `baseDomId` equal to the preceding `domId`; an explicit `browser_observe` SHALL force `mode:"full"`.
18. WHEN the main frame navigates THEN the tab's `visitId` SHALL change to a new UUID and a later `browser_recall` bundle SHALL place the later observation in a new visit.

### S4: Agent tools, approval, guards and recall (P1)

The model gets the full dsh tool surface with the harness pipeline's guards.

**Acceptance Criteria**

19. WHEN the plugin is active with `enabled:true` THEN the tool registry SHALL list all 16 `browser_*` tools in dsh registration order plus `browser_recall`, and the assembled prompt SHALL include the `tool:skt-browser` section at order 2050.
20. WHEN `approvalMode` is `mutating` and the harness guard asks THEN exactly the 12 mutating tools SHALL require approval (`browser_start`, `browser_goto`, `browser_refresh`, `browser_restore_state`, `browser_new_tab`, `browser_close_tab`, `browser_click`, `browser_input`, `browser_reveal_offscreen`, `browser_scroll_next_screen`, `browser_scroll_to_page`, `browser_execute_script`), while `browser_execute_script` with `guide:true` and no `script`, `browser_observe`, `browser_view_elements`, `browser_wait`, `browser_switch_tab` and `browser_recall` SHALL be allowed without asking; with `approvalMode:"off"` no browser tool SHALL ask; with `approvalMode:"always"` every browser tool SHALL defer to the harness guard.
21. WHEN `browser_execute_script` runs with `guide:true` and no `script` THEN it SHALL return the extraction guide text only and perform no page action; with neither `script` nor `guide:true` it SHALL fail with `Provide script or guide: true`.
22. WHEN `browser_wait` receives `seconds` below 0, above `maxWaitSeconds` (300 by default) or non-finite THEN it SHALL fail naming the allowed range and perform no wait.
23. IF a click, input, view-elements, reveal or scroll tool runs after the active tab URL changed since the last observation THEN it SHALL fail with `Browser URL changed; call browser_observe before using stale element or container references. No action performed.` and dispatch no CDP input.
24. WHEN a tool observation matches an access-challenge signature THEN the result SHALL have status `error` and include `BROWSER_ACCESS_BLOCKED:`; the next call for that origin in the same turn SHALL fail before dispatch; after 3 access-failure tool results in one turn the next `agent/pre-step` SHALL throw `BROWSER_ACCESS_BLOCKED: Repeated website access failures; stop this task and report the limitation.`
25. WHEN `browser_execute_script` output exceeds `scriptMaxLines` (100) or `scriptMaxBytes` (8192) THEN the tool SHALL write the full text under `<dataDir>/outputs/browser-script-<uuid>.txt` and return a head preview plus `... output truncated ...` and the absolute path.
26. WHEN `browser_view_elements` is called with `viewIds` THEN it SHALL write one bounded JPEG per captured `[view:ID]` under `<dataDir>/outputs/` and return each path with status `success`, `partial` or `error` matching the found ids.
27. WHEN `browser_recall` runs with `mode:"bundles"` THEN it SHALL list archived visits grouped by `(runtimeId, tabId, visitId)` with observation ids and event sequence bounds read from durable `tool/result` events; when given `observationId` it SHALL return `fullOutput` slices bounded by `limit` 1–12000 and exact `sourceSpans` for `query` matches; invalid `mode`, `limit` above 30 or an unknown `observationId` SHALL return an error result.

### S5: View stream and commands (P1)

The finished panel's SSE stream and REST command route work end to end.

**Acceptance Criteria**

28. WHEN `GET /browser/view/:viewId/stream` is requested for a new `viewId` THEN the server SHALL answer 200 `text/event-stream` and register the view sink before any command for it is accepted; every SSE frame SHALL carry `event: <event.t>` and JSON `data` matching `plugins/browser/src/shared/protocol.ts`.
29. WHEN `POST /browser/view/:viewId/open` receives `{t:"open",url,w,h,dpr,allowedLoopback}` THEN the server SHALL clamp the viewport to 200–1920 by 200–1200 with dpr 1–2, navigate to the policy-checked URL, and emit `state`, `tabs` and a `frame` event.
30. WHEN Chromium emits a screencast frame THEN the server SHALL forward it as a `frame` SSE event no later than 100 ms after arrival, acknowledge it to CDP at the paced interval, and keep at most 64 pending frames by dropping the oldest beyond 64.
31. WHEN the panel sends a command to `POST /browser/view/:viewId/:command` THEN each of the 23 `BrowserClientCommand` types SHALL be accepted at its own path with matching body `t`, returning 200 `{"ok":true}`; a malformed body or unknown command SHALL return 422 with no side effect.
32. IF a `nav` or `open` URL violates the shared `urlPolicy` THEN the server SHALL reject it with HTTP 423 `BrowserUrlBlockedError` carrying `reason` and emit SSE `{t:"error",code:"url-blocked",message:<reason>}`; a loopback literal or `localhost` on a port other than the harness port SHALL be accepted.
   - `file:///etc/passwd` → 423 `scheme`; `http://169.254.1.2/` → 423 `link-local`; `http://localhost:<harnessPort>/` → 423 `harness`; `http://localhost:5173/` → 200.
33. IF `POST /browser/view/:viewId/:command` targets an unknown `viewId` THEN the server SHALL answer 404; IF an owned view `open` arrives while 4 owned views are live THEN it SHALL emit SSE `{t:"error",code:"too-many"}` and `{t:"close",code:1013}` and answer 409.
   - unknown view → 404; 5th owned view → 409 plus `too-many` and close 1013; malformed body → 422.

### S6: Viewer interactivity (P1)

Input, dialogs, auth, select popups, inspect, pause/resize and site permissions behave like dsh.

**Acceptance Criteria**

34. WHEN the panel sends `mouse`, `wheel`, `key` or `text` commands THEN the server SHALL dispatch them through the shared input mapping as CDP input events (mouse release waits for the matching press; printable keys and Enter emit `char`; wheel updates motion tracking; `text` uses `Input.insertText`).
35. WHEN the page opens a JS dialog, an HTTP auth challenge or a native `<select>` popup THEN the server SHALL emit `dialog`, `auth` or `select`; `dialog-answer` SHALL call `Page.handleJavaScriptDialog`; `auth-answer`/`auth-cancel` SHALL answer `Fetch.continueWithAuth` with `ProvideCredentials`/`CancelAuth` and SHALL never write username or password to logs, session events or error messages; an unanswered challenge SHALL continue with `Default` after 60 000 ms.
36. WHEN `inspect` is turned on and the user clicks the page THEN the server SHALL inject the design runtime, emit `{t:"inspect",on:true}` where applicable and `inspect-pick` items capped by `BROWSER_PICK_CAPS` with styles limited to color, background, fontSize, fontWeight and fontFamily; Escape in the page SHALL emit `{t:"inspect",on:false}`; cursor events SHALL be emitted at most once per 100 ms.
37. WHEN the panel sends `{t:"live",on:false}` THEN the server SHALL stop the screencast and keep only the last `resize`; `{t:"live",on:true}` SHALL resume at the settled size; concurrent resizes SHALL run one at a time and apply only the last waiting size.
38. WHEN site-permission commands run THEN the server SHALL use the 13 shared row ids in order with dsh's CDP descriptors via `Browser.setPermission`, emit `perm-state` with `insecure:true` for plain-http non-loopback origins, hold an undecided askable page request for at most 60 000 ms (denying and storing nothing on timeout), join same-origin same-row asks into one card, and deny immediately when no view is attached.
   - stored `granted` → allow; stored `denied` → deny; undecided with view → `perm-ask`; undecided without view → deny; 60 s timeout → deny and setting stays `prompt`; plain-http remote origin → `insecure:true`.
39. WHEN `resize` or `open` carries `fixed:true` THEN the server SHALL call `Emulation.setDeviceMetricsOverride` with the clamped viewport and dpr; with `fixed:false` in a headless browser it SHALL fit the OS window; in a visible browser it SHALL not resize the window and SHALL report the measured page size.

### S7: View lifecycle, session binding and cleanup (P1)

Views bind to sessions optionally, follow the agent browser, and release resources.

**Acceptance Criteria**

40. WHEN `?sessionId=<id>` names a nonexistent session THEN the stream SHALL emit `{t:"error",code:"session-gone"}` and close `{code:4404}`; WHEN the session exists and its manager has tabs THEN the view SHALL bind the active tab through a dedicated CDP session, follow active-tab changes, and emit `state` and `tabs`.
41. WHEN no session association exists, or the associated runtime has no manager or tabs THEN the view SHALL run in owned mode with one headless `pipe:true` Chromium page and no tab strip; WHEN its stream closes THEN the page SHALL survive 30 000 ms for a reattach and be closed when the grace window expires.
42. WHILE an owned view is active THEN downloads and file chooser dialogs SHALL be denied, `window.open` and `target` anchors SHALL navigate the same page, popups SHALL be followed into the page, and every main-frame navigation request SHALL pass the shared `urlPolicy` before continuing.
43. WHEN the agent browser closes or restarts THEN a shared view SHALL close with `{code:1012}` if the session still exists or `{code:4404}` if it is gone; WHEN the plugin is disabled or the server shuts down THEN every view, browser, timer and listener SHALL be released through `ctx.effect` disposers.
44. WHEN `PUT /browser/settings` flips `headless` while a session browser is running THEN the runtime SHALL restart that browser in the new mode and reopen its tabs in order with the same active tab; shared views SHALL close with `{code:1012}`.

### S8: Documentation and parity (P2)

The repository docs reflect the shipped backend.

**Acceptance Criteria**

45. WHEN the feature lands THEN `plugins/browser/README.md` and `plugins/browser/AGENTS.md` SHALL describe the backend layout, the view/settings/install HTTP routes, the tool list, the discovery order, the config keys (`BROWSER__EXECUTABLE_PATH`, `BROWSER__EXTERNALS_DIR`, `BROWSER__INSTALL_TIMEOUT_MS`, `BROWSER__INSTALL_MAX_BYTES`), the `externals` layout, the `IBrowserViewSource` seam and the test commands, and `PARITY.md` §4.1 SHALL list the ported backend modules (including the Chrome installer and its Linux deps step) and the items dropped from dsh as recorded in `evidence/DSH-MAP.md` §3, with the Tauri native webview carrier pointing at the deferred ticket.

### S9: Extended Chrome discovery, platform module and no-chrome guidance (P1)

When no Chromium resolves the user sees an OS-aware, secret-free payload with the exact manual
commands, and an installed Chrome or a downloaded build in `externals` is found without any
download.

**Acceptance Criteria**

46. WHEN `GET /browser/chrome/status` is called and no Chrome resolves THEN it SHALL answer 200 `{state:"no-chrome", chrome:{source:"none"}, activeSessions, platform, arch, searched, install:{commands, note, download}}` where `platform` is `linux|darwin|win32`, `arch` is the normalized `x64|arm64`, `searched` lists every candidate of `## Chrome discovery` for that OS as `{source, candidate, outcome}` in discovery order (unset env and settings keys by name, the `externals` root when it holds no build), `install.commands` lists the per-OS manual commands, `install.note` explains the alternatives, `install.download` is `{browser:"Chrome for Testing", version:"158.0.8127.18", url, maxBytes}` from the `playwright-core` registry and `browser.installMaxBytes`, and no secret or credential appears in any field.
   - linux x64 with no Chrome → `platform:"linux"`, `arch:"x64"`, `searched` contains `BROWSER__EXECUTABLE_PATH` and `CHROME_PATH` as `unset`, and the `externals` root, `/usr/bin/google-chrome`, `/snap/bin/chromium`, `/opt/microsoft/msedge/msedge` and the Playwright cache root as `missing`; `install.commands` contains `node node_modules/playwright-core/cli.js install chromium` and the Linux package suggestion; Windows x64 → `platform:"win32"`, backslash system paths, winget/choco suggestions.
47. WHEN the `platform` helpers are called for win32, darwin and linux THEN they SHALL return that OS's candidates exactly as `## Chrome discovery` lists them, with that OS's path separator, the normalized architecture, the `externals` path layout for platform/arch/version, the supported Chrome for Testing build (linux x64/arm64, darwin x64/arm64, win32 x64; win32 arm64 unsupported) and the per-OS manual install command list; discovery SHALL NOT spawn a shell and SHALL NOT hard-code a `localhost` origin. Tests SHALL pass the environment, home, file system and probe as fixtures for the three OSes and SHALL NOT read the host's browsers.
   - win32 x64 → `C:\Program Files\Google\Chrome\Application\chrome.exe` first, `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` among the Edge candidates, and `<externals>\chromium\win32-x64\<version>`; darwin arm64 → `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` before `/Users/u/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; linux with `PATH=/custom/bin` → `/custom/bin/google-chrome` before `/usr/bin/google-chrome`; `XDG_CACHE_HOME=/c` → cache root `/c/ms-playwright`; linux arm64 → build `chrome-linux-arm64/chrome`; win32 arm64 → no build.

### S10: In-app Chromium download and install (P1)

The Download button runs one bounded, cancellable, resumable install of the portable Chromium
archive for the user's OS and architecture under `<harness home>/externals`, tries the Linux
system-library step through `pkexec`, and discovery picks it up with no restart.

**Acceptance Criteria**

48. WHEN `POST /browser/chrome/install` is called with no install running and no Chrome resolved THEN the server SHALL answer 202 `{state:"downloading", progress:0}` and start one install through the `playwright-core@1.65.0` CLI (`node node_modules/playwright-core/cli.js install chromium`, child env `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>`), extracting the portable Chrome for Testing 158.0.8127.18 (revision 1254) archive for the detected platform and architecture under `<externals>/chromium/<platform>-<arch>/<version>/` (`externals` defaults to `<HARNESS__HOME or ~/.decaf-harness>/externals`) with no `sudo`/admin for the download itself, no new dependency and no official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`).
   - fake installer records the argv `["install","chromium"]` and `PLAYWRIGHT_BROWSERS_PATH` ending in `/externals/chromium/<platform>-<arch>/158.0.8127.18`; build selection table win32 x64 → `chrome-win64/chrome.exe`, darwin x64/arm64 → `chrome-mac-x64|arm64/...`, linux x64/arm64 → `chrome-linux64|arm64/chrome`.
49. WHILE an install is running, WHEN `POST /browser/chrome/install` is called again THEN the server SHALL answer 200 `{state}` with the current state and spawn no second installer; WHEN the state is `ready` THEN it SHALL answer 200 `{state:"ready"}` and spawn nothing.
50. WHEN `GET /browser/chrome/install` is subscribed THEN the server SHALL answer 200 `text/event-stream` with `event: install` JSON `{t:"install", state, progress?, error?, code?, deps?}` on every transition in order `downloading` → `extracting` → `verifying` → `installing-deps` (Linux missing libraries only) → `ready` (or `failed`), replay the current state immediately to a late subscriber, and send a `: ping` comment every 15 000 ms.
51. WHEN `DELETE /browser/chrome/install` arrives while an install runs THEN the service SHALL terminate the installer child (SIGTERM, then SIGKILL after 5 000 ms), remove the partial `<externals>/chromium/<platform>-<arch>/<version>` directory, emit `{t:"install", state:"idle"}`, and answer 200 `{state:"idle"}`; during `installing-deps` it SHALL terminate only the privilege child and reach `ready` with `deps.status:"declined"`; with no install running it SHALL answer 200 `{state}` with no side effect.
52. IF the installer child exits non-zero, the job exceeds `browser.installTimeoutMs` (600 000 ms by default), the archive or unpacked build exceeds `browser.installMaxBytes` (1 073 741 824 bytes by default), or verification (`INSTALLATION_COMPLETE` marker present, executable file present, `<exe> --version` exiting 0 within 10 000 ms and reporting the registry browser version) fails for any reason other than the Linux missing-shared-library case of AC 56 THEN the service SHALL emit `{t:"install", state:"failed", code}` with `code` one of `install-failed`, `install-verify-failed`, `install-timeout` or `install-too-large`, remove the partial build directory, keep the server running and write no secret to logs.
   - child exit 1 → `install-failed`; timer past 600 000 ms → `install-timeout`; sampled size over cap → `install-too-large`; marker missing or `--version` mismatch → `install-verify-failed`.
53. WHEN `POST /browser/chrome/install` is called after a failed or cancelled install THEN a fresh install SHALL start with no stale job state and no partial build directory present.
54. WHEN an install reaches `ready` with a build that passes the launch check THEN `GET /browser/chrome/status` SHALL answer 200 with `state:"ready"`, `chrome.source:"externals"` and the installed executable path with no server restart, and a view `open` SHALL launch that executable; IF the build does not launch because its Linux libraries are still missing (AC 56 `declined`, `unavailable` or `failed`) THEN discovery SHALL fall through, the panel SHALL keep showing `deps.manualCommand`, and the next status call SHALL probe the build again.
55. IF the detected platform and architecture have no Chrome for Testing build THEN `POST /browser/chrome/install` SHALL answer 422 `{code:"unsupported-platform"}`, spawn no child, and `GET /browser/chrome/install` SHALL report no running job.
56. WHEN on Linux `<exe> --version` after extraction fails with a missing shared library (stderr containing `error while loading shared libraries`) THEN the service SHALL enter state `installing-deps`, resolve the deps plan from `/etc/os-release` through `platform` (Debian/Ubuntu family → `node node_modules/playwright-core/cli.js install-deps chromium`; Fedora/RHEL family → `dnf install -y ...`; Arch family → `pacman -S --needed --noconfirm ...`; unknown → the Playwright `install-deps` command), emit `{t:"install", state:"installing-deps", deps:{status:"running", command, manualCommand}}` where `command` is the exact `pkexec ...` line and `manualCommand` is the `sudo ...` line, run it through `IChromePrivilegeRunner` (default `pkexec`, the harness never sees the password), and on exit 0 re-run `--version`; when `--version` then matches, state `ready` carries `deps.status:"installed"`, while pkexec missing (ENOENT), exit 127 (no polkit agent) or exit 126 (dialog dismissed) keeps the browser installed and reaches `ready` with `deps.status` `unavailable` or `declined` plus `manualCommand`, and any other non-zero exit reaches `ready` with `deps.status:"failed"` plus `manualCommand`; no real `pkexec` runs in tests (injected fake runner).
   - fake runner `installed` → `ready`, `deps.status:"installed"`; `declined` → `ready`, `deps.status:"declined"`, `manualCommand`; `unavailable` → `ready`, `deps.status:"unavailable"`, `manualCommand`; `failed` → `ready`, `deps.status:"failed"`, `manualCommand`.

### S11: Panel no-chrome download flow (P1)

The finished panel offers the Download button itself, explains what will be downloaded before
the click, shows progress and the exact Linux deps command, and can cancel or retry, in English
and Portuguese.

**Acceptance Criteria**

57. WHEN the panel enters `no-chrome` with the structured payload THEN it SHALL render the translated notice (en and pt) with a Download button (`data-testid="browser-download-chrome"`), a confirmation line naming the browser version, download host and size cap from `install.download`, a Cancel button (`data-testid="browser-download-cancel"`), and an Advanced fold (`data-testid="browser-advanced"`) holding the per-OS manual commands with a copy button (`data-testid="browser-copy-command"`) and the `BROWSER__EXECUTABLE_PATH` hint; no install request is sent before Download is clicked.
58. WHEN the user clicks Download THEN the panel SHALL POST `/browser/chrome/install`, subscribe `GET /browser/chrome/install`, show translated labels for `downloading`, `extracting`, `verifying` and `installing-deps` with the reported progress, send DELETE on Cancel, and when `{state:"ready"}` arrives retry the view stream once so the view opens on the browser in `externals`.
   - click → one POST and one SSE subscribe; cancel → one DELETE; `ready` → stream retry count 1.
59. IF the install reaches `failed` THEN the panel SHALL show the translated failure message and a Retry button.
60. WHEN the new translations and protocol types are checked THEN every new `browser.*` install/no-chrome/deps key SHALL exist in both `src/frontend/src/assets/i18n/en.json` and `pt.json`, and all `protocol.ts` additions SHALL be optional fields or new event/command types so the existing panel, fixture and helper specs compile and pass unchanged.
61. WHILE the install state is `installing-deps` THEN the panel SHALL show the exact `deps.command` being run with a translated status label, and WHEN `ready` arrives with `deps.status` `declined`, `unavailable` or `failed` it SHALL show only `deps.manualCommand` with a copy button; for `installed` or absent `deps` it SHALL show no command; the panel SHALL never render a password field or collect a password.

### S12: Carrier seam, cross-OS isolation and parity (P1)

The transport can be driven without Chromium through one interface, the installer layout and
git-ignore rule are enforced, and the docs record the installer, the seam and the deferred Tauri
carrier.

**Acceptance Criteria**

62. WHEN the HTTP view controller and view registry are exercised with a fake `IBrowserViewSource` THEN view `open`, SSE event delivery, command POST and `close` SHALL complete with no Chromium and no driver, proving the transport depends only on the seam.
63. WHEN the docs are checked THEN `plugins/browser/README.md`, `plugins/browser/AGENTS.md` and `PARITY.md` §4.1 SHALL record the discovery order, the three install routes, the config keys, the `externals` layout, the Linux `pkexec` deps step, the `IBrowserViewSource` seam, the ported `chrome-install.ts` row and the Tauri carrier deferred to `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`, and no file under `plugins/browser/src` or `src/frontend/src` SHALL contain Tauri code from this change.
64. WHEN the repository is checked THEN `.gitignore` SHALL ignore the `externals/` directory, the installer SHALL write only the portable Chrome for Testing archive extraction under `<externals>/chromium/<platform>-<arch>/<version>/`, no task code SHALL execute an official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`), and the ticket SHALL mention the official installer as an optional alternative.

### S13: Plugin structure (P1)

The plugin keeps the agreed shape, so no later move is needed.

**Acceptance Criteria**

65. WHEN the source tree of `plugins/browser/src` is listed THEN it SHALL match `## Plugin structure`: only `index.ts`, `shared/`, `backend/` and `ui/` at the root, only the listed entries at the first level of each folder, and every folder of `ui/components/` holding its component `.ts`, `.html`, `.scss` and `.spec.ts`, `theme.ts` and `README.md`, with a class named `DcfHarnessBrowser<Name>Component` exported from `ui/index.ts`.
   - an extra `ui/foo.component.ts`, a `shared/platform.ts`, or a component folder without `README.md` → reported by path.
66. WHEN the imports of every file under `plugins/browser/src` are read (static, dynamic, type-only and re-exports) THEN none SHALL cross the import table of `## Plugin structure`.
   - `shared/x.ts` importing `node:path`, `ui/x.ts` importing `../backend/index.js`, `backend/x.ts` importing `@angular/core` → each reported by file and specifier.
67. WHEN the panel is in `no-chrome` THEN it SHALL render `DcfHarnessBrowserChromeInstallComponent` with the payload, and WHEN that component reports `ready` THEN the panel SHALL retry its view stream once; both component specs SHALL run in the frontend runner with their names in its output.

## Out of scope

| Excluded | Why |
| --- | --- |
| Tauri native child webview carrier (Rust commands, native panel surface, per-OS desktop packaging) and the legacy iframe backend/`/browser/probe` | No Tauri carrier exists in the repository yet; constraints kept in `Carrier awareness`, carrier deferred to `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`. |
| OS package-manager installation of Chrome/Chromium (apt/dnf/pacman/brew/winget/choco) run by the server without user consent, and the official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) | Needs admin/root and is OS/distro-specific; the only root step this spec runs is the Linux system-library deps step, always through `pkexec` (polkit dialog, user consent) and only after a missing shared library is detected; official Chrome installers are never executed on macOS or Windows (portable Chromium archive in `externals` is the main path) and are recorded in the ticket as an optional alternative. |
| Checksum/signature pinning of the Chrome for Testing download | `playwright-core` publishes no checksum manifest; verification is HTTPS CDN, Playwright's `content-length` check, `INSTALLATION_COMPLETE` marker and `<exe> --version` matching the registry version (flagged for review in `REPORT.md`). |
| dsh context surface rewriting (`browser-context.ts`, `browser-memory.ts` surface preparation, `browser-state-notice.ts`, `compaction/prune` pricing) | Decaf agent turns are derived from the append-only session log and have no replaceable surface API; `browser_recall` reads the durable tool results instead. |
| `browser_recall` legacy `facts` records | dsh has no caller for `recordBrowserFacts` outside tests; bundles, records and observation reads are kept. |
| LLM image parts from `browser_view_elements` | Harness tool results are text-only; clips are written to files and returned as paths/metadata. |
| New agent-tool URL policy behavior | dsh applies `urlPolicy` only to viewer navigation and owned-page interception; the agent tools keep the access-challenge guard only. A policy on agent navigation is a product change, not this port. |
| Other browser families, a preferred-browser setting and the Windows `App Paths` registry key | The owner closed the family list on 2026-12-21; the registry key only repeats installs the fixed paths already cover. |
| Moving `BrowserPanelComponent`, `browser-feed.ts` or other existing `ui/` files, and the ng-packagr build of `./ui` | They stay where they are (owner rule); packaging belongs to the plugin-owned UI migration. |
| System-prompt/skill text changes beyond the ported `tool:skt-browser` section | Prompt text is copied from dsh; later tuning is separate. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Driver dependency declaration | `playwright-core@1.65.0` added to `plugins/browser/package.json` dependencies; resolution uses the copy already present in root `node_modules` (via devDependency `@playwright/test`), so no install is needed to build or test; the owner/orchestrator runs `npm install` later to sync `package-lock.json` | P2 decision: implementer dispatches may not install packages, and `playwright-core` is already available; runtime manifest must still declare it | n |
| Real-Chromium test in CI | Integration real-Chrome test runs when a Chrome binary resolves and skips (exit 0) otherwise; the optional real-install test runs only with `BROWSER_REAL_INSTALL=1` and skips (exit 0) otherwise | CI image availability and network are unknown; local box has `/usr/bin/google-chrome`; default suites never download Chromium | n |
| In-app installer tool | Spawned `node node_modules/playwright-core/cli.js install chromium` child with `PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>`; no `@puppeteer/browsers` dependency | `playwright-core@1.65.0` is already resolvable (door 1) and its own CLI drives its registry; the in-process registry API exposes no abort/progress hook and itself forks `entry/oopBrowserDownload.js`; `PLAYWRIGHT_BROWSERS_PATH` is read at module load so the child env is the reliable override (`evidence/INSTALLER-CONTEXT.md`) | n |
| Externals install location | `<externals>/chromium/<platform>-<arch>/<version>/` with `externals` defaulting to `<HARNESS__HOME or ~/.decaf-harness>/externals` (resolved in `backend/config.ts`, same rule as `resolveHarnessHome()` in `src/core/config.ts`), `BROWSER__EXTERNALS_DIR` override; git-ignored; its place in discovery is in `## Chrome discovery` | Owner correction: downloaded Chromium lives in an `externals` folder inside the per-user harness home (not `BROWSER__DATA_DIR`); platform/version subfolders let several versions coexist; Playwright's `chromium-<revision>` directory sits inside the version folder | n |
| Install location and bounds | `browser.installTimeoutMs` 600 000 ms; `browser.installMaxBytes` 1 073 741 824 bytes (planned 268 435 456) | Values configurable through `BrowserEnvironment`; download itself needs no admin/sudo | n |
| Install verification | `INSTALLATION_COMPLETE` marker + executable file + `<exe> --version` within 10 s matching registry version 158.0.8127.18; Linux missing-shared-library stderr routes to the deps step instead of `install-verify-failed` | `playwright-core` has no checksum manifest; HTTPS CDN and Playwright's `content-length` check precede the marker (`evidence/INSTALLER-CONTEXT.md`) | n |
| Install progress stream | Dedicated `GET /browser/chrome/install` SSE route carrying `{t:"install", state, progress?, deps?}`; states are authoritative, `progress` is filled when the CLI child reports a percentage | The no-chrome state precedes any view stream and the install job is global, not view-scoped | n |
| Per-OS manual commands | Linux/macOS/Windows package commands are unverified suggestions; `node node_modules/playwright-core/cli.js install chromium` and `install-deps chromium` are verified from `playwright-core` files | Package ids change per distro/release and cannot be verified from this repository (`evidence/INSTALLER-CONTEXT.md`) | n |
| Linux deps escalation | After extraction, missing `error while loading shared libraries` enters `installing-deps`; `platform` resolves the command from `/etc/os-release` (Debian/Ubuntu → Playwright `install-deps chromium`; Fedora/RHEL → `dnf install -y ...`; Arch → `pacman -S --needed --noconfirm ...`; unknown → Playwright `install-deps`); `IChromePrivilegeRunner` runs `pkexec <argv>`; decline/unavailable/failed still reaches `ready` with `deps.manualCommand` (the `sudo` form) | Owner correction: the Download flow tries the root step itself via polkit (`pkexec`), shows the exact command, and never sees the password; Playwright's own `install-deps` only supports apt-get (`coreBundle.js:33769-33815`), so dnf/pacman use the runtime-resolved package manager; package lists for dnf/pacman are unverified suggestions recorded in `evidence/INSTALLER-CONTEXT.md` | n |
| macOS/Windows browser source | Portable Chrome for Testing archive extracted under `externals`; no administrator, no permission dialog; official Chrome installer (`.exe`, `.msi`, `.pkg`, `.dmg`) never run, recorded in the ticket as an optional alternative | Owner correction: portable archive is the main path on every OS | n |
| Harness port source for the viewer | Actual bound port from the HTTP request `socket.localPort` (exact for port 0 and non-default CLI ports) | dsh reads a configured server port; the decaf server can bind an OS-assigned port | n |
| Effective loopback allowlist | Comma-union of `BROWSER__ALLOWED_LOOPBACK` and the `open` command `allowedLoopback` | The finished panel sends its allowlist input; server config remains the floor and the always-allowed set is folded in by `urlPolicy` | n |
| Session cleanup trigger | `workspace/session-archived` parallel channel plus plugin disable disposer | decaf has no `session/disposed`; `WORKSPACE_SESSION_ARCHIVED_CHANNEL` is the archive hook | n |
| Settings live application | Services read the persisted `BrowserSettings` row per call; `headless` flip restarts running managers; `enabled:false` blocks tools | dsh keeps live settings per call and restarts on headless change | n |
| Browser tool approval mapping | Each browser tool implements `requiresApprovalFor(args)` (`src/core/tools/Tool.ts:180`): false for calls that do not ask under `approvalMode` (`off`, non-mutating, guide-only), true for the rest, which the harness guard decides; it is synchronous, so it reads an in-memory snapshot kept by `BrowserSettingsService` | the guard is the first `tools/pre-execute` registration (`src/core/AGENTS.md`), so a plugin listener cannot run before it; the per-call hook gives the same AC 20 outcome | n |
| `browser_recall` durable source | `tool/result` events read through `ctx.sessions` (`payload.result.meta.browserContext`) | decaf ToolRegistry persists `{call, result, message}`; no dsh surface nodes | n |
| Browser data directory | `BROWSER__DATA_DIR` env override; default `<HARNESS__HOME or ~/.decaf-harness>/browser`; outputs under `<dataDir>/outputs` | `validateBrowserSettingsPatch` contains `outputDir` inside the browser data dir; harness home default is `~/.decaf-harness` | n |

| Discovery reading | The second "Chrome" in the owner's sentence is Chromium (`## Chrome discovery`) | Voice dictation; the orchestrator told the owner | n |
| Install `ready` without libraries | `ready` means the archive is installed; discovery still requires a launch, so a build whose Linux libraries are missing is not chosen (AC 54) | AC 56 keeps `ready` when the root step is declined, and the launch check would otherwise contradict AC 54 | n |

**Open questions:** none blocks the build. Amendment 3 is approved.

## Sources

- dsh `src/tools/browser/**` — port reference (read-only) — agent tools, runtime, manager, CDP/DOM, Chrome resolution, identity, window fit, access guard, output limiter, recall evidence (`evidence/DSH-MAP.md` §1); `chrome-install.ts` is ported through the `playwright-core` CLI (`evidence/INSTALLER-CONTEXT.md`).
- dsh `src/web-sidebar/extended/services/screencast*.ts` and `client/design-runtime.ts` — port reference (read-only) — view registry, pure screencast rules, permissions, page scripts, design runtime, launch wiring; dsh `client/native-*` is the deferred Tauri carrier reference (`TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`).
- `plugins/browser/src/shared/**`, `src/backend/index.ts`, `src/ui/**`, `plugins/browser/README.md`, `plugins/browser/AGENTS.md` — existing client contracts and round-1 state (panel no-chrome block `browser-panel.component.ts:333-355`, `browser-panel.component.html:225-246`, i18n keys `en.json:2121` / `pt.json:2026`).
- `src/plugins/types.ts`, `src/plugins/PluginLoaderService.ts`, `src/plugins/AGENTS.md`, `src/server/bootstrap.ts`, `src/core/config.ts` (`harness.home` default `~/.decaf-harness`, `HARNESS__HOME`, `resolveHarnessHome()`/`harnessHomePath()`), `src/core/tools/**`, `src/core/workspace/WorkspaceRegistry.ts`, `src/core/session/SessionLogService.ts` — target-side architecture cited in Shape/Surface; `.gitignore` gains the `externals/` rule.
- `node_modules/playwright-core@1.65.0` (`package.json`, `cli.js`, `browsers.json`, `lib/coreBundle.js`, `lib/serverRegistry.js`) — installer registry, CLI commands, supported builds (`evidence/INSTALLER-CONTEXT.md`).
- `workdocs/ai/specs/browser-plugin/analysis.md` and `plan.md` — earlier browser-plugin analysis and plan; backend scope reused, changed and dropped per `REPORT.md`.
- `evidence/CHROMIUM-CONTROL-CONTEXT.md`, `evidence/INSTALLER-CONTEXT.md`, `evidence/PROPOSALS.md`, `evidence/BASELINE.md` — decision inputs and baseline gates.
- `workdocs/ai/artifacts/TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md` — deferred Tauri native webview carrier.
