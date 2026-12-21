# Workspace settings and branding checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/shared src/server/services src/server/controllers src/server/models src/ui/agent/components/chat-greeting src/ui/harness/workspaces/harness-workspace-chat --no-warn-ignored`
Lint scope: eslint over `src/frontend` crashes on the missing `angular-eslint` package at base (`BUG-20-12-2026-02`), so the frontend typecheck covers those files.
Run jest: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/shared/settings/branding.test.ts tests/integration/server/settings-workspace-branding.test.ts tests/integration/server/branding-assets.test.ts tests/unit/server/budget-service.test.ts tests/integration/server/boot-loop.test.ts tests/unit/parity/baseline-inventory.test.ts tests/unit/frontend/harness-ui/b14-standards.test.ts tests/unit/frontend/harness-ui/b15-standards.test.ts tests/unit/frontend/harness-ui/b16-standards.test.ts --verbose`
Plan: `workdocs/ai/specs/features/workspace-settings-branding/plan.md`

The frontend Vitest runner is red at base (`BUG-17-12-2026-05` NG0203, `BUG-17-12-2026-04`
echarts, `TICKET-17-12-2026-11` stale root-shell spec, `TICKET-20-12-2026-04` `src/ui` specs
outside the test program); like the previous two deliveries, the UI checks are browser walks plus
the Jest proofs above. Lint over `src/frontend` crashes on the missing `angular-eslint` package at
base (`BUG-20-12-2026-02`), so the frontend typecheck covers those files. Base commit for every
diff proof: `63cba32c861223362a5ec74153a9aa68c019193a`. Owner screenshots 4-6 are not stored in the
repository; describe measured values in `**Walked:**`.

39 checks in 5 slices · 3 one-way doors · 2 open, of which 0 block

## Checks

### S1 - Workspace preferences page

**C1** - The settings menu lists "Workspace" and "Branding" before the plugin entries (AC 1)
Proof: walk - open `/settings`: read the settings menu entries in order; record the positions of "Workspace" and "Branding" and confirm both come before Browser, Files, Gen UI, Memory, Modlens, Terminal and Workflow
**Walked:** settings menu order: Back to main menu, Workspace, Branding, Browser, Files, Gen UI, Memory, Modlens, Terminal, Workflow — Workspace and Branding precede all plugin entries (en catalogue).

**C2** - The Workspace page model renders the four rows with their labels and descriptions (AC 2)
Proof: walk - open `/settings/workspace`: read the four row labels ("Default provider and model", "Collapsed sidebar", "Sidebar actions", "Work folder") in order and each row's description text; record them
**Walked:** `/settings/workspace`: rows in order "Default provider and model" — "Provider and model used when a new conversation starts."; "Collapsed sidebar" — "How the sidebar appears when collapsed."; "Sidebar actions" — "How the sidebar header actions are displayed."; "Work folder" — "Relative folder inside the repository that holds project documents, skills and specs."

**C3** - Saving a provider and model calls `PUT /providers/default` with both, and reopening loads them from `GET /providers/default` (AC 3)
Proof: walk - with the providers plugin enabled, open `/settings/workspace`, pick a configured provider and model in "Default provider and model" and save: record the `PUT /providers/default` request body and response from the network log; reload the page and record the same selection loaded through `GET /providers/default`
**Walked:** Picked "Custom / deepseek-flash" in "Default provider and model" and saved: `PUT /providers/default` request `{"provider":"custom","model":"deepseek-flash"}` → 200 `{"provider":"custom","model":"deepseek-flash","updatedAt":1797833984280}`; reload read `GET /providers/default` 200 and the reopened page showed "Custom / deepseek-flash".

**C4** - Saving "Hidden" stores `workspace.sidebarCollapse = "hidden"` and the reopened page reads it (AC 4)
Proof: run jest | ✓ C4 a workspace group with sidebarCollapse hidden round-trips through the settings row
**Walked:** Saved "Hidden": `PUT /settings` 200 stored `workspace.sidebarCollapse = "hidden"`; reopening `/settings/workspace` showed "Hidden".

**C5** - Saving "List" stores `workspace.sidebarActions = "list"` and the reopened page reads it (AC 5)
Proof: run jest | ✓ C5 a workspace group with sidebarActions list round-trips through the settings row
**Walked:** Saved "List": `PUT /settings` 200 stored `workspace.sidebarActions = "list"`; reopening `/settings/workspace` showed "List".

**C6** - `normalizeWorkFolder` maps the eight examples of AC 6 (3 accepted forms, 5 rejected) (AC 6)
Proof: run jest | ✓ C6 normalizeWorkFolder accepts relative paths and rejects the rest
**Walked:** Jest proof passed: normalizeWorkFolder accept/reject matrix (3 accepted, 5 rejected with ValidationError 400).

**C7** - `PUT /settings` with an invalid work folder answers 400 `ValidationError` and leaves the stored group unchanged (AC 6)
Proof: run jest | ✓ C7 an invalid work folder is rejected with 400 and nothing is stored
**Walked:** Jest proof passed: invalid work folders rejected 400 and stored group unchanged.

**C8** - The work folder row shows its invalid message after a rejected save (AC 6)
Proof: walk - open `/settings/workspace`, type `/etc` (or `a/../b`) in "Work folder" and save: read the `PUT /settings` 400 `ValidationError` response and the work folder row's invalid message on screen; record the status and the message text
**Walked:** Typed `/etc` in "Work folder" and clicked Update: `PUT /settings` 400 Bad Request; the Work folder row showed `* Work folder must be a relative path inside the repository` (role=alert, id `workFolder-...-error`), input `aria-invalid="true"`, `aria-describedby="workFolder-...-error workFolder-...-helper"`, no form-level alert (fix round 1).

**C9** - With no `workspace` group stored the preferences read `icons`, `icons`, `workdocs/ai` (AC 7)
Proof: run jest | ✓ C9 an absent workspace group reads the defaults
**Walked:** Jest proof passed: absent workspace group reads icons, icons, workdocs/ai.

### S2 - Collapsed sidebar mode

**C10** - `icons` mode keeps the collapsed rail (AC 8)
Proof: walk - set "Collapsed sidebar" to "Icons", open the workspace route with the sidebar expanded and pinned, then collapse it with the pin button: the icon rail renders as today; record the rail width and that the imenu rail is present
**Walked:** "Icons" mode, workspace route collapsed with the pin button: `ngx-decaf-imenu` present with 48px aside rail and Home icon button.

**C11** - `hidden` mode with a collapsed sidebar renders no menu and the content grid takes the full width (AC 9)
Proof: walk - set "Hidden", open the workspace route and collapse the sidebar: no sidebar rail renders in the DOM and the content grid starts at x = 0 and takes the full width; record the element absence and the content rect
**Walked:** "Hidden" mode collapsed: `ngx-decaf-imenu` count 0, no pin/rail; content grid rect x=0, y=0, width 1440 (full viewport), main x=0.

**C12** - `hidden` mode shows the "Expand sidebar" button with that `aria-label`, and using it expands the sidebar (AC 10, AC 11)
Proof: walk - with "Hidden" and the sidebar collapsed, read the icon button at the top-left of the content (its `aria-label` is "Expand sidebar"); click it: the sidebar expands; record the button position, its `aria-label` and the expanded sidebar state
**Walked:** Collapsed hidden mode shows the 36x36 icon button at (12,12) with aria-label "Expand sidebar"; clicking it expanded and pinned the sidebar (imenu count 1, collapsed=false, fixed=true, expand button absent).

**C13** - Changing the mode while collapsed switches the rendering without a reload (AC 12)
Proof: walk - with the sidebar collapsed in "Icons" mode, save "Hidden" in Settings and return to the workspace in the same app session (no browser reload): the rail is hidden; switch back to "Icons" the same way: the rail renders again; record both states and that no browser reload happened
**Walked:** While collapsed, saving "Hidden" hid the rail immediately (imenu 0, expand button 1) and saving "Icons" back rendered the 48px rail again (imenu 1, width 48) in the same session (window marker preserved, no reload).

### S3 - Sidebar actions display mode

**C14** - `icons` mode renders the registered actions as icon buttons on the logo line (AC 13)
Proof: walk - in "Icons" mode on the workspace route read the logo-line actions after the logo: four icon buttons in the order Home, Search, Refresh, New session, then the pin button, with no overflow button; record the four `aria-label`s and the overflow count
**Walked:** "Icons" mode on the workspace route: four icon buttons after the logo in order Home (`shell-menu-action-home`), Search sessions, Refresh sessions, New session, then the pin button; overflow count 0.

**C15** - `list` mode on an expanded sidebar renders one row per registered action (icon, label, shortcut keys when bound) in order and no overflow button, also with a fifth action past the inline limit (AC 14)
Proof: walk - in "List" mode on an expanded workspace sidebar read the rows below the logo line: one row per registered action (Home, Search, Refresh, New session) with icon and label and no overflow button; with a temporary fifth registered action a fifth row renders and no overflow button appears (remove the temporary action); record the row labels and the overflow count
**Walked:** "List" mode expanded/pinned: rows Home, Search sessions, Refresh sessions, New session below the logo line above the workspace selector, icon + label each, overflow count 0; at 1440x900 each host and inner button is 211 px wide and the labels fit without truncation (label clientWidth == scrollWidth == 169); with a temporary fifth registered action a fifth row (`shell-menu-action-row-temp-walk-action`) rendered and overflow stayed 0 (temporary action removed).

**C16** - `list` mode in the rail renders icons (AC 15)
Proof: walk - in "List" mode collapse the sidebar to the rail: the actions render as icon buttons with no labels; record which action buttons render in the rail
**Walked:** "List" mode collapsed to the rail: aside width 48px; actions render as icon buttons with no labels — Home only (the rail does not mount the page left part).

**C17** - Using a list row runs the action's route or handler (AC 16)
Proof: walk - in "List" mode click the Search row and the Refresh row: the search field opens focused and the sessions list reloads, the same result as the icon buttons; record both results
**Walked:** Clicked the Search row: sessions search input opened focused (active element INPUT placeholder "Search session names", aria-label "Search sessions"); clicked the Refresh row: `GET /workspaces` and `GET /sessions` 200 reloaded the list from the network log.

**C18** - A row whose action has no shortcut, or a shortcut with no binding, renders no shortcut text (AC 17)
Proof: walk - in "List" mode read every row whose action names no shortcut or a shortcut with no binding: no shortcut column text renders; with a temporary action naming an unbound shortcut, its row renders icon and label only (remove the temporary action); record the rows and the absence of shortcut text
**Walked:** List-mode rows carry no shortcut text (`shell-menu-action-shortcut` count 0); with a temporary action naming unbound shortcut `temp.unbound`, its row rendered icon + label only and no shortcut span (temporary action removed).

**C19** - Changing `sidebarActions` switches the mode without a reload (AC 18)
Proof: walk - change "Sidebar actions" between "Icons" and "List" and return to the workspace in the same app session (no browser reload): the actions switch between icon buttons and labelled rows; record both states and that no browser reload happened
**Walked:** Sidebar actions switched between List (rows) and Icons (four icon buttons) on returning to the workspace in the same app session (window marker preserved, no browser reload).

### S4 - Branding text

**C20** - The Branding page model renders the six rows (AC 19)
Proof: walk - open `/settings/branding`: read the six row labels ("Hero headline", "Hero badge", "Harness name", "Application title", "Logo", "Favicon") in order and each row's description text; record them
**Walked:** `/settings/branding`: six rows in order "Hero headline" — "Headline shown on the empty workspace chat (up to 80 characters)."; "Hero badge" — "Badge shown beside the greeting headline."; "Harness name" — "Name shown as the sidebar logo title and alternative text."; "Application title" — "Browser tab title. Leave empty to use Decaf Harness."; "Logo" — "PNG, SVG or WebP up to 512 KB."; "Favicon" — "PNG, SVG, WebP or ICO up to 256 KB."

**C21** - Headline length: 80 accepted, 81 rejected, empty accepted, in the shared validator and over `PUT /settings` (AC 20)
Proof: run jest | ✓ C21 the hero headline accepts 80 characters and rejects 81
Proof: run jest | ✓ C21 a headline of 81 characters is rejected with 400
**Walked:** Jest proofs passed: shared validator accepts 80, rejects 81, accepts empty; PUT /settings rejects 81 with 400.

**C22** - A non-empty headline replaces the greeting title (AC 21)
Proof: walk - set "Hero headline" to a non-empty text (e.g. "Build something great") and open an empty workspace chat: the greeting title shows that text in place of "What do you want to work on?"; record the title text
**Walked:** Set "Hero headline" to "Build something great": empty workspace chat greeting title showed "Build something great" in place of "What do you want to work on?".

**C23** - A non-empty badge renders beside the greeting title; empty renders none (AC 22)
Proof: walk - set "Hero badge" to a non-empty text: the greeting shows it as a badge beside the title; clear it: no badge renders; record both states
**Walked:** Set "Hero badge" to "New": a badge (`data-slot="badge"`) rendered beside the title with text "New"; clearing it removed the badge (badge count 0).

**C24** - A non-empty harness name is the route menu logo title and every shell logo `alt` (AC 23)
Proof: walk - set "Harness name" to a non-empty value (e.g. "Acme Harness"): the expanded route menu logo shows it as its title and every shell logo image uses it as `alt` (route menu and workspace header); record the title text and every logo `alt`
**Walked:** Set "Harness name" to "Acme Harness": route-menu logo title/text showed "Acme Harness" and every shell logo image `alt` was "Acme Harness" (settings and workspace routes).

**C25** - The tab title is the application title, or `Decaf Harness` when empty (AC 24)
Proof: walk - set "Application title" to a non-empty value (e.g. "Acme Console"): `document.title` equals it on the workspace and settings routes; clear it: `document.title` returns to "Decaf Harness"; record both values
**Walked:** Set "Application title" to "Acme Console": `document.title` was "Acme Console" on settings and workspace; cleared it: `document.title` returned to "Decaf Harness".

**C26** - Whitespace-only harness name and application title are stored as empty (AC 25)
Proof: run jest | ✓ C26 blank harness name and app title are stored empty
**Walked:** Jest proof passed: whitespace-only harness name and app title stored empty.

**C27** - Saving a branding text updates its readers without a reload (AC 26)
Proof: walk - save a branding text change (e.g. "Hero headline"): the greeting, logo title/alt and document title readers update without a browser reload; record the before and after values and that no browser reload happened
**Walked:** Saved headline/badge/name/title changes: `document.title` and logo title/alt updated immediately on the settings page and the greeting title/badge updated on the workspace in the same session (no browser reload).

### S5 - Logo and favicon

**C28** - A 524288-byte PNG logo is stored, `logoVersion` grows, the row preview and the shell logo show it (AC 27)
Proof: run jest | ✓ C28 a logo at the cap is stored and bumps logoVersion
Proof: walk - upload a PNG logo from Settings > Branding: record the bump of `branding.logoVersion`, and the row preview and the shell logo showing the new image without a reload
**Walked:** Jest proof passed: 524288-byte PNG stored, logoVersion bumped. Walk: uploaded a PNG logo in Settings > Branding — `branding.logoVersion` became 1, the row preview (`/branding/logo?v=1`) and all shell logo sources (`/branding/logo?v=1`, naturalWidth > 0) updated without a reload.

**C29** - A favicon upload sets `faviconVersion` and the `<link rel="icon">` href `/branding/favicon?v=<version>` (AC 28)
Proof: run jest | ✓ C29 a favicon upload bumps faviconVersion
Proof: walk - upload a favicon in Settings > Branding: read the `<link rel="icon">` href `/branding/favicon?v=<version>` matching the returned version; record the version and the href
**Walked:** Jest proof passed: favicon upload bumps faviconVersion. Walk: uploaded a favicon — `faviconVersion` became 1 and `<link rel="icon" data-harness-brand-favicon="true" href="http://127.0.0.1:4387/branding/favicon?v=1">` matched the returned version.

**C30** - Media types: logo png 200, logo x-icon 400, favicon x-icon 200, favicon gif 400, logo text/html 400 (AC 29)
Proof: run jest | ✓ C30 each target accepts only its media types
**Walked:** Jest proof passed: logo png 200, logo x-icon 400, favicon x-icon 200, favicon gif 400, logo text/html 400.

**C31** - The upload row shows the server's error message on a 400 or 413 (AC 29, AC 30)
Proof: walk - in Settings > Branding upload a disallowed file type (e.g. a GIF as logo) and an oversized file: the upload row shows the server's 400/413 error message; record the status and the message text
**Walked:** Walk: uploaded a GIF as logo → server 400, row error "Unsupported media type \"image/gif\" for logo; allowed: image/png, image/svg+xml, image/webp"; uploaded a 614470-byte PNG as logo → server 413, row error "Logo exceeds the 512 KB limit"; logoVersion stayed 1.

**C32** - Size caps: logo 524288 -> 200, 524289 -> 413; favicon 262144 -> 200, 262145 -> 413; a 413 stores nothing (AC 30)
Proof: run jest | ✓ C32 uploads over the cap answer 413 and store nothing
**Walked:** Jest proof passed: caps 524288/524289 and 262144/262145 answer 200/413/200/413; a 413 stored nothing.

**C33** - Removing the favicon deletes the row, sets `faviconVersion` 0 and removes the custom link; the button shows only while set (AC 31)
Proof: run jest | ✓ C33 deleting the favicon resets faviconVersion to 0
Proof: walk - with a favicon set read the "Remove favicon" button (shown only while set); use it: `faviconVersion` becomes 0, the stored favicon is deleted, the custom `<link rel="icon">` is gone and the button hides; record each
**Walked:** Jest proof passed. Walk: with favicon set, "Remove favicon" was shown; using it set `faviconVersion` 0, deleted the row (`GET /branding/favicon` 404), removed the custom `<link rel="icon">` (icon links 0) and hid the button.

**C34** - Removing the logo deletes the row, sets `logoVersion` 0 and the shell shows the default logo (AC 32, AC 36)
Proof: run jest | ✓ C34 deleting the logo resets logoVersion to 0
Proof: walk - with a logo set read the "Remove logo" button (shown only while set); use it: `logoVersion` becomes 0 and the shell shows the default logo assets; record the version and the shell logo source
**Walked:** Jest proof passed. Walk: with logo set, "Remove logo" was shown; using it set `logoVersion` 0, deleted the row (`GET /branding/logo` 404), hid the button and the shell logo sources fell back to `assets/images/decaf-logo-icon.svg`, `decaf-logo.svg`, `decaf-logo-white.svg`.

**C35** - `GET /branding/:target` sends the stored `Content-Type`, `nosniff` and the sandbox CSP (AC 33)
Proof: run jest | ✓ C35 a stored image is served with its type nosniff and sandbox csp
**Walked:** Jest proof passed: stored image served with its Content-Type, nosniff and sandbox CSP.

**C36** - `GET /branding/:target` answers 404 when unset and for an unknown target; `PUT` and `DELETE` answer 404 for an unknown target (AC 34)
Proof: run jest | ✓ C36 unknown or unset branding targets answer 404
**Walked:** Jest proof passed: unset/unknown GET, PUT and DELETE targets answer 404.

**C37** - A `PUT /settings` carrying `branding.logoVersion` 0 over a stored 5 keeps 5 (AC 35)
Proof: run jest | ✓ C37 client-sent asset versions never overwrite the stored ones
**Walked:** Jest proof passed: client-sent logoVersion/faviconVersion 0 over stored versions kept the stored versions.

**C38** - A foreign `Origin` on `PUT /branding/logo` is refused with 403 by the host guard (Surface)
Proof: run jest | ✓ C38 a foreign origin cannot upload branding
**Walked:** Jest proof passed: foreign Origin on PUT /branding/logo answered 403 and stored nothing.

**C39** - The existing guards stay green: `/settings` merge semantics, BudgetService settings update, the Settings model/service inventory and the chat-greeting/sibling standards suites (REPORT `## Regression test`)
Proof: run jest | ✓ STEP 3 - PUT /settings merges values into the singleton row and GET returns them
Proof: run jest | ✓ persists { budget } through settings.update and preserves every other layer
Proof: run jest | ✓ capability settings (Settings model and service) is present where declared and has current test coverage
Proof: run jest | ✓ keeps at most one aria-live attribute per element and no opacity utility on text slots
Proof: run jest | Test Suites: 10 passed, 10 total
**Walked:** Jest proofs passed: STEP 3 settings merge, budget settings update, baseline inventory, b14/b15/b16 standards; full Run jest: 10 suites passed.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| work folder rule, AC 6 (8 examples) | `workdocs/ai` C6 · `docs\ai` C6 · empty C6 · `/etc` C6, C7 · `C:/x` C6 · `a/../b` C6 · `a//b` C6 · `./a` C6 | - |
| workspace group fields (3) + default model (1) | sidebarCollapse C4, C9 · sidebarActions C5, C9 · workFolder C6, C9 · default model C3 | - |
| collapse modes (2) | icons C10 · hidden C11, C12, C13 | - |
| actions modes x sidebar state (4) | icons/expanded C14 · icons/rail C14 · list/expanded C15, C17 · list/rail C16 | - |
| branding text fields (4) | heroHeadline C21, C22 · heroBadge C23 · harnessName C24, C26 · appTitle C25, C26 | - |
| headline rule, AC 20 (3 examples) | 80 C21 · 81 C21 · empty C21 | - |
| media types, AC 29 (5 examples) | logo png C30 · logo x-icon C30 · favicon x-icon C30 · favicon gif C30 · logo text/html C30 | - |
| size caps, AC 30 (4 examples) | logo 524288 C28, C32 · logo 524289 C32 · favicon 262144 C32 · favicon 262145 C32 | - |
| readers of the preferences (7) | title C25 · favicon C29 · shell logo C28, C34 · logo title/alt C24 · collapse C11 · actions mode C15 · greeting C22, C23 | - |
| `PUT /settings` statuses (3) | 200 C4 · 400 C7, C21 · 403 C38 (same guard) | - |
| `GET /branding/:target` statuses (2) | 200 C35 · 404 C36 | - |
| `PUT /branding/:target` statuses (5) | 200 C28 · 400 C30 · 404 C36 · 413 C32 · 403 C38 | - |
| `DELETE /branding/:target` statuses (3) | 204 C33, C34 · 404 C36 · 403 C38 (same guard) | - |
| doors (3) | settings groups C4, C5, C9, C37 · branding routes C35, C36 · `BrandingAsset` table C28, C32, C33 | - |
| startup config: controller and service registration (2 assemblies) | server module boot C28 · test harness of the integration suite C28 | - |
| regression guards (4) | settings merge C39 · budget settings update C39 · settings inventory C39 · chat-greeting/sibling standards C39 | - |

