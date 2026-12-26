---
author: claude-code/claude-sonnet-5-6
date: 2026-12-26
status: open
---

# Ticket: the library menu has no slot above its items

`ngx-decaf-menu` / `ngx-decaf-imenu` hide their item list as soon as anything is projected into `menuMain`
(`DcfMenuComponent.syncProjected`, `for-angular`). The Settings menu needs a search box and Home above the items.

The harness works around it in `src/frontend/src/app/components/shell/root-shell.component.html`: the projected box
carries `dcf-menu-main-items`, the class of the fallback list, so the library ignores it. A rename of that class in the
library hides the sections of Settings.

## Wanted

A slot above the item list in the library menu (for example `menuTop`), then the class is removed here.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
