# DcfHarnessChatPlanTableComponent

`ngx-decaf-harness-chat-plan-table` shows the todo list of the session as a numbered table with the state of each
step. `ngx-decaf-harness-chat-tool` draws it in the opened card of a `todo_write` or `todo_read` row, in place of the
JSON. It only draws: the data comes from the call.

## Use

```html
<ngx-decaf-harness-chat-plan-table [steps]="steps" />
```

| Name | Default | Purpose |
|:--|:--|:--|
| `steps` | `[]` | `ChatPlanStep[]` (`{ id, label, status }`), drawn in order and numbered from 1 |

Plus the `IDecafComponent` members: `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`. No outputs.

## Contracts

- `chatPlanSteps(name, input, output)` (`plan-table.model.ts`) maps a call: the result is the stored list and wins, the
  arguments of `todo_write` stand for a result that cannot be read. One entry without a text or with an unknown state
  gives `null` for the whole list, and the caller keeps its own rendering. Nothing is guessed: no priority, owner or state.
- `status` is `pending`, `in_progress` or `completed`; each row carries it as `data-status`.
- An empty list draws a text with `role="status"` and no table.
- It sits inside a card: no surface, border or radius of its own. The state label has no fill and no muted colour, so
  it stays at 4.5:1 or better in every theme preset; the counter is a chip like the others of the chat, in the normal
  text colour for the same reason (the spec computes both).
- Test hooks: `chat-plan-table`, `chat-plan-count`, `chat-plan-step-<index>`, `chat-plan-state-<index>`, `chat-plan-empty`.
- The native `<table>` (caption and `th scope="col"`) stays: the rows do not fit the model-driven `ngx-decaf-table`.

## Texts

`harness.chat.plan.*`: `title`, `step`, `stateLabel`, `state.<status>`, `empty`. The library catalog has them; the
application replaces `title` (the library one says "prioritized", which the data does not) and `empty`.

## Tests

`npm run test:frontend -- '../../../plugins/chat/src/ui/components/plan-table/*.spec.ts'`
