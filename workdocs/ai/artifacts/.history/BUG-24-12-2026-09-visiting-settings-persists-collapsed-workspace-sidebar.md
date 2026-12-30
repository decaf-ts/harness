---
author: claude/claude-code
date: 2026-12-24
---
# Visiting Settings persists the library auto-collapse and reopens Workspace with the menu collapsed

**Symptom.** After opening Settings and returning to the Workspace (also after a reload), `localStorage["harness.shell-sidebar.v1"]` is `{"collapsed":true,"fixed":false}` and the Workspace opens with the sidebar collapsed to the rail and no session list, although the user never collapsed it.

**Where.** `src/frontend/src/app/components/shell/root-shell.component.ts`: the `ngx-decaf-imenu` bindings `[collapsible]="!menuHeader()"`, `(collapsedChange)="saveSidebar()"` and `(fixedChange)="saveSidebar()"` (lines 114-122, 140-148); `saveSidebar()` at line 263 skips only when `menuHeader()` is set, and `storeSidebar()` writes `saveSidebarState(...)` to `harness.shell-sidebar.v1`. `PageSlotsService.publishLeftComponent()` (`src/frontend/src/app/services/page-slots.service.ts`, lines 125-127) restores `fixed`/`collapsed` from `loadSidebarState()` on Workspace entry; `root-shell.component.ts` lines 619-623 restore it on boot. On Settings `menuHeader()` is null, so `[collapsible]` is true; the library `DcfIMenuComponent.handleNavigationEnd()` (`@decaf-ts/for-angular`) auto-collapses on desktop width when `collapsible && isMatchingBreakpoint() && !fixed && !collapsed` and emits `collapsedChange`, which the shell persists.

**Cause.** The shell treats the library's automatic collapse on navigation as a user choice whenever no page left part is shown. The comment on `storeSidebar()` only skips the breakpoint-driven case below the split pane; it does not skip the auto-collapse of `handleNavigationEnd()`. Seen in the real application and in the `Pages/Workspace` story, which boots the same `RootShellComponent` and `PageSlotsService`; the mock page clears its own stored sidebar choice so the story starts clean.

**Check.** Start with no stored sidebar state, open `#/settings`, navigate back to `#/workspace/ws-ops` and confirm the menu stays expanded with the session list, including after reload.

**Resolved** in ce6bcef9 (one shell, the library's); guarded by `mock-app.spec.ts`, `keeps the menu open from Settings to the Workspace`.
