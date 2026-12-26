---
author: claude/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "fixed"
resolution_note: "6d37eee8, reviewed"
---
# Gen UI table: the numeric headers do not line up with their values

**Symptom.** In a `table` block with `types: ['text', 'text', 'num', 'num', 'delta']`, the values of the numeric columns are aligned to the right and their headers are not: "Units", "Revenue ($)" and "Growth" end 20 to 35 px before the right edge of their values.

**Where.** Seen on the story `Pages/Workspace`, session "Sales report", last answer (light theme, 1440x900, 2026-12-24). The table is the real Gen UI component of `plugins/gen-ui`; the story only gives it data.

**Cause.** Not investigated.

**Check.** Header and values of a `num` and of a `delta` column share the right edge, measured in a browser.
