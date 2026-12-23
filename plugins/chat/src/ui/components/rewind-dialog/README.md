# DcfHarnessChatRewindDialogComponent

`ngx-decaf-harness-chat-rewind-dialog` is the question asked before "Roll back to here", in `ngx-decaf-harness-modal`.
It only asks: `ngx-decaf-harness-chat` runs the rewind.

## Use

```html
<ngx-decaf-harness-chat-rewind-dialog
  [open]="asking()"
  (openChange)="$event || cancel()"
  [busy]="rewinding()"
  [reply]="replyText()"
  (confirmEvent)="rewind()"
/>
```

| Name | Default | Purpose |
|:--|:--|:--|
| `open` | `false` | Two-way; Cancel, Escape, the mask and the close button write `false` |
| `busy` | `false` | The rewind runs: both buttons are disabled, the destructive one shows a spinner, and nothing closes the window |
| `reply` | `''` | Text of the chosen reply; its start is quoted, as text, under "Chosen reply" |
| `confirmEvent` | output | The user confirmed; never emitted while `busy` |

Plus the `IDecafComponent` members: `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`.

## Contracts

- Cancel has the first focus; the destructive button is last. Both keep the default control height of the library.
- One text covers every reply: what was saved is kept, the rest of a stopped reply is lost. The quote promises nothing.
- Texts: `rewind.confirm.*`. Test hooks: `rewind-dialog`, `-facts`, `-reply`, `-cancel`, `-confirm`.

## Tests

`npm run test:frontend -- '../../../plugins/chat/src/ui/components/rewind-dialog/*.spec.ts'`
