# mic-button

`<ngx-decaf-harness-voice-mic-button>` (`DcfHarnessVoiceMicButtonComponent`): the working
microphone button the voice plugin puts in the composer microphone seat
(`chat-region.composer.microphone`, host `ngx-decaf-harness-workspaces-chat`). Idle, it is
`ngx-decaf-harness-chat-mic-button` (`@decaf-ts/harness-chat/ui`), which is always disabled when no plugin fills
the seat; recording, the `capture-bar`; transcribing, four small bars.

## Behaviour

- Asks `GET /voice/status` when drawn, before each recording, after a failure and after a change of
  the settings or of the language of the application. It records with `resolved`.
- A press or the configured key records the microphone of the browser (`DictationRun`); the next
  press, a press on the row, silence or 600 seconds end it. The whole recording goes to the server in one request.
- `shortcutMode` `toggle`: how long the key is held changes nothing. `hold`: letting the key go
  ends the recording; let go while the microphone is still opening, nothing is recorded. The button
  is always press to start, press to stop.
- Escape, leaving the window, hiding the tab and opening another conversation cancel a recording,
  never an opening or a transcription; an open dialog, menu or list keeps Escape.
- While it records it sets `workspaceComposerMicExpanded`, so the chat hides its other controls.
- The text goes where the caret was (`DcfHarnessComposerInsertService`). With another
  conversation open it is kept and the button is "Insert here". The message is never sent.
- The tooltip is the accessible name: why it is off or failed, or why the browser takes the place
  of the chosen engine. A live region says the state.
- The sentence of an engine that failed stays, in the tooltip and the live region, until a status
  asked after the failure answers without `fallback`, or the next press. A request that is pending or
  fails keeps it (do not regress). Other errors stay until the next press.
- Going to another page (a change of path) cancels an opening or a recording, also in a page the router keeps behind.
- The key listener is a capture listener on `document`, owned by this component.

## Inputs

`apiBaseUrl`, `apiToken` (both forwarded by the seat), `focused` (forwarded by the seat, default
`true`: the key starts a dictation only while the chat of the button has the focus), `className`, `uid`, `locale`,
`refreshing`, `enableDarkMode`, `theme` (slots `root`, `busy`, `busyBars`, `busyBar`, `insert`).
Output: `transcriptEvent`, the text of each recording.

Spec: `mic-button.component.spec.ts`. The row and the disabled button without the plugin are
proved in the chat component spec (`plugins/workspaces/src/ui/components/chat/chat.component.spec.ts`).
