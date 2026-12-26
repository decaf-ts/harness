---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
---

# Ticket: with the menu that opens with the pointer, the search of Settings loses its text and its focus

Found by the review of `d96e0fe8`. Only with "Side menu" set to open with the pointer (`hover`).

1. One second after the pointer leaves, the menu closes although the focus is in the search box, and the text is cleared. The timer is the library's (`handlePanelMouseLeave` of the menu): it should not close while the focus is inside.
2. If the focus lands straight on the magnifier of the collapsed menu, the menu may open, close and lose the focus. Seen only with the `focusout` of Chromium emulated; to confirm in a browser: open a section with Enter, then press the Home key. `src/frontend/src/app/components/settings-menu-top/settings-menu-top.component.ts:101`.
3. No spec covers this mode: without the body of `handleRailFocus` all of them still pass.

The first point is a change in the library.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
