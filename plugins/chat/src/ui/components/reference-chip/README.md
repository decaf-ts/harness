# DcfHarnessChatReferenceChipComponent

`ngx-decaf-harness-chat-reference-chip`: the chip over the Workspace composer for what a panel
attached to the next message (today the elements picked in the browser panel).

| Binding | Meaning |
|:--|:--|
| `label` | Chip text, already translated |
| `fullLabel` | Full target path carried by the title and the accessible names when `label` is short |
| `rows` | `{ name, code, page }` per entry |
| `removeRowEvent` | Zero-based row to drop |
| `removeEvent` | The always-visible remove button (X at the end of the pill, named "Remove {label}" / "Remover {label}") or Backspace / Delete on the chip: remove the chip whole |

The data lives in `DcfHarnessComposerInsertService` (`readReference` / `writeReference`, one per
session). The Workspace chat appends the block to the sent message and removes the chip once the
send succeeds. The list opens on hover, focus and click and closes on Escape.

The pill has `min-w-0 max-w-full`, the chip button shrinks and the label truncates (`min-w-0 truncate`)
inside the pill, so a long file name keeps the remove button on screen at 390 px. The title, the
chip's accessible name and the remove button's name carry `fullLabel` when given (the files writer
passes the whole path so two chips with the same file name in different folders stay distinct).
Both buttons have a `focus-visible:outline-solid` ring in the focus colour (`--dcf-harness-alias-border-focus`).

The remove button sits at the end of the pill, always visible (not only on hover, so touch works),
and copies the look of the staged-attachment pill button: a 24x24 px touch target with the same 12 px X drawing, the space between the label and the X matches the icon-label gap, and the space right of the X matches the space left of the icon (the attachment pill uses the same target and spacing). It emits `removeEvent` without
opening the chip (focus on it does not open the list) and the chat handlers move focus back to the
message box; the writer's `remove()` callback drops the chip from its store, so a reload does not
bring it back. File, folder, quote, browser pick and command chips all expose a remove button.

Contract: `reference-chip.component.spec.ts` and `reference-chip.stories.spec.ts`; stories in
`reference-chip.stories.ts`. Run with
`npm run test:frontend -- '../../../plugins/chat/src/ui/components/reference-chip/*.spec.ts'`.

## Several chips

The composer holds one chip per writer of a conversation (`writeReference(session, chip, writer)`;
the browser's pick list is writer `""`). A chip may name its `icon`, `open()` (clicking the chip)
and `remove()` (told when the chip is removed or sent). A chip with no rows shows no list.
