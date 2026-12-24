# microphone

`<ngx-decaf-harness-voice-microphone>` (`DcfHarnessVoiceMicrophoneComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

Input device with its level (8 bars, lit by `min(8, ceil(level * 40))`, read every 50 ms), volume (25% to 400%) and filters.
While the card is looked at it keeps the chosen microphone open without recording (`VoiceRecorder.preview`), which asks the
permission and gives the names; another microphone is opened only when the chosen one changes, and the volume changes the open one.
It is released when the card goes, the tab is hidden or another route is shown. A denied permission, no microphone or a page
without HTTPS show their text under the list. With the recognition of the browser (chosen, or in the place of the chosen engine) it says that
microphone, volume and filters do not apply. Each of its rows shows `engine-badges`. The engine used comes from
`DcfHarnessVoiceSettingsService.engine`.

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
