# Voice 5c: implementation report

Branch `voice-microphone`. Code commits `9b90e712` (server), `db2a639c` (screen and docs) and `80a8caa9` (tooltip after a
failure, root docs). Proofs at `80a8caa9`: 13 pass, 0 fail (`proofs.md`). `9b90e712` alone does not typecheck the frontend:
the screen lost `auto` in the next commit.

## What changed and why

The voice engines have no automatic mode. The chosen one is used, or the browser with the reason (AD-087).

| File | Change |
| --- | --- |
| `plugins/voice/src/shared/models/VoiceSettings.ts` | `auto` gone from `VoiceBackend`, options and default (`native`); for-os first in the list; `VOICE_FOR_OS_LANGUAGES`; `fallback` in the status |
| `plugins/voice/src/backend/engines/resolver.ts` | `{ resolved, fallback?, engines }` for a row and a locale; `localeOf`; for-os reasons `noForOs`, `noFfmpeg`, `noPortuguese`, `noLanguage`; no `AUTO_ORDER`, no key question |
| `plugins/voice/src/backend/services/VoiceTranscriptionService.ts` | one engine, no loop; a local engine that answers 503 or 504 is left out, and the next request repeats its reason |
| `plugins/voice/src/backend/services/VoiceHealthService.ts` | `ffmpeg()`: the check of the health row, used by the resolver too |
| `plugins/voice/src/backend/services/{VoiceSettingsService,VoiceService}.ts`, `bundle.ts` | stored `auto` read as `native`; `assertRemoteEndpoint` gone; locale and `fallback` in the status |
| `plugins/voice/src/backend/http/{VoiceController,VoiceTranscriptionController}.ts` | `?locale=` |
| `plugins/voice/src/ui/transport/voice.client.ts` | `locale` read at each call, only for status and transcriptions |
| `plugins/voice/src/ui/services/settings.service.ts` | one question for `engine` and `fallback`, after each saved change, install or change of language; no second save of the remote engine |
| `plugins/voice/src/ui/components/{mic-button,capture-test,recognition}/*`, `i18n/{en,pt}.json` | reason under the choice, in the test and in the tooltip; "Automatic", "transcribed by" and the unusable-engine error gone |
| `PARITY.md`, `plugins/voice/{AGENTS.md,README.md}`, component READMEs | current behaviour |

Outside the voice plugin, each a DECISION FLAGGED FOR REVIEW: `README.md` and `workdocs/5-HowToUse.md` (they still
described "Automatic"), `plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` (`auto` in a fake status),
`tests/integration/server/voice-{transcriptions,routes}.test.ts`, `PARITY.md`.

`bootstrap.ts`, `@decaf-ts/for-os`, the DSH, `upstream/` and the library were not touched.

## Tests of older specs changed

| Test | Why |
| --- | --- |
| `voice-transcription.test.ts` C23, C24, N1, N2, "says what failed when only the browser is left" | removed: automatic mode (N1 and N2 superseded; the message is now in P4) |
| `voice-transcription.test.ts` C28, N7 | a setting is saved after a 503 or 504 of for-os, which is now left out |
| `voice-transcription.test.ts` R1 | emptied the address with `backend: "auto"` |
| `voice-worker.test.ts` C12 | a setting is saved between the 503 and the silent engine |
| `voice-settings.test.ts` defaults, C1, refusals | default `native`; "remote without an address" is accepted (C5): that test and its table row removed |
| `support.ts` | the fake stack answers that FFmpeg is there, so no test depends on the machine |
| `voice-transcriptions.test.ts` C29 | saves `native`; asserts `?locale=pt-BR` through the route |
| `voice-routes.test.ts` C18 | `fallback` is optional; the key list gained `shortcutMode`, which it lacked |
| `mic-button.component.spec.ts` C15 | disabled only when dictation is off |
| `mic-button.component.spec.ts` "C14 says which engine answered" | removed: no other engine can answer now |
| `VoiceLayoutModel.spec.ts` C2, "C5 sends the remote engine again" | removed: replaced by P7 and P5 |
| `VoiceLayoutModel.spec.ts` C3, C4, C6, C12, C13, M9, N10 | no `auto`; default for-os (activating a Whisper model now also saves `backend: "whisper"`) |
| `VoiceLayoutModel.spec.ts` C23 (two) | the engine that cannot run no longer blocks the test; the key translation stays proved |

