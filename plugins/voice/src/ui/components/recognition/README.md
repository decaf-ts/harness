# recognition

`<ngx-decaf-harness-voice-recognition>` (`DcfHarnessVoiceRecognitionComponent`): a card of Settings, Voice.
No inputs: what it shows comes from the services of the section.

Engine (with a warning badge while it does not know the language to recognise, and the reason while the browser takes its place), language, the test of the capture (`capture-test`), keywords, the three fields of the remote server (only for that engine) and the silence and noise of a recording. In the desktop app the browser engine is hidden and a stored `browser` choice shows why it is unavailable. The fields that not every engine uses show `engine-badges`. An emptied number is not sent.

Spec: `../../layout/VoiceLayoutModel.spec.ts`.
