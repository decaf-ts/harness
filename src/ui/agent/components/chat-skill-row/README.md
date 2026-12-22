# DcfChatSkillRowComponent

## What it is

`DcfChatSkillRowComponent` (`ngx-decaf-chat-skill-row`) renders one `skill` tool invocation as a
compact line (skill icon, `Skill` title, separator and the skill name, or the first error line on
failure) with a keyboard-operable disclosure that opens a bounded `Instructions` card holding the
exact tool output. The view model is derived only from the durable call slice (name, status, input,
output, error), so replay renders the same row. It lives in the `agent` secondary entry and
`ngx-decaf-chat-message` renders it for `skill` tool parts, also when `groupTools` is on.

## Consumer API

```html
<ngx-decaf-chat-skill-row
  name="skill"
  [status]="part.status"
  [toolInput]="part.input"
  [toolOutput]="part.output"
  [error]="part.error ?? null"
  (toggle)="handleToggle($event)"
/>
```

| Name | Default | Purpose |
| --- | --- | --- |
| `name` | `'skill'` | Raw tool name, used as the title fallback. |
| `status` | `'queued'` | Tool status (`queued`, `running`, `succeeded`, `failed`). |
| `toolInput` | `undefined` | Raw tool arguments; a `{ name }` object names the skill. |
| `toolOutput` | `undefined` | Raw tool result (the injected instructions). |
| `error` | `null` | Optional error text for a failed call. |
| `open` | `false` | Controlled initial expanded state. |
| `toggle` | output | Emits every expanded/collapsed transition. |
| `className` | `''` | Caller classes joined to the root slot through `elementClass`. |
| `uid` | generated | Unique component instance id (`IDecafComponent`). |
| `locale` | `''` | Application locale (`IDecafComponent`). |
| `refreshing` | `false` | Whether the component is refreshing (`IDecafComponent`). |
| `enableDarkMode` | `true` | Whether the component follows the media service dark palette. |

Public members: `view` (computed `SkillRowView`), `summary` (computed: the skill name, or the first
error line in the error state), `expanded` (linked signal initialized from `open`), `running`
(computed, true in the `running` state), `contentId` (computed stable id derived from `uid`,
linking the trigger to the disclosure region) and the `setExpanded` / `onTrigger` methods. The view
model helpers live beside the component in `skill-row.model.ts` and are exported by the entry:
`resolveSkillRowView`, `resolveSkillName`, `resolveSkillInstructions`, `resolveSkillState`,
`firstLine` and the `SkillRowView`, `SkillRowInput` types.

## Behavior contracts

- The summary comes from the `name` member of the call arguments; a JSON string is parsed, a
  truncated JSON string falls back to its first raw line, and a missing name falls back to the raw
  tool name.
- The derived state is `running` for `queued`/`running`, `ok` for `succeeded` and `error` for
  `failed`. The left accent moves through `theme.state`: `border-l-primary-500` (running),
  `border-l-success-500` (ok), `border-l-error-500` (error) and `border-l-neutral-400` (stopped).
- While running, the summary carries `theme.highlight` (`animate-pulse` with
  `motion-reduce:animate-none`) and `data-running="true"`.
- In the error state the first error line (or the first line of the output when no error is given)
  replaces the name and uses `theme.nameError`; the row also renders a visually hidden translated
  status line (`agent.chat.skill.state.running` / `.error`).
- The trigger is an unstyled library `ngx-decaf-button`: Enter/Space activation and the
  `aria-expanded` / `aria-controls` pair are forwarded to its inner native button. The row is
  expandable only when the call produced output; otherwise the trigger is disabled and renders no
  chevron and no region.
- Expanding a settled row shows the `Instructions` card (`role="region"`, generated `contentId`,
  translated label and header): the header carries `agent.chat.skill.instructions`; the `<pre>`
  body renders the exact tool output (`view().instructions`) inside a max-height scroll container
  (`max-h-72 overflow-auto`); the card itself is capped at `260px`. In the error state the body
  uses `theme.bodyError`.
- Every user-visible string is translated through `AgentTranslateFallbackPipe` with the
  `agent.chat.skill.*` keys and English fallbacks (`Skill`, `Instructions`, the state name).
- The dark palette class is synchronized from `NgxMediaService` and can be disabled per instance.
- Presentation lives only in `theme.ts` (Tailwind utilities; colours from `var(--dcf-harness-*)`
  tokens); the stylesheet carries the `:host` box rule only.

## Gotchas

- Element hooks are `data-slot` attributes (`label`, `separator`, `name`, `status`, `chevron`,
  `instructions`, `instructions-header`, `body`) plus `data-running` and `data-error` on the
  summary; the trigger host carries `data-action="trigger"` and the root `data-testid="chat-skill-row"`.
- `skill-row.model.ts` is delivered behavior and stays byte-identical; the spec proves it, it does
  not invite edits. `resolveSkillState` never returns `stopped` today; the accent is kept for the
  declared view-state union and proven through a direct theme render.
- Two `ngx-decaf-chat-skill-row` instances never share a `contentId` (`uid`-derived), so the
  `aria-controls` target is unique per row.
- The trigger is disabled through the library `disabled` input (native button attribute) when there
  is no output; never replace it with a CSS-only class.
- Never combine `theme.name` and `theme.nameError` or `theme.body` and `theme.bodyError` on the
  same element: the template selects one of the pair.

## Testing

```bash
NO_COLOR=1 npm run test:frontend -- '../ui/agent/components/chat-skill-row/*.spec.ts'
```

The spec proves the view model helpers, `[C16]` the collapsed row (icon, `Skill` title, name,
running highlight, first error line on failure), `[C17]` the expanded `Instructions` card with the
exact output in its scroll container, `[C19]` mouse/Enter/Space toggling with `aria-expanded`, the
`IDecafComponent` signal members, the dark palette reaction and a named `expectSlotRendered` walk
over every theme slot and the four `state` accents.
