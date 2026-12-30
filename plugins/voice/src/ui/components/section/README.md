# Voice cards (`ngx-decaf-harness-voice-section`)

The cards of the voice settings, in one column with `gap-6`: health, recognition, models,
graphics card, microphone, shortcut. Models shows with Whisper or Parakeet, graphics card with
Whisper on a machine that has one (`VOICE_ENGINE_CARDS` of `shared`). No inputs: it reads
`DcfHarnessVoiceSettingsService`. While the plugin of the page is off only the card that holds its
switch row is drawn; the other cards and their routes wait until it is on.

```html
<ngx-decaf-harness-voice-section />
```
