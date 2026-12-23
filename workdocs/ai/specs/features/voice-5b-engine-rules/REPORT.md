# Voice 5b: implementation report

Branch `voice-microphone`. Code commits `1b8b9826` (order), `bace56e0` (whole recording), `83229be8` (screen),
`676aa4e4` (engine name after "Automatic" changes, root docs). Proofs at `676aa4e4`: 16 pass, 0 fail (`proofs.md`).

## What changed and why

| File | Change |
| --- | --- |
| `plugins/voice/src/backend/engines/resolver.ts` | `AUTO_ORDER`: for-os, Whisper, Parakeet, remote, browser (AD-086) |
| `plugins/voice/src/shared/models/VoiceSettings.ts` | `maxRecordingSeconds` gone; `VOICE_PIECE_SECONDS`, `VOICE_FOR_OS_MAX_SECONDS = 30 - 1`, `VOICE_MAX_SECONDS_LIMIT`, `VOICE_MAX_RECORDING_BYTES`, `VOICE_OPTION_ENGINES` |
| `plugins/voice/src/shared/audio/cut.ts` | longest piece is an option; the quietest moment is looked for in its last 5 seconds |
| `plugins/voice/src/backend/services/VoiceTranscriptionService.ts` | takes a whole recording, cuts for the engine that really runs, keeps its pieces together in the queue, stops before the next piece on a cancel, joins the texts |
| `plugins/voice/src/backend/http/VoiceTranscriptionController.ts` | raw body, `415`/`413`/`400` |
| `src/backend/server/bootstrap.ts` | `isRawBodyRequest` lets `POST /voice/transcriptions` in |
| `plugins/voice/src/backend/engines/{wav,worker,remote,for-os}.ts` | 120 s or two times the recording; for-os had no time limit and has one now |
| `plugins/voice/src/backend/services/{VoiceSettingsService,VoiceService}.ts` | the field leaves validation and `limits` |
| `plugins/voice/src/ui/{transport/voice.client.ts,helpers/dictation.ts}` | one raw request, one more try; no cuts, join or `missed` in the browser; ends at 600 s |
| `plugins/voice/src/ui/components/capture-test/*` (new `theme.ts`) | a row of the recognition card, under the language |
| `plugins/voice/src/ui/components/engine-badges/*` (new) | badges under the text of a row, one phrase for a screen reader |
| `plugins/voice/src/ui/services/settings.service.ts` | `engine`: the chosen one, or what the server resolves for "Automatic"; asked in one place |
| `plugins/voice/src/ui/components/{recognition,microphone,mic-button}/*`, `layout/VoiceLayoutModel.ts`, `i18n/{en,pt}.json` | the screen; unused texts gone |
| `PARITY.md`, `README.md`, `workdocs/5-HowToUse.md`, `plugins/voice/{README.md,AGENTS.md}`, component READMEs | current behaviour |

## DSH lines

| Behaviour | DSH `src/tools/voice` |
| --- | --- |
| One recording, one request | `client/MicButton.tsx` `stop` (151-169), `client/MicTest.tsx` `stop` |
| Only the sherpa engine gets a cut recording; Whisper gets it whole | `host/voice.ts` `runLocal` (313-363) |
| Cut at the quietest 100 ms of the last 5 seconds | `host/sherpa.ts` `splitAtSilence` |

## Review fixes

`engineTimeoutMs` answers whole milliseconds (remote recordings over 60 s failed); under "Automatic" a `504` of a
local engine (for-os, Whisper, Parakeet: one line) leaves it out; a model of for-os that gets ready after the call was
given up is closed; `N3` has sound at the cuts; with only the browser left the `409` says what failed; `600` comes
from the constant. Proofs run again, see `proofs.md`.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: a for-os call that times out is abandoned, not killed (it runs in the server
  process), so it may still be preparing when the next recording starts (its model is closed once ready) vs keeping the queue blocked until it ends.
- DECISION FLAGGED FOR REVIEW: `remote.ts` sends with `node:http`/`node:https` vs keeping `fetch`. `fetch` of Node
  stops waiting for the answer at 300 s, so a recording over 150 s could not get the time of C7. No dependency added.
- DECISION FLAGGED FOR REVIEW: one time budget for all pieces of a recording, a new one for each engine "Automatic"
  tries vs a budget for each piece. The `timeoutMs` test seam is now the least time, no longer the whole time.
- DECISION FLAGGED FOR REVIEW: a test that is recording is cancelled when the user chooses another engine; when
  "Automatic" only resolves differently, the recording goes on and the name of the last test is dropped.
- DECISION FLAGGED FOR REVIEW: `tests/unit/server/voice-raw-body.test.ts` (path and command of C6) boots the built
  `lib` and plugin, as the route tests of the files plugin do, so it needs `npm run build` and the voice build first.
- DECISION FLAGGED FOR REVIEW: files outside the voice plugin changed: `src/backend/server/bootstrap.ts` (door 1),
  `plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` (the field in a fake status),
  `tests/integration/server/voice-transcriptions.test.ts`, `README.md`, `workdocs/5-HowToUse.md` (old limit and order).

For the owner to know: for-os is first under "Automatic" also with Portuguese, which its model does not list
(C1, AD-086).

## Tests of older specs changed

| Test | Why |
| --- | --- |
| `voice-transcription.test.ts` C23, C24 | the new order; C24 now makes Whisper fail (`failWhisper` in the fake engine) |
| `voice-settings.test.ts` defaults, refusals, C1, C2 | the field does not exist |
| `voice-engine-for-os.test.ts` | the field left `VoiceEngineInput` |
| `support.ts` | `piece()` gives raw samples; the fake engines log the seconds they got |
| `voice-transcriptions.test.ts` C26, C29, C30 | raw body, `limits` without the field, "Automatic" may now be for-os (C26 no longer asks it) |
| `dictation.spec.ts` C22, C24 | the limit part became `N8`; "loses only the piece that failed" became `N5` |
| `mic-button.component.spec.ts` C9, C13, M12, M20 | silence in place of the field; no missed parts; the limit is 600 s |
| `VoiceLayoutModel.spec.ts` C1, C4, C6, C9 | six cards; the field left the form and the texts |

## Proofs

See `proofs.md`. Also run: `tests/integration/server/voice-transcriptions.test.ts` 4/4; `tests/unit/structure`
118/119, usage `C48` fails (it fails on the base too, not re-measured here); lint of the changed TypeScript files;
`npm run build` and `npm run build:plugins` at the last code commit.

## Not verified

No browser, real microphone, real engine or model, real remote server, answer longer than 300 s, or look of the
screen (light, dark, narrow). The owner validates in the browser.

## Documented symbols

`VOICE_MAX_SECONDS_LIMIT`, `VOICE_MAX_RECORDING_BYTES`, `VOICE_FOR_OS_MAX_SECONDS`, `VOICE_PIECE_SECONDS`,
`VOICE_OPTION_ENGINES`, `cutAtPauses`, `engineTimeoutMs`, `SpeechWorker.transcribe`, `RemoteRequest.timeoutMs`,
`transcribeRemote`, `transcribeWithForOs`, `VoiceTranscriptionService` and its `transcribe`,
`VoiceTranscriptionController`, `DcfHarnessVoiceEngineBadgesComponent`, `voiceCaptureTestTheme`,
`DcfHarnessVoiceSettingsService.engine`, `VoiceTransport.transcribe`, `DictationRun.stop`.

## Tokens

- Implementer: not available.
