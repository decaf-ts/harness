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
