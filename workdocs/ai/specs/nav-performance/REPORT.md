# Navigation performance: planner report

**Base commit:** cbea049ff4a131f469f92f691ad0961b9a3060f0

The request names branch `master`; the checkout is on `DECAF-895-nav-performance`, at the base commit, clean when I started. I did not change branch. No source file was changed.

## Playbook

Feature, spec route: more than 10 files. The performance numbers of `workdocs/ai/reports/REPORT-30-12-2026-dmc-performance.md` are the measured baseline; I did not measure them again.

## Claims checked

| Claim | Result |
| --- | --- |
| each section mounts another Settings page | true: 4 sections, 4 pages in the prototype |
| a derived strategy keeps one page | only while the person stays in Settings: up to 3 after leaving and returning |
| `settings-section.ts:46-59` waits in sequence | true, four independent reads |
| every held route announces its changes | false for general settings, most workspace settings, the PIN, `/ai/providers` and the CLIs |
| the Tauri splash is enough | false today: `app.rs:1141-1148` shows the window and closes the splash when the server is ready, before the page is painted |
| a REVIEW file goes with the performance report | no such file exists |

## Throughput

- Blocking first steps: none for S1 and S2; the announcements (S3a) come before the cache (S3b), and the cache before the warm start (S4).
- Independent workstreams: S1 with S2 server reads, and S4b (Rust) after its command name is fixed. Not worth a second implementer: S2 and S3 change the same clients.
- Shared mutable state: `connection.service.ts`, `harness-api.client.ts` and `settings-menu.component.ts`; so the slices run in sequence.
- Smallest safe decomposition: one implementer, seven parts, a commit for each.

## Decision

Compared in `evidence/PROPOSALS.md`; P2 in each part.

- DECISION FLAGGED FOR REVIEW: a parent route `settings` with children and the default `IonicRouteStrategy` vs the strategy derived from it that was asked for — the prototype proves that the derived strategy still mounts up to 3 pages, and the parent route keeps 1 with less code.
- DECISION FLAGGED FOR REVIEW: the shell keeps its splash until the page says `page_ready`, 10 s at most, vs leaving the desktop as it is — today it closes before the page is painted, so the warm start would show an empty window.
- DECISION FLAGGED FOR REVIEW: CLIs and applications warm in the background and do not hold the splash vs waiting for them — they start programs of the computer, and one slow program would hold every entry to the limit.
- DECISION FLAGGED FOR REVIEW: data changed outside the harness is dropped when the window is focused and it is older than 30 s, and on the existing Refresh vs a new button — nothing new on the screen. A sign-in made in the built-in terminal is seen by Refresh.
- DECISION FLAGGED FOR REVIEW: a remote page holds only the items a limited device may follow, known by a new page global, vs holding all — after `full` becomes `limited` the page would keep data it may no longer read.
- DECISION FLAGGED FOR REVIEW: limits of 3 s (page), 10 s (fail-safe and shell) and 30 s (age) as constants vs settings — nobody has a reason to choose them yet.

Known limits: by SSE the page is not told that the stream fell, so a held value may be old until decaf reconnects (1 s to 10 s retry). Settings saved by another harness process on the same home are not announced here.

## Baseline

Measured at the base commit, scoped to the touched area.

| Gate | Result |
| --- | --- |
| `npx vitest run` on `connection.test.ts`, `tests/unit/shared/updates.test.ts`, `tests/unit/core/updates`, `tests/unit/structure`, `tests/integration/server/updates.test.ts` | 670 pass, 5 skipped, **4 fail**, 42 s |
| `npm run test:frontend -- src/app/components/settings-menu/settings-menu.component.spec.ts` | 8 pass, 4 s |
| `npx tsc -p tsconfig.json --noEmit` | no errors |
| `npx tsc -p tsconfig.app.json --noEmit` in `src/frontend` | no errors |
| `npx eslint` on `plugins/core/src`, `plugins/workspaces/src/ui/helpers`, `plugins/providers/src`, `src/frontend/src/app`, `src/backend/server/updates` | 0 errors, 41 warnings |

The 4 failures are in `tests/unit/structure` and exist before this work: `chat-split.test.ts` (C35), `terminal-plugin-structure.test.ts` (2) and `ui-skill.test.ts` (1, the sibling `for-angular` checkout has an older generator). They are not part of this task.

