# notes

`DcfHarnessDummyNotesComponent` (`ngx-decaf-harness-dummy-notes`): the card of a list of records, one `DummyNote` for each row.
Add on the first row, delete with the button of a row, and an empty state while there is none.

| Input | Value |
| --- | --- |
| `theme`, `className` | override of `theme.ts`; classes on the card |

- Made of `ngx-decaf-harness-settings-card`, `-item` (with `harnessSettingsRowTheme`), `-rows` and `-empty`.
- A delete asks first: `../delete-dialog`. After it the focus goes to the next row (`focusAfterDelete`).
- Every request answers the whole list, which is what is drawn. One at a time: the buttons are off meanwhile.
- A refused change says why under the list, and the text typed stays. A failed read has Retry.
- The server is reached through `../../transport/notes.transport.ts`.

Spec: `notes.component.spec.ts`.