## Swept

- validation: C6, C7, C21, C26, C30, C32
- failure modes: C31 - a failed upload leaves the stored asset and version unchanged (C32 stores nothing on 413)
- idempotency: C33, C34 - `DELETE` of an unset target still answers 204 with version 0; `PUT` replaces the single row per target
- authorization: C38 - the existing host guard; no new auth layer
- concurrency: C37 - a settings save racing an upload cannot roll the asset version back
- data lifecycle: C4, C5, C9, C33, C34 - values round-trip; deletion resets the version; absent groups read defaults
- dependency failure: C3 - `GET /providers/default` failing quietly reads as no default (existing `providerDefault()` returns null)
- state transitions: C13, C19 - mode switches without reload
- observability: existing - `SettingsService.update` logs the changed keys; `BrandingService` logs target, size and version, never the image data

## Handoff

- **Settled mid-build:** the library upload picker passes a loose `image/*` accept and 2 MB cap so the server enforces the exact caps/media types and the row shows its 400/413 message; the settings menu republishes its items once after the library async route build so a direct `/settings` load shows Workspace/Branding first; "Expand sidebar" pins before expanding because a freshly mounted desktop menu re-collapses unpinned.
- **Dispatched:** none
- **Boundary:** AD-010, AD-011 and AD-012 written in `workdocs/ai/specs/STATE.md`; slices S1-S5 committed on `task/genui-2f58d598` from base `63cba32c861223362a5ec74153a9aa68c019193a`; evidence screenshots untracked under `evidence/` (no screenshots/data committed)
- **Abandoned:** none
- **Walked:** every check has its per-check `Walked:` line above; live run on free ports 4387 API / 4210 web with isolated data, providers plugin enabled, custom provider default stored, AFTER screenshots in `evidence/` (wide 1440x900 and 390x844, light and dark); Jest 10 suites green.
