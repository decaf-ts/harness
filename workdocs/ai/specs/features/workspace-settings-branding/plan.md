# Workspace settings and branding

**Approved**: 2026-12-21 - user: "reduz o tamanho da logo do workspace tmbm, vai em [the reference application] e pega as configs que temos pra trazer tmbm. ja pega tmbm a parte da marca. usa o o planner do time para criar duas spec leans, uma para os ajutes mais simples, outra para essa segunda parte de [the reference application]" and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's; the reference application's name is redacted from the quote by the repository rule)

## Problem

The harness settings screen (`/settings`, `SettingsMenuComponent` over `PLUGIN_SETTINGS` in
`src/frontend/src/app/pages/settings/plugin-settings.registry.ts`) lists only plugin pages
(browser, files, gen-ui, memory, modlens, terminal, workflow). There is no place to set how the
workspace screen behaves or how the product presents itself:

- the sidebar header actions (Home, Search, Refresh, New session after spec
  `workspace-sidebar-fixes`) exist only as icons; a user who does not know the icons has no labelled
  form of them (owner queue item 3, ai-memory `notes/harness-ui-pending-fixes-queue.md`);
- the collapsed sidebar always keeps its icon rail; a user who wants the full width cannot hide it;
- there is no work folder setting: the folder that holds a repository's documents, skills and specs
  is not configurable;
- the default provider and model exist (`GET`/`PUT /providers/default`, providers plugin) but are
  reachable only inside the providers page;
- the product name, browser tab title (fixed `Decaf Harness` in `src/frontend/src/index.html`),
  logo (fixed `assets/images/decaf-logo-icon.svg` in `ShellModel`), favicon (none) and the
  new-session greeting (fixed `harness.workspace.greeting.title`) cannot be changed without a build.

The reference application ships these as two settings groups, "Workspace preferences" and
"Branding" (owner screenshots 5 and 6, not stored in the repository). Who pays: every team that
deploys the harness under its own name, and every user who wants the sidebar to fit their way of
working.

When this ships, a user opens Settings, sets the workspace preferences (default provider and model,
collapsed sidebar mode, sidebar actions mode, work folder) and the branding (headline, badge, name,
title, logo, favicon), and the workspace screen, the browser tab and the shell reflect them without
a reload or a rebuild.

### Reference inventory (workspace and branding settings found there)

| Reference setting | Here | Why |
| --- | --- | --- |
| Default provider and model | in | reuses `/providers/default` (exists) |
| Collapsed sidebar: icons / hidden | in | owner screenshot 5 |
| Work folder (relative, default `workdocs/ai`) | in (stored and validated) | owner screenshot 5; its consumers are an open question |
| Hero headline (max 80 characters) | in | owner screenshot 6 |
| Hero badge | in | owner screenshot 6 |
| Harness name | in | owner screenshot 6 |
| Application title | in | owner screenshot 6 |
| Logo upload (PNG, SVG, WebP, max 512 KB) | in | owner screenshot 6 |
| Favicon upload and removal (PNG, SVG, WebP, ICO, max 256 KB) | in | owner screenshot 6 |
| Sidebar project documents visibility (Documents, Specs, Artifacts) | out | the harness sidebar lists no project documents |
| New-session hero chips (workspace, agent preset) | out | the harness greeting has no chips |
| Appearance studio, language, font size, transcript view, Enter behaviour, permission, index redirect, file mentions, model sync, marketplaces | out | not workspace or branding settings; separate requests |
| (new here) Sidebar actions display: icons / list | in | owner queue item 3; not in the reference |

## Shape

This reuses the singleton settings document (`Settings` row `global`, `SettingsService`, `GET`/`PUT
/settings`) for every text and choice value, the providers plugin default (`/providers/default`)
for the default model, the settings screen registry and model renderer for the two pages, the
library `ngx-decaf-file-upload` for uploads, and the sidebar header actions registry and component
from spec `workspace-sidebar-fixes` for list mode. The rules that change an outcome - work folder
normalisation, headline length, blank names, allowed media types and size caps, server-owned asset
versions - live in pure functions under `src/shared/settings/` used by both the server and the
client, reached by Jest (`tests/unit`), and in `SettingsService` and `BrandingService`, reached by
Jest over the real RAM adapter (`tests/integration/server`).

