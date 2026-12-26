---
generated_at: 2026-12-25T01:20:55Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: a Gen UI table column of type index prints the column number, not the row number

- Status: open. Found by the review of the table fix 6d37eee8; older than it.

## Symptom

Every row of an `index` column shows the same number: the position of the column.

## Cause

`plugins/gen-ui/src/ui/components/node/node.component.html:293`: `$index + 1` is read inside the loop of the cells, so it is
the index of the column. Read in the code, not reproduced in a browser.

## Suggested fix

Name the index of the row loop and print it. Decide whether a sorted or filtered table numbers the shown rows. Add a spec
with three rows.
