# DcfHarnessChatSkillRowComponent

`ngx-decaf-harness-chat-skill-row` shows one call of the `skill` tool in the chat: a borderless line (wand icon,
`Skill`, the skill name, chevron) that opens an `ngx-decaf-card` with the skill name in an `ngx-decaf-badge` and the text of the
skill in a monospace, scrollable block. The line and the block are those of `ui/theme/line.ts`, shared with the tool rows. `ngx-decaf-harness-chat-message` renders it for every `skill` part, also with `groupTools` on.

It replaced `ngx-decaf-chat-skill-row` of `src/ui/agent` (2026-12-23). `src/ui/harness/chat` is a temporary place:
the owner will move it to a plugin.

## Use

```html
<ngx-decaf-harness-chat-skill-row
  [name]="part.name"
  [status]="part.status"
  [toolInput]="part.input"
  [toolOutput]="part.output"
  [error]="part.error ?? null"
/>
```

| Name | Default | Purpose |
|:--|:--|:--|
| `name` | `'skill'` | Raw tool name; the title when the arguments name no skill |
| `status` | `'queued'` | `queued`, `running`, `succeeded` or `failed` |
| `toolInput` | `undefined` | Arguments of the call; `{ name }` names the skill |
| `toolOutput` | `undefined` | Result of the call: the text of the skill |
| `error` | `null` | Error text of a failed call |
| `open` | `false` | Initial state of the card |
| `toggle` | output | Emits each time the card opens or closes |

Plus the `IDecafComponent` members: `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`.

## Contracts

- The view comes only from the call (`skill-row.model.ts`), so a replayed conversation shows the same row.
- Without output the line is a disabled button, with no chevron and no card.
- While the call runs the name pulses, off with reduced motion. A failed call shows the first error line in place of
  the name; the card keeps the name in its chip. Both states also have a visually hidden text.
- The text block takes the focus, so the keyboard scrolls it.

## Gotchas

- Import nothing from `@harness/agent` here: `chat-message` of that entry imports this component by file, and the
  barrel would close a cycle. Types come from `../../../agent/types`.
- Use one of `name` / `nameError` and one of `body` / `bodyError`, never both on the same element.

## Test

```bash
NO_COLOR=1 npm run test:frontend -- '../ui/harness/chat/skill-row/*.spec.ts'
```
