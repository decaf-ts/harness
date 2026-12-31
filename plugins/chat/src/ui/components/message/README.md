# DcfHarnessChatMessageComponent

## What it is

`DcfHarnessChatMessageComponent` (`ngx-decaf-harness-chat-message`) renders one conversation turn. It supports
role-specific layout, timestamps, streamed and pending states, attachments, action chips and typed
message parts. Text is rendered as text; tool payloads are serialized for display and are never
interpreted as markup. The module is part of `@decaf-ts/harness-chat/ui` and is the renderer the
chat surface uses for every transcript entry.

## Consumer API

```html
<ngx-decaf-harness-chat-message
  [role]="message.role"
  [content]="message.content"
  [parts]="message.parts"
  [createdAt]="message.createdAt"
/>
```

| Name | Default | Purpose |
| --- | --- | --- |
| `role` | `assistant` | Selects role style and translated role name. |
| `content` | `''` | Plain text body when there are no structured parts. |
| `createdAt` | `null` | ISO timestamp shown in a `<time>` element. |
| `timestampMode` | `always` | Meta timestamp visibility: `always`, `hover` (hover/focus reveal), or `never`. |
| `attachments`, `parts`, `actions` | `[]` | Attachments, ordered typed parts, and action labels. |
| `streaming`, `pending` | `false` | Busy state, streaming label and caret. |
| `interrupted` | `false` | Answer cut short by a stop: shows the interrupted state label (`data-slot="interrupted"`, `data-interrupted="true"`). |
| `avatar` | `default` | Shows or omits the decorative role avatar. |
| `avatarIcon`, `roleLabel` | `null` | Overrides the icon name or translated role label. |
| `author` | `null` | Agent that wrote the answer in a room (`{ id, name, taskId? }`): draws its name line (`roleLabel` wins) and, with `taskId` and `canOpenTalk`, the `Open the conversation` button (`data-testid="chat-message-open-talk"`, `harness.workspace.tools.openTalk`) at the right end of the meta row (`theme.metaAction`). Without `author` no button is drawn and the markup is unchanged. |
| `sessionId` | `''` | GenUI action/provenance scope forwarded to every inline block. |
| `canOpenTalk` | `false` | Passed to both tool-row forms and gates the name-line conversation button, so an asked agent's conversation action is drawn only when the host offers it. |
| `openTalk` | output | Emits the task id of an asked agent from both tool-row forms and from the name-line button (`author.taskId`). |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | shared component defaults | Decaf component API. |

Public members: the computed values `hasParts`, `showsAttachmentList` and `avatarName`, and the
helper methods `asText`, `hasGenui`, `asAttachment`, `asTool`, `asReasoning`, `asCode`,
`hasReferences`, `isSkill`, `genuiContext`, `presentationSpec`, `trackPart` and `stringify` used by
the template.

Text, tool, attachment, reasoning and code parts render in input order. Reasoning and code blocks
delegate to their agent components. Attachments display their name, MIME type and size. Tool error
messages use `role="alert"`; expandable tool details retain native disclosure semantics and have a
visible keyboard focus indicator.

The meta timestamp visibility is configurable through `timestampMode` (`always` keeps the original output; `hover` hides it at rest and reveals it on `group/message` hover or focus-within; `never` hides it). The message article sets `aria-busy` while pending or streaming. Avatar art is hidden from
assistive technology, and the body can receive projected avatar and content slots. Theme tokens are
in `theme.ts`; every presentation class is a palette utility with its `dark:` pair.

### Structured parts

- `text` parts preserve streamed text and its streaming marker.
- `attachment` parts show a compact file chip.
- `tool` parts show the tool name, translated status, errors and optional input/output JSON, and pass `canOpenTalk` and `openTalk` to the tool row.
- `reasoning` parts delegate to the collapsible reasoning component.
- `code` parts delegate syntax highlighting and copy behavior to the code-block component.

