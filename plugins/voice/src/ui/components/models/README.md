# models

`<ngx-decaf-harness-voice-models>` (`DcfHarnessVoiceModelsComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

Whisper and Parakeet models: download with progress and cancel, activate, remove after a confirmation (`VOICE_CONFIRM`). A model reads
as active only while its engine is chosen, and activating one chooses its engine.

Downloading a Whisper model while other Whisper models are installed first asks, in the harness modal, whether
they are removed when the new one is ready ("keep" sends no `replace`, closing downloads nothing). The removal
is the server's. While it waits for an old model in use, the models are read again (`removing`). When an install
or that wait ends, the settings are read again, as the active model may have changed.

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
