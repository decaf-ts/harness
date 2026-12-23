# Voice 5: one engine chosen by the user, and the settings screen of the DSH

**Status**: never approved and not to be built as one. The owner asked for small specs (AD-084): S4 went to `voice-5a-microphone`; the rest is the source of the next ones.

## Problem

The voice settings were delivered and do not work for the owner. He opened them on 2026-12-23 and found: no list of models to
download, only "System Default" as a microphone, the microphone not working, a recording limit shown for engines that do not need it,
the health list at the end of the page, and a space between cards unlike the other settings pages. Each one was traced in the code:

| What he saw | Cause |
| --- | --- |
| No Whisper or Parakeet to download, no graphics card, empty health, chat microphone dead | `npm start` compiles no plugin and no server. The running server was built before the voice work: its log says `Cannot GET /voice/models`, `/voice/gpu` and `/voice/health`, while the screen was the new one |
| Only "System Default" | a browser gives the names of the microphones only after the permission, and our card never asks for it. The DSH opens the selected microphone when the card is drawn (`MicrophonePicker.tsx`) |
| "Longest recording" everywhere | the field is drawn for every engine; only the light model of for-os has a limit of its own |
| Health at the end | our order of the cards |
| Wrong space between cards | the cards are positions of nested `ngx-decaf-section` layouts, 12 px apart, and a hidden card still leaves its gap; the other pages use 24 px |
| "Automático" chooses for him | our invention: the list of the DSH has no such choice |
| Every recording is cut in the browser | our invention too: the DSH sends the whole recording, and only its server divides it, only for Parakeet (`sherpa.ts`) |

When this ships, the user chooses one engine, the rest of the form shows what that engine needs, the browser takes over when the
engine is not there, and `npm start` never again runs a new screen on an old server.

## Shape

It copies the behaviour of `tools/voice/client` of the DSH and reuses our installer, catalogue, `GpuDriverService`, worker and cards.
The choice of the engine, the fallback and the division of the audio run in the services of `plugins/voice/src/backend`, reached by
`plugins/voice/tests/unit`; what the form shows for each engine is one table in `plugins/voice/src/shared`, reached by the same tests.

1. `npm start` -> `bin/ng-serve.mjs` (exists) - builds the server and the plugins whose sources are newer than their build, then starts
2. the user opens Settings, Voice -> `DcfHarnessVoiceSectionComponent` (new) - draws the cards of the chosen engine
3. `DcfHarnessVoiceMicrophoneComponent` (exists) - opens the chosen microphone for its level and the names, as the DSH
4. a recording begins -> `VoiceService` (exists) - answers `resolved`: the chosen engine, or `browser` when it is not there (door 1)
5. `DictationRun` (exists) - records; with `browser` the browser makes the text, with any other it sends one whole recording (door 2)
6. `VoiceTranscriptionService` (exists) - gives it whole to Whisper and to the remote server, in pieces to for-os and to Parakeet
7. out: `{ text, engine, device }`

```mermaid
flowchart TD
    A[1. ng-serve.mjs] --> B[2. DcfHarnessVoiceSectionComponent]
    B --> C[3. DcfHarnessVoiceMicrophoneComponent]
    B --> D[4. VoiceService: resolved]
    D -->|engine is there| E[5. DictationRun records]
    D -->|engine is not there| F[5. recognition of the browser]
    E --> G[6. VoiceTranscriptionService]
    G -->|whole| H[Whisper, remote server]
    G -->|pieces of 20 s| I[for-os, Parakeet]
    H --> J[7. text]
    I --> J
    F --> J
```

**What is taken from the DSH** (`/home/demerson/development/saaskit/harness/dsh/src/tools/voice`): read the source file whole before
writing ours, keep its order of calls, and adapt only the framework.

| DSH | Ours |
| --- | --- |
| `client/MicrophonePicker.tsx` | `components/microphone/`: open, then list, level of 8 bars, release when hidden, open again when shown |
| `client/audio.ts` `preview()` | `helpers/recorder.ts`: opening without recording |
| `client/MicTest.tsx` | `components/capture-test/`: one recording, one request, one text |
| `client/MicButton.tsx` `stop()` | `helpers/dictation.ts`: the same |
| `host/sherpa.ts`, `host/voice.ts` `runLocal` | `services/VoiceTranscriptionService.ts`: division in the server, only where the engine needs it |
| `client/SettingsSection.tsx`, card of the models | `components/models/`: already ported, drawn for the chosen engine |

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `backend` loses `auto`. Read today by `EngineResolver`, `VoiceTranscriptionService`, `VoiceService`, `VoiceSettingsService`, the recognition card, the capture test and the chat microphone |
| domain | an explicit engine that is not there now gives way to the browser; before, it answered an error. `AGENTS.md` of the plugin says the opposite and is corrected |
| domain | `maxRecordingSeconds` is only of for-os; the other engines have one fixed end of 600 seconds, not shown |
| stored data | migrate on read: a row with `auto` reads as `native`; no other field changes |
| code that leaves | `AUTO_ORDER`, the turns of `auto` in `transcribe`, the cuts and the join in the browser, the count of missed pieces, the refusal of `remote` without an address and the second save after it, the two nested layout models |

