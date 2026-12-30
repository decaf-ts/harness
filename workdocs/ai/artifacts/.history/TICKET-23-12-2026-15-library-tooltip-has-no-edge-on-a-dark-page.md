---
author: claude/claude-sonnet-5-6
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-03-tooltip-has-no-edge-on-a-dark-page.md"
---

# The library tooltip has no edge on a dark page

## Context

Found while fixing the owner's report that tooltips are hard to read (`DECAF-895`).

## What is missing

`tooltipTheme` of `@decaf-ts/for-angular` (`src/lib/directives/tooltip/config.ts`) paints the default
`dark` tooltip `dark:bg-gray-950` with no border: on a near-black page the bubble is about 1.14:1 against it.
The theme also has no input or variable, so an application can only override it with a global rule.

The harness does that in `src/frontend/src/global.scss` (`.dcf-tooltip` and its arrow). Remove that rule
once the library draws an edge itself.

## Closing

The agent that resolves this MUST move this file to `.history/` in the same change that completes it.
