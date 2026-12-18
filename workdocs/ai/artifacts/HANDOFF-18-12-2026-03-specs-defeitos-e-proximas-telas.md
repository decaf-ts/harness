---
generated_at: 2026-12-18T08:30:00Z
author: claude-code/claude-sonnet-5-5
session: e3bc19b7-35f1-4b86-9027-ebfd67664c73
goal: "write the specs of everything built overnight, fix the open defects, continue the Workspace page"
---

# Handoff — 2026-12-18 (03)

> A fresh agent reads this to continue. Reference artifacts by path, do not duplicate them. Earlier
> handoffs of the day: `HANDOFF-18-12-2026-01-root-shell-frontend.md`,
> `HANDOFF-18-12-2026-02-settings-page-de-plugins-slots-do-shell.md` (its open items 1-4 are now done,
> see the report). Full account of the night: `workdocs/ai/reports/REPORT-18-12-2026-night-session-frontend-rebuild.md`.

## Goal of next session

1. Write the SPECS of everything delivered overnight (none was written: owner rule for that night).
2. Fix the open defects below (first the Workspace left menu).
3. Continue the Workspace page by increments from the analysis, and the remaining plugin settings.

State at handoff: branch `refactoring`, working tree CLEAN, last commit `8c00bdf`
(`fd4aa0a`, `5854a0e`, `829a38b`, `5ed3f60`, `40571cd` before it). The dev server (`npm run start`) runs in the
Terminal tab "harness dev 2": API http://127.0.0.1:3480, web http://127.0.0.1:4211 (4211 because 4210 was
busy; check `ss -ltnp`). Do not kill it unless asked; it holds the RAM state (settings saved from the UI).

## State of play

Done (details in the report): settings page + save (proven with Playwright), plugin enable switch from
the model, settings routes served for disabled plugins, home workspaces list, `@` file picker, Workspace
page parts bound to the shell slots, plugin icons, animations, aliases `@harness/ui|gen-ui|slots`,
AGENTS.md rules.

### 1. SPECS to write (owner wants them at the end of the night; load `decaf-angular-testing` first)

Rules: AGENTS.md "Conventions": Angular specs are `*.spec.ts` BESIDE the source under `src/frontend/src`
and `src/ui`; Node/backend tests live in `tests/unit|integration` as `*.test.ts` using the
`@decaf-ts/utils/tests` helpers, real adapters preferred over mocks. Real `Model` classes with full
decorator stacks in fixtures (a past delegate downgraded a model type to a primitive and masked
decorator tests).

Frontend (`src/frontend/src/app`):
- `components/main/main.component` (loader vs model, title from `PageService`, `enabled` field event ->
  `setPluginEnabled`, rollback on failure + toast, submit -> registry `save`, `Object.assign` clone keeps values).
- `services/page.service` (set/select/clear), `services/menu.service` (items + header), `services/page-slots.service`
  (register on NavigationEnd, dispose on leave, no double declare), `slots/slot.decorator` (`getModelSlots`
  inheritance + override, `slotComponent`), `services/workspace-page.service`.
- `components/settings-menu` (items from `PLUGIN_SETTINGS` + `pluginIcon`, publishes model/title/plugin/save),
  `pages/settings/plugin-settings.registry` (Files load/save conversions: `rulesToText`, `workspaceRulesToText`,
  `save` one PUT per changed field), `models/FilesSettings` + `models/ignore-rules` (text <-> rules, custom
  validators: nested-quantifier regex rejected, valid list accepted).
- `components/workspace-sidebar|topbar|inspector|chat|composer|approval-selector` (each part alone: inputs,
  events; composer: `@` picker enabled only when plugin + setting on, picks insert `@path`).
- `components/menu-footer` (theme switcher icons-only with tooltip, language, settings, logout),
  `components/shell/*` (existing specs: re-run, they broke with the move to `components/shell`; hide empty regions),
  `app.component` (outlets only for slots with entries).
- i18n: a spec that every key used by `main.*`, `harness.workspace.*`, `harness.atFile.*`, `harness.workspaces.list.*`
  exists in `en.json` and `pt.json`.

`src/ui`:
- `harness/workspaces/harness-workspaces-list` + card (pagination of 12, search/filter/sort, pinned section from
  `localStorage` key `dcfh.workspace-favorites`, delete confirm calls `deleteWorkspace`, start session output).
- `harness/chat/harness-at-file-picker` (ranking from dsh `search.ts`, keyboard, folder drill-in, states).
- The ~50 existing specs in `src/ui/**` were repointed from `@decaf-ts/for-angular/harness-ui` to `@harness/ui`;
  they were NOT run: 3 import `../../lib/i18n/Loader` (missing `lib/` of the old repo: `ai/i18n.spec.ts`,
  `providers/harness-provider-manager.component.spec.ts`, ...). Decide where `src/ui` specs run (frontend
  vitest config? `src/frontend/src/vitest.config.ts`, `test-setup.ts`) and fix them.

Backend / plugins (`tests/unit`, `tests/integration`):
- `PluginLoaderService` + `PluginHttpRegistry` (src/plugins): `registerAlways` runs for disabled plugins and survives
  disable/enable; route-level gating returns 404 for non-settings routes of a disabled plugin and 200 for settings.
- `FilesSettingsController` / `WorkflowSettingsController` (GET/PUT, defaults, validation errors 400),
  `FilesSettingsService.apply` with text rules, `normalizeIgnoreRule` edge cases (`shared/defaults.ts`).
