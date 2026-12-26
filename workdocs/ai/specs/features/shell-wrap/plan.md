# The harness wraps the shell of the library

**Approved**: 2026-12-26 - user: "Vamos fazer o ajuste para usar o sidebar de lá. Quando o CSS estiver ok, o aspecto volta ao normal. Não mexe no menu.css ainda."

## Problem

The shell of the harness is an old copy, by hand, of that of the library, and every change of the library is copied by hand. The Workspace draws a logo row and a collapse button of its own, so the top of the menu differs between pages. Our code also takes what the library does by itself for a choice of the user: after Settings the Workspace opens collapsed (`BUG-24-12-2026-09`).

After this, the three pages have one menu with one top, that of the library; only the middle changes, it stays as the user left it, and a setting says how it opens.

## Shape

It reuses `ngx-decaf-shell`, `NgxMenuService` and the regions we have. The rules that are ours (who hides the menu, which items it shows) stay in `RootShellComponent` and in the menu configuration, both reached by the front-end specs. The rule of the new field is in the settings of the core plugin.

1. a page (exists) publishes its items or its left part -> `MenuService` (exists) - `undefined` and `null` mean the items of the routes
2. `DECAF_MENU_CONFIG` (exists), filled at the start of the application - gives the library the items to draw, when to build them again, and our footer
3. `RootShellComponent` (exists) - puts the left part in `menuMain` and the regions in `main` of the library shell
4. `ngx-decaf-shell` (exists) - draws the menu, its top, the header of small screens; `NgxMenuService` (exists) keeps and stores open or collapsed

```mermaid
flowchart LR
    P((page)) -- 1. items or left part --> M[MenuService]
    M -- 2. items, footer --> C[DECAF_MENU_CONFIG]
    M -- 1. left part --> R[RootShellComponent]
    C --> L[ngx-decaf-shell]
    R -- 3. menuMain and main --> L
    L -- 4. open or collapsed --> S[NgxMenuService]
```

| `root-shell`, in lines | Now | After | What leaves |
| --- | --- | --- | --- |
| `root-shell.component.ts` | 881 | 628 | copy of the library class, stored state, patched hover, drawer and rail effects, header inputs |
| `root-shell.component.html` | 327 | 154 | split pane, two menus, logo row, collapse button, header |
| `theme.ts` | 126 | 53 | 4 slots of the copy, 9 of the hand-made top |
| `ShellModel.ts`, `header/` (4 files), `store/sidebar-state.ts` | 552 | 0 | all: the library has them |

The regions, `shell-layout.store.ts`, `slot.directive.ts` and `types.ts` stay as they are. Whole change: 1,619 lines out and 573 in, tests included.

**Inside `main`.** One `<div main>` that is always there is the grid of the regions; it fills the content of the library shell (`h-full`, no more `h-dvh`). Conditions go inside it. `ion-menu` wipes the inline style of the element with the `contentId`: that one is the library's now, and the grid variables are on ours. The router outlet stays in `AppComponent`, one for all pages, so lazy pages, cached pages and landmarks do not change (`main` is an attribute of a `div`; the page brings the landmark). The guard that keeps the first focus on the page stays: the library has no option. `className="z-auto"` on the library shell keeps the layers of today: Ionic would put the content in a layer below the menu, and the full-screen dialog of the browser panel would not cover it.

**Inside `menuMain`.** Only when the page has a left part, in one `@if` with one root: an empty element would hide the items of Home and Settings.

| | Actions (Home, Search, Refresh, New session) | Workspace selector, filter, list | Footer |
| --- | --- | --- | --- |
| open | row, or list by the setting, first in the middle | below the actions; the list alone scrolls | bottom, the same on every page |
| rail | Home, as an icon | not drawn | icons |
| below 1200px | in the drawer, as open | in the drawer | in the drawer |

With `hidden`, the logo in the top bar opens the menu. The list had a maximum height made for the header (`100dvh - 25rem`); it now fills the menu. Two hosts between them get `display: contents`.

**Who remembers.** `NgxMenuService`, key `dcf-menu-state`, written only by the button. Our key `harness.shell-sidebar.v1` is no longer read: the menu opens once for whoever had it collapsed.

**How it opens: the setting "Side menu"** (`GeneralSettings.sideMenu`, Settings > General, every page). The shell hands it to `ShellMenu`; a change applies at once.

| Value | Behaviour | `ShellMenu` | Stored choice |
| --- | --- | --- | --- |
| `button` (default) | open or collapsed, by the button | `hoverable` false | followed and written |
| `hover` | starts collapsed, opens over the page with the pointer, with the glass; the button pins it until the next load | `hoverable`, `glassEffect` | not used to start; written only by the button |
| `open` | always open, no button | `fixedOnly` | untouched |

`sidebarCollapse` (Settings > Workspace: icons or hidden) stays as it is, for the Workspace only. With `open` it has no effect; with `hover` and `hidden` the logo opens the menu, not the pointer.

**The library.** The build must have the fix of the stored rail (branch of the side menu tokens): without it a stored rail is drawn open on a reload. The glass only over the page comes with it; today's build shows it docked too. Still missing: hiding a collapsed menu (`ShellMenu.collapsedMode: 'rail' | 'hidden'`); here, an effect over the public `visible` signal.

