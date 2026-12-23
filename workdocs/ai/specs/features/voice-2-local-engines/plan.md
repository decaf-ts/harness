# Voice 2: Whisper, Parakeet, graphics card, long recordings and the fallback

**Status**: waiting for the owner's approval. Nothing is built before he gives it.

## Problem

The only local model of the voice plugin is the one of for-os, and it does not list Portuguese: who speaks Portuguese has to send
the audio to a server. A recording ends at 29 seconds, because that model refuses more than 30. The graphics card is not used.
When the chosen engine does not work, dictation stops, with no other tried. The evidence is in
`workdocs/ai/analisys/ANALYSIS-23-12-2026-voice-from-skt-voice.md`, section 3; nothing was measured on this machine.

When this ships, the server turns any recording up to 10 minutes into text with Whisper, Parakeet, the model of for-os or an
external server, on the graphics card when there is one, and "Automatic" goes to the next engine when one is not usable.

## Skills

- `harness-plugin` (`workdocs/ai/skills`): services, one settings model, processes that end with the plugin.
- `harness-settings` (`workdocs/ai/skills`), `references/model.md` and `saving.md`: new fields, old rows, server checks.
- `typescript` (global): the engine contract and the pure audio functions.
- `security-check` (global): native code from the network, the key of the endpoint, temporary audio.
- `skt-code-documenter` (global): JSDoc of the new public symbols.

## Shape

It reuses the installer of `voice-1-installer-and-health` for every download, the settings service with its key in the secret store,
and the logic of DSH `src/tools/voice/host` (`catalog.ts`, `gpu.ts`, `gpu-packs.ts`, `native-child.ts`, `sherpa.ts`, `voice.ts`),
rewritten in our structure. The cut and the join are pure functions in `plugins/voice/src/shared`; the choice of the engine and
the fallback run in the services of `plugins/voice/src/backend`; both are reached by `plugins/voice/tests/unit`.

1. `POST /voice/transcriptions` -> `VoiceTranscriptionController` (new) - checks one piece of at most 30 seconds
2. `VoiceTranscriptionService` (new) - reads `VoiceSettings`, asks for the engine, drops the phrases invented in silence
3. `EngineResolver` (new) - gives the chosen engine, or walks the order of "Automatic" (door 2)
4. `SpeechWorker` (new) - child process of Whisper or Parakeet, one model loaded for the whole dictation
5. `ForOsEngine` (exists) - transcribes a file of ours; `RemoteEngine` (new) - sends the piece to the endpoint
6. out: `{ text, engine, device }`; the caller joins the pieces with the shared functions (door 4)
7. `ExternalInstallerService` (exists) - installs models, engines and graphics packs (door 3)

```mermaid
flowchart TD
    A[1. VoiceTranscriptionController] --> B[2. VoiceTranscriptionService]
    B --> C[3. EngineResolver]
    C --> D[4. SpeechWorker]
    C --> E[5. ForOsEngine]
    C --> F[5. RemoteEngine]
    D --> G[6. text, engine, device]
    E --> G
    F --> G
    H[7. ExternalInstallerService] --> D
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `backend` meant `native` or `remote`; it gains `auto`, `browser`, `whisper` and `parakeet`. Read today by `VoiceSettingsService`, `VoiceService` and `buildForOsConfig` |
| domain | `language` gains `pt`; it is never given to for-os, which refuses it: there it becomes detection |
| stored data | nothing to migrate: `native`, `remote` and 29 seconds stay valid; a field an old row does not have is filled when it is read |
| recording routes | `/voice/start`, `/voice/stop` and `/voice/cancel` stay as they are until `voice-4-chat-microphone`; with one of the new backends `start` answers `409` |
| readers | the present settings form shows the new values of the select until `voice-3-settings-screen` replaces it |

```mermaid
erDiagram
    VoiceSettings ||--o| VoiceModel : "names the active one"
