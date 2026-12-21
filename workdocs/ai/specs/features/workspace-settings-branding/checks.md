# Workspace settings and branding checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/shared src/server/services src/server/controllers src/server/models src/ui/agent/components/chat-greeting src/ui/harness/workspaces/harness-workspace-chat`
Lint scope: eslint over `src/frontend` crashes on the missing `angular-eslint` package at base (`BUG-20-12-2026-02`), so the frontend typecheck covers those files.
Run jest: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/shared/settings/branding.test.ts tests/integration/server/settings-workspace-branding.test.ts tests/integration/server/branding-assets.test.ts --verbose`
Run fe: `npm run test:frontend -- '../ui/harness/settings/**/*.regression.spec.ts' '../ui/agent/components/chat-greeting/*.regression.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.regression.spec.ts' 'src/app/components/**/*.regression.spec.ts' 'src/app/pages/settings/*.regression.spec.ts'`
Plan: `workdocs/ai/specs/features/workspace-settings-branding/plan.md`

38 checks in 5 slices · 3 one-way doors · 2 open, of which 0 block

## Checks

### S1 - Workspace preferences page

**C1** - The settings menu lists "Workspace" and "Branding" before the plugin entries (AC 1)
Proof: run fe | ✓ C1 the settings menu lists workspace and branding before the plugins

**C2** - The Workspace page model renders the four rows with their labels and descriptions (AC 2)
Proof: run fe | ✓ C2 the workspace settings page renders four rows

**C3** - Saving a provider and model calls `PUT /providers/default` with both, and reopening loads them from `GET /providers/default` (AC 3)
Proof: run fe | ✓ C3 the default model row saves and reloads through providers default
Proof: walk - Settings > Workspace, pick a configured provider and model, save, reload the page: the same selection shows

**C4** - Saving "Hidden" stores `workspace.sidebarCollapse = "hidden"` and the reopened page reads it (AC 4)
Proof: run jest | ✓ C4 a workspace group with sidebarCollapse hidden round-trips through the settings row

**C5** - Saving "List" stores `workspace.sidebarActions = "list"` and the reopened page reads it (AC 5)
Proof: run jest | ✓ C5 a workspace group with sidebarActions list round-trips through the settings row

**C6** - `normalizeWorkFolder` maps the eight examples of AC 6 (3 accepted forms, 5 rejected) (AC 6)
Proof: run jest | ✓ C6 normalizeWorkFolder accepts relative paths and rejects the rest

**C7** - `PUT /settings` with an invalid work folder answers 400 `ValidationError` and leaves the stored group unchanged (AC 6)
Proof: run jest | ✓ C7 an invalid work folder is rejected with 400 and nothing is stored

**C8** - The work folder row shows its invalid message after a rejected save (AC 6)
Proof: run fe | ✓ C8 the work folder row shows the invalid message on a 400

**C9** - With no `workspace` group stored the preferences read `icons`, `icons`, `workdocs/ai` (AC 7)
Proof: run jest | ✓ C9 an absent workspace group reads the defaults

### S2 - Collapsed sidebar mode

**C10** - `icons` mode keeps the collapsed rail (AC 8)
Proof: run fe | ✓ C10 icons mode keeps the collapsed rail

**C11** - `hidden` mode with a collapsed sidebar renders no menu and the content grid takes the full width (AC 9)
Proof: run fe | ✓ C11 hidden mode removes the collapsed sidebar
Proof: walk - set Hidden, collapse on the workspace route: no rail, content starts at x = 0

**C12** - `hidden` mode shows the "Expand sidebar" button with that `aria-label`, and using it expands the sidebar (AC 10, AC 11)
Proof: run fe | ✓ C12 the expand sidebar button restores a hidden sidebar
Proof: walk - click "Expand sidebar": the sidebar opens

**C13** - Changing the mode while collapsed switches the rendering without a reload (AC 12)
Proof: run fe | ✓ C13 the collapse mode follows the preferences signal

### S3 - Sidebar actions display mode

**C14** - `icons` mode renders the registered actions as icon buttons on the logo line (AC 13)
Proof: run fe | ✓ C14 icons mode renders icon buttons

**C15** - `list` mode on an expanded sidebar renders one row per registered action (icon, label, shortcut keys when bound) in order and no overflow button, also with a fifth action past the inline limit (AC 14)
Proof: run fe | ✓ C15 list mode renders every action as a labelled row
Proof: walk - set List, expand the workspace sidebar: rows Home, Search, Refresh, New session under the logo line

**C16** - `list` mode in the rail renders icons (AC 15)
Proof: run fe | ✓ C16 list mode falls back to icons in the rail

**C17** - Using a list row runs the action's route or handler (AC 16)
Proof: run fe | ✓ C17 a list row runs the action route or handler

**C18** - A row whose action has no shortcut, or a shortcut with no binding, renders no shortcut text (AC 17)
Proof: run fe | ✓ C18 a row without a bound shortcut shows no keys

**C19** - Changing `sidebarActions` switches the mode without a reload (AC 18)
Proof: run fe | ✓ C19 the actions mode follows the preferences signal

### S4 - Branding text

**C20** - The Branding page model renders the six rows (AC 19)
Proof: run fe | ✓ C20 the branding settings page renders six rows

**C21** - Headline length: 80 accepted, 81 rejected, empty accepted, in the shared validator and over `PUT /settings` (AC 20)
Proof: run jest | ✓ C21 the hero headline accepts 80 characters and rejects 81
Proof: run jest | ✓ C21 a headline of 81 characters is rejected with 400

**C22** - A non-empty headline replaces the greeting title (AC 21)
Proof: run fe | ✓ C22 the greeting shows the branding headline

**C23** - A non-empty badge renders beside the greeting title; empty renders none (AC 22)
Proof: run fe | ✓ C23 the greeting shows the badge only when set

**C24** - A non-empty harness name is the route menu logo title and every shell logo `alt` (AC 23)
Proof: run fe | ✓ C24 the harness name drives the logo title and alt

**C25** - The tab title is the application title, or `Decaf Harness` when empty (AC 24)
Proof: run fe | ✓ C25 the document title follows the application title

**C26** - Whitespace-only harness name and application title are stored as empty (AC 25)
Proof: run jest | ✓ C26 blank harness name and app title are stored empty

**C27** - Saving a branding text updates its readers without a reload (AC 26)
Proof: run fe | ✓ C27 saved branding reaches the readers through the service signal

### S5 - Logo and favicon

**C28** - A 524288-byte PNG logo is stored, `logoVersion` grows, the row preview and the shell logo show it (AC 27)
Proof: run jest | ✓ C28 a logo at the cap is stored and bumps logoVersion
Proof: walk - upload a PNG logo from Settings > Branding: the preview and the shell header show it without a reload

**C29** - A favicon upload sets `faviconVersion` and the `<link rel="icon">` href `/branding/favicon?v=<version>` (AC 28)
Proof: run jest | ✓ C29 a favicon upload bumps faviconVersion
Proof: run fe | ✓ C29 the favicon link follows faviconVersion

**C30** - Media types: logo png 200, logo x-icon 400, favicon x-icon 200, favicon gif 400, logo text/html 400 (AC 29)
Proof: run jest | ✓ C30 each target accepts only its media types

**C31** - The upload row shows the server's error message on a 400 or 413 (AC 29, AC 30)
Proof: run fe | ✓ C31 the upload row shows the upload error

**C32** - Size caps: logo 524288 -> 200, 524289 -> 413; favicon 262144 -> 200, 262145 -> 413; a 413 stores nothing (AC 30)
Proof: run jest | ✓ C32 uploads over the cap answer 413 and store nothing

**C33** - Removing the favicon deletes the row, sets `faviconVersion` 0 and removes the custom link; the button shows only while set (AC 31)
Proof: run jest | ✓ C33 deleting the favicon resets faviconVersion to 0
Proof: run fe | ✓ C33 remove favicon shows only while set and drops the link

**C34** - Removing the logo deletes the row, sets `logoVersion` 0 and the shell shows the default logo (AC 32, AC 36)
Proof: run jest | ✓ C34 deleting the logo resets logoVersion to 0
Proof: run fe | ✓ C34 logoVersion 0 shows the default logo assets

**C35** - `GET /branding/:target` sends the stored `Content-Type`, `nosniff` and the sandbox CSP (AC 33)
Proof: run jest | ✓ C35 a stored image is served with its type nosniff and sandbox csp

**C36** - `GET /branding/:target` answers 404 when unset and for an unknown target; `PUT` and `DELETE` answer 404 for an unknown target (AC 34)
Proof: run jest | ✓ C36 unknown or unset branding targets answer 404

**C37** - A `PUT /settings` carrying `branding.logoVersion` 0 over a stored 5 keeps 5 (AC 35)
Proof: run jest | ✓ C37 client-sent asset versions never overwrite the stored ones

**C38** - A foreign `Origin` on `PUT /branding/logo` is refused with 403 by the host guard (Surface)
Proof: run jest | ✓ C38 a foreign origin cannot upload branding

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

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none yet - starts after spec `workspace-sidebar-fixes` lands; write AD entries for doors 1-3 in `workdocs/ai/specs/STATE.md` at build start
- **Abandoned:** none
- **Walked:** none yet
