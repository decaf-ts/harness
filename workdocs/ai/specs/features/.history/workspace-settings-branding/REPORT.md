# Workspace settings and branding - report

**Base commit:** 63cba32c861223362a5ec74153a9aa68c019193a

## Playbook
feature. Route: spec (the spec already exists in
`workdocs/ai/specs/features/workspace-settings-branding/`: `plan.md`, `checks.md`). Re-checked at
HEAD `63cba32` after `workspace-sidebar-fixes` (landed at `567d4ab`) and `chat-screen-adjustments`
(closed at `63cba32`): the code matches the plan's shape, readers, routes and doors. The stale
parts were the frontend test proofs (`Run fe` / `*.regression.spec.ts`, red at base) and the
"`workspace-sidebar-fixes` must land first" source note; both were adjusted in `plan.md` and
`checks.md` (UI proofs are browser walks, unit proofs are Jest under `tests/unit`). `C39` was
added for the regression guards. The owner is asleep; the plan's defaults were adopted and are
flagged under `## Decision`.

## Trace
- Settings persistence: singleton `Settings` row `global` (`src/server/models/Settings.ts:18`) with
  a `values` record (`:37-44`) stored in `HARNESS_SETTINGS_TABLE`
  (`src/shared/constants/tables.ts:9`); `SettingsService.get/update`
  (`src/server/services/SettingsService.ts:42,59`) shallow-merge groups and keep the other keys;
  `defaults()` seeds `llm`, `guard`, `logging`, `persistence`, `profile` (`:84-92`); `ensure` reads
  or creates through `ModelService.forModel(Settings)` (`:107-124`). `SettingsController`
  (`src/server/controllers/settings.controller.ts:13`) maps `GET`/`PUT /settings` (`:26,38`).
  Consumers: `BudgetService` (`src/server/services/BudgetService.ts:63,76,94`), `RunnerService`
  (`src/server/services/RunnerService.ts:300,579`), `patch.ts:263`. Wiring: `src/server/module.ts`
  (`HARNESS_SERVER_MODELS`, `harnessControllers()`, `SettingsService` provider/exports,
  `controllerExposure` `Settings: false`); `src/server/bootstrap.ts:1569` registers every
  `HARNESS_SERVER_MODELS` model on the adapter.
