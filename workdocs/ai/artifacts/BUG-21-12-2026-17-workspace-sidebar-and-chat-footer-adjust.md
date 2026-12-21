---
author: claude/DeepSeek-V4.1-Flash-2[1m]
session: caf9bc76-d21d-40f3-9182-635f5f859896
date: 2026-12-21
---

# BUG: workspace sidebar actions, rail alignment, chat footer label and collapse toggle deviate from the dsh layout

## Found while

Planner delivery for the owner's workspace sidebar and chat footer adjustment request, on
2026-12-21 at branch `task/f49ca29c` (worktree head `840909d`; planner started at `9b90208`).
Measured on a local isolated worktree instance in the default `sidebarActions: "icons"` /
`sidebarCollapse: "icons"` preference with a registered workspace pointing at the worktree and no
sessions, at 1440 x 900, light theme. Evidence: `evidence/measurements-before.json`,
`evidence/REPRO.md` and `evidence/before-*.png` in
`workdocs/ai/tasks/BUG-21-12-2026-17-workspace-sidebar-and-chat-footer-adjust/`.

## Symptom and evidence

Four owner-reported deviations; all are measurable in the running app:

1. **Static "Local" item in the workspace chat footer.**
   `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:239-242`
   renders a `workspace-footer-local` span (laptop icon + `harness.workspace.footer.local`). The
   footer reads `harness` / `Local` / `task/f49ca29c`; "Local" is a static label with no action
   and should be removed. The key exists in both catalogues
   (`src/frontend/src/assets/i18n/en.json:257-260`, `pt.json:257-260`) and the behaviour/testid
   are documented in `harness-workspace-chat/README.md:21,105`.

2. **Expanded sidebar with "Sidebar actions = Icons" renders the action icons on the logo line.**
   `src/frontend/src/app/components/shell/root-shell.component.html:46-50` renders
   `app-shell-menu-actions` inside `menuHeaderRow` whenever `!actionsListMode()` (icons mode).
   At 240 px wide the logo is at x 14..38, the actions row at x 46..202 (y 8, h 36) and the
   collapse pin at x 189..225 (y 8, h 36): the pin overlaps the last action by 13 px and the
   row sits on the logo line instead of its own line above the workspace name
   (`[data-testid="workspace-sidebar"]` starts at y 56). The owner wants the icons row on its
   own line below the logo line and above the repository/workspace name, as list mode already
   does (`actionsListMode` branch at `root-shell.component.html:63-65`).

3. **Collapsed icon rail is misaligned with the logo and across menus, top and bottom groups.**
   - Route menu (`/home`, rendered by the library header through `#menuLogo`):
     logo image is 32 px at x 7.5..39.5 (centre x 23.5, y 24); the collapse button is 36 px at
     x 6..42 (centre 24) with its 16 px icon glyph at x 12..28 (centre **20**, because the
     library `ngx-decaf-icon` host is a 24 px inline-flex box whose inner span stays
     left-aligned); the first nav leaf is 36 px at x 6..42 with its 16 px glyph also at
     x 12..28 (centre **20** vs logo 23.5); the header stacks the 32 px logo directly over the
     36 px collapse button with zero gap (`header` h 76) while the nav adds an 8 px gap before
     the first item; the footer's language toggle button is 40 x 40 (`!w-10 !h-10` from
     `langToggleTheme.icon`), unlike every other 36 x 36 footer control, so footer rhythm and
     width differ. Bottom footer icon glyphs are centred at x 23.5, top icons at 20.
   - Workspace rail (`root-shell.component.html:35-69`, `root-shell.component.ts`): logo 24 px
     occupies y 8..32 (centre y 20) while Home action and pin are 36 px boxes (centres y 54 and
     94): the logo-to-first-control centre step is 34 px, every other step is 40 px. The
     actions sit between logo and pin instead of the pin occupying the logo slot.
   Evidence (`evidence/measurements-before.json`): `homeRail.logoCx=23.5`,
   `homeRail.collapseSvgCx=20`, `homeRail.leafSvgCx=20`,
   `homeRail.language.button={w:40,h:40}`, `workspaceRail.logo.cy=20`,
   `homeAction.cy=54`, `pin.cy=94`.