- `PLUGIN_ICONS` / `pluginIcon` (every plugin dir has a key; every icon exists in the Tabler sprite).
- Table constants (`tests/unit/plugins/model-decoration-metadata.test.ts` already references renamed files; re-run).
- Boolean fields: a test that every `boolean` property of `plugins/*/src/shared/models/*.ts` uses `ngx-decaf-checkbox` + `switcher`.
- Parity: `PARITY.md` rows for files (`@` picker) changed; run `npm run parity:all` if it still applies.

Gates to run at the end: `npm run test:unit`, `npm run test:integration`, frontend `ng test` (see AGENTS.md),
`./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src`, `npm run lint`.

### 2. Defects and gaps found (not fixed)

1. **Workspace left menu is squeezed**: the project selector + sessions (published through `MenuService.setHeader`,
   projected by `RootShellComponent` `menuHeader`) render inside the COLLAPSED 64 px rail on `/workspace`. Make the menu
   expanded/fixed on this page (`NgxMenuService.fixed`) or hide the header while collapsed; then verify at 100 % zoom.
2. Animations (`dcfh-fade-*` in `global.scss`, `[animate.enter|leave]`) were never seen live. Check the picker enter/leave,
   the list cards stagger, the `main` crossfade.
3. Memory, terminal, modlens, gen-ui, creator have NO settings route nor persisted model: their forms render but Update
   has no `save` in the registry. Generic backend API `GET|PUT /plugins/<id>/settings` is still undecided (see handoff 02).
4. `FilesSettings.enabled` ("@path mentions") and the plugin-level enabled switch are different things; the owner decided the
   model's `enabled` field drives the plugin endpoint. Decide what happens to the `FileSearchService` setting flag.
5. `ignoreFilesConfigured` cannot be reset to false through the API.
6. Settings state is in the RAM adapter: lost on restart (the dev server restarts reset Files to the plugin default).
7. `bin/ng-serve.mjs`: when the owner process is unknown right after a kill the script moves the web to 4211. Add a retry
   (wait up to ~10 s and re-probe) before choosing another port.
8. Reference app :3080 (old engine) is behind a login: the analysis `workdocs/ai/analisys/ANALYSIS-18-12-2026-engine-page-parts.md`
   is source-derived; the owner has to log in or provide a recording to check behaviour.
9. Not done from the screenshot pattern: branch chip, account, weekly usage bars (no API yet), session tabs persistence,
   keyboard shortcuts, `Ctrl+K` search.
10. Cleanup candidates from handoff 02 still open: unreferenced `app/runtime/**`, `app/transport/**` files,
    `services/harness-client-core.service.ts`, `harness-recovery.*`, `harness-runners.*`.
11. NG8107 warnings in `src/ui/harness/evals/harness-prompt-eval.page.ts` (optional chain on non-null) and the pre-existing
    `src/ui/gen-ui/social-text.ts` TS7031 (missing `@types/twitter-text`).
12. Swagger is not enabled (`NestBootstraper.setupSwagger` exists, never called).

### 3. Working rules the owner set (must keep)

- The orchestrator never implements big work: delegate to `claudep` (runner skill, `launch-claude-provider.sh launch p`, prompt as an
  ai-memory page, workspace `default`, project `decaf-ts-harness`). Do NOT start the orchestrator's own subagents (token cost) unless asked.
- Commit after each delivery round, no AI attribution lines (global rule), never commit `.env*`.
- Answer questions with answers; look in code before asking; verify, do not speculate.
- Components of harness/gen-ui/slots: `src/ui/*`, imported via `@harness/*`. Library components first. Our class prefix `dcfh-` (never `dsw-`).
- Page parts connect to SHELL SLOTS (never a bespoke layout component): `PageSlotsService`, `@slot()` + `@slotComponent()`.
- Left region = shell menu (imenu is items-only; the page header is projected through `MenuService.setHeader`).
- Caveman mode, Portuguese replies, English files, absolute `file://` links.

## Open decisions

- Workspace left sidebar: fixed expanded menu on this page, or a dedicated shell region?
- Generic settings API for plugins without a route (backend work) and where the model for them is persisted.
- Where `src/ui` specs run (frontend vitest vs a dedicated config).
- Keep or drop the model `enabled` flag of Files next to the plugin switch.

## Skills to use

- `decaf-angular-testing` — every spec of block 1.
- `decaf-angular-component`, `decaf-angular-consumer`, `decaf-angular-pages`, `decaf-angular-renderer` — fixes and the next increments.
- `runner` — delegate everything to claudep (read `references/claude-provider.md` first, in full).
- `harness-plugin` — plugin settings/contribution work.
- `handoff` — to close this handoff when resumed (`resume_handoff.py`).

## Artifacts

- Report: `workdocs/ai/reports/REPORT-18-12-2026-night-session-frontend-rebuild.md`
- Analysis: `workdocs/ai/analisys/ANALYSIS-18-12-2026-engine-page-parts.md` (+ `assets/engine-page/`)
- Note: `workdocs/ai/reports/NOTE-18-12-2026-sidebar-width-fix.md`
- Previous handoffs: `workdocs/ai/artifacts/HANDOFF-18-12-2026-01-root-shell-frontend.md`, `...-02-settings-page-de-plugins-slots-do-shell.md`
- Commits: `40571cd`, `5ed3f60`, `829a38b`, `5854a0e`, `fd4aa0a`, `8c00bdf` on `refactoring`.
- Reference sources (read-only): `/home/demerson/development/saaskit/harness/dsh/src/tools/at-file` (React `@` picker),
  `/home/demerson/development/saaskit/cleancrew` (style/structure reference app), library `/home/demerson/development/pdm/decaf/for-angular`.
