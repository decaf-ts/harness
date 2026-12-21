# Workspace sidebar fixes

**Approved**: 2026-12-21 - user: "reduz o tamanho da logo do workspace tmbm, vai em [the reference application] e pega as configs que temos pra trazer tmbm. ja pega tmbm a parte da marca. usa o o planner do time para criar duas spec leans, uma para os ajutes mais simples, outra para essa segunda parte de [the reference application]" and "e segue até resolver a fila inteira" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The owner's pending UI queue (ai-memory `notes/harness-ui-pending-fixes-queue.md`, items 1, 2 and
the layout part of 3) lists four visible defects, each shown in an owner screenshot that is not
stored in the repository:

- In dark mode the workspaces list card's "Start Session" button is a near-white fill with white
  text, unreadable next to the outlined red "Delete" button. The card renders
  `ngx-decaf-button color="primary" fill="solid"`
  (`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-card.component.html:60-69`),
  whose library class is `bg-primary-500 text-white`; the harness maps `--color-primary-500` to the
  brand accent alias (`src/ui/harness/theme/_tokens.scss:198`), which the dark palette resolves to a
  light value. The exact resolved colour is confirmed in the browser before the fix.
- At the top of the left menu rail (collapsed sidebar) the icon logo, the collapse/pin button and
  the Home action do not share one horizontal centre and their vertical spacing is uneven
  (`src/frontend/src/app/components/shell/root-shell.component.html:35-58`,
  `shell/theme.ts` `menuHeaderRowRail`, `menuActionsRail`, `menuPinButtonRail`).
- In the workspace sidebar the workspace selector shares its row with the search, refresh and
  new-session buttons, so the workspace name is cut to a few characters ("ui-d...") and the
  dropdown cuts names too (`harness-workspace-sessions-list.component.html:25-125`, theme
  `workspaceSelector`, `workspaceMenu`, `workspaceItemLabel`).
- The icon logo in the workspace sidebar header renders at the library default of 32 px
  (`ngx-decaf-logo` without `iconSize`, `root-shell.component.html:37-43`); the owner asked for it
  smaller.

Who pays: every user of the workspace screen in dark mode (cannot read the main call to action) and
every user with more than one workspace (cannot tell which workspace is active).

When this ships, the Start Session button reads clearly in dark mode, the collapsed rail is
aligned, the active workspace name has a full row, the search, refresh and new-session actions sit
on the logo line next to Home, and the workspace logo is smaller.

## Shape

This reuses the existing sidebar header actions registry (`registerMenuAction` with a `handler` and
its disposer, `menu-actions.registry.ts`) to place the three sessions-list actions on the logo line
instead of building a second actions row, and the harness primary tokens that the chat send button
already uses (`--dcf-harness-color-primary` / `--dcf-harness-color-primary-contrast`,
`harness-workspace-chat/theme.ts:90`) for the button fix. The rules that change an outcome (which
actions are registered while the sidebar is mounted, their order, the inline limit, the header
actions switch of the sessions list) live in Angular components and the registry. The frontend
Vitest runner is red at base (BUG-17-12-2026-05 NG0203 on TestBed, TICKET-17-12-2026-11 stale
root-shell spec, TICKET-20-12-2026-04 `src/ui` specs outside the test program) and its repairs are
the queue item after this spec, so those rules, the geometry and the contrast are checked by
browser walks on the running app.

1. the workspace route renders the left slot of `WorkspacePageModel` (exists, slot changes) ->
   `WorkspaceSidebarHostComponent` (new, frontend app) - renders `HarnessWorkspaceSidebarComponent`
   (exists) and, on init, registers three menu actions (search, refresh, new session) with handlers
   that call the sidebar; on destroy it runs their disposers
2. `HarnessWorkspaceSidebarComponent` (exists, gains public `toggleSearch()`, `refresh()`,
   `newSession()`) - passes `[headerActions]="false"` to the sessions list and forwards the calls to
   it through a view child
