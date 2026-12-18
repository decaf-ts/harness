---
author: claude-code/sonnet-5-5
session: n/a
date: 2026-12-18
---

# BUG — Workspace menu footer background is transparent

## Found while

Reworking the Workspace left sidebar (logo + pin row, page-dependent menu footer) on branch
`refactoring`, 2026-12-18. Reported by the owner.

## Symptom

On the `/workspace` route the menu footer (theme toggle + logout, `app-shell-menu-footer`) has a
transparent background: the sessions list shows through or behind it. The footer must have a solid
surface like the other routes (`dark:` pair included).

## Evidence

- Footer component: `src/frontend/src/app/components/menu-footer/` (`theme.ts`, `shell-menu-footer.component.scss`).
- On `/workspace` the page `left` part (`WorkspaceSidebarComponent`, hosted in the menu header by
  `src/frontend/src/app/services/page-slots.service.ts`) fills the aside above the footer; the footer
  container is the library `dcf-menu-footer` (`border-t`, no background).
- Reproduce: open `http://127.0.0.1:4210/workspace`, scroll the sessions list, look at the bottom
  strip with the theme buttons and logout.

## Suggested fix

Give the footer bar (`theme.bar` / `theme.barCollapsed` in `menu-footer/theme.ts`) the same solid
background as the menu surface (Tailwind token with its `dark:` pair, no hex), and check the
collapsed rail and the mobile drawer. Verify with a screenshot on `/workspace`, `/home` and
`/settings`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
