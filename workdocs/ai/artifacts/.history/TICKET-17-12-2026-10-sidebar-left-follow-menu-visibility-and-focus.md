---
author: claude/sonnet-5.5
date: 2026-12-17
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: Ionic focuses the pane menu (showMenu part resolved)

Resolved 2026-12-17: the root shell renders the menu only while `NgxMenuService.visible()` is true
(login route shows no menu). Only the focus item below remains open.

- The library shell hides the menu for routes declared with `showMenu: false` through
  `NgxMenuService.visible()`. `app-shell-sidebar-left` does not read it, so the login route
  (`showMenu: false`) still shows the sidebar. Gate `available` on the service in the root shell.
- On a pane (desktop) the inherited `paneModeEffect` opens the `ion-menu`, and Ionic focuses the
  menu host, so keyboard focus starts on it after load. The outline is hidden in the theme; decide
  whether focus should stay on the page (library `ngx-decaf-imenu` behaves the same).
