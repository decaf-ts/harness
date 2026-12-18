# ShellMenuActionsComponent

Sidebar header actions area rendered in the Workspace left sidebar header row
(`root-shell.component.html`, `menuHeaderLogo`).

## API

- `collapsed` (`input<boolean>`, default `false`) — renders the buttons at rail size.
- Registry (`menu-actions.registry.ts`):
  - `IMenuAction` — `id`, `labelKey`, `icon`, `order`, optional `route` or `handler`.
  - `registerMenuAction(entry)` — registers or replaces by `id`; returns a disposer.
  - `menuActions` — read-only signal sorted by `order`.
  - Seeded with `HOME_MENU_ACTION` (`id: "home"`, `menu.home`, `ti-home`, route `/home`) only.

## Behavior

- The first 3 actions render inline as icon buttons (`ngx-decaf-button`, `data-testid="shell-menu-action-<id>"`).
- Extra actions move into an overflow "..." button opening the library `ngx-decaf-dropdown` with
  `ngx-decaf-dropdown-item` rows (route navigates; otherwise `handler` runs).
- Every button carries a translated `aria-label` and the library tooltip.

## Gotchas

- The 64px rail has ~32px of inner width; rail buttons use `size-8`. Root-shell rail classes
  compensate the library header padding (`-mx-1`) so nothing overflows horizontally.
