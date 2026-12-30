---
author: claude/sonnet-5-5
session: 5d0500bc-9056-4375-bc59-2701277e493c
date: 2026-12-21
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-07-disabled-button-cannot-keep-the-focus-to.md"
---

# ngx-decaf-button lacks an ariaDisabled input

Found while moving the composer mic and approval triggers to the library button (DECAF-895).

## Missing

- `ariaDisabled`: a button that stays focusable while disabled cannot be expressed. The native
  `disabled` input removes it from the tab order.
- No input for a 28px button. The consumed build (`angular-lib`) fixes the height at 34px for
  `size="small"` and 40x40 for `shape="round"`.
- The base theme capitalizes the content, with no input to keep sentence case.

## Current stand-in

- `chat-mic-button.component.ts` sets `aria-disabled` on the inner `<button>` in an
  `afterRenderEffect`.
- Both triggers override size (and case) with important utilities in their `theme.ts`.

## Suggested fix

Add an `ariaDisabled` input and a compact size in `for-angular`, rebuild `angular-lib`, then remove
the stand-ins.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
