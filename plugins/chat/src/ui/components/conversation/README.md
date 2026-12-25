# DcfHarnessChatConversationComponent

## What it is

`DcfHarnessChatConversationComponent` (`ngx-decaf-harness-chat-conversation`) renders the scrollable transcript,
empty message, scroll-to-bottom action, and markdown download action. Messages themselves are
projected content, so the consumer chooses the message component.

## Consumer API

Import `DcfHarnessChatConversationComponent` from `@decaf-ts/harness-chat/ui` and project message
components into its content. Use `chatConversationEmpty` for optional content inside the empty
state.

```html
<ngx-decaf-harness-chat-conversation [messages]="messages()" [running]="running()">
  @for (message of messages(); track message.id) {
    <ngx-decaf-harness-chat-message [message]="message" />
  }
</ngx-decaf-harness-chat-conversation>
```

Signal inputs: `messages`, `sessionId`, `running`, `autoscroll`, `downloadFilename`, `downloadTitle`,
`downloadText`, `downloadEnabled`, `emptyMessage`, `showEmptyMessage`, `scrollThreshold`.
The `download` output emits the filename and the generated markdown.
`className`, `uid`, `locale`, `refreshing`, and `enableDarkMode` implement `IDecafComponent`.

## Behavior contracts

- The transcript is an `aria-live="polite"` log (`role="log"`, `aria-relevant="additions"`) and
  reflects the streaming state in `aria-busy`.
- The empty state renders while `isEmpty()` is true (no messages and not running); the projected
  `chatConversationEmpty` slot sits above the optional default message.
- `autoscroll` follows new content by scroll position, not by input events or timing: every own
  write records the new `scrollTop`; a reader move is a `scrollTop` difference from the smaller of
  that known top and the current floor (`scrollHeight - clientHeight`), so content growth never
  counts as a move and a shrink's clamp matches the floor. An upward reader move stops following
  (even by one pixel during streaming); a downward move resumes only when the reader is back
  within `scrollThreshold` of the end. Input that moves nothing (a wheel on an empty or short
  transcript, a wheel inside a nested scroll box, `Home` in a field) changes nothing. Before each
  own pin the position is sampled, so a move whose scroll event has not arrived yet still stops
  following. A `ResizeObserver` on the content wrapper and the transcript keeps a following
  transcript at the end when content grows after render (charts, images, fonts) or the transcript
  box shrinks (approval card, taller composer); while scrolled up it never pulls the reader back
  and never marks unread. Reader input on the transcript (wheel, touch, pointer, keys) holds own
  writes for the rest of the frame so a native scroll can land before it is sampled; the input
  alone never changes follow state.
- `unread` is raised only when the last message is assistant and its visible text arrives or
  grows (`streaming`/`pending` flags and non-text parts do not count). Reaching the end, clicking
  the jump button or calling `followLatest()` (every composer send path: direct send, retry and
  custom commands) clears the mark and resumes following. `releaseFollowing()` lets the turn
  navigation rail own the scroll before its jump scrolls, so streaming growth cannot pin it back.
  A changed `sessionId` or a list with no surviving id (history load, session switch) resets both
  `scrolledUp` and `unread` without treating the history as unread; durable ids replacing live ids
  in the same session keep state.
- The jump button renders in flow at the right edge above the composer: stacked arrow
  (`chevron-down`) and unread dot, and the kit `dots` glyph stacked in the same box with the
  accent colour and a pulse that is present only while `running()`. The accessible name reflects
  each state (`new_messages_jump_to_latest`, `answering_jump_to_latest`).
- `handleDownloadTranscript` emits `{ filename, markdown }`: `downloadText` wins over the
  `agentChatTranscriptMarkdown` generation of `messages`, and the object URL is revoked after the
  download click.
- `theme.ts` owns utility classes and state variants. SCSS only defines host sizing.

## Gotchas

- The scroll affordance and the download toolbar are separate states: `downloadEnabled=false`
  removes the toolbar, while the scroll button is driven by `scrolledUp()`.
- The transcript scroll flow is unchanged from upstream: the tests drive `scrollTop`/`scrollHeight`
  manually because the browser layout is not exercised in unit tests.
- When `URL.createObjectURL` is unavailable the download still emits the payload; only the anchor
  click is skipped.
- Every user-visible string resolves through a `component.agent.conversation.*` translation key in
  both `en` and `pt`; this component adds no hard-coded label.

## Testing

```bash
npm run test:frontend -- '../../../plugins/chat/src/ui/components/conversation/*.spec.ts'
```

The spec preserves the upstream test titles and proves the signal inputs, the empty and scroll
states, the transcript export, the dark palette, the library controls, the accessibility contract
and every theme slot by name through the DOM.

## Theme and empty-state overrides

`theme` accepts a partial `IChatConversationTheme` merged by `mergeTheme`, letting a host make the
root transparent, adjust transcript padding/gap, restyle the scroll affordance (`scroll`,
`scrollHost`, `scrollIcon`, `scrollArrow`, `scrollDots`, `unreadDot`) and the observed content
wrapper (`content`). `scrollLabel`
overrides the scroll-to-bottom accessible name (the workspace passes
`component.agent.conversation.jump_to_latest`), `showEmptyMessage` hides the default empty copy,
and `downloadEnabled` turns off the download toolbar. Projected empty content is still matched by
the `ngx-decaf-harness-chat-greeting, [chatConversationEmpty]` selector, so wrap projected content in an
element carrying `chatConversationEmpty` when it needs extra layout.


## Workspace fill layout

In the workspace chat the conversation root stays `h-full min-h-0` / `flex-1` inside a
parent-relative fill column (`h-full min-h-0`), so `[data-slot="transcript"]` is the only
vertical scroller and the composer, footer and turn navigation rail stay fixed around it; the
transcript carries the `data-nav-id` anchors on user message wrappers used by the navigation
rail. No input or output changed.
