# DcfHarnessChatMessageActionsComponent

`DcfHarnessChatMessageActionsComponent` renders message actions according to the author role and explicit capability overrides. It copies text, rolls back or forks from an assistant message, emits vote changes, and requests edits or deletion. Every control — including the overflow trigger and its menu items — is the shared library button; the decorative symbols continue to use the agent icon component.

## Usage

```html
<ngx-decaf-harness-chat-message-actions
  [messageId]="message.id"
  [role]="message.role"
  [copyText]="message.content"
  (voteChange)="saveVote($event)"
  (edit)="editMessage($event)"
  (deleteMessage)="deleteMessage($event)"
/>
```

## Inputs and outputs

| Name | Default | Purpose |
| --- | --- | --- |
| `messageId` | `''` | Message id attached to emitted changes. |
| `role` | `assistant` | Role-based default action capabilities. |
| `copyText` | `''` | Text copied and emitted. |
| `running` | `false` | Disables every action while a response streams. |
| `vote` | `null` | Initial `up` or `down` vote. |
| `canCopy`, `canVote`, `canEdit`, `canDelete` | `null` | Optional capability overrides. |
| `canRollback`, `canFork` | `null` | Capability overrides for the labeled assistant actions; assistant messages allow both by default. `canRollback: false` renders Roll back disabled. |
| `persistent` | `false` | Marks the action bar persistent (`data-persistent="true"` on the root). |
| `actionsMode` | `always` | Action bar visibility: `always`, `hover` (hover/focus reveal), or `never`. |
| `copy`, `voteChange`, `edit`, `deleteMessage` | — | Emit copied text, vote changes, or message ids. |
| `rollback`, `fork` | — | Emit the assistant message id for "Roll back to here" and "Fork". |

The component uses `role="toolbar"`; each button has a translated accessible name mirrored as a kit tooltip (`[ngx-decaf-tooltip]`, with `limit: 0`), and pressed state where applicable. The overflow trigger and menu items carry their ARIA role, `aria-expanded`/`aria-haspopup` and `data-action` on the inner native button through `HarnessInnerAriaDirective`; destructive menu items also expose `data-destructive`. Escape closes the open overflow menu from the trigger or any menu item, consumes the event while the menu is open (`preventDefault` and `stopPropagation`, so an enclosing modal or a running turn does not react to that Escape) and returns focus to the trigger; with the menu closed, Escape is left alone so a second Escape still closes an enclosing modal. Keyboard focus and target size come from the theme classes in `theme.ts`. Clipboard failures still emit the copy event. A temporary copied state resets after two seconds, and its timer is cleared on destroy.

Translation keys are under `component.agent.messageActions` for the toolbar and each action.

## Role defaults

- Assistant messages offer copy, vote and delete; "Roll back to here" and "Fork" are icon+label buttons beside copy, with translated labels (`component.agent.messageActions.rollback`, `.fork`) and accessible names. Roll back is disabled when `canRollback` is `false`; Fork stays enabled unless `canFork` is `false`.
- User messages offer copy, edit and delete.
- System and error messages offer delete by default.
- Each nullable `can*` input overrides only its matching role default.
- When `running` is true, all actions are disabled and every handler returns without emitting.
- An existing vote initializes the pressed state; selecting it again clears the vote.

The component reports intent only. Its consumer decides whether an edit or deletion is allowed and persists the resulting state.

## Theme and copy label overrides

`theme` accepts a partial `IChatMessageActionsTheme` merged by `mergeTheme`; the `visibility` map holds one class string per `actionsMode` value (`always`, `hover`, `never`) and `actionsMode` selects it. The default `always` output is unchanged, while `hover` adds opacity-0 until `group/message` hover/focus-within (plus self hover/focus-within) and `never` hides the bar. `copyLabelKey`
overrides the copy action's translated accessible name (for example
`component.agent.message.copy_user` or `component.agent.message.copy_assistant`). The copy control
exposes `data-copied="true"` while its two-second copied state is active; clipboard rejection still
lets the state settle and emits `copy`.