1. a user edits the Workspace or Branding settings page -> `SettingsMenuComponent` (exists) renders
   the decorated model of the new `PLUGIN_SETTINGS` entry `workspace` or `branding` (registry
   exists, entries new) through `MainComponent` (exists)
2. save -> `HarnessPreferencesService` (new, `src/ui/harness/settings/`, root singleton) - sends
   `PUT /settings` with the whole `workspace` or `branding` group (door 1), and the default model
   through `PUT /providers/default` (exists)
3. `SettingsService.update` (exists, changes) - validates the `workspace` and `branding` groups
   with `src/shared/settings/*` (new), keeps the stored `logoVersion` and `faviconVersion` over any
   client value, persists the `Settings` row through `ModelService` (exists)
4. upload -> `PUT /branding/:target` (door 2) -> `BrandingService` (new) - checks media type and size,
   persists one `BrandingAsset` row per target through `ModelService` (door 3), then writes the new
   version into `values.branding` through `SettingsService.update`
5. out: `HarnessPreferencesService` signals `workspace` and `branding` drive the readers: the
   document title and favicon link (service effects), the shell logo source and title
   (`RootShellComponent`, exists), the sidebar collapse mode (`RootShellComponent`), the actions
   display mode (`ShellMenuActionsComponent`, exists), the greeting headline and badge
   (`HarnessWorkspaceChat` and `DcfChatGreeting`, exist); `GET /branding/:target` serves the image