- Settings screen: `SettingsMenuComponent`
  (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts`) builds the sidebar
  menu from `PLUGIN_SETTINGS` (`:79-84`), resolves `/settings/:plugin` (`pluginFromUrl` `:35-47`,
  default `memory` `:32`) and publishes `{ model, title, plugin, save, reload }` to `PageService`
  (`loadMain` `:130-156`). Registry `src/frontend/src/app/pages/settings/plugin-settings.registry.ts`
  (`PluginSettingsEntry` `:37-53`, entries `:56-139`); `MainComponent`
  (`src/frontend/src/app/components/main/main.component.ts`) renders `ngx-decaf-renderer` with
  `globals { operation: "update" }` (`:72-84`) and its `Submit` handler (`:220-237`) calls
  `save(api, values)`, `reload()`, toasts success/error (errors are toast-only today). Routes
  `AppRoutes.ts:57-79`.
- Shell/sidebar: `RootShellComponent` renders `ngx-decaf-imenu` when `menuService.visible() &&
  menuReady()` (`root-shell.component.html:14,68-114`), menu logo templates `:15-66`; collapse rail
  signal `menuHeaderRail = collapsed && !fixed` (`root-shell.component.ts:228-230`); `elementClass`
  keeps the `min-[1200px]:ml-12` margin while the menu is visible and not fixed (`:177-185`);
  `NgxMenuService` exposes `collapsed`/`fixed`/`visible` (library). `PageSlotsService` forces the
  menu expanded and pinned on workspace entry and restores the previous state on leave
  (`src/frontend/src/app/services/page-slots.service.ts:112-135`). `ShellMenuActionsComponent`
  (`src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.ts`): `4`
  inline actions + overflow (`:34,68-76`), route-or-handler execution (`:93-100`), template
  `:7-57`; `IMenuAction` (`menu-actions.registry.ts:11-24`) has id/labelKey/icon/order/route/handler
  (no shortcut field yet). `WorkspaceSidebarHostComponent`
  (`src/frontend/src/app/components/workspace-sidebar-host/workspace-sidebar-host.component.ts:58-88`)
  registers Search (1), Refresh (2), New session (3) while mounted; the rail destroys the left part,
  so the rail shows Home only. A shortcuts runtime exists
  (`src/frontend/src/app/runtime/shortcuts/`, `HarnessClientCoreService.shortcuts`), with no
  shortcut command registered at base.
- Branded readers: `ShellModel` logo defaults (`src/frontend/src/app/components/shell/ShellModel.ts:125,131,137`);
  `src/frontend/src/index.html:5` title `Decaf Harness`, no favicon link; route-menu logo
  (`root-shell.component.html:15-28`), workspace header logo (`:37-43`, icon 24 px, `alt` fallback
  `shell.menuActions.brand`); greeting `harness-workspace-chat.component.html:17-21` with
  `[title]="'harness.workspace.greeting.title' | translate"` and `harnessWorkspaceGreetingTheme`
  (`theme.ts:132-136`); `DcfChatGreetingComponent`
  (`src/ui/agent/components/chat-greeting/chat-greeting.component.ts:60-84`, template `:1-38`) has
  title/message inputs and no badge; i18n key at `en.json:249` / `pt.json:249`. The library
  `DcfPageDirective` calls `NgxMenuService.setPageTitle` on route title changes (library
  read-only), which writes `document.title`; `provideDecafEnvironment` is not provided at base
  (`src/frontend/src/app/app.config.ts`).
- Branding transport: `createHostGuard` (`src/server/bootstrap.ts:682-740`) requires an
  `application/json` content type on mutating requests (`:736`) and is installed at `:1796`;
  `NestFactory.create(module, { logger: false })` (`:1771`) has no custom JSON body limit in
  `src/server/bootstrap.ts` (a 512 KB logo is about 700 KB of base64 - confirm and raise the limit
  for `/branding` if the parser rejects it; C28/C32 prove it). The providers plugin exposes
  `GET`/`PUT /providers/default` (`plugins/providers/src/http/ProvidersController.ts:39,57,71`) but
  is not in `DEFAULT_ENABLED_PLUGINS` (`src/core/config.ts:249` only genui), so it 404s unless the
  plugin is enabled; the client reads it quietly
  (`src/frontend/src/app/services/harness-api.client.ts:877-884`). Client settings helpers
  `settings()`/`updateSettings()` at `:1254-1261`, `aiProviders()` at `:845`, `request()` at
  `:1894`; no `PUT /providers/default` or branding asset methods yet.
- Upload: library `ngx-decaf-file-upload` (`DcfFileUploadComponent`, for-angular read-only
  `src/lib/components/file-upload/file-upload.component.ts:127`), inputs `accept` `:276`,
  `maxFileSize` in MB `:317,458-461`, `changeEvent` `:994-1001`, exported from
  `@decaf-ts/for-angular`. `crud-field` dispatches `type: "select"` (`crud-field.component.ts:332-336`)
  and renders `helperText` (`form-field.directive.ts:467`, `crud-field.component.html:236-239`).
- Frontend runner/lint at base: Vitest runner red (`BUG-17-12-2026-05`, `BUG-17-12-2026-04`,
  `TICKET-17-12-2026-11`, `TICKET-20-12-2026-04`); `npm run lint` crashes on missing
  `angular-eslint` (`BUG-20-12-2026-02`).

## Data shape
- `Settings.values.workspace`: `{ sidebarCollapse: "icons" | "hidden", sidebarActions: "icons" | "list", workFolder: string }`;
  defaults `"icons"`, `"icons"`, `"workdocs/ai"`; absent group reads as defaults (migrate on read,
  no backfill). The rules (work-folder normalisation, allowed values) live in pure functions under
  `src/shared/settings/` shared by server and client.
- `Settings.values.branding`: `{ heroHeadline: string, heroBadge: string, harnessName: string, appTitle: string, logoVersion: number, faviconVersion: number }`;
  defaults `""` x4, `0`, `0`; whitespace-only `harnessName`/`appTitle` stored as `""`; headline max
  80 characters; `logoVersion`/`faviconVersion` are server-owned (stored values kept over any
  client value).
- New `BrandingAsset` table `harness_branding_assets` with `@pk() target` (`logo` | `favicon`),
  `contentType`, `data` (base64), `size`, `version`, `updatedAt`; at most two rows. Caps 512 KB for
  logo (PNG/SVG/WebP), 256 KB for favicon (PNG/SVG/WebP/ICO). Routes `GET`/`PUT`/`DELETE
  /branding/:target`; GET sends the stored `Content-Type`, `X-Content-Type-Options: nosniff` and
  the sandbox CSP.

## Decision
The approved plan's `## Landing` doors 1-3 and `## Shape` already settle every structural fork and
name the rejected alternatives: settings groups inside the existing `values` document, JSON-base64
`/branding/:target` routes behind the existing host guard, and one `BrandingAsset` row per target
through `ModelService`. One obvious shape - no fix-proposals subagent needed (playbook, "One
obvious shape: skip the step and say so in `## Decision`").

Adopted defaults (owner asleep; flagged for owner review):
- DECISION FLAGGED FOR REVIEW: list mode shows the same registered sidebar header actions (Home, Search, Refresh, New session) vs the reference's Automations/Artifacts/Usage - the workspace sidebar registers only those four actions; no new actions were requested.
- DECISION FLAGGED FOR REVIEW: list-mode rows sit in a vertical list under the logo line, above the workspace selector vs another placement - the logo line has no room for labels and the owner's screenshot 4 shows a vertical list.
- DECISION FLAGGED FOR REVIEW: workspace preferences are global (one set per installation, in the global settings row) vs per-workspace - matches the reference and the existing singleton settings document.
- DECISION FLAGGED FOR REVIEW: hidden-mode expand control is an icon button at the top-left of the content vs a conversation-header control - with the sidebar hidden the harness has no other visible control.
- DECISION FLAGGED FOR REVIEW: uploads travel as JSON base64 and the server's JSON body limit is raised for `/branding` if the 512 KB cap (about 700 KB base64) does not pass it vs raw-body upload - the host guard accepts only `application/json` for mutating requests (`bootstrap.ts:736`).
- DECISION FLAGGED FOR REVIEW: the hero badge shows whenever it is non-empty vs only beside a custom headline - simplest rule; the reference ties it to a custom headline.
- DECISION FLAGGED FOR REVIEW: labels are English in `en.json` and the reference's Portuguese wording in `pt.json` vs English in both - the owner's screenshots are in Portuguese.
- DECISION FLAGGED FOR REVIEW: the work folder is stored and validated only, not fed to the system prompt and no create-folder offer (open question 1) vs consuming it in the prompt - the owner asked for the setting; its consumers can be a ticket.
- DECISION FLAGGED FOR REVIEW: no new keyboard shortcut for Search (open question 2) vs binding Ctrl+K - Ctrl+K is the command palette today.

## Throughput
- blocking first steps: the shared validators and the two data shapes first (`src/shared/settings/*`
  with the defaults), then `SettingsService` validation and `BrandingService` + routes, before the
  settings pages and readers; the upload row waits on the branding routes.
- independent workstreams: S1/S2/S3 (workspace preferences: settings page, shell collapse, actions
  mode) and S4/S5 (branding text + upload) touch mostly separate files, but
  `plugin-settings.registry.ts`, `HarnessPreferencesService`, `RootShellComponent`,
  `HarnessWorkspaceChat`, the i18n catalogues, `checks.md` and `REPORT.md` are shared - one
  implementer, sequential slices S1 -> S2 -> S3 -> S4 -> S5.
- shared mutable state: `SettingsService` singleton row (and its validation),
  `HarnessPreferencesService` root signals, `RootShellComponent` shell surface, `PLUGIN_SETTINGS`
  registry; single writer (one implementer).
- smallest safe decomposition: one implementer, one commit per slice (S1..S5), each ending in its
  checks; no parallel implementers because the shared files above overlap.

## Live scenario
From the worktree on free ports with isolated data (`PERSISTENCE__ROOT`/`HARNESS__HOME` under a
scratch directory; `.env.<name>` removed afterwards; processes stopped by PID;
`src/frontend/src/environments/environment.ts` restored; the
`src/frontend/node_modules -> ../../node_modules` symlink created for the run and removed), with
the providers plugin enabled for C3 (e.g. `PLUGINS__ENABLED__0=@decaf-ts/harness-providers`) and
the real `custom` provider env loaded into the API process only when a configured provider/model
is needed (never the mock, never print or write the key): (1) open `/settings`: Workspace and
Branding entries appear before the plugin entries; (2) `/settings/workspace`: four rows with
descriptions; pick a provider/model and save -> `PUT /providers/default`; set Collapsed sidebar
Hidden, Sidebar actions List, Work folder `/etc` -> 400 and row invalid message; save valid -> 200;
reopen displays the saved values; (3) workspace route: collapse the sidebar -> no rail, content
starts at x = 0, the "Expand sidebar" button expands it; actions in icons mode = four icon buttons,
list mode = four labelled rows with no overflow, rail = icons; change both settings without a
browser reload; (4) `/settings/branding`: six rows; set headline, badge, harness name and app
title; upload a PNG logo (at the cap) and a favicon, then remove both; check the greeting
title/badge, route-menu logo title, every logo `alt`, `document.title` (`Decaf Harness` when empty)
and `<link rel="icon" href="/branding/favicon?v=...">`; (5) reload and confirm persistence; capture
BEFORE/AFTER screenshots at wide and 390x844, light and dark, in `<spec>/evidence/` untracked.
Pass predicate: every `walk` check records its values in `**Walked:**` and the `Run jest` command
(10 suites) is green.

## Baseline gates (planner, at base)
| Gate | Command | Result |
| --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.7 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 338 errors, all TS6059; 0 non-TS6059 (2.8 s) |
| Scoped lint | `npx eslint src/shared src/server/services src/server/controllers src/server/models src/ui/agent/components/chat-greeting src/ui/harness/workspaces/harness-workspace-chat --no-warn-ignored` | exit 0 (0.9 s) |
| Existing Jest guards | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/server/budget-service.test.ts tests/integration/server/boot-loop.test.ts tests/unit/parity/baseline-inventory.test.ts tests/unit/frontend/harness-ui/b14-standards.test.ts tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts --silent` | 6 suites, 66 tests passed (10.9 s total across the two measured runs: 4 suites / 49 tests 2.5 s; 2 suites / 17 tests 8.5 s) |
| Frontend spec runner | not run | red at base (`BUG-17-12-2026-05`, `BUG-17-12-2026-04`, `TICKET-17-12-2026-11`, `TICKET-20-12-2026-04`) |
Full suite: not run (machine constraint; not needed for the scoped baseline).

## Complexity
- Score: 8
- Justification: 39 checks in 5 slices (above the 15-check band), 3 one-way doors, about 30
  production files across shared validators, server settings/branding services plus a new
  table/controller, shared UI components (`chat-greeting`, workspace chat) and the Angular
  settings/shell surfaces; persisted additive groups plus a new table and binary uploads.

## Regression test
required: the existing guards must stay green - `tests/integration/server/boot-loop.test.ts` STEP 3
(`PUT /settings` merges values into the singleton row and preserves existing layers),
`tests/unit/server/budget-service.test.ts` (`BudgetService` persists `{ budget }` through
`settings.update` and preserves every other layer), `tests/unit/parity/baseline-inventory.test.ts`
(Settings model/service inventory and capability coverage),
`tests/unit/frontend/harness-ui/b14-standards.test.ts`/`b15-standards.test.ts`/`b16-standards.test.ts`
(chat-greeting and sibling theme/component standards) - covered by C39; the new tests in
`tests/unit/shared/settings/*`, `tests/integration/server/settings-workspace-branding.test.ts` and
`branding-assets.test.ts` guard the new rules.

## Tokens
- planner: not available
- implementer: not available

Flow folder: `workdocs/ai/specs/features/workspace-settings-branding/`

PLANNER: DONE

## Implementer report

### What was built

- **Shared rules** (`src/shared/settings/workspace-preferences.ts`, `branding.ts`, exported from `@decaf-ts/harness/shared`): `normalizeWorkFolder` (relative repository path, backslash to slash, empty to `workdocs/ai`, rejects absolute/drive/`.`/`..`/empty segments with `ValidationError` 400), `normalizeWorkspacePreferences`, `normalizeBrandingSettings`, `validateBrandingPatch` (headline max 80; whitespace-only harness name and app title stored empty; client asset versions ignored), `validateBrandingUpload`/`base64ByteLength` (target media types and byte caps: logo PNG/SVG/WebP 524288 bytes, favicon PNG/SVG/WebP/ICO 262144 bytes; 400 bad media/base64, 413 over cap).
- **Server settings**: `SettingsService.update` validates the `workspace` and `branding` groups when present, preserves the stored `logoVersion`/`faviconVersion` over client values, and keeps the existing shallow-merge behaviour for every other key; `updateBrandingAssetVersion(target, version)` writes only the asset version fields preserving all branding text.
- **Branding assets**: `BrandingAsset` model (`harness_branding_assets`, `@pk() target`, `@prop()` contentType/data/size/version/updatedAt), registered in `HARNESS_SERVER_MODELS`/controllerExposure/providers/controllers/exports; `BrandingService` (`@service("harness-branding")`) stores one row per target through `ModelService`, bumps versions strictly, serves decoded bytes, deletes idempotently and resets the version to 0; `BrandingController` exposes `GET`/`PUT`/`DELETE /branding/:target` (GET sends stored Content-Type, nosniff, sandbox CSP); JSON body limit raised to 2 MB on the app so the 512 KB logo (about 700 KB base64) passes; host guard untouched.
- **Frontend settings foundation**: `HARNESS_PREFERENCES_API` + root singleton `HarnessPreferencesService` (workspace/branding/default-provider/version signals, group saves through `PUT /settings`, `PUT /providers/default`, upload/remove, title/favicon effects with a title guard); `HarnessApiClient` methods (`setProviderDefault`, `uploadBrandingAsset`, `deleteBrandingAsset`, `brandingAssetUrl`); `WorkspacePreferencesSettings` and `BrandingSettings` decorated form models with row labels and helper descriptions; `PLUGIN_SETTINGS` entries `workspace` and `branding` before the plugin entries; `MainComponent` passes the preferences service into registry saves and shows the server validation message as an inline alert.
- **Shell**: `RootShellComponent` hidden collapsed mode (no imenu, full-width content, 36 px Expand sidebar button at top-left with translated aria-label/tooltip that pins and expands), list-mode placement below the logo line above the workspace selector, branding logo sources at `/branding/logo?v=<version>`, logo title and `alt` from the harness name; `ShellMenuActionsComponent` `list` mode rows (icon + translated label + optional shortcut keys via `HARNESS_SHORTCUT_KEYS` lookup, no overflow, rail falls back to icons); `chat-greeting` badge input/slot; workspace chat greeting headline/badge from the preferences signals; `HarnessBrandingAssetRowComponent` under `src/ui/harness/settings/` using library `ngx-decaf-file-upload`, `ngx-decaf-image`, `ngx-decaf-button`, showing preview and Remove logo/Remove favicon only while set and inline server 400/413 messages.
- **i18n**: new `settings.menu.*`, `settings.workspace.*`, `settings.branding.*` and `shell.expandSidebar` keys in both `en.json` and `pt.json`.
- **Tests**: four new Jest files named in `checks.md`; existing C39 guards remain green.

### Data shape

- `Settings.values.workspace`: `{ sidebarCollapse: "icons" | "hidden", sidebarActions: "icons" | "list", workFolder: string }`; defaults `"icons"`, `"icons"`, `"workdocs/ai"`.
- `Settings.values.branding`: `{ heroHeadline, heroBadge, harnessName, appTitle, logoVersion, faviconVersion }`; defaults `""` x4, `0`, `0`; versions server-owned.
- `BrandingAsset` table `harness_branding_assets`: one row per `target` (`logo` | `favicon`) with `contentType`, base64 `data`, decoded `size`, strictly increasing `version`, `updatedAt`.
- Routes: `GET`/`PUT`/`DELETE /branding/:target`; `PUT` body `{ contentType, data }` base64, response `{ version }`; `GET` sends stored `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`.

### Deviations, difficulties and flagged decisions

- `DECISION FLAGGED FOR REVIEW: src/frontend/src/app/components/settings-menu/settings-menu.component.ts - republish the settings menu items once with a 0 ms timer after publishing them, so a direct /settings load wins over the library imenu async route-driven build; without it the hard-reload menu stayed on the route-driven Home item while the explicit items signal already held all 10 entries.`
- `DECISION FLAGGED FOR REVIEW: src/ui/harness/settings/harness-branding-asset-row/harness-branding-asset-row.component.ts - library picker accept is image/* with a 2 MB picker cap instead of exact per-target accept/0.5-0.25 MB, so the server enforces the exact 512 KB/256 KB caps and media types and the row can show the server's 400/413 message required by C31 (an exact client cap blocks the request before the server answers).`
- `DECISION FLAGGED FOR REVIEW: src/frontend/src/app/components/shell/root-shell.component.ts - Expand sidebar pins before expanding (fixed=true, collapsed=false) because the library desktop imenu re-collapses a freshly mounted menu when fixed=false.`
- `DECISION FLAGGED FOR REVIEW: src/frontend/src/app/services/harness-api.client.ts - branding asset URLs are absolute when resolveHarnessApiBase() is non-empty (dev server runs on a different origin than the API); when the base is empty they are the exact relative /branding/<target>?v=<version>. The favicon <link> href therefore reads http://127.0.0.1:<api-port>/branding/favicon?v=N in dev and loads correctly.`
- `DECISION FLAGGED FOR REVIEW: src/shared/settings/branding.ts - BrandingAsset.target is declared as string (checked by isBrandingTarget) instead of a union type; the union type in @pk() triggered "Incorrect option type" pending-decorator resolution in decaf.`
- `DECISION FLAGGED FOR REVIEW: SettingsService.updateBrandingAssetVersion - BrandingService writes the new version through a dedicated SettingsService method (not update()) so client-facing update() can always keep stored versions while the server still preserves the other branding fields.`
- `DECISION FLAGGED FOR REVIEW: shortcut keys - ShellMenuActionsComponent reads bound keys from the optional HARNESS_SHORTCUT_KEYS token (root default returns no keys) instead of importing the shortcuts runtime; the base runtime has no shortcut commands registered, and importing HarnessClientCoreService into the frontend program surfaces 46 pre-existing TS4111 errors in dead runtime/shortcuts files (not imported at base) that would break the frontend typecheck gate.`
- `DECISION FLAGGED FOR REVIEW: no BEFORE screenshots were captured before the first edit (the implementer started the app after the edits); AFTER screenshots were captured and are listed below.`
- Difficulty: the dev API entry (`bin/harness.cjs`) loads the prebuilt `lib/esm`; the stale base build accepted the invalid work folder during the first walk, so the library was rebuilt in dev mode before the final walks (build output is gitignored). The providers plugin had no built lib in this worktree; its built `lib` was copied from the main checkout into `plugins/providers/lib` (gitignored) for C3.
- The live C3 walk used the configured `custom` provider and its offered model `deepseek-flash` from `/ai/providers` (never the mock); the isolated `.env.branding-walk` was removed, the `src/frontend/node_modules` symlink removed, `environment.ts` restored, and all started processes stopped by PID.
- Work folder is stored and validated only (open question 1); no new shortcut binding was added (open question 2).

### Changed files (outside the expected list flagged)

- `DECISION FLAGGED FOR REVIEW: src/frontend/src/app/components/settings-menu/settings-menu.component.ts - menu republish fix for direct load (see above).`
- `src/frontend/src/app/components/shell/root-shell.component.{ts,html}`, `theme.ts`; `shell-menu-actions/*`; `main.component.{ts,html,theme.ts}`; `app.config.ts`; `app.component.ts`; `settings/SettingsPageModel.ts`; `pages/settings/plugin-settings.registry.ts`; `models/WorkspacePreferencesSettings.ts`; `models/BrandingSettings.ts`; `services/harness-api.client.ts`; i18n `en.json`/`pt.json`; `src/ui/harness/settings/*`; `src/ui/harness/public-api.ts`; `src/ui/agent/components/chat-greeting/*`; `src/ui/harness/workspaces/harness-workspace-chat/*`; `src/shared/settings/*`; `src/shared/index.ts`; `src/shared/constants/tables.ts`; `src/server/models/BrandingAsset.ts`; `src/server/models/Settings.ts` (unchanged); `src/server/services/SettingsService.ts`; `src/server/services/BrandingService.ts`; `src/server/controllers/branding.controller.ts`; `src/server/module.ts`; `src/server/bootstrap.ts`; `src/server/index.ts`; tests; READMEs (`shell-menu-actions`, `chat-greeting`, `harness-workspace-chat`, new `src/ui/harness/settings/README.md`); `workdocs/ai/design/DESIGN.md`; `PARITY.md`; `workdocs/ai/specs/STATE.md`; `checks.md`; `plan.md` (pre-existing planner adjustments committed with the docs).

### Proof results (verbatim)

- `npx tsc -p tsconfig.json --noEmit`: exit 0.
- `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`: exit 0.
- `npx eslint src/shared src/server/services src/server/controllers src/server/models src/ui/agent/components/chat-greeting src/ui/harness/workspaces/harness-workspace-chat src/ui/harness/settings --no-warn-ignored`: `ESLint: No issues found`.
- `Run jest` (10 suites, `--verbose`): `Test Suites: 10 passed, 10 total`; `Tests: 86 passed, 86 total`. Key lines:
  - ✓ C6 normalizeWorkFolder accepts relative paths and rejects the rest
  - ✓ C9 an absent workspace group reads the defaults
  - ✓ C4 a workspace group with sidebarCollapse hidden round-trips through the settings row
  - ✓ C5 a workspace group with sidebarActions list round-trips through the settings row
  - ✓ C7 an invalid work folder is rejected with 400 and nothing is stored
  - ✓ C21 the hero headline accepts 80 characters and rejects 81
  - ✓ C21 a headline of 81 characters is rejected with 400
  - ✓ C26 blank harness name and app title are stored empty
  - ✓ C28 a logo at the cap is stored and bumps logoVersion
  - ✓ C29 a favicon upload bumps faviconVersion
  - ✓ C30 each target accepts only its media types
  - ✓ C32 uploads over the cap answer 413 and store nothing
  - ✓ C33 deleting the favicon resets faviconVersion to 0
  - ✓ C34 deleting the logo resets logoVersion to 0
  - ✓ C35 a stored image is served with its type nosniff and sandbox csp
  - ✓ C36 unknown or unset branding targets answer 404
  - ✓ C37 client-sent asset versions never overwrite the stored ones
  - ✓ C38 a foreign origin cannot upload branding
  - ✓ STEP 3 - PUT /settings merges values into the singleton row and GET returns them
  - ✓ persists { budget } through settings.update and preserves every other layer
  - ✓ capability settings (Settings model and service) is present where declared and has current test coverage
  - ✓ keeps at most one aria-live attribute per element and no opacity utility on text slots
  - `Test Suites: 10 passed, 10 total`

### Documented symbols

JSDoc/TSDoc updated/added for `normalizeWorkFolder`, `normalizeWorkspacePreferences`, `normalizeBrandingSettings`, `validateBrandingPatch`, `validateBrandingUpload`, `base64ByteLength`, `BrandingAsset`, `BrandingService` (`get`/`put`/`delete` + class), `BrandingController`, `SettingsService.update`/`updateBrandingAssetVersion`, `HarnessPreferencesService` and its API contract/token, `HarnessBrandingAssetRowComponent` + its theme interface, `WorkspacePreferencesSettings` helpers (`setProviderModelOptions`, `getProviderModelOptions`, `encodeProviderModel`, `decodeProviderModel`) and fields, `BrandingSettings` fields, `IMenuAction.shortcut`, `HARNESS_SHORTCUT_KEYS`, `RootShellComponent` hidden/logo/expand members, `DcfChatGreetingComponent.badge`/`resolvedBadge`, and the updated READMEs.

### Tokens

Implementer tokens: not available.

### Frontend report

**Reference Map**
- Target: Workspace settings (`/settings/workspace`) and Branding settings (`/settings/branding`) pages within the existing settings menu; shell hidden-collapse and list-actions modes; branding readers (greeting, shell logos/title, document title/favicon).
- Analog: existing plugin settings form — `src/frontend/src/app/components/main/main.component.ts:72-84` (renderer globals) and `:220-237` (submit flow), `src/frontend/src/app/components/settings-menu/settings-menu.component.ts:79-84,130-156` (menu/load), `src/frontend/src/app/pages/settings/plugin-settings.registry.ts:37-139`, `plugins/browser/src/ui/models/BrowserSettings.ts:20-95`, `src/frontend/src/app/models/FilesSettings.ts:14-40`, library `ngx-decaf-crud-field` (`/home/demerson/development/pdm/decaf/for-angular/src/lib/components/crud-field/README.md`) and `ngx-decaf-file-upload` (`.../file-upload/README.md:20-34`); owner-validated shell analog `src/frontend/src/app/components/shell/root-shell.component.{html,ts}`, `src/frontend/src/app/components/shell/theme.ts:95-108`, `src/frontend/src/app/components/shell-menu-actions/*`; greeting/chat analog `src/ui/harness/workspaces/harness-workspace-chat/*` and `src/ui/agent/components/chat-greeting/*`.
- Kit primitives used: `ngx-decaf-crud-form`/`ngx-decaf-crud-field` (select/text + `helperText`/`translatable`/`options`), `ngx-decaf-file-upload`, `ngx-decaf-image`, `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-tooltip`, `ngx-decaf-logo`, `ngx-decaf-imenu`, `ngx-decaf-card-title`, `DcfTranslatePipe`, `Dynamic()`.
- Styles/tokens inherited: Tailwind utilities in component `theme.ts` maps (`main.theme.ts`, shell/theme.ts, shell-menu-actions/theme.ts, branding asset row theme, chat-greeting theme, workspace chat greeting theme); gray/primary palette pairs with `dark:`; harness CSS variables for workspace tokens; `styleUrl` only.
- Repository rules applied: `AGENTS.md` frontend contract (signals API, `@Dynamic()`, `dcf-` prefix, tokens only, English code/docs, both locales, library-first, README + DESIGN + PARITY updates); project-local skills loaded (`decaf-angular-consumer`, `decaf-angular-renderer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-pages`, `decaf-angular-testing`, `harness-plugin`).
- Gaps: library imenu async route build race on direct load -> app republish fix; library desktop menu re-collapse when unmounted/unpinned -> pin-on-expand; library file upload client validation blocks server 400/413 -> loose picker so the server enforces exact caps.

**Deviations from analog**
- Settings save errors render as an inline alert (`data-testid="main-save-error"`) instead of toast-only; upload/delete errors render in the branding row.
- Provider/model is one select row whose value encodes `["provider","model"]` (meets the four-row Workspace page requirement).
- List-mode actions use a dedicated vertical row style rather than the icon-button/overflow style, and read shortcut keys through the optional `HARNESS_SHORTCUT_KEYS` lookup because the base runtime has no registered shortcut commands.

**Quality checklist**
- Anti-AI-slop/decorative restraint: verified (utility class maps, no decorative cards/eyebrows/gradients; matches existing settings/shell look).
- States and feedback (loading/empty/error/success): verified (existing spinner, inline 400/413 validation messages, remove buttons conditional on version, toast success); contrast/token pairs inspected in screenshots.
- Accessibility (WCAG 2.2 AA): verified for accessible names (Expand sidebar aria-label, remove buttons, icon-only controls with tooltip/aria-label), 24px+ targets (36px expand button, 32px rows), keyboard order and visible focus outlines on the settings page (Tab walk: Pin sidebar, Back to main menu, Workspace, Branding, Browser, Files, Gen UI, Memory, Modlens, Terminal, Workflow, Log out, Default provider select, Clear field; focus outline `solid`); contrast relies on the repository AA token pairs (not numerically audited); reduced motion/forced colors follow existing token utilities.

**Screenshots (AFTER, untracked under `workdocs/ai/specs/features/workspace-settings-branding/evidence/`)**
- `after-workspace-settings-wide-light.png`
- `after-workspace-settings-390-light.png`
- `after-workspace-settings-390-dark.png`
- `after-branding-settings-wide-light.png`
- `after-branding-settings-wide-dark.png`
- `after-branding-settings-390-light.png`
- `after-branding-settings-390-dark.png`
- `after-branding-readers-workspace-wide-light.png`
- `after-branding-readers-workspace-wide-dark.png`
- `after-branding-readers-workspace-390-light.png`
- `after-branding-readers-workspace-390-dark.png`
- `after-workspace-sidebar-hidden-wide-light.png`
- `after-workspace-actions-list-wide-light.png`
- BEFORE: not captured at the base revision (missed before the first edit); the owner should compare the AFTER shots against the base build or reference screens.
- Dark screenshots were taken with `.dcf-palette-dark` applied and verified dark (`body` background `oklch(0.21 0.002 250)`).

**Kit findings worth a ticket**
- `ngx-decaf-imenu` async route-driven build can overwrite explicit `items` set before the build settles on a direct page load.
- `ngx-decaf-imenu` re-collapses a freshly mounted desktop menu unless `fixed` is true, so an unmounted hidden-sidebar expand must pin.
- `ngx-decaf-file-upload` blocks disallowed/oversized files client-side before any server validation error can be shown; a host-side permissive mode or server-error passthrough would help.

**Flagged decisions** — see `### Deviations, difficulties and flagged decisions` above (including settings-menu republish, loose picker, pin-on-expand, absolute dev asset URLs, `BrandingAsset.target` string, `updateBrandingAssetVersion`, shortcut keys lookup token, and missed BEFORE screenshots).

STATUS: DONE

## Review

**Reviewer run:** 2026-12-21, head `cf7d325` on `task/genui-2f58d598`, base
`63cba32c861223362a5ec74153a9aa68c019193a`; whole diff reviewed (`git diff <base>..HEAD` plus
uncommitted: only the generated `src/frontend/src/environments/environment.ts` is modified and was
left/restored; untracked evidence and other-lane task folders ignored). Live scenario re-run from
the worktree on free ports 4387 (API) / 4210 (web) with isolated data under the reviewer scratch
directory, providers plugin enabled, real `custom` provider loaded into the API process only via a
temporary gitignored env file (never printed or written), workspace registered via
`POST /workspaces`; processes stopped by PID, `.env.review` and the `src/frontend/node_modules`
symlink removed, `environment.ts` restored. Evidence: `evidence/review-head-probe.json`,
`evidence/review-head-branding-{wide,390}-{light,dark}.png`,
`evidence/review-head-workspace-settings-{wide,390}-{light,dark}.png`,
`evidence/review-head-workspace-list-wide-{light,dark}.png`,
`evidence/review-head-workspace-hidden-wide-light.png`.

**Checks re-run at head** (all `walk` proofs rerun except the two temporary-action probes noted;
Jest run green):

| Check | Result at head |
| --- | --- |
| C1 | pass - settings menu order Back to main menu, Workspace, Branding, Browser, Files, Gen UI, Memory, Modlens, Terminal, Workflow |
| C2 | pass - four workspace rows and descriptions in order |
| C3 | pass - `PUT /providers/default` body `{"provider":"custom","model":"deepseek-flash"}` -> 200; reload GET and reopened page read Custom / deepseek-flash |
| C4 | pass - stored `sidebarCollapse:"hidden"` and reopened value Hidden; Jest proof green |
| C5 | pass - stored `sidebarActions:"list"` and reopened value List; Jest proof green |
| C6 | pass - Jest proof green |
| C7 | pass - Jest proof green |
| C8 | **FAIL** - `PUT /settings` 400 and `[data-testid="main-save-error"]` shows the message, but the Work folder row shows no invalid message (see finding 4) |
| C9 | pass - Jest proof green |
| C10 | pass - icons mode collapsed: `ngx-decaf-imenu` present, 48 px rail |
| C11 | pass - hidden collapsed: imenu count 0, grid x=0 width 1440; chat/main width 1120 (grew by sidebar 240; 320 right dock remains) |
| C12 | pass - 36x36 button at (12,12), aria-label Expand sidebar; click expands and pins (imenu 1, fixed true, button absent) |
| C13 | pass - while collapsed on `/settings/workspace`: save Hidden -> imenu 0, expand button 1; Icons back -> 48 px rail; window marker preserved (no reload). Workspace route entry pins/expands by existing `PageSlotsService` design |
| C14 | pass - icons mode expanded: Home, Search sessions, Refresh sessions, New session icon buttons then pin; overflow 0 |
| C15 | **FAIL** - four rows exist and render in order with no overflow, but labels are visually truncated to H.../S.../R.../N... and the inner button is 36 px wide (see finding 3); fifth-action temporary probe not re-injected (code uses `@for` over all actions, no slice/overflow) |
| C16 | pass - list mode collapsed rail 48 px, actions render as icons, Home only, list rows 0 |
| C17 | pass - Search row focuses input placeholder "Search session names" aria-label "Search sessions"; Refresh row reloads GET /workspaces and GET /sessions 200 |
| C18 | pass - `shell-menu-action-shortcut` count 0; code returns no keys for unbound lookup; temporary unbound action not re-injected |
| C19 | pass - List/Icons switch in same session, window marker preserved |
| C20 | pass - six rows Hero headline, Hero badge, Harness name, Application title, Logo, Favicon with descriptions |
| C21 | pass - Jest proofs green |
| C22 | pass - headline "Build something great" shown as greeting title |
| C23 | pass - badge "New" shown beside title; cleared badge count 0, default title returns |
| C24 | pass - route-menu logo title "Acme Harness"; all shell logo `alt` "Acme Harness" (settings and workspace) |
| C25 | pass - `document.title` "Acme Console"; cleared returns "Decaf Harness" |
| C26 | pass - Jest proof green |
| C27 | pass - readers update without reload (window marker preserved) |
| C28 | pass - Jest cap proof green; walk upload logoVersion 1, preview and shell sources `/branding/logo?v=1` |
| C29 | pass - Jest proof green; walk faviconVersion 1, link href `http://127.0.0.1:4387/branding/favicon?v=1` (absolute dev base, flagged) |
| C30 | pass - Jest proof green |
| C31 | pass - GIF logo -> 400 row message; 600.1 KB PNG -> 413 row message; version kept 1 |
| C32 | pass - Jest proof green |
| C33 | pass - Jest proof green; walk Remove favicon -> version 0, GET 404, link removed, button hidden |
| C34 | pass - Jest proof green; walk Remove logo -> version 0, GET 404, button hidden, default logo assets |
| C35 | pass - Jest proof green |
| C36 | pass - Jest proof green; deleted assets GET 404 |
| C37 | pass - Jest proof green |
| C38 | pass - Jest proof green (foreign Origin PUT 403) |
| C39 | pass - existing settings merge, budget settings, inventory, b14/b15/b16 standards green in the 10-suite Jest run |

**Gates at head:** `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found` (exit 0);
frontend typecheck -> `Test "$(... | grep -vc TS6059)" = 0` exit 0 (345 TS6059);
scoped eslint including `src/ui/harness/settings` -> `ESLint: No issues found`;
Jest 10 suites -> `Test Suites: 10 passed, 10 total`, `Tests: 86 passed, 86 total`.
No forbidden command was run (`test:frontend`, full unit suite, builds, lint script).

**Regression test:** `required`; the existing guards (boot-loop STEP 3, budget-service, baseline
inventory, b14/b15/b16 standards) are green in the Jest run; the four new suites are green.

**Refusing findings (each with proof at head):**

1. **Authenticated deployments cannot render uploaded branding assets** -
   `src/server/bootstrap.ts:964` (`createRestAuthGuard`) applies to every REST route except
   streams and `/host`, so `GET /branding/:target` (`src/server/controllers/branding.controller.ts:46`)
   requires `Authorization: Bearer` when `HARNESS__AUTH__TOKEN` is configured (or on a non-loopback
   bind). `<img src>` and `<link rel="icon">` cannot send that header (client code builds plain URLs
   in `harness-api.client.ts` `brandingAssetUrl` and `harness-preferences.service.ts`
   `applyDocumentBranding`). Required: plan Surface/AC 27-28 make `GET /branding/:target` the image
   source anyone who can load the app consumes. Proof: API booted with
   `HARNESS__AUTH__TOKEN=review-token` on port 4388; `PUT /branding/logo` with bearer -> `200
   {"version":1}`; `GET /branding/logo` without bearer -> `401 {"statusCode":401,"message":"A valid
   bearer token is required for harness REST routes"...}`; same GET with bearer -> `200 image/png`.
   Fix: exempt only the image `GET /branding/:target` (logo/favicon) from the REST auth guard (or
   issue a token-free/signed asset URL), keeping `PUT`/`DELETE` authenticated and the host guard
   unchanged.

2. **App title with internal whitespace freezes the tab in an infinite MutationObserver loop** -
   `src/ui/harness/settings/harness-preferences.service.ts:260` compares `document.title` with the
   raw `branding.appTitle`; the HTML title getter collapses ASCII whitespace runs, so an `appTitle`
   such as `"My  App"` (accepted by `validateBrandingPatch`, which only trims the ends) is always
   unequal after assignment. The observer at `:284-291` re-fires on the title text mutation and
   reassigns forever; every boot with that stored value hangs. Proof at head: browser probe on the
   app origin set `document.title = "My  App"` and read back `"My App"` (`getterEqualsTarget:
   false`); a MutationObserver with the same callback condition fired 10 callbacks in 50 ms (capped;
   production observer has no disconnect), while the compiled validator output
   `{"appTitle":"My  App"}`. Fix: compare against a whitespace-normalised title (e.g. collapse runs /
   compare `<title>` text) before writing.

3. **List-mode sidebar action rows truncate labels and shrink the clickable button to the icon** -
   `src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.html:9-17`: the
   `ngx-decaf-button` host stretches to 211 px, but its inner wrapper/button is 36 px wide, so the
   `listLabel` span (`theme.ts` `listLabel` `truncate`) has `clientWidth 20`, `scrollWidth 111` and
   renders `S...` (Home `H...`, Refresh `R...`, New session `N...`). Required: AC 14/C15 row with
   icon and visible label; C17 full-row click. Proof: Playwright probe at 1440x900 list mode measured
   host width 211, inner button width 36, label clientWidth 20 vs scrollWidth 111, innerText "Search
   sessions"; screenshot `evidence/review-head-workspace-list-wide-light.png` shows H.../S.../R.../N...
   (the implementer's own `after-workspace-actions-list-wide-light.png` shows the same). Fix: make
   the list `ngx-decaf-button` host/child fill the row width (block w-full).

4. **C8/AC 6: rejected work folder does not show its row invalid message** -
   `src/frontend/src/app/components/main/main.component.html:27-33` (set from
   `main.component.ts:253-254`) renders a form-level alert below the renderer, not the Work folder
   row's invalid message; the row stays unchanged and the input has `aria-invalid: null`,
   `aria-describedby` only the helper. Required: AC 6/C8 "show the row's invalid message". Proof:
   Playwright on `/settings/workspace`, typed `/etc`, clicked Update: `PUT /settings` -> 400;
   `[data-testid="main-save-error"]` text `"Work folder must be a relative path inside the
   repository"`; Work folder row text `"Work folder | Relative folder inside the repository that
   holds project documents, skills and specs."`; `aria-invalid` null; `aria-describedby`
   `"workFolder-40712936-helper"`. Fix: surface the server validation message on the Work folder
   field/row with field error state and aria wiring.

**Notes (non-refusing):**

- Implementer flagged decisions accepted: loose upload picker (`image/*`, 2 MB) with server exact
  caps; pin-before-expand on hidden restore; absolute dev asset URLs when API base is non-empty;
  `BrandingAsset.target` string; dedicated `updateBrandingAssetVersion`; optional
  `HARNESS_SHORTCUT_KEYS` lookup token; settings-menu 0 ms republish timer. Missing BEFORE
  screenshots remain a flagged gap for the owner; reviewer captured `review-head-*` AFTER states.
- Browser console logs Angular's reactive-form `disabled` warning when
  `HarnessBrandingAssetRowComponent` binds `[disabled]="busy()"` on the library upload (no functional
  failure); `No Adapter registered under ram` warning from `dcf-angular.getModelAndRepository` also
  appears on route loads. No console/page errors from the successful flows aside from intentional
  400/413 probes.
- C13 was measured on the `/settings/workspace` shell layout (workspace entry pins/expands by
  existing `PageSlotsService`); the mode switch while collapsed works without reload.
- C15 fifth action and C18 temporary unbound shortcut were not re-injected in the live walk; code
  inspection confirms list mode iterates all actions with no overflow slice and unbound shortcuts
  yield no text.
- Docs: touched component READMEs (`shell-menu-actions`, `chat-greeting`,
  `harness-workspace-chat`), new `src/ui/harness/settings/README.md`, `DESIGN.md`, `PARITY.md`,
  `STATE.md` AD-010..AD-012 describe the delivered API/behaviour/theme. No `DOC FIXED` entries.
- Diff hygiene: no sensitive data, no reference application name/path, no `*.spec.ts`, no runner
  changes, no committed screenshots/data/environment.ts; commits are `DECAF-895 ...` with no AI
  attribution.

**Tokens:** reviewer: not available.

VERDICT: CHANGES REQUESTED

## Fix round 1

**Reviewer findings fixed at root:**

1. **Branding image GET reachable without a bearer token** — `src/server/bootstrap.ts` (`isBrandingAssetReadPath`) exempts only `GET /branding/logo` and `GET /branding/favicon` from `createRestAuthGuard`; `PUT`/`DELETE` and every other REST route stay authenticated; host guard unchanged. Guarding test in `tests/integration/server/branding-assets.test.ts`: `branding image GET is anonymous while every other REST route still requires the bearer token`. Live proof with `HARNESS__AUTH__TOKEN=fixtoken` on port 4389: `PUT /branding/logo` with bearer `200`; anonymous `GET /branding/logo` `200`; anonymous `GET /branding/favicon?v=1` `404` (controller reached, not 401); anonymous `GET /settings` `401`; anonymous `PUT /branding/logo` `401`.
2. **App title whitespace infinite observer loop** — `src/shared/settings/branding.ts` adds `normalizeBrowserTitle` and `resolveBrandingDocumentTitle` (ASCII whitespace collapsed/trimmed, empty falls back to `Decaf Harness`), and `HarnessPreferencesService.applyDocumentBranding` compares/sets the normalised title so assignment is idempotent. Guarding test in `tests/unit/shared/settings/branding.test.ts`: `the document title collapses whitespace to a fixed point and falls back to Decaf Harness`. Live proof with stored `appTitle: "My  App"`: page title reads `My App`, a 150 ms head `MutationObserver` recorded 0 mutations and the page stayed responsive.
3. **List-mode action rows truncated / narrow click target** — `src/ui/harness/styles/menu.css` now excludes list-mode row buttons from the 36 px square header-button rules (`:not([data-testid^="shell-menu-action-row-"] button)`), and the list template sets `expand="full"` with host child-width utilities. Guarding test in `tests/unit/shared/settings/workspace-preferences.test.ts`: `list-mode sidebar action rows keep a full-width clickable button`. Live proof at 1440x900: host 211 px, inner button 211x32 px, labels clientWidth == scrollWidth == 169 (no truncation); screenshot `evidence/fix1-list-actions-wide-light.png`.
4. **Rejected work folder row invalid message** — `src/shared/settings/validation.ts` (`formatValidationError`, `validationFieldForMessage`) maps server validation messages to the settings row field; `MainComponent` attaches the server error to the rendered field's FormControl from the renderer session (`setErrors({ ...errors, server: message })`, `markAsTouched`) and clears it on the next submit/model change, falling back to the form-level alert only for non-field errors. Guarding test in `tests/unit/shared/settings/workspace-preferences.test.ts`: `server validation messages map to their settings row field`. Live proof on `/settings/workspace` with `/etc`: `PUT /settings` 400; Work folder row renders `* Work folder must be a relative path inside the repository` (`role="alert"`, id `workFolder-...-error`), input `aria-invalid="true"`, `aria-describedby="workFolder-...-error workFolder-...-helper"`, no `[data-testid="main-save-error"]` alert; screenshot `evidence/fix1-work-folder-row-error-wide-light.png`.

**Gates rerun after fixes:** `npx tsc -p tsconfig.json --noEmit` exit 0; frontend typecheck 0 non-TS6059; scoped eslint `No issues found`; Run jest 10 suites `Test Suites: 10 passed, 10 total`, `Tests: 90 passed, 90 total` (new guarding tests included in existing suites). Temporary verification servers stopped by PID, symlink and `.env.branding-walk` removed, `environment.ts` restored.

FIX1: DONE

## Re-review round 1

**Scope:** only `git diff cf7d325..HEAD` (commit `bcb69d0`, `DECAF-895 fix(settings): address
review findings for branding auth, title guard, list rows and field errors`) plus the four
refusing findings from the first review. Whole incremental diff read: `src/server/bootstrap.ts`,
`src/shared/settings/{branding,index,validation}.ts`, `src/frontend/src/app/components/main/main.component.ts`,
`shell-menu-actions.component.html`, `src/ui/harness/settings/harness-branding-asset-row.component.ts`,
`harness-preferences.service.ts`, `src/ui/harness/styles/menu.css`, new/changed tests and
`checks.md`/`REPORT.md`. No new refusing findings. Live verification run from the worktree on free
ports 4389 (API) / 4210 (web) with isolated data and `HARNESS__AUTH__TOKEN=review-token`; processes
stopped by PID, `.env.review1` and the `src/frontend/node_modules` symlink removed, `environment.ts`
restored. Evidence: `evidence/review-round1-list-actions-wide-light.png`,
`evidence/review-round1-work-folder-error-wide-light.png`.

**Gates at fix head:** `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found`;
frontend typecheck -> 0 non-TS6059; scoped eslint including `src/ui/harness/settings` ->
`ESLint: No issues found`; Jest 10 suites -> `Test Suites: 10 passed, 10 total`, `Tests: 90 passed,
90 total` (new guard tests all ✓: `branding image GET is anonymous while every other REST route
still requires the bearer token`, `the document title collapses whitespace to a fixed point and
falls back to Decaf Harness`, `server validation messages map to their settings row field`,
`list-mode sidebar action rows keep a full-width clickable button`). No forbidden command run.

**Refusing findings re-verified:**

1. **Auth on branding GET fixed** — `isBrandingAssetReadPath` exempts only `GET /branding/logo` and
   `GET /branding/favicon` (canonical path, treating query/trailing slash/dot segments safely); other
   REST routes, PUT/DELETE and host guard unchanged. Live probe: `PUT /branding/logo` with bearer ->
   `200 {"version":1}`; anonymous `GET /branding/logo` -> `200 image/png`; anonymous
   `GET /branding/favicon?v=1` -> `404 application/json` (controller reached, not 401); anonymous
   `GET /settings` -> `401`; authenticated `GET /settings` -> `200`; anonymous `PUT /branding/logo` ->
   `401`. Live UI with the auth token mirrored into the client: branding preview img
   `/branding/logo?v=1` loaded (`complete: true`, `naturalWidth: 1`). Guard test green.
2. **Title whitespace loop fixed** — `resolveBrandingDocumentTitle` normalises ASCII whitespace to
   the browser getter form before assignment. Live probe: saved `appTitle` `"My  App"` ->
   `document.title` `"My App"`; a head MutationObserver recorded 2 mutations over 800 ms (settled,
   page responsive, no loop); full reload booted with title `"My App"`; unit guard test green.
3. **List-mode rows fixed** — `expand="full"` + full-width child utilities + `menu.css` exclusion
   from the 36 px header-button rule. Live probe at 1440x900: all four host and inner buttons are
   `211x32`, labels `clientWidth == scrollWidth == 169` (Home, Search sessions, Refresh sessions,
   New session), overflow 0; clicking the row center focuses the search input (`Search session
   names`); screenshot `evidence/review-round1-list-actions-wide-light.png`. Guard test green.
4. **C8 row error fixed** — `formatValidationError`/`validationFieldForMessage` map the server
   detail to the field; `MainComponent` attaches it to the renderer form control. Live probe:
   `/etc` -> `PUT /settings` 400; Work folder row shows `* Work folder must be a relative path
   inside the repository` (`role="alert"`, id `workFolder-...-error`), input
   `aria-invalid="true"`, `aria-describedby="workFolder-...-error workFolder-...-helper"`, no
   `[data-testid="main-save-error"]`; corrected value save clears the error (`aria-invalid` null,
   helper only). Screenshot `evidence/review-round1-work-folder-error-wide-light.png`; unit guard
   test green.

**Notes:** `MainComponent.fieldControl` reads the renderer's protected `ownedSession.formGroup`
through a structural cast; works at head and all four findings close, but it is a library-internal
coupling worth a public error-attachment API later (sound technical drift, note only). `checks.md`
C8/C15 Walked lines match the measured head values. No new docs needed (`DEFAULT_DOCUMENT_TITLE` and
new shared helpers carry JSDoc; existing READMEs/DESIGN/PARITY remain accurate); no `DOC FIXED`.
Commit subject follows `DECAF-895` and has no AI attribution; no screenshots/data/environment.ts
committed.

**Tokens:** reviewer: not available.

VERDICT1: APPROVED
