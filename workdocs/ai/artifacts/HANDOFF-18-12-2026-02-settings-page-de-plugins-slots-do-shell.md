---
generated_at: 2026-12-18T05:40:00Z
author: claude-code/claude-sonnet-5-5
session: e3bc19b7-35f1-4b86-9027-ebfd67664c73
goal: "plugin settings page, shell slots and a generic plugin settings API"
---

# Handoff — 2026-12-18 (02)

> A fresh agent reads this to continue the work. Do not duplicate artifacts; reference them by path.
> Earlier handoff of the same day (shell/header work): `HANDOFF-18-12-2026-01-root-shell-frontend.md`.

## Goal of next session

Finish the Settings page of the new Angular client (`src/frontend`) and make plugin settings work end to end:
1. shell regions fed by page-model slots (`@slot`), 2. one generic settings API per plugin
(`/plugins/<name>/settings` + activate), 3. persisted settings models in the plugins.

## Owner working style (binding, learned the hard way)

- Replies in Portuguese, caveman style, short. Generated files/code in English. Absolute `file://` links, never relative paths.
- The owner is the orchestrator's boss: delegate code work to **claudep** through the `runner` skill
  (`~/.claude/skills/runner/scripts/launch-claude-provider.sh launch p ...`, prompt as an ai-memory page, workspace `default`,
  project `decaf-ts-harness`, report file in the session scratchpad). Read `references/claude-provider.md` first in a new session.
  The owner sometimes tells the orchestrator to do small edits itself ("faz você"). No specs, no tests this session (specs "at the end of the night").
- Never commit/push unless asked. Never touch files outside what was asked ("dentro de app", etc). `rm -rf` is denied by the permission
  layer even when the owner says so in chat: give the owner the exact command to run.
- Questions get answers, not actions. The owner dislikes being asked things: look it up (read-only) first, then answer. Do not speculate:
  verify in code and say what was verified and what was not.
- The reference app for decaf patterns is Clean Crew: `/home/demerson/development/saaskit/cleancrew` (read-only). The lib is
  `/home/demerson/development/pdm/decaf/for-angular` (read-only; the owner edits it).

## State of play

Uncommitted work on branch `refactoring` of `/home/demerson/development/pdm/harness` (owner commits; last commit `46d50b7`).

**Frontend (`src/frontend/src/app`) — done, `tsc` exit 0 (`./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src`):**
- `shared/BasePageModel.ts`: six shell positions (`top,left,main,right,bottom,footer`), each `@slot()`. Pages extend it and `override` only what they fill (`noImplicitOverride` is on).
- `slots/slot.decorator.ts`: `@slot(name?)` property decorator (name defaults to the property name); `getModelSlots(ctor)` walks the prototype chain (verified with a throwaway script). It only records metadata.
- `pages/home/HomePageModel.ts` (`main` = library workspaces page) and `pages/settings/SettingsPageModel.ts` (`left` = `app-settings-menu`, `main` = `app-settings-card`) extend the base.
- `pages/settings/plugin-settings.registry.ts`: static list of plugins with a settings model (files, genui, memory, modlens, terminal, workflow), models imported from `@decaf-ts/harness-<plugin>/ui`, plus `load()` parsers only for files (`GET /files/settings`) and workflow (`GET /workflow/settings`). `settings-card.component.*` renders the selected plugin model with `ngx-decaf-renderer` (`operation: 'update'`); **default plugin is `memory`** when none is selected. Save/Update buttons render but do nothing (no write path yet).
- `components/settings-menu/settings-menu.component.ts`: builds `IDcfMenuItem[]` from the registry (label, url `/settings/<key>`, icon `ti-puzzle`) and publishes `[back, ...items]` through `services/menu.service.ts` (`MenuService.set/clear`, agnostic signal) while on `/settings`. Flow: component -> `MenuService` -> `AppComponent` -> `RootShellComponent` input `menuItems` -> `ngx-decaf-imenu [items]`. The imenu `items` input is reactive (lib `menu.component.ts` ~290-305); `undefined` falls back to the route-built menu.
- Footer of the sidebar menu has theme(light/dark/system)/language/settings/logout (`components/shell-menu-footer`, `services/theme-mode.service.ts`). Header is off on desktop, shown on mobile (breakpoint 768 input). Slots without projected content are not rendered (`ShellSlotDirective`).
- The leftovers (`pages/settings2`, old `settings-page.component.*`, `services/settings-menu.ts`, `settings2-catalog.ts`) were deleted by the owner.
- Unreferenced from `main.ts` (not deleted, owner has not answered): `app/runtime/**`, `app/transport/**`, `services/harness-client-core.service.ts`, `harness-recovery.*`, `harness-runners.*`.