```mermaid
sequenceDiagram
    participant UI as SettingsMenuComponent (exists)
    participant P as HarnessPreferencesService (new)
    participant S as SettingsService (exists)
    participant B as BrandingService (new)
    participant R as Readers (exist)
    UI->>P: 1. save workspace / branding group
    P->>S: 2. PUT /settings {workspace} or {branding}
    S-->>P: 3. validated document (versions kept)
    UI->>B: 4. PUT /branding/:target {contentType, data}
    B->>S: 4. values.branding.logoVersion = n
    B-->>UI: 4. {version: n}
    P->>R: 5. signals -> title, favicon, logo, collapse, actions mode, greeting
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `values` of the `global` settings row gains two groups, `workspace` and `branding`; today `values` holds `llm`, `guard`, `logging`, `persistence`, `profile` and nobody branches on unknown keys |
| stored data | nothing to migrate: absent groups read as the defaults (migrate on read) |
| readers | document title; favicon link; shell logo (route menu and workspace header); route menu logo title; collapsed sidebar rendering; sidebar actions rendering; workspace chat greeting title and badge. Each has a criterion below |

```mermaid
erDiagram
    Settings ||--o| WorkspacePreferences : "values.workspace"
    Settings ||--o| Branding : "values.branding"
    Branding ||--o{ BrandingAsset : "logoVersion / faviconVersion name the current row"
```

New: the `workspace` and `branding` groups inside `Settings.values`, and the `BrandingAsset` table
with at most two rows (`logo`, `favicon`). One-way constraints: `BrandingAsset.target` is the
primary key, one of `logo` | `favicon` (door 3).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /settings` (exists, validation added) | `{ workspace?: {...}, branding?: {...}, ... }` | the settings document | `200`, `400` `ValidationError` on an invalid group, `403` from the host guard for a foreign `Host`/`Origin` | same callers as today: the host guard (`createHostGuard`, `bootstrap.ts`) admits the configured or loopback host and an allowlisted origin |
| `GET /branding/:target` | `target` = `logo` or `favicon` | the image bytes, its `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` | `200`, `404` when unset or unknown target | anyone who can load the app (it is an `<img>` and `<link rel=icon>` source) |
| `PUT /branding/:target` | JSON `{ contentType, data }`, `data` base64 | `{ version }` | `200`, `400` disallowed type or bad base64, `404` unknown target, `413` over the cap, `403` from the host guard | same callers as `PUT /settings` |
| `DELETE /branding/:target` | - | - | `204`, `404` unknown target, `403` from the host guard | same callers as `PUT /settings` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. settings groups in `values` | `workspace: { sidebarCollapse: 'icons' \| 'hidden', sidebarActions: 'icons' \| 'list', workFolder: string }` and `branding: { heroHeadline: string, heroBadge: string, harnessName: string, appTitle: string, logoVersion: number, faviconVersion: number }`; defaults `'icons'`, `'icons'`, `'workdocs/ai'`, `''` x4, `0`, `0` | a new `WorkspacePreferences` table: a second persistence owner for a handful of scalars the singleton document already carries, and another migration path |
| 2. branding routes | `GET`/`PUT`/`DELETE /branding/:target`, `target` in `logo` \| `favicon`, upload as JSON `{ contentType, data }` base64 | raw-body `POST` with the image media type (the reference shape): the server guard rejects mutating requests that are not `application/json` (`bootstrap.ts:736`) |
| 3. `BrandingAsset` table | `@table("harness_branding_assets")` model: `@pk() target`, `contentType`, `data` (base64), `size`, `version`, `updatedAt` | files under the harness home directory: outside the `ModelService` stack the repo requires, and not switchable to CouchDB |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Workspace preferences page (P1)

A user sets the workspace preferences in Settings and they persist.

**Acceptance Criteria**

1. WHEN a user opens Settings THEN the system SHALL list a "Workspace" entry and a "Branding" entry in the settings menu, before the plugin entries
2. WHEN a user opens Settings > Workspace THEN the system SHALL show four rows: "Default provider and model", "Collapsed sidebar", "Sidebar actions", "Work folder", each with its description
3. WHEN a user picks a provider and model in "Default provider and model" and saves THEN the system SHALL store it through `PUT /providers/default` and show the same selection when the page is reopened
4. WHEN a user sets "Collapsed sidebar" to "Hidden" and saves THEN the system SHALL store `workspace.sidebarCollapse = "hidden"` and show "Hidden" when the page is reopened
5. WHEN a user sets "Sidebar actions" to "List" and saves THEN the system SHALL store `workspace.sidebarActions = "list"` and show "List" when the page is reopened
6. IF the work folder is not a relative path inside the repository THEN the system SHALL reject the save with `400` `ValidationError` and show the row's invalid message
   - `workdocs/ai` -> stored; `docs\ai` -> stored as `docs/ai`; `` (empty) -> stored as `workdocs/ai`; `/etc` -> 400; `C:/x` -> 400; `a/../b` -> 400; `a//b` -> 400; `./a` -> 400
7. WHILE no `workspace` group is stored the system SHALL read `sidebarCollapse` `icons`, `sidebarActions` `icons`, `workFolder` `workdocs/ai`

### S2: Collapsed sidebar mode (P1)

**Acceptance Criteria**

8. WHILE `sidebarCollapse` is `icons` and the sidebar is collapsed the system SHALL show the icon rail as today
9. WHILE `sidebarCollapse` is `hidden` and the sidebar is collapsed the system SHALL not render the sidebar and SHALL give its width to the content
10. WHILE `sidebarCollapse` is `hidden` and the sidebar is collapsed the system SHALL show an "Expand sidebar" icon button at the top-left of the content, with that `aria-label`
11. WHEN a user uses "Expand sidebar" THEN the system SHALL expand the sidebar
12. WHEN the setting changes from `icons` to `hidden` while the sidebar is collapsed THEN the system SHALL hide the rail without a reload

### S3: Sidebar actions display mode (P1)

**Acceptance Criteria**

13. WHILE `sidebarActions` is `icons` the system SHALL render the sidebar header actions as icon buttons on the logo line (spec `workspace-sidebar-fixes` AC 7)
14. WHILE `sidebarActions` is `list` and the sidebar is expanded or pinned the system SHALL render the same registered actions as a vertical list below the logo line, one row per action with icon, label and, when the action names a bound shortcut, the shortcut keys right-aligned, with no overflow button
15. WHILE `sidebarActions` is `list` and the sidebar is in its collapsed rail the system SHALL render the actions as icons (the rail has no room for labels)
16. WHEN a user uses a row in list mode THEN the system SHALL run the same route or handler as the icon button
17. IF an action names no shortcut or its shortcut has no binding THEN the system SHALL render its row without a shortcut column text
18. WHEN the setting changes THEN the system SHALL switch the mode without a reload

### S4: Branding text (P1)

**Acceptance Criteria**

19. WHEN a user opens Settings > Branding THEN the system SHALL show six rows: "Hero headline", "Hero badge", "Harness name", "Application title", "Logo", "Favicon", each with its description
20. IF the hero headline is longer than 80 characters THEN the system SHALL reject the save with `400` `ValidationError`
    - 80 characters -> stored; 81 -> 400; empty -> stored as empty
21. WHILE the hero headline is non-empty the workspace chat greeting SHALL show it in place of "What do you want to work on?"
22. WHILE the hero badge is non-empty the workspace chat greeting SHALL show it as a badge beside the title
23. WHILE the harness name is non-empty the expanded route menu logo SHALL show it as its title and every shell logo SHALL use it as `alt`
24. WHILE the application title is non-empty the browser tab title SHALL be that title; WHILE it is empty the title SHALL be `Decaf Harness`
25. IF the harness name or application title is only whitespace THEN the system SHALL store it as empty
26. WHEN a branding text is saved THEN its readers SHALL show the new value without a reload

### S5: Logo and favicon (P1)

**Acceptance Criteria**

27. WHEN a user chooses a PNG, SVG or WebP file of at most 512 KB in "Logo" THEN the system SHALL upload it, set `branding.logoVersion` to a new value greater than the previous one, and show the new logo in the row preview and in the shell without a reload
28. WHEN a user chooses a PNG, SVG, WebP or ICO file of at most 256 KB in "Favicon" THEN the system SHALL upload it, set `branding.faviconVersion`, and point the page's `<link rel="icon">` at `/branding/favicon?v=<version>`
29. IF an upload's media type is not allowed for its target THEN the system SHALL answer `400` and the row SHALL show the error message
    - logo `image/png` -> 200; logo `image/x-icon` -> 400; favicon `image/x-icon` -> 200; favicon `image/gif` -> 400; logo `text/html` -> 400
30. IF an upload is larger than its cap THEN the system SHALL answer `413` and store nothing
    - logo 524288 bytes -> 200; logo 524289 bytes -> 413; favicon 262144 bytes -> 200; favicon 262145 bytes -> 413
31. WHEN a user uses "Remove favicon" (shown only while a favicon is set) THEN the system SHALL delete the stored favicon, set `faviconVersion` to 0 and remove the custom `<link rel="icon">`
32. WHEN a user uses "Remove logo" (shown only while a logo is set) THEN the system SHALL delete the stored logo, set `logoVersion` to 0 and show the default logo
33. WHEN `GET /branding/:target` serves a stored image THEN the system SHALL send its stored `Content-Type`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`
34. IF `GET /branding/:target` finds no stored image or an unknown target THEN the system SHALL answer `404`
35. IF a `PUT /settings` body carries `branding.logoVersion` or `branding.faviconVersion` THEN the system SHALL keep the stored versions
    - stored logoVersion 5, body logoVersion 0 -> stays 5
36. WHILE `logoVersion` is 0 the shell SHALL show the default logo assets

## Skills

Implementer and reviewer load these before touching the area (project-local first):

- `decaf-angular-consumer` - the settings pages, the shell readers and the new service are consumer-side screens
- `decaf-angular-renderer` - the two settings pages are decorated models rendered by the model renderer
- `decaf-angular-component` - the changed `src/ui` components (`chat-greeting`, workspace chat) and the actions component keep the `theme.ts` class map
- `decaf-angular-styling` - list-mode rows, badge and the expand button use Tailwind tokens with `dark:` pairs
- `decaf-angular-pages` - the settings menu entries and their routes
- `decaf-angular-testing` - the frontend test rules; the frontend Vitest runner is red at base (`BUG-17-12-2026-05`, `TICKET-17-12-2026-11`, `TICKET-20-12-2026-04`), so no `*.spec.ts` is written and the unit tests are Jest under `tests/unit` (the browser walks are the UI proof)
- `harness-plugin` - the settings registry shares the plugin settings contract (`PLUGIN_SETTINGS`)
- `frontend-design` (global) - mandatory UI gate of the repo contract
- `angular` (global) - signals, effects, the root service
- `typescript` (global) - the shared validators and the decorated models
- `accessibility-audit` (global) - labels of the list rows, the expand button and the upload controls
- `security-check` (global) - uploaded SVG served from the app origin

Not selected: `decaf-angular-route-access` (no access rule changes).

## Out of scope

| Excluded | Why |
| --- | --- |
| using the work folder (system-prompt section telling the model where the work folder is, creating the folder) | the reference uses it in the system prompt and offers to create it; the owner asked for the settings - open question 1 |
| project documents visibility and hero chips rows | the harness has neither the sidebar documents list nor the hero chips |
| the other general, appearance, model sync and marketplace settings of the reference | not workspace or branding settings |
| new keyboard shortcuts for the sidebar actions | the shortcut column shows only bindings that already exist; Ctrl+K is the command palette today - open question 2 |
| per-workspace (instead of global) preferences | the reference stores them once per installation; so does this spec |
| the layout of the logo line, the selector row and the logo size | spec `workspace-sidebar-fixes` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| which actions list mode shows | the same registered sidebar header actions (Home, Search, Refresh, New session), not the reference's Automations, Artifacts or Usage | the owner asked whether list mode covers only these actions; the orchestrator said to treat it as the same actions of this sidebar | n |
| where list mode places the rows | a vertical list under the logo line, above the workspace selector | the logo line has no room for labels; the owner's screenshot 4 shows a vertical list | n |
| scope of the preferences | global, one set per installation, in the `global` settings row | matches the reference and the existing settings document | n |
| hidden-mode expand control | an icon button at the top-left of the content | the reference restores a hidden sidebar from the conversation header; the harness has no other visible control once the menu is gone | n |
| upload transport | JSON base64 | the server's mutating-request guard accepts only `application/json` | y |
| request body limit | the builder confirms that a 512 KB logo (about 700 KB of base64) passes the server's JSON parser and raises the limit for `/branding` if not | not verified at planning time | n |
| badge without a headline | the badge shows whenever it is non-empty | simplest rule; the reference shows it only with a custom headline | n |
| labels | English labels in `en.json` and the reference's Portuguese wording in `pt.json` | the owner's screenshots are in Portuguese | n |

**Open questions:**

1. `open` - Should the work folder also feed the system prompt and offer to create the folder, as the reference does? Default: stored and validated only; a ticket follows.
2. `open` - Should the Search action get a keyboard shortcut (the reference shows Ctrl+K, which the harness command palette already uses)? Default: no new shortcut.

## Differences from the source

None - the product matches the source

## Sources

- ai-memory `notes/harness-ui-pending-fixes-queue.md` (2026-12-21), item 3 - the actions display modes switched in workspace settings
- owner screenshots 4, 5 and 6 (list rows, workspace preferences, branding) - reference only, not stored in the repository (orchestrator instruction: never copy them into the repo)
- the reference application's settings code (read-only, surveyed 2026-12-21) - the inventory above, the caps 512 KB / 256 KB, the media types, the 80-character headline and the work folder rule
- spec `workspace-sidebar-fixes` (landed at `567d4ab`) - moved the actions to the logo line that list mode switches
