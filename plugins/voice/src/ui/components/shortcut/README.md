# shortcut

`<ngx-decaf-harness-voice-shortcut>` (`DcfHarnessVoiceShortcutComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

Takes a function key, F1 to F24, pressed in the field. Tab and the modifiers pass. "Shortcut mode" chooses between press to
start and stop (`toggle`, default) and hold to talk (`hold`). Restoring puts back F8 and `toggle`.

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