**`src/ui` (owner reorganized): `src/ui/{gen-ui,harness,slots}`.** I fixed 74 imports in `src/ui/harness/public-api.ts` (`"../x"` -> `"./x"`). `src/ui/slots` is a copy of the lib slots entry (`SlotRegistry`, `SlotOutletComponent`, `SLOT_REGISTRY`). Remaining `tsc` noise: `src/ui/gen-ui/social-text.ts:94` (`@types/twitter-text` missing; pre-existing). The frontend app does not import from `src/ui` yet (no path alias).

**Plugin models (harness repo, uncommitted, NOT built, NOT tested):** `MemorySettings`, `TerminalSettings`, `ModlensSettings`, `GenuiSettings` got `@table("harness_<plugin>_settings")`, `@pk() id` (default = plugin key, constant `<PLUGIN>_SETTINGS_ID`) and the import `pk, table` from `@decaf-ts/core`. They were documented as "non-persisted, config-backed, read-only, edit via MEMORY__ env vars": I changed that doc sentence only. The frontend resolves `@decaf-ts/harness-<plugin>/ui` from each plugin's built `lib/`, so run `npm --prefix plugins/<plugin> run build` before the frontend sees the change. `creator` has no `./ui` export (only `.` and `./backend`), so it is not in the registry.

## What we learned (verified unless marked)

**Decorators** (`node_modules/@decaf-ts/ui-decorators/lib/esm`): `@uilayout(tag, cols, rows)` / `@uilayoutprop(col,row)` only lay fields out in a grid inside the page body. `@panel({id, slot, order, weight, props:{modelId}})` is a CLASS decorator that records a contribution in class metadata (`plugin/decorators.js:110`, read with `getPluginContributions(cls,'panel')`, works in node); it renders nothing. Plugin settings models carry `@panel`, `@uimodel("ngx-decaf-crud-form")`, `@uielement("ngx-decaf-crud-field")`.

**Slots** (lib `src/slots`, copied to `src/ui/slots`): `SlotRegistry.declare(key, {kind})` must be called once per slot (throws if already declared) and `register({name, component, id?, key?, order?, priority?})` throws if the slot is undeclared; it returns a disposer. Kinds: `single` (lowest priority wins; same priority throws), `list` (renders all, needs `id`), `keyed` (needs `key`), `chain`, `hoc`. `ngx-decaf-slot-outlet [name]` subscribes to the registry, mounts entry components with `createComponent`, passes `data` as inputs, shows projected default content when empty. **Not wired yet:** the shell does not declare regions, has no outlets, and nothing registers `@slot` properties. Agreed design: shell declares regions once; page registers on enter and disposes on leave; `BasePageModel` holds the positions; `left` of the shell is the imenu (items, not a component) so the menu keeps going through `MenuService`.

**Old frontend** (`/home/demerson/development/pdm/harness-main/src/client/app/plugins`): `decaf-slot`, `contribution-registry` (`registerLocal`), `decaf-contribution`, hand-written shell regions. Plugin settings there were hard-coded cards (files/workflow/creator) fed by per-plugin REST calls.

**Backend API (harness-main, plugins enabled):** `GET /plugins` (id, name, version, enabled); `POST /plugins/<package name url-encoded>/enable` — it needs the PACKAGE name (`@decaf-ts/harness-memory`), not the manifest id; `GET /plugins/ui-contributions`; `GET|PUT /files/settings` (`PUT` body `{field,value}`), `GET|PUT /workflow/settings` (partial patch). No generic per-plugin settings route. No Swagger (`/docs`, `/api`, ... 404; for-nest has `NestBootstraper.setupSwagger`, the harness never calls it).

**Generated model controllers (for-nest `DecafModelModule`):** one controller per registered model, route = `toKebabCase(tableName)` + `/:id` (e.g. table `harness_files_settings` -> `/harness-files-settings/files`). The harness server passes `controllerExposure` with ~36 models set to `false` (`src/server/module.ts` ~264-300; `FilesSettings`, `WorkflowPreferences`, `Settings`, ... — the same list exists in harness-main). Models not in the list are exposed by default (`isExposed` returns true for undefined). Test result with exposure overridden: `GET /harness-files-settings/files` 200, `GET /harness-workflow-preferences/workflow` 200; memory/terminal/modlens/genui 404 only because they had no `@table` (now added in the harness repo, untested). Only models with `@table` are tracked. Table names are always literals (`@table("harness_...")`), there are no constants for them.

