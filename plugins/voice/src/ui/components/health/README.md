# health

`<ngx-decaf-harness-voice-health>` (`DcfHarnessVoiceHealthComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

What the chosen engine needs (`VOICE_ENGINE_CARDS`; the graphics libraries only with the acceleration on, or while one is missing), or one line when it needs nothing, each with its state in words and its repair: install, run with administrator rights, or a command to copy.

Read when drawn, once a second while an install runs, after installs, and once a change of the engine
(`backend`) or of the active Whisper model is saved. No other field reads it again (do not regress).

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
