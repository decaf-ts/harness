# DcfHarnessComposerReferenceChipComponent

`ngx-decaf-harness-composer-reference-chip`: the chip over the Workspace composer for what a panel
attached to the next message (today the elements picked in the browser panel).

| Binding | Meaning |
|:--|:--|
| `label` | Chip text, already translated |
| `rows` | `{ name, code, page }` per entry |
| `removeRowEvent` | Zero-based row to drop |
| `removeEvent` | Backspace or Delete on the chip: remove it whole (no button) |

The data lives in `DcfHarnessComposerInsertService` (`readReference` / `writeReference`, one per
session). The Workspace chat appends the block to the sent message and removes the chip once the
send succeeds. The list opens on hover, focus and click and closes on Escape.

Contract: `harness-composer-reference-chip.component.spec.ts`, run with
`npm run test:frontend -- '../../../src/ui/harness/workspaces/harness-composer-reference-chip/*.spec.ts'`.

## Several chips

The composer holds one chip per writer of a conversation (`writeReference(session, chip, writer)`;
the browser's pick list is writer `""`). A chip may name its `icon`, `open()` (clicking the chip)
and `remove()` (told when the chip is removed or sent). A chip with no rows shows no list.
