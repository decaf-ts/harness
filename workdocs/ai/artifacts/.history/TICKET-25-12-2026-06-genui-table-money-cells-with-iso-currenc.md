---
author: claude-code/neutron
session: unknown
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Ticket: Gen UI table money cells with ISO currency codes

## Found

During the Gen UI table sort/details/group task (2026-12-25) and the review of
`12a367bc` (`workdocs/ai/reports/REVIEW-new-conversation-3-and-table.md`, part 2),
the money reader was touched again for `$0.125` and open formats.

## What is missing

`moneyCell` (`plugins/gen-ui/src/ui/helpers/render-context.ts`) reads only the
symbol currencies `$`, `US$`, `R$`, `€`, `£`, `¥`, `₹`. Cells written with ISO
codes (`USD 10`, `BRL 10`, `CHF 10`) are not money cells, so their total is
empty and they are not right-aligned as money. Totals of `$1.2M` (suffix
multiplier, no separators), `(R$ 10)` (parentheses negative) and `1 000,50 €`
(space thousands separator) are also empty. They never produce a wrong total.

## Suggested starting point

Extend `MONEY_SYMBOL` with an ISO code branch and a per-code separator guess in
`guessMoneySeparators`; decide whether suffix multipliers belong in the money
reader or stay only in `parseSortableNumber`. Add total and sort tests for each
case.

The agent that resolves this MUST move this file to
`<bugs-history-dir>` in the same change that completes it; in a team-mode
session the orchestrator's closing commit does it, after the reviewer approves.
