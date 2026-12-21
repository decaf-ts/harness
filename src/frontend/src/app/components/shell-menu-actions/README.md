# ShellMenuActionsComponent

Sidebar header actions area rendered in the Workspace left sidebar header
(`root-shell.component.html`, `menuHeaderLogo`), on its own row below the logo row and above the
page-left header in every expanded or pinned state, and below the logo/toggle slot in the
collapsed rail.

## API

- `collapsed` (`input<boolean>`, default `false`) — renders the buttons at rail size.
- Registry (`menu-actions.registry.ts`):
  - `IMenuAction` — `id`, `labelKey`, `icon`, `order`, optional `route` or `handler`, optional `shortcut` (shortcut command id).
  - `registerMenuAction(entry)` — registers or replaces by `id`; returns a disposer.
  - `menuActions` — read-only signal sorted by `order`.
  - `HARNESS_SHORTCUT_KEYS` — optional injection token (`ShortcutKeyLookup`) returning the bound shortcut keys for a command id; its root default returns an empty list, so a row renders no shortcut text until a host provides bound keys.
  - Seeded with `HOME_MENU_ACTION` (`id: "home"`, `menu.home`, `ti-home`, route `/home`) only.

## Behavior

- On an expanded or pinned sidebar the actions render on their own row below the logo row (the
  logo row holds only the icon logo and the collapse/pin button at its end) and above the
  workspace selector, in both `icons` and `list` modes.
- In `icons` mode the first 4 actions render inline as icon buttons
  (`ngx-decaf-button`, `data-testid="shell-menu-action-<id>"`). On the workspace route the
  sidebar host registers search, refresh and new session after Home (orders 1-3), so all four
  render inline with no overflow button. Extra actions move into an overflow "..." button
  opening the library `ngx-decaf-dropdown` with `ngx-decaf-dropdown-item` rows (route navigates;
  otherwise `handler` runs).
- In `list` mode (`HarnessPreferencesService.workspace().sidebarActions === "list"`) the same
  registered actions render as a vertical list of labelled rows in that same own-line slot,
  with no overflow button (`data-testid="shell-menu-action-row-<id>"`). Each row renders the
  icon, the translated label and, when the action names a shortcut with a bound key lookup, the
  shortcut keys right-aligned (`data-testid="shell-menu-action-shortcut"`); rows with no
  shortcut or an unbound one render no shortcut text. A row runs the same route or handler as
  the icon button.
- In the collapsed rail the actions sit 4 px below the 36px logo/toggle slot and `list` mode
  falls back to the icon buttons (the rail has no room for labels). The mode switch is
  signal-driven and needs no reload.
- Every button carries a translated `aria-label`; icon-only buttons also carry the library tooltip.

## Gotchas

- The 48px rail's content box is 47px; rail controls are 36px squares centred on x 23.5, and
  `menu.css` normalises the collapsed header/nav/footer horizontal inset so nothing overflows.
- The collapsed rail does not mount the page left part, so the workspace sidebar host is
  destroyed there and its three actions are disposed; the rail shows Home only.