**Changes underneath:** `MenuService.setHeader`/`clearHeader` become `setMain`; the `logoutEvent` of the footer goes, the footer signs out by itself.

Data: none new - one field in the row of the general settings; a row without it reads `button`

## Surface

None - nothing consumed outside

## Landing

None - undone by reverting one commit; the field left in a row is ignored

## What the owner will notice

1. Workspace: the full logo and the button of the library at the top, as on Home, in place of the icon and our button.
2. Home and Settings: the menu is open or collapsed, by the button. Opening over the page with the pointer is now the `hover` of the new setting "Side menu".
3. The choice is one for the three pages, and starts as open. The setting arrives after the page: with `hover` the menu is seen open for an instant on each load.
4. Below 1200px the header (menu button, search) is the library's: above the top bar, also with the right panel expanded, across the whole width, with its own background; the buttons of the bottom part and of the right panel are in the top bar.
5. Until the look arrives in the library, spacing at the top of the menu and in the Workspace may be off.

## Criteria

### S1: one shell (P1)
**Acceptance Criteria**

1. The harness SHALL draw one `ngx-decaf-shell`, with no copy of its template, model, header or split pane
2. The page SHALL keep its regions (top, main, bottom, footer, right, absolute) inside the content of that shell, with the behaviours of today: resize, dock, expand, drawer, Mod+P, stored layout
3. WHEN the user goes from Settings to Home and to the Workspace THEN the middle of the menu SHALL show the sections, the routes, and the actions with the conversations, and the footer SHALL be there once
4. WHILE the menu is the rail the Workspace SHALL show the actions as icons and no list

### S2: open or collapsed (P1)
**Acceptance Criteria**

5. WHILE the setting is `button`, WHEN the user uses the button of the library THEN the menu SHALL go from open to rail and back, and the choice SHALL be stored; a navigation, hover or focus SHALL not change it
6. WHILE the setting is `button`, WHEN the page reloads, or the window comes back from the drawer, THEN the menu SHALL be drawn as stored
7. WHERE `sidebarCollapse` is `hidden`, WHILE the menu of the Workspace is collapsed THEN no menu SHALL be drawn, and the logo SHALL open it for good
8. IF the route has no menu (`/login`) THEN what the setting hid SHALL not come back there

### S3: the setting "Side menu" (P1)
**Acceptance Criteria**

9. WHEN the user chooses `button`, `hover` or `open` in Settings > General THEN the menu of every page SHALL follow at once, with the glass only in `hover` and no button in `open`
10. WHEN the user leaves `hover` or `open` for `button` THEN the menu SHALL take back the stored choice
11. IF the row has no `sideMenu` THEN the system SHALL read `button`; IF the value is another one THEN the server SHALL refuse it with 400, naming the field
12. WHERE `sidebarCollapse` is `hidden`, the Workspace SHALL hide a collapsed menu in `button` and `hover`, and never in `open`

### S4: nothing more than asked (P1)
**Acceptance Criteria**

13. The change SHALL not touch `menu.css`, `global.scss`, `src/ui/harness/right-panel/` nor the sessions list, and SHALL add no CSS file and no `!important`

## For later: rules with no use after this

- `global.scss`: `ngx-decaf-imenu[data-menu-instant]` matches nothing. `menu.css`: the exceptions `:not([data-testid="sessions-list"] button)`, `:not([data-testid^="shell-menu-action-row-"] button)` and `:not([role="dialog"] button)` of the header buttons protect nothing: the only button there is the library's. The margin of `.split-pane-main` for the rail loses to the library, whose rail is in the flow except in `hover`; `.group:hover` and `.group:focus-within` of the rail match nothing.

## Out of scope

| Excluded | Why |
| --- | --- |
| `menu.css`, menu rules of `global.scss`, sizes and colours; the right panel as a plugin | owner: other deliveries take them, to the library and to `side-panel` |

**Where it meets others.** This plan changes no file of the sessions list. The switch of the right panel (step B of `side-panel`) edits one import of `root-shell.component.ts`: whoever comes second takes the file as it is.

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| the choice stored under our old key | not migrated | one click, once | n |

**Open questions:** none

## Differences from the source

None - no source draws a screen

## Skills

| Skill (in `workdocs/ai/skills/`, in this order) | Why |
| --- | --- |
| `harness-settings`, `harness-ui-components`, `harness-plugin` | the new field and its form, where a component lives, the regions of a page |
| `decaf-code-smells` (reviewer), `decaf-angular`, `-pages`, `-overrides`, `-component`, `-styling`, `-testing` | the shell, the menu configuration, changing a default without a copy, theme, specs |

## Sources

- requests of the owner, 2026-12-26 - binding - wrap, one menu for the three pages, `menu.css` waits; the three modes as a setting for every page, apart from the one of the Workspace
- `workdocs/ai/artifacts/BUG-24-12-2026-09-visiting-settings-persists-collapsed-workspace-sidebar.md` - binding - closed by this