4. **Collapse toggle behaviour differs from dsh.**
   Owner request: expanded, the toggle sits on the logo line; collapsed, it stays underneath
   the logo (same spot, hidden) and is revealed on hover; keyboard focus must reveal it too.
   Confirmed in the upstream reference (`packages/client/ui-sidebar/src/client/SidebarRoot.tsx`
   and `SidebarRoot.module.css`, copied to `evidence/upstream-toggle.md`):
   - Expanded: `.logoRow` is a flex row (`justify-content: flex-end`, height 60 px) holding the
     brand at the left and the toggle at the right on the same line
     (`SidebarRoot.tsx:308-356`, `SidebarRoot.module.css:255-266`).
   - Collapsed: the 36 x 36 toggle in the logo row renders the brand mark (`railMark`,
     `SidebarRoot.tsx:263-281`); the panel icon is `display: none` at rest and shown on
     `:hover` while `railMark` hides (`SidebarRoot.module.css:390-417`). The upstream sidebar
     has no hover-expand or focus-expand-on-focusin; the rail stays collapsed until the toggle
     is activated.
   Current harness: route menu expanded renders header as a column (`ionic.scss` `@media
   (min-width:1200px) .dcf-menu-header { flex-direction: column; gap: 0.5rem }`), so the toggle
   is above/below the logo instead of on the logo line
   (`homeExpanded.toggleOnLogoLine=false`: brand y 8 h 32, toggle y 40); workspace header in
   list mode renders the pin next to the logo at x 46 instead of at the line end; collapsed
   route header shows the toggle as a permanent second row; workspace rail shows the pin as a
   third stacked row after the Home action. Additionally the library imenu auto-expands an
   unpinned collapsed rail on `mouseenter` after 200 ms and on `focusin` immediately
   (`DcfIMenuComponent.handlePanelMouseEnter` / `handlePanelFocusIn`), so hovering or focusing
   the collapsed rail expands it instead of revealing the toggle in place; an upstream-parity
   collapsed rail must suppress that auto-expansion.

## Suggested fix

- Remove the `workspace-footer-local` span and the `harness.workspace.footer.local` keys in both
  catalogues; update `harness-workspace-chat/README.md` and `DESIGN.md`.
- In `root-shell.component.html`, render `app-shell-menu-actions` outside `menuHeaderRow` for
  every expanded/pinned state (icons and list alike), below the logo row and above the page
  left header; make the expanded logo row `justify-between` so the toggle sits at the line end.
- In `root-shell.component.ts`/`theme.ts`, give the collapsed workspace rail a 36 x 36 logo slot
  with the pin button overlaid (opacity 0 at rest, revealed on group hover/focus-visible) and
  keep `app-shell-menu-actions` below it with the same 4 px gap rhythm.
- In `src/ui/harness/styles/menu.css`, override the library desktop header under
  `@media (min-width: 1200px)`: expanded as a row with the toggle at the end; collapsed as a
  centered 36 px logo box with the collapse button absolutely overlaying it, hidden at rest and
  revealed on header hover / `focus-visible` (hiding the brand while revealed). Centre library
  `ngx-decaf-icon` hosts inside the menu, normalize the collapsed rail horizontal padding
  (header/nav/footer full 47 px content width, centred 36 px controls at x 23.5), use 4 px
  vertical gaps in the rail, and remove the language toggle's `!w-10 !h-10` through the
  component `theme` input in `ShellMenuFooterComponent` so it renders 36 x 36 like the other
  footer controls.
- Neutralize the library imenu hover/focus auto-expansion for the shell's menu (work around in
  `RootShellComponent`; library is read-only) with a comment naming the gap, and record the
  decision/fix proposals in the task folder (`evidence/PROPOSALS.md`, `REPORT.md`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