When `parts` contains an attachment, the standalone `attachments` list is suppressed to avoid
duplicate files. When parts are absent, non-empty `content` is shown as a single paragraph; a
user-role content that carries references (`@path`, `@folder/`, `/skill`) renders through
`ngx-decaf-harness-chat-reference-text` instead, so file and folder mentions show as the typed
coloured links (opening a file in the Files tab, wrapping long paths) and a skill stays a pill,
while assistant text stays plain. A cyclic tool payload falls back to its string representation
instead of throwing.

## Behavior contracts

- `theme.state` carries the article state utilities: `user` (`flex-row-reverse`) and empty
  strings for `assistant`, `system`, `error`, `pending` and `active` (streaming), keyed by the
  same role/busy states; the article exposes `data-role`, `data-pending="true"` while pending and
  `data-streaming="true"` while streaming for styling and tests.
- `theme.bodyState` carries the body bubble treatment: `user` (primary wash and border), `system`
  (dashed neutral surface), `error` (error surface and text) and `pending` (`border-dashed`). The
  role entries are complete replacements for `theme.body` selected by the role; `pending` is the
  only additive entry (dashes the bubble border without lowering text contrast).
  `theme.rolePending` replaces `theme.role` while pending.
- `author` names the agent of a room answer in the meta row (`data-slot="role"`, `roleLabel` still wins). Its
  `taskId`, when present and `canOpenTalk` is true, adds `ngx-decaf-button` `type="button" fill="clear" size="small"`
  `data-testid="chat-message-open-talk"` in a `theme.metaAction` (`ml-auto`) wrapper; clicking it emits `openTalk`
  with the task id. A message without `author` renders exactly as before (no name, no button).
- `theme.toolState` carries the tool status accent (`succeeded`, `failed`, `running`); a `queued`
  call reads as `running`.
- The attachment and action chips use the harness tokens `--dcf-harness-color-warning` for the
  border and text over `--dcf-harness-bg-2` (`rounded-lg`), never an `amber-*` family or the
  `warning` palette scale.
- The tool JSON surface uses the `alias-code-bg` and `alias-code-text` tokens and follows the palette; the
  streaming caret pulses through `animate-pulse` and stops under `motion-reduce`.
- The dark palette class is synchronized from `NgxMediaService` and can be disabled per instance.
- Presentation lives only in `theme.ts` (palette utilities with `dark:` pairs); the stylesheet
  carries the `:host` box rule only.
- Structure is exposed through `data-slot` attributes (`avatar`, `meta`, `role`, `time`,
  `streaming`, `content`, `text`, `attachment`, `attachment-meta`, `tool`, `tool-header`,
  `tool-name`, `tool-status`, `tool-error`, `tool-details`, `tool-summary`, `tool-json`, `caret`,
  `attachments`, `actions`, `action-chip`); a streaming text part sets `data-streaming="true"`.
  The root carries the non-BEM `dcf-chat-message` hook.

## Gotchas

- Do not regress the `data-slot="text"`, `data-slot="action-chip"` and
  `data-slot="attachment"` hooks: the agent chat consumer and its spec select them. State is
  exposed through `data-role`, `data-pending`, `data-streaming`, `aria-busy` and `data-status`,
  never through BEM/state classes.
- Never combine two surface slots on one element: Tailwind resolves conflicting utilities
  (`bg-white` vs `bg-primary-50`) by compiled order, not markup order. The role entries of
  `bodyState` therefore replace `theme.body` instead of adding to it; only `pending`
  (`border-dashed`) is additive. Same rule for `rolePending`, which replaces `theme.role`.
- Tool content is serialized with `stringify`, never rendered as HTML; a `render_ui` tool result
  with a repaired spec goes through `ngx-decaf-harness-gen-ui-block`, not through an inline stand-in.
- The GenUI fence seam is chosen per text part (`hasGenui`); a plain text part must keep rendering
  the `p[data-slot="text"]` element the spec selects.
