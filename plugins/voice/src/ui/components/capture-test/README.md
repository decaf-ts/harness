# capture-test

`<ngx-decaf-harness-voice-capture-test>` (`DcfHarnessVoiceCaptureTestComponent`): the row "Test capture" of the
recognition card, right under the language. It has no card of its own.
No inputs: what it shows comes from the services of the section.

Records a sample with `DictationRun` and shows the text under the row, with the name of the engine that would be used
(`DcfHarnessVoiceSettingsService.engine`; after a test, the one that answered) and, while the browser takes the place of the chosen one,
the reason. Choosing another engine cancels a recording and clears the text. Escape and leaving the section release the microphone. With the browser engine a
microphone is opened only for the level, and the recognition uses the language of the application when none is chosen.
It has no way to the chat.

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