```mermaid
erDiagram
    VoiceSettings ||--o| VoiceModel : "names the active Whisper one"
```

New: nothing. One-way constraints: the values of `backend` (door 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /voice/status` | nothing | the present view; `resolved` is the chosen engine or `browser`, and `fallback` is the translation key of the reason, absent when there is none | `200`, `401` | same guard as today |
| `POST /voice/transcriptions` | body `application/octet-stream`: 16 kHz mono PCM16 LE, at most 19200000 bytes | `{ text, engine, device }` | `200`, `400`, `401`, `409`, `413`, `415`, `422`, `502`, `503`, `504` | same guard as `GET /voice/status` |
| `PUT /voice/settings` | as today; `backend: "auto"` is refused, and `remote` without an address is accepted | the row | `200`, `400`, `401` | same guard as today |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Engine | `backend: "native" \| "browser" \| "whisper" \| "parakeet" \| "remote"`, default `native` (for-os). `resolved` = the chosen one when it is there, else `browser`; there is no other order | keeping `auto` hidden: the owner said there is no automatic mode any more |
| 2. Body of the transcription | the raw samples, `application/octet-stream`, one request for one recording. `isRawBodyRequest` of `src/backend/server/bootstrap.ts` gets this third route, or the host answers `415` | base64 in JSON, as the DSH: 10 minutes are 26 MB, and our server takes 2 MB of JSON |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The server that runs is the code that is there (P1)

The screen and the server are always of the same version.

**Acceptance Criteria**

1. WHEN `npm start` runs and a source file of the server or of a plugin is newer than its build THEN the system SHALL build that part before it starts, and SHALL say which one
   - only `plugins/voice/src/backend` changed → only voice is built; only a file of `src/ui` or a test changed → nothing is built
2. IF a build fails THEN `npm start` SHALL end with a code other than 0 and SHALL NOT start the server
3. WHEN the built server runs with the voice plugin on THEN every route `VoiceClient` calls SHALL answer something other than `404`

### S2: One engine, and a form that follows it (P1)

The user chooses, and sees only what the choice needs.

**Acceptance Criteria**

4. WHEN the user opens the list "Mecanismo de reconhecimento" THEN the system SHALL show five choices: Modelo leve (for-os), Reconhecimento do navegador, Whisper local, Parakeet local and Compatível com OpenAI; a new row SHALL have for-os
5. WHEN a row stored with `auto` is read THEN the system SHALL give `native`; IF a patch has `auto` THEN the system SHALL answer `400`
6. WHEN the user chooses an engine THEN the system SHALL show at once the fields and cards of this table, and SHALL hide the others

   | Shown | for-os | browser | Whisper | Parakeet | OpenAI |
   | --- | --- | --- | --- | --- | --- |
   | Address, credential, remote model | - | - | - | - | yes |
   | Language | yes | yes | yes | - | yes |
   | Keywords | yes | - | - | - | - |
   | Longest recording | yes | - | - | - | - |
   | Stop after silence | yes | yes | yes | yes | yes |
   | Noise threshold | yes | - | yes | yes | yes |
   | Card of the models | - | - | six of Whisper | the one of Parakeet | - |
   | Card of the graphics card, when the machine has one | - | - | yes | - | - |

7. WHEN the user chooses Whisper or Parakeet THEN the card right under "Reconhecimento" SHALL list its models, each with size, state and "Baixar"; a download SHALL show its progress and "Cancelar", and a Whisper model that is there "Ativar" and "Remover"
8. WHEN the user opens the section THEN the system SHALL show the cards in this order: Saúde, Reconhecimento, Modelos, Aceleração por GPU, Microfone, Testar captura, Atalho
9. The card "Saúde" SHALL have only the rows of the chosen engine: for-os → for-os and FFmpeg; Whisper → its engine, its active model and, with a card, the graphics libraries; Parakeet → its engine and its model; browser and OpenAI → one line that says nothing has to be installed
10. The cards SHALL be 24 px apart, as in the other settings pages, and a card that is not shown SHALL leave no space
11. WHEN the user presses "Restaurar padrões" in "Reconhecimento" THEN the system SHALL save the defaults of the fields that are shown, and the engine for-os

### S3: The browser when the engine is not there (P1)

There is always a way to dictate, and the user knows which one.

**Acceptance Criteria**

12. IF the chosen engine is not there THEN the system SHALL use the recognition of the browser, in the chat and in the capture test, for every engine
    - for-os → its package or FFmpeg is missing; Whisper → no active model on the disk, or no engine; Parakeet → no model or no engine; OpenAI → no address
13. WHILE the browser takes the place of the chosen engine, the system SHALL say it under the choice of the engine, in the capture test and in the tooltip of the chat microphone, with the reason
    - "O modelo não está instalado. Usando o reconhecimento do navegador."
14. IF a local engine is there and does not load THEN that recording SHALL end with the reason, and the next ones SHALL use the browser until the settings or the installs change
15. IF the remote server answers an error or no answer THEN the system SHALL show the reason and SHALL NOT change to the browser
16. IF the browser has no recognition either THEN the system SHALL say that this browser does not recognise speech and which engine to install

### S4: The microphones of the device (P1)

The list has what is plugged in.

**Acceptance Criteria**

17. WHEN the card "Microfone" is drawn THEN the system SHALL open the chosen microphone, without recording, and then list by name every microphone the browser gives, after "Padrão do sistema"
18. WHILE it is open, the system SHALL show its level beside the list in 8 bars, read every 50 ms
19. WHEN a microphone is plugged in or taken out THEN the list SHALL change without opening the section again
20. WHEN the user chooses another microphone THEN the system SHALL release the one before, open the new one and save its name
21. WHEN the section closes or the page is hidden THEN the microphone SHALL be released; WHEN the page is shown again THEN it SHALL be opened again
22. IF the permission is denied, there is no microphone or the page is not on HTTPS or localhost THEN the card SHALL show the text of that case, and the rest of the section SHALL go on working

### S5: The whole recording, as the DSH (P1)

One recording, one request, one text.

**Acceptance Criteria**

23. WHEN a recording ends THEN the browser SHALL send it in one request, whole, for every engine that is not the browser
24. WHEN the engine is Whisper or OpenAI THEN the server SHALL give it the recording without any cut
25. WHEN the engine is for-os or Parakeet THEN the server SHALL divide the recording in pieces of at most 20 seconds at the pauses, and SHALL join the texts in order
    - 20 s → 1 piece; 65 s → 4 pieces or more, none over 20 s; both rules are the functions of `shared/audio` that exist
26. WHILE the engine is for-os the recording SHALL end at "Duração máxima da gravação"; with any other it SHALL end at 600 seconds
27. IF the body has another content type THEN the system SHALL answer `415`; more than 19200000 bytes → `413`; an odd number of bytes or none → `400`
28. The system SHALL wait for an engine 120 seconds or twice the length of the recording, the longer of the two, and then answer `504`
29. IF one piece fails THEN the whole request SHALL fail with the reason, and no part of the text SHALL be given as if it were all
30. WHEN the user presses "Gravar teste" THEN the test SHALL record, send and show the text by the same code as the chat microphone, and SHALL name the engine that made it

## Out of scope

| Excluded | Why |
| --- | --- |
| Folder of models of the user and models found in other programs | exist in the DSH, not asked |
| Review of the text by a model | owner: "fica desligado por hora" |
| Card "Voz no Desktop" of the second print | not wanted, approved on 2026-12-23 |
| Meetings, narrator, studio | other tabs of the DSH, not asked |
| Moving files of the voice plugin | nothing here needs it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| No automatic mode | five choices, one is always chosen | owner: "Não tem mais modo automatico, o usuario tem que escolher 1" | y |
| Fallback | the browser, for all | owner: "O unico falback é 'nao achou o motor, usa o navegador' PARA TODOS" | y |
| Limit of the recording | shown only for for-os | owner: "Isso aqui só se aplica a porra do ForOS" | y |
| Health first | first card | owner: "Isso aqui deveria ser a primeira linha da tela" | y |
| Engine of a new row | for-os | owner: "o padrao nao deveria ser o do for os?" | n |
| End of a recording with the other engines | 600 seconds, not shown | a forgotten microphone must end; it is the highest value of the DSH | n |
| Parakeet in pieces | in the server | the DSH does it too: the model takes 15 to 20 seconds at a time (`sherpa.ts`) | n |
| Remote server that fails | shows the reason, does not change to the browser | it was found and answered; a silent change would hide a wrong key | n |

**Open questions:** Q1 (`blocks`) - the DSH has the graphics card and the microphone before "Reconhecimento". Here the graphics card
shows only with Whisper, so above the choice it would push the list away from the hand at each change. Does "Reconhecimento" come right
after "Saúde", with what depends on it below (criterion 8)? Default: yes. What is `n` above is approved with this plan.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Duração máxima da gravação" with "Compatível com OpenAI" (`source/source-recognition-card.png`) | the field only with for-os | y - AD-083 |
| Three engines, Parakeet among the Whisper models | five engines, Parakeet and for-os on their own | y - AD-080 |
| No health card in the section | "Saúde", the first card | y - AD-083 |

## Sources

- Owner, 2026-12-23, on the delivered screen - binding - no automatic mode, one fallback, limit only for for-os, health first, list of models and of microphones, spacing
- DSH `src/tools/voice/client` and `src/tools/voice/host` - binding - behaviour, order of calls and texts
- ![recognition](source/source-recognition-card.png) - binding - the card "Reconhecimento"
- ![graphics card and microphone](source/source-gpu-and-microphone-cards.png) - binding - the cards "Aceleração por GPU" and "Microfone"
- ![test and shortcut](source/source-test-and-shortcut-cards.png) - binding - the cards "Testar captura" and "Atalho"
