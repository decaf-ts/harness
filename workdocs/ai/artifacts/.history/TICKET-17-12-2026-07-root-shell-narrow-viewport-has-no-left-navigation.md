---
author: claude/sonnet-5.5
date: 2026-12-17
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: root shell has no navigation at 768px and below; kit menu low contrast in dark

Status 2026-12-17: the first three items are addressed by rendering the library `ngx-decaf-imenu`
in the root shell (drawer below 1200px with a header toggle; pin/collapse is the library control).
The link contrast item is tracked by BUG-17-12-2026-08. Only the floating-panel item remains open.

- At 768px and below the left sidebar (menu) is unavailable (`narrow()` hides it) and only the
  right sidebar becomes a drawer, so there is no route navigation on narrow screens. Add a left
  drawer or a menu toggle.
- `ngx-decaf-menu` link text (purple) has low contrast on the dark panel (`.dcf-palette-dark`);
  kit issue, check AA and report to the library.
- `ngx-decaf-menu` shows a "Pin sidebar" control when `[fixed]="true"` inside the shell's left
  region; decide whether the menu should expose collapse/pin at all there.
- Floating panel size and the docked width share one model (`sidebarRightWidth`/`Height`):
  resizing the floating window changes the docked size on dock back; also a persisted floating
  window larger than a smaller later viewport is not re-clamped until it is moved.
