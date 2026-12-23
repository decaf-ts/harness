# mic-button

`<ngx-decaf-harness-voice-mic-button>` (`DcfHarnessVoiceMicButtonComponent`): the working
microphone button the voice plugin puts in the composer microphone seat
(`chat-region.composer.microphone`, host `ngx-decaf-harness-workspaces-chat`). It wraps
`ngx-decaf-harness-chat-mic-button` (`@decaf-ts/harness-chat/ui`), which is always disabled when no plugin fills
the seat.

## Behaviour

- Polls `GET /voice/status` once a second; the phase, the `enabled` flag, the engine
  availability and the shortcut key all come from that answer.
- Click (or the configured key) starts the recording; the next click (or the next press, or
  the release of a key held down for at least 500 ms) stops it and puts the transcript in the
  composer at the caret through `DcfHarnessComposerInsertService` (`@harness/ui`). The message
  is never sent.
- Escape cancels a recording, also while it is still starting.
- The key listener is a capture listener on `document`, owned by this component: it dies with
  it, so no conversation on the screen means no listener. Events from the button itself are
  left to its click, so a shortcut of `Space` does not double-fire.
- The tooltip is the accessible name: the phase, or `voice.mic.error` plus the failure reason.
- The transcript text is never stored: it goes to the composer and to `transcriptEvent`.

## Inputs

`apiBaseUrl`, `apiToken` (both forwarded by the seat), `className`, `uid`, `locale`,
`refreshing`, `enableDarkMode`, `theme` (slots `root`, `recording`, `transcribing`; the live
states are merged into the chat button's `theme.enabled` slot).

Spec: `mic-button.component.spec.ts`. The states of the disabled button without the plugin are
proved in the chat component spec (`plugins/workspaces/src/ui/components/chat/chat.component.spec.ts`).