- Inline GenUI blocks take their base context from `genuiContext(part)` (`blockId = part.id`,
  `specId = ${part.id}:inline`); `ngx-decaf-harness-gen-ui-fence` suffixes `specId` with the fence segment
  index when a part has more than one GenUI fence, so every block keeps its own state and action
  identity.
- A skill tool part is delegated to `ngx-decaf-harness-chat-skill-row` and never renders the generic tool
  card. It always renders as its own row, never inside a folded tool group: with `groupTools` on it
  ends a running group (so it renders before, between and after groups) and is not counted in the
  group summary.

## Testing

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/message/*.spec.ts'
```

The spec proves the 25 delivered behavior tests (role classes, avatar modes, projections, part
rendering, attachment suppression, action chips, streaming/pending busy state, GenUI seams, focus
indicators), the dark palette reaction, the `elementClass` join and a named `expectSlotRendered`
walk over the 27 theme slots and every key of the `state`, `bodyState` and `toolState` maps.

## Conversation-body overrides

`DcfHarnessChatMessageComponent` accepts a `theme` input merged with `mergeTheme` and opt-in inputs that
reproduce the original DOM when left at their defaults: `showMeta` hides the avatar/role/timestamp
header, `hideReasoning` omits inline reasoning parts, `renderMarkdown` routes assistant text through
`ngx-decaf-harness-markdown` of the core plugin with the optional `markdownTheme` override, its code blocks through
`ngx-decaf-harness-chat-code-block` with `codeBlockTheme`, and
`groupTools` folds consecutive tool parts into a summary row while rendering each tool as a compact
row through `ngx-decaf-harness-chat-tool` with the optional `toolTheme` override. The extra theme slots
`textUser` and `toolGroup`/`toolGroupButton`/`toolGroupLabel`/`toolGroupChevron`/
`toolGroupChevronOpen`/`toolGroupList` restyle those states without changing default output.

The exported `formatMessageTimestamp` helper and the public `formatTimestamp(value, now?)` method
format timestamps as `HH:MM` (today), `Yesterday · HH:MM` (yesterday), a localized date and time
(older), or nothing for missing/unparsable values, using `component.agent.message.yesterday`.

## Markdown file links

Assistant Markdown rendered through `ngx-decaf-harness-markdown` passes `[linkHandler]="handleMarkdownLink"`.
A link to a file of the conversation's workspace opens it in the Files tab of the right panel, as an `@path`
mention does, and goes to its line when the link names one: an absolute path inside the workspace, a relative
path (`src/a.ts`, `./src/a.ts`), with `:12`, `:12:5` (column ignored) or `#L12`, `#L12-L20`; spaces and accents,
including percent-encoded addresses, are decoded. The workspace root comes from `HARNESS_WORKSPACE_PAGE`, which
each pane provides in the split view, so a click resolves against the workspace of the pane where it happened.
An absolute path outside the workspace, or a relative path that climbs above it, is refused with a warning
toast (`harness.chat.fileLink.outsideWorkspace`) and never navigates. `http(s)`, `mailto` and `#fragment` links
keep their native behavior. While the files plugin is off, a workspace file link prevents navigation and opens
nothing. The message only asks `resolveWorkspaceFileLink` of `@decaf-ts/harness/shared`, the
one owner of the file-link rule (`@decaf-ts/harness-plugin-sdk/utils`, re-exported by `@decaf-ts/harness/shared` and by gen-ui for its guard); the Markdown component itself knows nothing of chat, workspaces or panels.


## Workspace turn layout

The workspace chat renders each assistant message after that turn's `ngx-decaf-harness-chat-telemetry`
(`variant="turn"`) header and injected-context panel, so tool rows (via `groupTools` and
`ngx-decaf-harness-chat-tool variant="row"`) appear between the injected-context group and the reply
text, and the user message wrapper carries the navigation anchor attribute. No input or output
changed.