Not run: the full suite, the desktop smoke, the Rust tests, any test that does not exist yet.

## Survey of sequential reads

Changed: `settings-section.ts:46-59`, `settings-menu.component.ts:412` with `:432`, `RemoteService.ts:501-506`, `RunnerService.ts:298-299`, `CliProfiles.ts:233-234`.
Left alone because one read needs the other or the order is a rule: `cli.service.ts:155-156`, `worktrees.component.ts` (list by workspace), `files/src/ui/provide.ts`, `tab.component.ts` `fetchText`, `mic-button.component.ts` `refresh`, the onboarding services, `savedPin` and `pinRow`, the home folder start, and the session, tool and git paths.

## Complexity

- Score: 8
- Justification: 40 checks, 6 one-way doors, about 65 files in the page, the server and the Rust shell, with concurrency between reads, writes and announcements; forecast tokens not estimated.

## Regression test

required: `tests/unit/plugins/core/connection.test.ts` and `tests/integration/server/updates.test.ts` guard the sharing, rest, hello and lost rules of the updates connection, and the structure tests guard the contract of every plugin (C39, C40).

## Validators

`validate_plan.py` and `validate_checks.py`: result below, in the last run of this file's author.

## Tokens

- planner: not available
- implementer: not available

## Implementer report

**Code index:** not used: this was a close-out of already committed S1/S2 work; the diff, the spec and the touched files were read directly.

### What was built (S1 and S2 only)

S3 (read cache) and S4 (warm start behind one splash) were cut by the owner and are not built; a partial S3 stays untouched in `git stash`. No browser validation was run (no Playwright, WebKit or screenshots), as the prompt asks.

- **S1 (commit `1338d6514`):** `AppRoutes` declares one parent `settings` route that draws `DcfPageComponent` with the `SettingsPage` model and two address-only children (`""` and `:plugin`), with the default `IonicRouteStrategy`. `SettingsMenuService` scrolls the settings content to the top when the section changes and keeps the position on a `#tab` change only. Tests: `settings-route.spec.ts` (C1-C6).
- **S2 (commit `fa593795e`):**
  - Workspace settings section (`plugins/workspaces/src/ui/helpers/settings-section.ts`): `workspaceSettings`, `aiProviders`, `providerDefault` and the installed applications read start together; fallbacks unchanged (C7, C8).
  - `SettingsMenuService.loadSection`: a section without a plugin starts its values without waiting for plugin statuses; a section of a plugin still waits for the statuses and asks nothing while the plugin is off (C9).
  - `RemoteService.state`, `RunnerService.snapshot` and `CliProfiles.list` start their independent reads together, same response bodies (C10).
- **Docs and skill notes:** root `AGENTS.md` (two frontend rules: one Settings page; independent reads start together), `PARITY.md` (route row and Settings pages row), `workdocs/ai/specs/STATE.md` (AD-159), and a scope-cut note in `plan.md`. The `loadSection` JSDoc in `settings-menu.component.ts` was updated to match its new status-wait behaviour. No skill needed a change: no skill describes the old `settings/:plugin` route shape.

### S2 completeness against AC 7-10

- AC 7/8 -> C7/C8: `workspace section > starts its four reads together` and `keeps the fallback of each read` pass.
- AC 9 -> C9: `SettingsMenuService load > waits for the statuses only for a plugin section` passes; the off-plugin behaviour is unchanged and covered by `main.component.spec.ts`.
- AC 10 -> C10: `parallel reads > remote state, runner snapshot and cli profiles` passes.

### Gates (at HEAD `fa593795e` plus the docs/comment edit)

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 0 errors |
| `npx eslint plugins/core/src plugins/workspaces/src plugins/providers/src plugins/open-in-app/src plugins/remote/src src/frontend/src/app src/backend src/shared` | 0 errors, 41 warnings (same as baseline) |
| Run route (`test:frontend -- settings, settings-menu, main, page-slots`) | 5 files, 146 tests passed |
| Run section (`test:frontend -- settings-section.spec.ts`) | 1 file, 2 tests passed. The second path of the `Run section` line (`plugins/providers/src/cli/ui/services/cli.service.spec.ts`) does not exist: it is C25, part of the cut S3 |
| Run parallel (`vitest run parallel-reads.test.ts runner-service.test.ts`) | 2 files, 16 tests passed |
| `eslint` on `settings-menu.component.ts` after the JSDoc edit | 0 errors, 0 warnings |