## Proofs

See `proofs.md`. Also run: `tests/unit/server/voice-raw-body` and the three `tests/integration/server/voice-*` 10/10;
`tests/unit/structure` 118/119, usage `C48` fails (known on the base, not re-measured); lint of the changed
TypeScript files; `npm run build` and `npm run build:plugins` (then `environment.ts` restored).

## Deviations

- `skt-code-documenter` was not consulted.
- The `decaf-*` skills, `harness-plugin` and the three DSH client files were not read whole. `harness-settings`,
  `harness-ui-components` and the 5b report were.
- No repository graph file was updated: `graphify-out/` is ignored.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: a `locale` that is not a short tag is ignored vs answering 400. The request is still
  served, as without it.
- DECISION FLAGGED FOR REVIEW: a language for-os does not know, other than Portuguese (the application has `zh`), has
  its own reason, "O for-os não reconhece o idioma da aplicação." vs the Portuguese sentence for all.
- DECISION FLAGGED FOR REVIEW: the settings section asks the status after any saved change vs only the fields that
  choose the engine. A save of any field asks a failed engine again, and the screen has to follow. A moved slider
  therefore asks more often.
- DECISION FLAGGED FOR REVIEW: until the server answers, the screen names the chosen engine vs naming none.
- DECISION FLAGGED FOR REVIEW: the tooltip is "Record a message" plus the reason vs the reason alone, so the button
  keeps a name that says what it does.
- DECISION FLAGGED FOR REVIEW: a transcription asked while the chosen engine cannot run still answers 422 (503 for
  for-os); 409 is for the browser and for an engine left out. The screen does not send audio in that state.
- DECISION FLAGGED FOR REVIEW: the server messages of a failed engine stay in English, as before, with the screen
  names (for-os, Whisper, Parakeet). The first of the two requests carries the engine's own message.

For the owner to know: with `browser` or `remote` chosen, an activated Whisper model is marked active but not used
(the models card is out of scope).

## Fix round after verification (`64676321`)

- Whisper with no active model answers `noActiveModel`; `noModel` stays for an active model that is not on disk.
- The model health row shows only for Whisper and Parakeet (C32 now chooses Whisper).
- A Whisper model reads as active only while Whisper is chosen; "Activate" always chooses it. This replaces the note above
  about `browser` and `remote`.
- A failed local engine answers `voice.engine.failed:<engine>:<detail>` (status unchanged); the screen writes it in the
  language of the application. New tests in `voice-models.test.ts` and `VoiceLayoutModel.spec.ts`; C12, P2, P4, C13 adjusted.
- DECISION FLAGGED FOR REVIEW: after a failed engine the chat tooltip is that sentence alone (it already says the browser
  takes over) vs also the C8 form "<reason> Using the recognition of the browser.", which returns at the next press.
- Proofs at `64676321`: see `proofs.md`. Voice server 90/90, screen 141/141, integration and raw body 10/10, types, lint,
  `build` and `build:plugins`.

## Not verified

No browser, real microphone, real engine, FFmpeg install or remote server, and no look at the screen (light, dark,
narrow). The owner validates in the browser.

## Documented symbols

`VoiceBackend`, `VOICE_FOR_OS_LANGUAGES`, `VoiceStatusView.resolved` and `.fallback`, `VoiceResolution`, `localeOf`,
`EngineResolver` and `describe`, `VoiceTranscriptionOptions.ffmpeg`, `VoiceTranscriptionService.describe` and
`transcribe`, `VoiceHealthService.ffmpeg`, `VoiceService.status` and `describeWith`, `VoiceController.status`,
`VoiceTranscriptionController`, `VoiceClientOptions.locale`, `DcfHarnessVoiceSettingsService.engine`, `fallback`
and `askEngine`, `DcfHarnessVoiceMicButtonComponent`.

## Tokens

- Implementer: not available.