**harness-main setup (old repo, `/home/demerson/development/pdm/harness-main`, master, up to date):** `npm install` ok; needs `npm run build:plugins` then `npm run build` (done). Port 3080 is taken by the old saaskit harness engine (not ours, do not kill), so I ran the API on 3490 (`HARNESS__PORT=3490 node bin/harness.cjs web`, plugins disabled by default except files) and on 3491 with a scratch launcher that calls `startHarnessServer({patchPath:false, controllerExposure:{...:true}})` and enables six plugins through `PLUGINS__ENABLED__n`. Both are STILL RUNNING (stop them: `ss -ltnp | grep -E ':(3490|3491)'` then kill by pid). Its web client has Angular compile errors (providers page); only the API is useful.

**Dev servers of the harness repo:** `npm run start` = `bin/ng-serve.mjs` (API 3480 + web 4210 with CORS); `npm run start:web` = web only on 4220. Memory is fine (124 GiB box); the earlier "crash" was a large file copy.

## Open decisions

1. **Persist the four settings models?** Owner asked to decorate them. Risk: unlisted models are exposed by default, so the new tables get an open CRUD route (POST/PUT/DELETE). Decide whether to add `MemorySettings, TerminalSettings, ModlensSettings, GenuiSettings` to the `false` list in `src/server/module.ts` or secure them. Also the models' defaults come from env config, not from stored rows.
2. **Generic plugin API** the owner wants: `GET|POST|PUT|DELETE /plugins/<name>/settings` and `/plugins/<name>/activate` (today `enable` takes the package name). Needs a backend service that finds the plugin's settings model and uses the repository. Backend work is outside `app`; ask or delegate a planner to claudep.
3. **Wire the slots:** shell declares regions + `<ngx-decaf-slot-outlet>`, glue that reads `getModelSlots(page)` and registers/disposes. Decide `left`/`main` kinds (`single` vs `list`).
4. **Enable Swagger** (one `setupSwagger` call in `src/server/bootstrap.ts`) so the API can be inspected.
5. Delete the unreferenced `app/runtime`, `app/transport`, `services/harness-*`? (owner has not answered).
6. Values for memory/terminal/modlens/genui today are the model defaults (no server read). Saving is not wired anywhere. Enabled/disabled state of a plugin does not change the screen; owner said a separate flag may be needed.
7. Was there another model called just "memory"? I searched both repos: memory plugin models are `MemorySettings`, `MemoryEntry`, `MemorySkillVersion`, `MemorySkillAlias`; harness-main has no `MemorySettings` at all. Nothing else named memory.

## Skills to use

- `runner` — delegate to claudep; read `references/claude-provider.md` before the first launch.
- `decaf-angular-consumer`, `decaf-angular-pages`, `decaf-angular-styling`, `decaf-angular-component` — frontend rules (page models in `pages/<Name>/`, Tailwind utilities in `theme.ts`, no BEM).
- `handoff` — to refresh this file at the end.
- `caveman` mode stays on.

## Artifacts

- Previous handoff: `/home/demerson/development/pdm/harness/workdocs/ai/artifacts/HANDOFF-18-12-2026-01-root-shell-frontend.md`
- Slot analysis: `/home/demerson/development/pdm/harness/workdocs/ai/analisys/root-shell-slot-projection.md`
- Header plan (done): `/home/demerson/development/pdm/harness/workdocs/ai/analisys/root-shell-header-plan.md`
- Key files: `src/frontend/src/app/shared/BasePageModel.ts`, `src/frontend/src/app/slots/slot.decorator.ts`, `src/frontend/src/app/pages/settings/` (model, registry, card), `src/frontend/src/app/components/settings-menu/`, `src/frontend/src/app/services/menu.service.ts`, `src/ui/slots/`, `plugins/{memory,terminal,modlens,gen-ui}/src/shared/models/*-settings.model.ts`.
- Lib references (read-only): `/home/demerson/development/pdm/decaf/for-angular/src/slots/`, `.../src/lib/components/menu/menu.component.ts`, `.../menu.builder.ts`; for-nest `node_modules/@decaf-ts/for-nest/lib/esm/decaf-model/FromModelController.js` and `DecafModelModule.js`.
- Old frontend: `/home/demerson/development/pdm/harness-main/src/client/app/plugins/`.
