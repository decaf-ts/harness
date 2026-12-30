---
generated_at: 2026-12-25T01:20:55Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the total of a Gen UI table column with currency or percent text is 0

- Status: open. Found by the review of the table fix 6d37eee8; older than it.

## Symptom

A column whose cells are texts such as a currency or a percent value shows 0 in the total row.

## Cause

`tableTotal` in `plugins/gen-ui/src/ui/components/node/node.component.ts:1408` sums `numericCell(...) ?? 0`, and a cell that
`numericCell` cannot read counts as 0. Read in the code, not reproduced in a browser.

## Suggested fix

Read the formatted numbers, or show no total when a cell cannot be read. Never show a wrong 0. Add specs for both.
