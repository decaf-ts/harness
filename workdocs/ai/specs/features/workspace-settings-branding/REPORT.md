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
