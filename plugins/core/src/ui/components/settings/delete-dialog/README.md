# delete-dialog

`DcfHarnessSettingsDeleteDialogComponent` (`ngx-decaf-harness-settings-delete-dialog`): the question before an item of a settings
list is deleted, in `ngx-decaf-harness-modal`. It only asks: the list deletes on `confirmEvent` and closes it.

```html
<ngx-decaf-harness-settings-delete-dialog
  title="x.confirm.title" text="x.confirm.body" confirmLabel="x.confirm.delete" [name]="asking()?.name ?? ''"
  [open]="!!asking()" (openChange)="$event || asking.set(null)" [busy]="busy()" (confirmEvent)="remove()"
/>
```

| Name | Value |
| --- | --- |
| `title`, `text`, `confirmLabel` | translation keys: the question, what is lost, the button that deletes |
| `name` | the item, shown as given |
| `open` | two-way; Cancel, Escape, the mask and the close button write `false` |
| `busy` | the delete runs: both buttons are off and nothing closes the window |
| `confirmEvent` | the user confirmed; never while `busy` |
| `theme`, `className` | override of `theme.ts`; classes on the frame |

Cancel has the first focus and the destructive button is last. After a delete, `focusAfterDelete` puts the focus on the next row.

Spec: `delete-dialog.component.spec.ts`.
