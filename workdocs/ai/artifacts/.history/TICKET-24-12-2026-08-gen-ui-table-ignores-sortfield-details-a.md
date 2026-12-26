---
author: claude-code/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
status: open
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Gen UI table: `sortField`, `details` and the sort by header are not drawn

`plugins/gen-ui/skills/genui/SKILL.md` promises them for `table` and the schema accepts both fields, but `plugins/gen-ui/src/ui/components/node/node.component.html`, `@case ("table")`, reads neither. The column type `group` is not drawn as a heading either. Read in the source; `filter` and `filterColumn` work since `03a47dc8`.

| Promised | Original (`omdsh-dev/dsh-genui`, `src/client/blocks/charts.tsx`, `TableNode`) |
|:--|:--|
| Click on a header sorts: ascending, descending, none; `1,234`, `1.2k`, `%` and currencies by value | `parseSortableNumber`, `compare` |
| `sortField`: sorts by the column named by a select | `sortValue`; a click on a header wins over it |
| `details[i]`: content of row `i` when it is open | `renderDetail`, tied to the original row, not to its place after filter and sort |
| Type `group` in the first column: a heading over its rows | `isTableGroupHeaderRow`, `sections` |

Wanted: draw them, or take them out of the skill and the schema.
