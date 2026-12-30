---
author: claude-code/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
status: resolved
---

# Gen UI node ignores fields its schema accepts

Found while building the mock session "Gen UI components" of the story `Pages/Workspace` (commit `6f19525d`). Confirmed by reading the source, not in a browser. `file-tree` is fixed in `618ac717`, the other three in the commits of the table (specs only, not looked at in a browser).

The schema (`plugins/gen-ui/src/shared/genui/runtime/schema.ts`) accepts fields that `plugins/gen-ui/src/ui/components/node/` never reads, so a valid answer is drawn wrong and nothing warns.

| Type | Defect | Where |
|:--|:--|:--|
| `chart` (fixed, `513a5cfe`) | Only `data` is read. A chart with only `series`, which the schema allows, shows "No chart data"; `stacked` is ignored | `node.component.ts`, `chartData` |
| `file-tree` (fixed, `618ac717`) | Children of a folder are drawn as Gen UI nodes, not as files. A child without `type` is dropped; one with `type: 'file'` or `'dir'` becomes an unknown component | was `node.component.html`, `@case ("file-tree")`; now `plugins/gen-ui/src/ui/components/file-tree/` |
| `popover` (fixed, `841b9fe5`) | `trigger` and `placement` are ignored; it is always a `<details>` opened by click | `node.component.html`, `@case ("popover")` |
| `icon` (fixed, `a7805ec6`) | Only `check`, `x`, `close`, `heart` and `star` have a glyph; any other name draws `◆` | `node.component.ts`, `iconText` |

## Reproduce

Story `Pages/Workspace`, session "Gen UI components": `popover`, `icon`. The `chart` turn leaves `series` out on purpose; add it to see the failure.

## Expected

Each accepted field changes the drawing, or the schema stops accepting it. After the fix, add `series` and `stacked` to the `chart` turn of `src/ui/stories/pages/sessions/gen-ui-components.ts`.

## Resolution (2026-12-24)

Every row is fixed, checked by specs and not looked at in a browser.

- `file-tree`: `618ac717`.
- `icon`: `a7805ec6`, then `103d37fd` (names in another case, with separators, and `close`).
- `chart`: `513a5cfe`, then `03a47dc8` (`filter`, `palette` and the area with only `data`, eight colours, lone points listed).
- `popover`: `841b9fe5`, then `d1785e8d` (tap, Escape with two open).

What the library does not allow is in `TICKET-24-12-2026-07`; the fields of `table` still ignored are in the ticket "Gen UI table ignores sortField, details and the header sort".