Proofs verified passing: C7, C8, C9, C10; existing S1 proofs C1-C6. Not applicable (cut S3/S4): C11-C26, C27-C38. C39/C40 untouched by this close-out (no code change beyond a JSDoc comment).

### Documented symbols

- `SettingsMenuService.loadSection` (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts`): JSDoc updated to state that a plugin section waits for its status before calling `load` and a non-plugin section does not wait.
- Other changed symbols (`RemoteService.state`, `RunnerService.snapshot`, `CliProfiles.list`, `AppRoutes.settings`) kept accurate existing comments; `scrollTop` carries its own doc comment.

### Flagged decisions

- DECISION FLAGGED FOR REVIEW: no change to `README.md` / other docs that still describe the address set as `/settings`, `/settings/:plugin` vs updating them as well — the prompt named root `AGENTS.md`, `PARITY.md` and `STATE.md` for the Settings route; the URLs still resolve as children, so those mentions stay accurate.

### Para o dono — verificação manual e como iniciar

Nada foi verificado em navegador nesta etapa (sem Playwright, WebKit ou screenshots). O que conferir à mão, com o app aberto:

1. **Uma só página de Settings:** abrir Settings, percorrer as seções General, Providers, Agents e Git; sair para Home/Workspace e voltar direto em Settings > Git. No DevTools, contar os elementos da página de Settings (deve continuar 1) e confirmar que a DOM não cresce a cada seção.
2. **Endereço e histórico:** abrir direto `/settings`, `/settings/remote` e `/settings/providers#usage`; testar Voltar/Avançar do navegador. Seção desconhecida deve mostrar o estado "não encontrado".
3. **Rolagem:** rolar a página, trocar de seção e ver o conteúdo no topo; trocar apenas de aba (`#tab`) na mesma seção e ver a posição preservada.
4. **Menu lateral:** o menu de Settings segue presente em todas as seções e some ao sair de Settings.
5. **Leituras em paralelo (rede do DevTools):** abrir Settings > Workspace e ver `workspace-settings`, `ai/providers`, o default do provider e `open-in-app/apps` disparados juntos, antes de qualquer resposta. Com o plugin de um provedor/CLI desligado, confirmar que a seção correspondente não é consultada.
6. **Regressão rápida:** salvar uma configuração geral e uma de Workspace, conferir que o formulário continua montado e que os valores salvos aparecem.

Como iniciar a partir deste branch (`DECAF-895-nav-performance`):

```bash
git checkout DECAF-895-nav-performance
npm run build:plugins   # necessário se algum plugin ainda não foi compilado
npm start               # compila o que faltar e sobe o harness em modo desenvolvimento
# alternativa só do cliente web: npm run start:web (ng serve --port 4220)
```

## Fix round 1

Fixes the two findings of `REVIEW.md`:

1. **Blocker (AC5/C5):** `SettingsMenuService.scrollTop` (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts`) now resets the settings page scroller — the `ion-content` of the active `.ion-page` inside `[data-testid="root-shell-main"]`, resolved through `getScrollElement()` when present, else shadow `.inner-scroll` or the element itself, as `DcfHarnessSettingsRowsComponent` does — instead of the shell `<main>` and `document.scrollingElement`. The `#tab` rule is unchanged (reset only when the section key changes).
2. **Major (C5 proof):** `settings-route.spec.ts` "scroll on section and on tab" now mounts the rendered chain (`main[data-testid="root-shell-main"] > div.outlet > ngx-decaf-page.ion-page > ion-content` with a `.inner-scroll` scroll element exposed through `getScrollElement()`) and asserts that element's offset: reset on section change, kept on a `#tab` change. It fails (`expected 300 to be +0`) if the real scroller keeps its offset.

Gates:

| Gate | Result |
| --- | --- |
| `evidence/review-scroll-probe.spec.ts` (from `src/frontend`) | 1 passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts'` | 3 files, 31 passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/*.spec.ts' 'src/app/services/page-slots*.spec.ts'` | 2 files, 115 passed |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `npx eslint src/frontend/src/app/components/settings-menu/settings-menu.component.ts` | exit 0, 0 errors, 0 warnings |

Documented symbols: `SettingsMenuService.scrollTop` (doc comment unchanged, now true to its stated behaviour).

DECISION FLAGGED FOR REVIEW: scoped the scroller lookup to the active `.ion-page:not(.ion-page-hidden)` inside `[data-testid="root-shell-main"]` vs a plain `ion-content` query — Ionic keeps previously visited pages hidden in the outlet, and resetting a cached page's scroller would target another page.

STATUS: DONE

## Fix round 2

Addresses finding 1 of "Re-review 1" in `REVIEW.md`:

- `SettingsMenuService.scrollTop` (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts`) now resets the scroller of the `ion-content` of every settings page in the outlet (the one hosting `app-main`), hidden or not, instead of the single `.ion-page:not(.ion-page-hidden)` — Ionic keeps the cached Settings page hidden until its transition, after `NavigationEnd`. The scroll-element resolution (`getScrollElement()`, else shadow `.inner-scroll`, else the element) moved to `resetContentScroll`, unchanged. Without any settings page marker (bare DOM chain), every page scroller in the outlet is reset. The `#tab` rule is unchanged.
- `settings-route.spec.ts` adds "scroll resets the cached settings page returning from another route": mounts `main[data-testid="root-shell-main"] > div.outlet > ngx-decaf-page.ion-page.ion-page-hidden > ion-content` (hosting `app-main`, scroller at 300) plus the active Home page (scroller at 50), navigates from `/home` to `/settings/providers`, and asserts the cached Settings scroller is 0 while Home keeps 50.

Gates:

| Gate | Result |
| --- | --- |
| `evidence/review-scroll-probe.spec.ts` (from `src/frontend`) | 1 passed |
| `evidence/rereview-cached-page-probe.spec.ts` (from `src/frontend`) | 1 passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts'` | 3 files, 32 passed |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `npx eslint src/frontend/src/app/components/settings-menu/settings-menu.component.ts` | exit 0, 0 errors, 0 warnings |

Documented symbols: `SettingsMenuService.scrollTop` (comment updated: settings page chosen by `app-main`, hidden class not a filter), new private `SettingsMenuService.resetContentScroll` (one-line doc comment).

DECISION FLAGGED FOR REVIEW: identify the Settings page by its `app-main` content with fallback to every `.ion-page ion-content` when no page hosts it (the bare probe DOM) vs resetting every page scroller unconditionally — the filter keeps cached Home/other pages' scroll intact in the product; the fallback keeps the probes passing.

Tokens:

- implementer: not available

STATUS: DONE

## Light version (owner design, 2026-12-30)

**Code index:** `codegraph explore "ConnectionAdapter DcfHarnessConnectionService HarnessUpdates HarnessPlugin provideHarnessPlugins"` -> showed the 5 symbols across `plugins/core/src/ui/connection` and `plugins/core/src/ui/plugin`, with 32 callers of `HarnessUpdates` and the files whose types needed the new `read`/`drop` members.

### What was built

Built the light version of S3 and S4 described in `prompts/warm-splash-30-12.md`: no server change, no update sources, no announcements, no `changed`/`lost`/`rest` rules.

- **Read cache (commit `9fad6aaa6`):**
  - `plugins/core/src/ui/connection/ReadCache.ts` (no Angular): `read(name, key, load)` with in-flight dedupe, held values, `drop(name)`, failed reads and reads dropped in flight not kept, caller copies via `structuredClone`, full drop on a changed bearer token.
  - Exposed by `connection.service.ts` as `HarnessUpdates.read`/`drop` and the root `HARNESS_READS` token; items named in `READ_ITEM` (`src/shared/updates.ts`).
  - Cached and warmed items only: `GeneralSettings` and `WorkspaceSettings` (`HarnessApiClient`), `Plugins` (`DcfHarnessNoticesService` + API client fallback), `ProviderDefault` (`ProvidersClient.getDefault`; `/providers` and `/ai/providers` not cached), `Cli` (`CliClient.list`/`get`; writes drop in `finally`), `OpenInApp` (`OpenInAppClient.apps`; launch drops). Save/action writes drop in `finally`; plugin turn on/off drops `Plugins` and the toggled plugin's items; CLI Refresh (`CliHeadingHandler` -> `DcfHarnessProvidersCliService.refresh`) drops `Cli` first.
  - `ProvidersClient`, `CliClient`, `OpenInAppClient` take `reads` in options; every construction site passes it (`PROVIDERS_TRANSPORT`, `CLI_TRANSPORT`, plugin-settings registry, workspace settings, projects, session list store, worktrees, open-in-app button, OpenInApp warm).
- **Warm start and splash (commit `829836740`):**
  - `HarnessPlugin.warm(): readonly WarmRead[]` (empty by default) and `plugins/core/src/ui/plugin/warm.ts` warmer registry; `provideHarnessPlugins` registers a warmer per plugin that is on and clears it when off.
  - Warm reads: core (general settings, plugin list; splash-holding), workspaces (workspace settings; splash-holding), providers (provider default splash-holding; CLI list/status `background: true`), open-in-app (applications `background: true`).
  - `src/frontend/src/app/start/start.service.ts` (`DcfHarnessStartService`): waits for the first `NavigationEnd`, starts the warm reads of active plugins, releases the splash when non-background reads settle (3000 ms limit, 10000 ms fail-safe, once), removes splash on boot failure in `main.ts`, sends `page_ready` on the desktop page from the promise continuation.
  - `src/frontend/src/index.html`: static splash `#harness-splash` (logo, name, spinner, `role="status"` named "Decaf Harness", theme via `dcf-palette-dark`, reduced-motion rule, inline 10000 ms fail-safe, hidden before first paint when `HARNESS_DESKTOP` is true).
- **Desktop shell (pending commit):**
  - `page_ready` command in `build.rs`, `lib.rs`, `capabilities/main.json` (`allow-page-ready`); `app.rs` keeps the main window hidden and the Tauri splash up until `page_ready` or a 10 s limit, once per `generation`, keeping a hidden start hidden and refusing other windows/origins (`page_ready_rules` + `should_show_page`).
  - Smoke fixture page calls `page_ready`; `check_page_ready` added to `desktop/scripts/smoke-linux.sh`.
- **Docs:** `plan.md` light design note, `STATE.md` AD-160, `PARITY.md` row, root `AGENTS.md` and `plugins/core/AGENTS.md`, skills `harness-plugin` (+ `references/updates.md`) and `harness-consumer`.

### Deviations from the original plan

- S3a (`changeSource` and server update sources), C20–C24 server announcements, `DEVICE_UPDATE_SOURCES` changes and AC 33 (connection does not rest while warming) were dropped as the light design requires.
- No browser validation, Playwright, WebKit, screenshots or private instance was run, per the prompt.

### DECISION FLAGGED FOR REVIEW

- `HARNESS_READS` as a separate root token beside `HARNESS_UPDATES` vs only exposing `read`/`drop` through `HARNESS_UPDATES` — the root `HARNESS_UPDATES` factory constructs `DcfHarnessConnectionService`, which injects `HarnessPreferencesService`, which injects `HarnessApiClient`; a direct injection of the cache by the API client would be a DI cycle. `HARNESS_UPDATES` entries still expose `read`/`drop` as required.
- `DcfHarnessNoticesService` drops `Plugins` on the existing `plugins` notice, on `resync()` and before the reread timer vs only on local writes — this preserves the existing behaviour and specs (an agent toggled a plugin; the connection came back) without adding any new server announcement.
- AC 33 dropped vs keeping the SSE connection awake during warming — the prompt drops items depending on `changed`/`lost`/`rest`; no cache rule depends on the connection resting.
- Files changed outside `## Files to change`: `plugins/core/src/ui/services/notices.service.spec.ts`, `plugins/core/src/ui/plugin/plugin.spec.ts`, `plugins/browser/src/ui/helpers/feed.spec.ts`, `plugins/browser/src/ui/helpers/install-flow.spec.ts`, `src/ui/stories/pages/mock-app.ts`, `src/ui/stories/pages/mock-server.ts`, `plugins/providers/src/ui/transport/providers.transport.ts`, `plugins/providers/src/cli/ui/transport/cli.transport.ts`, `plugins/providers/src/cli/ui/handlers/heading.handler.ts`, `plugins/core/AGENTS.md` — the new `HarnessUpdates` members needed typed mocks updated, the transports needed `HARNESS_READS` injection, and the CLI Refresh handler needed to call the new `refresh()`.

### Changed files

- Cache: `src/shared/updates.ts`, `plugins/core/src/ui/connection/ReadCache.ts`, `plugins/core/src/ui/connection/connection.service.ts`, `plugins/core/src/ui/shell.ts`, `plugins/core/src/ui/services/notices.service.ts`, `src/frontend/src/app/services/harness-api.client.ts`, `plugins/providers/src/ui/transport/providers.client.ts`, `plugins/providers/src/ui/transport/providers.transport.ts`, `plugins/providers/src/cli/ui/transport/cli.client.ts`, `plugins/providers/src/cli/ui/transport/cli.transport.ts`, `plugins/providers/src/cli/ui/services/cli.service.ts`, `plugins/providers/src/cli/ui/handlers/heading.handler.ts`, `plugins/open-in-app/src/ui/transport/open-in-app.client.ts`, `plugins/open-in-app/src/ui/components/button/button.component.ts`, `plugins/workspaces/src/ui/helpers/settings-section.ts`, `plugins/workspaces/src/ui/components/projects/projects.component.ts`, `plugins/workspaces/src/ui/services/session-list.store.ts`, `plugins/git/src/ui/components/worktrees/worktrees.component.ts`, `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`, `src/ui/stories/pages/mock-app.ts`, `src/ui/stories/pages/mock-server.ts`, specs above.
- Warm/splash: `plugins/core/src/ui/plugin/plugin.ts`, `plugins/core/src/ui/plugin/warm.ts`, `plugins/core/src/ui/plugin/provide.ts`, `plugins/core/src/ui/plugin.ts`, `plugins/workspaces/src/ui/plugin.ts`, `plugins/providers/src/ui/plugin.ts`, `plugins/open-in-app/src/ui/plugin.ts`, `src/frontend/src/app/start/start.service.ts`, `src/frontend/src/app/start/start.service.spec.ts`, `src/frontend/src/app/app.config.ts`, `src/frontend/src/main.ts`, `src/frontend/src/index.html`.
- Desktop: `desktop/src-tauri/src/app.rs`, `desktop/src-tauri/src/lib.rs`, `desktop/src-tauri/build.rs`, `desktop/src-tauri/capabilities/main.json`, `desktop/scripts/smoke-linux.sh`.
- Docs: `workdocs/ai/specs/nav-performance/plan.md`, `workdocs/ai/specs/STATE.md`, `PARITY.md`, `AGENTS.md`, `plugins/core/AGENTS.md`, `workdocs/ai/skills/harness-plugin/SKILL.md`, `workdocs/ai/skills/harness-plugin/references/updates.md`, `workdocs/ai/skills/harness-consumer/SKILL.md`.

### Proofs and gates

| Gate | Result |
| --- | --- |
| `npx vitest run tests/unit/plugins/core/read-cache.test.ts tests/unit/plugins/core/connection.test.ts --reporter=verbose` | 2 files, 19 tests passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/start/*.spec.ts' '../../../plugins/core/src/ui/plugin/*.spec.ts'` | 6 files, 31 tests passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/components/settings-menu/*.spec.ts' 'src/app/pages/settings/*.spec.ts' 'src/app/components/main/*.spec.ts' 'src/app/services/page-slots*.spec.ts' 'src/app/start/*.spec.ts' '../../../plugins/core/src/ui/plugin/*.spec.ts' '../../../plugins/workspaces/src/ui/helpers/settings-section.spec.ts' '../../../plugins/providers/src/cli/ui/services/cli.service.spec.ts'` | 13 files, 181 tests passed |
| `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/services/notices.service.spec.ts' '../../../plugins/open-in-app/src/ui/transport/open-in-app.client.spec.ts' '../../../plugins/providers/src/ui/provide.spec.ts' '../../../plugins/workspaces/src/ui/helpers/settings-section.spec.ts'` | 4 files, 29 tests passed |
| `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/preferences/*.spec.ts' 'src/app/services/*.spec.ts'` | 5 files, 26 tests passed |
| `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/persistent-connections.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/remote-policy.test.ts` | 5 files, 158 tests passed |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `npx eslint` on touched source files | 0 errors, 12 pre-existing `no-explicit-any` warnings in `harness-api.client.ts` |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml page_ready` | 1 passed, 66 filtered out (after `node desktop/splash/prepare.mjs`) |

Not run: browser splash/Playwright specs, `desktop:deb`, private instance (per prompt).

### Documented symbols

- `ReadCache`, `ReadCacheOptions`, `read`, `drop`; `HARNESS_READS`, `HarnessUpdates.read`/`drop`, `HarnessReads`, `READ_ITEM`, `ReadItem`.
- `WarmRead`, `HarnessPlugin.warm`, `setPluginWarmer`, `clearPluginWarmer`, `activePluginWarmers`.
- `DcfHarnessStartService`, `removeSplash`, `sendPageReady`, `SPLASH_ELEMENT_ID`, `START_WARM_LIMIT_MS`, `START_FAILSAFE_MS`.
- `ProvidersClient.getDefault`/`setDefault`, `ProvidersClientOptions.reads`, `CliClient` list/get/writes, `OpenInAppClient.apps`/`launch`, `OpenInAppClientOptions.reads`, `OpenInAppClientOptions`/`ProvidersClientOptions`.
- `DcfHarnessNoticesService.pluginStatuses`, `setPluginEnabled`, `readItemsOfPlugin`, `resync`, `refreshAfterPluginNotice`.
- `page_ready`, `page_ready_rules`, `should_show_page`, `show_main_window_once`, `wait_page_ready` in `desktop/src-tauri/src/app.rs`; `check_page_ready` in `desktop/scripts/smoke-linux.sh`.

### Tokens

- implementer: not available

### Para o dono — verificação manual

1. **Splash no browser:** abrir o app em uma aba anônima ou com cache desligado; o splash estático (logo, "Decaf Harness", spinner) aparece antes do primeiro frame; some quando a primeira rota termina e as leituras de general settings, workspace settings, provider default e lista de plugins terminam. Com o servidor fora ou uma leitura falhando, o splash some mesmo assim; com o script bloqueado no DevTools, some em 10 s.
2. **Leituras aquecidas:** no DevTools > Network, logo após a primeira rota, conferir `GET /general-settings`, `GET /workspace-settings`, `GET /providers/default` e `GET /plugins`; `GET /cli`, `GET /cli/:id` e `GET /open-in-app/apps` podem continuar em segundo plano sem segurar o splash. `GET /providers` e `GET /ai/providers` continuam sendo pedidos a cada abertura.
3. **Segunda visita a General:** abrir Settings > General, sair e voltar; as rotas acima não devem ser pedidas de novo enquanto nada mudou. Recarregar a página limpa o cache.
4. **Drops:** salvar uma configuração geral (com sucesso e com valor inválido) e reabrir General: a próxima leitura vai ao servidor. Trocar um campo de Workspace e repetir. Pressionar Refresh na seção de CLIs: `GET /cli` é pedido de novo. Ligar/desligar um plugin na tela: `GET /plugins` e a leitura do plugin (por exemplo `/providers/default` e `/cli` para providers) são pedidas de novo.
5. **Desktop:** o splash do browser não aparece (classe `harness-desktop` no `<html>`). O splash do Tauri permanece até a página avisar `page_ready`; a janela principal só aparece depois disso, ou em até 10 s se a página não avisar. Um início `--hidden` continua escondido; abrir pelo tray mostra a janela. A página oculta não deve depender de `requestAnimationFrame`/timer para avisar `page_ready`.
6. **Regressão:** Settings continua uma só página, com as leituras em paralelo de S1/S2; conversa, arquivos, git e terminal não usam o cache.

STATUS2: DONE

## Fix round 1

Addresses the four items of the `## Review: cache, warm and splash` section in `REVIEW.md`.

### What changed

1. **Blocker 1 - off plugin warmed at start (AC 32, C33):**
   - `plugins/core/src/ui/plugin/plugin-activity.ts`: new `activePluginsKnown()` says whether the status list has been read (`active() !== null`); exported by `@decaf-ts/harness-core/ui/shell`.
   - `plugins/core/src/ui/plugin/warm.ts`: `activePluginWarmers()` leaves out a warmer whose plugin the last status list reports as off (`isPluginActive(id)`), so the turn-off applies even before the Angular effect clears the warmer.
   - `src/frontend/src/app/start/start.service.ts`: `warm()` starts the 3000 ms limit at the first route and, when the statuses are not read yet, waits for `DcfHarnessNoticesService.ready` (resolved when held or injected through `Injector`) before collecting `activePluginWarmers()`. If the limit fires first the splash leaves and no warm read runs; the 10000 ms fail-safe is unchanged.
   - `src/frontend/src/app/start/start.service.spec.ts`: the probe became real specs - a plugin the server reports as off warms nothing when the first route ends before the statuses; a plugin reported as on warms after the statuses; the splash leaves at the 3000 ms limit when the statuses never answer.
2. **Blocker 2 - provider writes did not drop `ProviderDefault` (AC 19):** `plugins/providers/src/ui/transport/providers.client.ts`: `create`, `update` and `remove` drop `READ_ITEM.ProviderDefault` in `finally` (also on refusal), with JSDoc. `tests/unit/plugins/core/read-cache.test.ts` adds specs for `remove`, `update`, `create` and a refused write (fresh `getDefault()` asks the server again).
3. **Note "ApprovalPin":** `plugins/workspaces/src/ui/components/approval-pin/approval-pin.component.ts`: `saveLength` drops `READ_ITEM.WorkspaceSettings` in `finally` after its `PUT /workspace-settings`. `approval-pin.component.spec.ts` asserts the held value is dropped, on success and on a refusal.
4. **Note "refused answer kept":** `plugins/open-in-app/src/ui/transport/open-in-app.client.ts`: the cached load throws an internal sentinel on a non-ok answer so `ReadCache` does not keep it; `apps()` maps it back to `undefined` (declared contract) while a network failure still rejects. `tests/unit/plugins/core/read-cache.test.ts` asserts a refused read is asked again and the next good answer is held.

The reviewer's probes `evidence/review-off-plugin-warm-probe.spec.ts` and `evidence/review-provider-default-probe.spec.ts` and their tsconfigs were turned into the specs above and deleted. `evidence/status3-gates.txt` was committed with the fix.

### Gates

| Gate | Result |
| --- | --- |
| `npx vitest run tests/unit/plugins/core/read-cache.test.ts` | 1 file, 15 passed |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/start/*.spec.ts' '../../../plugins/workspaces/src/ui/components/approval-pin/*.spec.ts' '../../../plugins/open-in-app/src/ui/transport/*.spec.ts'` | 3 files, 19 passed |
| `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/plugin/*.spec.ts' '../../../plugins/core/src/ui/services/notices.service.spec.ts' '../../../plugins/workspaces/src/ui/helpers/settings-section.spec.ts' '../../../plugins/open-in-app/src/ui/components/button/*.spec.ts' '../../../plugins/providers/src/ui/provide.spec.ts' '../../../plugins/providers/src/ui/components/models/*.spec.ts'` | 10 files, 60 passed |
| `NO_COLOR=1 npm run test:frontend -- browser feed/install-flow, git worktrees, workspaces projects and workspace service specs` | 5 files, 82 passed |
| `npx vitest run` on plugin-structure, settings-layouts, persistent-connections, import-boundaries, remote-policy | 5 files, 158 passed |
| `npx vitest run` on chat-split, terminal-plugin-structure, ui-skill | 3 files, 4 failed (pre-existing: chat-split C35, terminal-plugin-structure 2, ui-skill 1) |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `npx eslint` on the touched files | exit 0, 0 errors, 0 warnings |

### Documented symbols

- `plugins/core/src/ui/plugin/plugin-activity.ts`: new `activePluginsKnown` (JSDoc).
- `plugins/core/src/ui/plugin/warm.ts`: module summary and `activePluginWarmers` JSDoc (filtered by the statuses known now).
- `src/frontend/src/app/start/start.service.ts`: module summary, `DcfHarnessStartService.warm` and new private `runWarm` JSDoc (waits for the statuses within the 3000 ms limit).
- `plugins/providers/src/ui/transport/providers.client.ts`: JSDoc for `create`, `update`, `remove` (drop the held default in `finally`).
- `plugins/open-in-app/src/ui/transport/open-in-app.client.ts`: `apps` JSDoc (refusal returns `undefined` and is not held).
- `plugins/workspaces/src/ui/components/approval-pin/approval-pin.component.ts`: `saveLength` JSDoc (drops `WorkspaceSettings` in `finally`).

### DECISION FLAGGED FOR REVIEW

- When the plugin statuses do not answer before the 3000 ms splash limit, the splash leaves and no warm read runs vs running the warmers with the unknown statuses — running them would ask the reads of plugins the server has off, the defect being fixed.
- `OpenInAppClient.apps` signals a refusal to `ReadCache` by throwing an internal symbol inside the cached load and mapping it back to `undefined` vs resolving `undefined` and dropping after the read — the sentinel ensures `ReadCache` never holds the refusal, and the declared `apps()` contract (resolves `undefined`, network failure rejects) is kept.

### Tokens

- implementer: not available

STATUS4: DONE