3. `HarnessWorkspaceSessionsList` (exists, gains `headerActions = input(true)`) - when false it does
   not render its search/refresh/new buttons; the workspace selector fills the header row; the
   dropdown is as wide as the sidebar
4. `ShellMenuActionsComponent` (exists) - renders up to 4 inline actions (`MAX_INLINE_ACTIONS` 3 ->
   4): Home, Search, Refresh, New session on the logo line; in the rail the stack is centred
5. `RootShellComponent` header row (exists) - workspace header logo at `iconSize` 24; rail row
   centres logo, actions and pin on one vertical axis with one gap value
6. `HarnessWorkspacesCard` (exists) - Start Session uses the harness primary pair in both palettes

```mermaid
flowchart TD
    R["WorkspacePageModel (exists)"] -->|1| H["WorkspaceSidebarHostComponent (new)"]
    H -->|1 registerMenuAction x3| REG["menu-actions.registry (exists)"]
    H -->|2| S["HarnessWorkspaceSidebarComponent (exists)"]
    S -->|3 headerActions=false| L["HarnessWorkspaceSessionsList (exists)"]
    REG -->|4 menuActions| A["ShellMenuActionsComponent (exists)"]
    A -->|4 handler| H
    SH["RootShellComponent (exists)"] -->|5| A
    C["HarnessWorkspacesCard (exists)"] -->|6| T["harness primary tokens (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none |
| stored data | nothing - no persisted value is read or written |
| readers | the workspace sidebar header (logo line and selector row), the collapsed rail, the workspaces list card; `HarnessWorkspaceSessionsList` has one consumer (`HarnessWorkspaceSidebarComponent`), so the default `headerActions = true` keeps its current look for any other host |

Data: none - presentation and component wiring only.

## Surface

None - nothing consumed outside the frontend; no route changes.

## Landing

None - no persisted shape, no new dependency, no consumed contract: `headerActions` is an additive
input with the current behaviour as default, `MAX_INLINE_ACTIONS` is an internal constant, and the
new host component is reversible by pointing the slot back at the sidebar.

## Criteria

### S1: Start Session is readable in dark mode (P1)

The workspaces list card's primary action has readable text in both palettes.

**Acceptance Criteria**

1. WHILE the dark palette (`.dcf-palette-dark`) is active the workspaces list card SHALL render the
   "Start Session" button with a text-to-fill contrast of at least 4.5:1, measured from the
   computed colours on the running app
2. WHILE the light palette is active the "Start Session" button SHALL keep a text-to-fill contrast
   of at least 4.5:1
3. WHEN a user clicks "Start Session" on a card THEN the system SHALL start a session in that
   workspace as today (the card emits `startEvent` with its `workspaceId`)

### S2: The collapsed rail is aligned (P1)

**Acceptance Criteria**

4. WHILE the sidebar is in its collapsed rail state the menu header SHALL render the icon logo, the
   Home action and the collapse/pin button with horizontal centres within 1 px of each other
5. WHILE the sidebar is in its collapsed rail state the system SHALL keep the vertical gaps
   between logo and Home and between Home and the pin button equal (within 1 px)
6. WHEN a user clicks the pin button in the rail THEN the sidebar SHALL expand as today

### S3: Selector row and actions on the logo line (P1)

**Acceptance Criteria**

7. WHILE the workspace sidebar is expanded or pinned the logo line SHALL show, after the logo and
   in this order, Home, Search, Refresh and New session as icon buttons, then the pin button, with
   no overflow ("...") button
8. WHILE the workspace sidebar is expanded or pinned the sessions list header SHALL show only the
   workspace selector (folder icon, name, chevron) on its own row, spanning the sidebar width
9. IF the workspace name fits in the selector row THEN the system SHALL show it in full
   - "ui-decaf" in a 260 px sidebar -> full name, no ellipsis; a name longer than the row -> cut
     with an ellipsis and the full name in the trigger's `title`
10. WHEN a user opens the workspace selector THEN the system SHALL show a dropdown as wide as the
    selector row, each workspace name in full unless longer than the row (then ellipsis plus
    `title` with the full path, as today)
11. WHEN a user uses the Search action on the logo line THEN the sessions list SHALL open its
    search field focused, and a second use SHALL close it and clear the query (today's toggle)
12. WHEN a user uses the Refresh action on the logo line THEN the sessions list SHALL reload
    workspaces and sessions (today's `refresh()`)
13. WHEN a user uses the New session action on the logo line THEN the system SHALL start a new
    session in the active workspace (today's `newSession`)
14. WHEN the user leaves the workspace route THEN the system SHALL show on the logo line only
    the actions registered outside the workspace sidebar host (Home)
15. WHILE the sidebar is in its collapsed rail state the rail SHALL show Home only among the
    actions; Search, Refresh and New session appear when the sidebar is expanded or pinned
16. The system SHALL give every action button on the logo line a translated `aria-label` and
    tooltip (the existing `harness.sessionsList.*.aria` keys for the three moved actions)

### S4: Smaller workspace logo (P2)

**Acceptance Criteria**

17. The workspace sidebar header SHALL render the icon logo at 24 x 24 px (today 32 x 32)

## Skills

Implementer and reviewer load these before touching the area (project-local first):

- `decaf-angular-consumer` - every change is a screen/component change in `src/frontend` consuming the library
- `decaf-angular-component` - the new host component and the changed `src/ui` components keep the `theme.ts` class map and `@Dynamic` rules
- `decaf-angular-styling` - Tailwind tokens with `dark:` pairs, no hex literals, for the button and rail fixes
- `decaf-angular-pages` - the workspace page left slot changes (`WorkspacePageModel`)
- `frontend-design` (global) - mandatory UI gate of the repo contract
- `angular` (global) - signals, `viewChild`, `DestroyRef` disposers
- `accessibility-audit` (global) - the 4.5:1 contrast and the action labels

Not selected: `decaf-angular-renderer` (no model rendering changes), `decaf-angular-route-access` (no access rule), `harness-plugin` (no plugin contribution), `decaf-angular-testing` (no `*.regression.spec.ts` is written while the frontend test runner is red at base; the browser walks are the proof).

## Out of scope

| Excluded | Why |
| --- | --- |
| icons/list display mode of the actions and the workspace settings that switch it | queue item 3, second half: the settings part, spec `workspace-settings-branding` |
| sidebar collapse mode (icons rail vs hidden) | settings part, spec `workspace-settings-branding` |
| changing the library button theme (`@decaf-ts/for-angular` `button/theme.ts`) | the library is read-only from here; the fix stays in the harness card |
| the orchestration button of the sessions list header | not part of the queue; it keeps its place in the header row |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| target logo size | 24 px | the rail buttons are `size-8` (32 px) and the library default logo is 32 px; 24 px aligns with the 16 px icons inside 32 px buttons | n |
| which actions move to the logo line | search, refresh and new session of the sessions list header | queue item 3 names exactly these three | y |
| moved actions in the rail | not shown in the rail; Home only | the sessions list (which the actions drive) is not rendered in the rail; the queue's rail item names logo, toggle and Home only | n |
| Start Session cause | the harness brand accent resolves light in dark mode, not a disabled state | the template has no `disabled` binding; confirmed with computed styles in the browser before the fix | n |
| inline action limit | 4 | Home plus the three moved actions; with 3 the New session action would fall into the overflow menu | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- ai-memory `notes/harness-ui-pending-fixes-queue.md` (2026-12-21) - the owner's queue; items 1, 2, 3 (layout part)
- owner screenshots 1 to 3 (dark Start Session card, sidebar header, workspace dropdown) - evidence of the defects, not stored in the repository (orchestrator instruction: never copy them into the repo)
- owner request 2026-12-21 (Approved line) - the smaller workspace logo
