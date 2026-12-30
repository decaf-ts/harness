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
    <ngx-decaf-harness-chat-message [content]="message.content" [role]="message.role" />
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
- `autoscroll` follows new content by scroll position, not by input events or timing. The component
  keeps the last `scrollTop` it wrote or accepted; the reader moved when the current one differs by
  more than half a pixel from that value, limited to the current floor
  (`scrollHeight - clientHeight`). Growth leaves the top alone and a lasting shrink limits it to the
  floor, so neither counts. An upward move stops following, by one pixel too; a downward one resumes
  within `scrollThreshold` of the end. Input that moves nothing (a wheel on an empty or short
  transcript, a wheel inside a nested scroll box, `Home` in a field) changes nothing. The `End` key
  inside the transcript scrolls to the newest message and resumes following, as the jump button
  does; a field inside the conversation and a modified `End` keep their own behaviour.
- Two layout effects move the top without the reader, and are kept out while following:
  - scroll anchoring is off (`overflow-anchor: none`); while the reader is scrolled up it stays on, so
    content that changes above does not move what is being read;
  - the `hold` box, invisible and out of the flow, keeps the scroll range wide enough for the current
    top. Content or a composer that shrinks to measure itself and grows back in one task (a Gantt
    chart, the autosize of the text area) therefore cannot pull the top up in between. A shrink that
    lasts is measured without the box before the next paint, so no empty room stays below the content.
- A `ResizeObserver` on the content wrapper and the transcript keeps a following transcript at the
  end when content changes after render (charts, images, fonts) or the transcript box shrinks
  (approval card, taller composer). The position is read before each write, so a move whose scroll
  event has not arrived yet still stops following. While scrolled up it never pulls the reader back
  and never marks unread; it accepts what scroll anchoring moved, which would otherwise look like the
  reader going down to the end.
- `unread` is raised only when the last message is assistant and its visible text arrives or
  grows (`streaming`/`pending` flags and non-text parts do not count). Reaching the end, clicking
  the jump button or calling `followLatest()` (every composer send path: direct send, retry and
  custom commands) clears the mark and resumes following. `scrollToPosition()`
  serves the turn navigation rail and decides from the landing: within `scrollThreshold` of the end
  the transcript follows, elsewhere it stops before the scroll starts, so growth cannot cancel it.
  A changed `sessionId` or a list with no surviving id (history load, session switch) lands at the
  end whatever the former position was, and resets both `scrolledUp` and `unread` without treating
  the history as unread; durable ids replacing live ids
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
- jsdom has no layout: the specs give the transcript a scroll box of their own (`layoutScroll`). A
  change of the scroll rules is checked in a browser too, with the Workspace story: open "Gen UI
  components" first, then switch between it and the other sessions.
- Do not remove the `relative` of the transcript: the `hold` box must scroll with it.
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
