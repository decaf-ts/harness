# notes

`DcfHarnessDummyNotesComponent` (`ngx-decaf-harness-dummy-notes`): the card of a list of records, one `DummyNote` for each row.
Add on the first row, delete with the button of a row, and an empty state while there is none.

- Made only of settings parts of the core: `card` (which draws the wait, and a list that could not be read), `item`, `rows`, `empty` and
  `delete-dialog`. No class of its own, so no `theme.ts`.
- `../../handlers/notes.handler.ts` reads and changes the list. The component asks with `submit` and draws `values`, `error`, `busy`
  and `on`; the text typed leaves the field only when `submit` says it was saved. A change that failed shows over the page, with Retry.
- `locked` is the one line for a plugin that is off: the list shows its empty state, disabled, and nothing is asked.
- After a delete the focus goes to the next row (`focusAfterDelete`).

Input: `className`, on the card. Spec: `notes.component.spec.ts`.