```

New: fields of `VoiceSettings`; `VoiceModel` is a fixed catalogue in code, not a table. One-way constraints: the ids of the models (door 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /voice/transcriptions` | `{ pcm: string }`, base64 of 16 kHz mono PCM16 LE | `{ text, engine, device }`, `device` being `cuda`, `vulkan`, `cpu` or `null` | `200`, `400`, `401`, `409`, `413`, `422`, `502`, `503`, `504` | same guard as `GET /voice/status` |
| `GET /voice/status` | nothing | the present view plus `resolved`, `engines` and `limits` | `200`, `401` | same guard as today |
| `GET /voice/models` | nothing | `{ items: VoiceModelView[] }` | `200`, `401` | same guard as `GET /voice/status` |
| `POST /voice/models/:id/install` | id of the catalogue | `InstallState` | `202`, `401`, `403`, `404` | the machine itself; another address gets `403` |
| `POST /voice/models/:id/cancel` | id of the catalogue | `InstallState` | `200`, `401`, `403`, `404` | the machine itself; another address gets `403` |
| `DELETE /voice/models/:id` | id of the catalogue | `InstallState` | `200`, `401`, `403`, `404`, `409` | the machine itself; another address gets `403` |
| `GET /voice/gpu` | nothing | `VoiceGpuView` | `200`, `401` | same guard as `GET /voice/status` |
| `POST /voice/gpu/enable` | nothing | `VoiceGpuView` | `202`, `401`, `403`, `409` | the machine itself; another address gets `403` |
| `POST /voice/gpu/disable` | nothing | `VoiceGpuView` | `200`, `401`, `403` | the machine itself; another address gets `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Settings fields and ids | `backend: "auto" \| "browser" \| "whisper" \| "parakeet" \| "native" \| "remote"` (new rows: `auto`); `whisperModel: "" \| "tiny" \| "base" \| "small" \| "medium" \| "large" \| "turbo"`; `maxRecordingSeconds` 2 to 600, default 120; `silenceSeconds` 0 to 30, step 0.5, default 1.5; `noiseGate` 0 to 0.5, default 0.01; `gpuEnabled: boolean`, default false; `gpuVariant: "" \| "cuda" \| "vulkan"`; `gain` 0.25 to 4, default 1; `echoCancellation` and `noiseSuppression` default false; `autoGainControl` and `normalize` default true. All in the one `VoiceSettings` | the names of DSH (`local-whisper`, `web-speech`): `native` and `remote` are stored already and would need a migration |
| 2. Order of "Automatic" | Parakeet installed, then the active Whisper model installed, then the endpoint when it has an address and a key, then the browser. An explicit choice never goes to another engine | going on after an explicit choice: the audio could leave the machine without the user knowing |
| 3. Where native engines come from | pinned npm archives with SHA-512, unpacked by the installer into `externals/voice/runtime/<engine>/node_modules/...` and loaded only in a child process: `@fugood/whisper.node` and its platform package 1.2.0-rc.1, `sherpa-onnx-node` and its platform package 2.0.4, packs `@fugood/node-whisper-<platform>-<arch>-<cuda\|vulkan>` 1.2.0-rc.1 in `externals/voice/gpu/` | npm dependencies, as in DSH: about 50 MB for who never dictates, and the lock file of the repository does not install today (`npm ci` fails) |
| 4. Shared audio functions | `cutAtPauses(samples: Int16Array, options?): AudioPiece[]`, `AudioPiece = { samples: Int16Array; overlapMs: number }`, and `joinPieces(texts: readonly { text: string; overlapMs: number }[]): string`, exported by `@decaf-ts/harness-voice/shared` | cutting in the server: 10 minutes are 26 MB in base64, and the server takes 2 MB of JSON |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Settings of the new engines (P1)

What is stored accepts the new choices, and what was stored stays.

**Acceptance Criteria**

1. WHEN a row saved before this change is read THEN the system SHALL keep its `backend` and its 29 seconds and give the defaults of door 1 to the fields it does not have
2. IF a field of a patch is outside the values of door 1 THEN the system SHALL answer `400` with the name of the field
   - `maxRecordingSeconds: 601` → `400`; `600` → saved; `silenceSeconds: 0` → saved; `noiseGate: 0.6` → `400`; `language: "pt"` → saved
3. WHILE `backend` is `native` and `language` is `pt`, the configuration of for-os SHALL have no language

### S2: Models and their downloads (P1)

The user downloads, sees, uses and removes a model.

**Acceptance Criteria**

4. WHEN `GET /voice/models` is called THEN the system SHALL answer the six Whisper models and Parakeet TDT 0.6B v3 with size, number of parameters or languages, licence, state, and one `recommended: true`
   - less than 8 GB of memory or less than 4 cores → `base`; graphics card → `turbo`; no card and Portuguese → Parakeet; no card and Japanese → `small`
5. WHEN a model is installed THEN its files SHALL go to `externals/models/whisper/<id>/` or `externals/models/parakeet/<id>/`, compared by size and SHA-256 with the catalogue, and the engine it needs SHALL be installed before it
6. WHEN a model is removed THEN its folder SHALL be gone, and `whisperModel` SHALL become empty when it was the active one
7. IF a model is being used or installed when it is removed THEN the system SHALL answer `409` and keep it

### S3: Whisper and Parakeet (P1)

Portuguese becomes text without leaving the machine.

**Acceptance Criteria**

8. WHEN a piece arrives with `backend` `whisper` THEN the system SHALL transcribe it with the active model and the language of the settings, `auto` when none is set
9. WHEN a piece arrives with `backend` `parakeet` THEN the system SHALL transcribe it on the processor, with no language given, since the model finds it
10. WHEN more pieces come within 60 seconds THEN the same process SHALL answer them in the order of arrival with the model loaded once; after 60 seconds without one the process SHALL end
11. IF the caller goes away, the plugin goes off or the server stops THEN the process SHALL end and no temporary file SHALL stay
12. IF the model is not installed THEN the system SHALL answer `422`; IF the engine does not load on this machine THEN `503`; IF no answer comes in 120 seconds THEN `504`; each one names the reason and none has a text of the audio

### S4: Graphics card (P1)

The driver follows the card, and the processor is always the last way.

**Acceptance Criteria**

13. WHEN `GET /voice/gpu` is called THEN the system SHALL answer the card, the variants it takes in order, the size of the first and the state of the install
    - NVIDIA with compute 6.1 or more → `cuda`, `vulkan`; older NVIDIA, AMD or Intel → `vulkan`; no card → no variant, processor only
14. WHEN the acceleration is turned on THEN the system SHALL install the first variant and load it once in a process apart before it counts as ready
15. IF the first variant does not install or load THEN the system SHALL try the next one, keep the reason of the one that failed, and with none left turn the acceleration off and stay on the processor
16. IF the reason names `libvulkan`, `libnccl` or `libcuda`, `libcudart`, `libcublas` THEN the health list SHALL have a row with a fix of kind `admin` for the packages of that library
17. IF the graphics variant fails during a transcription THEN the same piece SHALL be done on the processor, and the answer SHALL have `device: "cpu"`
18. WHEN the acceleration is turned off THEN its pack SHALL be removed and the next piece SHALL have `device: "cpu"`

### S5: Long recordings (P1)

Ten minutes of speech become one text, in order.

**Acceptance Criteria**

19. The system SHALL cut a recording in pieces of at most 20 seconds, each cut in the quietest 100 ms between second 15 and second 20
    - 20 s → 1 piece; 20.1 s → 2 pieces; 600 s → every sample is in a piece, in order
20. IF the quietest 100 ms is louder than the noise threshold THEN the next piece SHALL begin 1 second before the cut, and the join SHALL remove the words said twice and the full stop invented at that seam
    - "eu quero abrir" + "abrir a porta" → "eu quero abrir a porta"
21. The join SHALL keep the order, put one space between pieces and add nothing for an empty piece
22. IF the text of a piece is only a phrase that Whisper invents in silence THEN the system SHALL answer an empty text
    - "Thank you for watching." → empty; "[Music]" → empty; "tchau" → "tchau"

### S6: Choice of the engine and fallback (P1)

"Automatic" always finds the best engine that works, and says which one it was.

**Acceptance Criteria**

23. WHILE `backend` is `auto`, the system SHALL use the first usable engine in the order of door 2
    - Parakeet not installed, Whisper `turbo` active → `whisper`; none installed, endpoint with key → `remote`; nothing at all → `resolved: "browser"`
24. WHILE `backend` is `auto`, IF the engine in use fails with `503` THEN the same piece SHALL go to the next engine that takes audio, and the failed one SHALL be skipped until the settings or the installs change
25. IF `backend` names an engine and it is not usable THEN the system SHALL answer its error and SHALL send the audio to no other engine
26. WHILE the engine is the browser, `POST /voice/transcriptions` SHALL answer `409`, since the audio never comes to the server
27. WHEN the engine is `remote` THEN the system SHALL send one request for each piece to the endpoint with the name of the remote model and the key, and SHALL follow no redirect
    - address with only host and port → path `/v1/audio/transcriptions`; address that ends in `/v1` → `/v1/audio/transcriptions`; one that already ends in `/audio/transcriptions` → as it is; an answer that is not 2xx → `502`
28. WHEN the engine is `native` THEN the system SHALL give for-os a WAV file of ours in a private folder and remove it on every path
29. WHEN `GET /voice/status` is called THEN the answer SHALL have `resolved`, the engine a dictation would use now, and for each engine whether it is usable and why not
30. IF the body is not base64 of whole samples THEN the system SHALL answer `400`; IF it has more than 30 seconds THEN `413`
31. The system SHALL NOT write the text, the audio or the key to a log or an answer that did not ask for the text
32. WHEN `GET /voice/health` is called THEN it SHALL also have a row for each engine of Whisper and Parakeet, one for the active model and, with a card, one for its libraries

## Out of scope

| Excluded | Why |
| --- | --- |
| Transcribing while the person speaks | owner: "soltou, ele responde de acordo com a configuração de voz e começa a fazer a transcrição" |
| Review of the transcript by a model | owner: "fica desligado por hora" |
| Speech, meetings, desktop widget | other pieces of the DSH, not asked in this round |
| Folder of models added by the user, zips inside the package | DSH extras that were not asked |
| Parakeet on the graphics card | DSH runs it on the processor; the package has no card build |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Parakeet in the list of engines | an entry of its own, `parakeet` | owner: "o mecanismo de reconhecimento tem que incluir o do parakit"; DSH hides it under "Whisper local" | y |
| Drivers | the card decides: CUDA, Vulkan or processor | owner: "Vai de acordo com a placa de vídeo, se é Vulkan ou CUDA, ou se só cabe na CPU" | y |
| Fallback of DSH | works only in "Automatic", which becomes a choice of the list | in DSH the rule exists but no choice reaches it: the list and the schema have no `auto`, only the button of the defaults writes it | n |
| Model of for-os | stays in the list, named as the light model without Portuguese | removing it was not asked | n |
| Rows already saved with 29 seconds | keep 29 | nothing tells a chosen 29 from the old default | n |
| Remote model | keeps its own field | DSH sends the name of the local model to the server, as `tiny`, which no server knows | n |

**Open questions:** Q1 (`blocks`) - capture in the browser, as the DSH? Default: yes. With a no, the route of pieces, the cut by the
caller (door 4) and the `409` of the old routes are planned again; catalogue, installs, engines and graphics card stay. Q3 (`open`) - may "Automatic" send audio to the configured server when no local engine works? Default: yes, as in
DSH, only with an address and a key saved. Q6 (`blocks go-live`) - native engines downloaded into `externals` with a fixed hash, or
npm dependencies of the plugin? Default: downloaded. Q10 (`open`) - the text is made after the recording ends, and not while
the person speaks? Default: after; a long recording then waits longer.

## Sources

- Owner's dictation of 2026-12-23, items 1, 2, 5, 6 and 7 - binding - engines, models, fallback, drivers
- `workdocs/ai/artifacts/HANDOFF-23-12-2026-04-voz-gravar-mais-que-29-segundos-com-cort.md` - binding - cuts and their cases
- DSH `src/tools/voice/host` and `core/settings.ts` - binding - behaviour, catalogue and order

## Differences from the source

None - matches the dictation, which is newer than the handoff: the handoff wanted the pieces transcribed while the person speaks,
and the dictation starts the transcription when the button is released (Q10)
