# Report: voice-2-local-engines

**Base commit:** db25bc80 (the commit that closed `voice-1-installer-and-health`)

## Playbook

feature

## Data shape

`VoiceSettings.backend` as the choice, `EngineResolver` as the one place that turns it into an engine, `AudioPiece` as the unit of work

## Throughput

- blocking first steps: `voice-1-installer-and-health` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

Pieces cut by the caller with shared pure functions, one request for each, and one warm child process for each local engine. Rejected: the whole recording in one request (26 MB, the server takes 2 MB of JSON) and a process for each piece, as DSH, which loads the model again every 20 seconds. Proposals by the planner itself: it runs as a subagent.

## Live scenario

`backend: auto` with Parakeet that fails: a recording of 45 seconds in three pieces gives one text made by Whisper (C10, C21, C24). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 8
- Justification: about 35 files, 33 checks, 4 one-way doors, native code in child processes, long context; the largest step

## Regression test

required: the present `voice-settings`, `voice-engine-for-os` and `voice-service` tests stay green (C1, C3); stored rows and the engine contract are touched

## Tokens

- Planner: not available

## Lane B: audio cut and join (AC 19 to 22, door 4)

Done in parallel with step 1, new files only. The rest of this step is not started.

- `plugins/voice/src/shared/audio/cut.ts`: `AudioPiece`, `cutAtPauses`
- `plugins/voice/src/shared/audio/join.ts`: `joinPieces`, with the MIT notice of OpenWhispr
- `plugins/voice/src/shared/audio/silence.ts`: `dropSilenceArtifact`, the list of DSH unchanged
- `plugins/voice/src/shared/audio/index.ts`
- `plugins/voice/tests/unit/voice-audio.test.ts`: C19 to C22

Left for lane A, in `plugins/voice/src/shared/index.ts`: `export * from "./audio/index.js";`

Proof (run audio): `Tests:       4 passed, 4 total` (C19, C20, C21, C22). `npm --prefix plugins/voice run typecheck` and eslint on the new paths: exit 0.

Decisions:

- DECISION FLAGGED FOR REVIEW: a piece has at most 20 s with its overlap included (AC 19) vs 20 s of new audio plus 1 s of overlap (the "at most 21" of the prompt) - the criterion says at most 20.
- DECISION FLAGGED FOR REVIEW: the cut is in the middle of a 100 ms window slid by 10 ms vs DSH's 100 ms grid cut at the window start - finds a pause off the grid and does not clip the next word.
- DECISION FLAGGED FOR REVIEW: at an overlapped seam with no repeated word, the full stop before it is still removed vs kept - the cut was inside speech.
- "um" is in the list of DSH and is also a Portuguese word: a piece with only "um" gives an empty text, as C22 asks.

Tokens (lane B implementer): not available

## Lane A: engines, models, graphics card, fallback

### What was built

- Settings: the fields and ids of door 1, `language` gains `pt`; `GET /voice/status` gains `resolved`, `engines`, `limits`.
- `shared/catalog.ts`: seven models, pinned npm archives (hashes from the DSH lock file, in hex), graphics packs, card and recommendation rules.
- `backend/install/plans.ts`: plans of models, engines and packs for the core installer, with a load check in a process apart.
- `backend/engines/`: `resolver.ts`, `worker.ts` (one child for Whisper or Parakeet, 60 s warm), `remote.ts`, `transcribeWithForOs` in `for-os.ts`, `wav.ts`.
- `backend/services/`: `VoiceTranscriptionService`, `VoiceModelsService`, `VoiceGpuService`; health rows `whisper-engine`, `parakeet-engine`, `model`, `gpu`.
- Routes of the plan's `Surface` table.

Data shape: as planned. `VoiceSettings.backend` is the choice, `EngineResolver` turns it into an engine, `AudioPiece` is the unit of work. Failures of the graphics drivers live in memory only.

### Proofs

- `check_proofs.py voice-2-local-engines` at `23924964`: `36 pass, 0 fail` (`proofs.md`). After it, only the mocks of one Angular spec changed.
- Plugin unit suite: `Tests: 117 passed, 117 total`.
- `voice-transcriptions.test.ts` and `voice-health.test.ts`: `Tests: 8 passed, 8 total`.
- `tests/unit/structure`: `Tests: 89 passed, 89 total`.
- `tsc -p tsconfig.json --noEmit`, plugin `typecheck`, eslint on `plugins/voice` and the new integration test: clean.

Live scenario (on fakes): C24 gives the piece to Whisper when Parakeet fails; C10 keeps three pieces in order in one process; C21 joins them.

### Not verified

- No real engine, pack, model or card ran. The calls into `@fugood/whisper.node` and `sherpa-onnx-node` follow the DSH and are proven only against fakes.
- Angular specs not run: `npm run test:frontend` stops in this worktree before any test (two `node_modules` trees: `TS2416` in `slot-outlet.component.ts`, and an unresolved `apexcharts.scss`). `tsc -p tsconfig.spec.json` shows no error left in the changed spec.
- `npm run docs` (rebuilds the whole `docs/`) not run.
- No independent Verifier or reviewer pass in this run.
- Not visually verified. Steps: Settings > Voice, the engine select has six names and the language list has `pt`; with "Automatic" (the default of a new row) the chat microphone answers `409` until step 4; "Light local model" keeps dictating.

### Deviations and decisions

- DECISION FLAGGED FOR REVIEW: for-os receives `{ file, directory, startedAt }` cast to `RecordingSession`, with `prepare()` before each piece vs the full type - its source may not be read.
- DECISION FLAGGED FOR REVIEW: an engine that is not installed under an explicit choice gives `422` (`503` for for-os) vs `503` - "not installed" and "does not load" are told apart.
- DECISION FLAGGED FOR REVIEW: explicit `remote` needs only an address, `auto` also a key vs a key for both - a local server without a key keeps working.
- DECISION FLAGGED FOR REVIEW: the old recording routes stop at 29 s whatever `maxRecordingSeconds` says vs refusing - the light model takes no more.
- DECISION FLAGGED FOR REVIEW: `gpuEnabled` is true while the packs install and false when all fail vs true only after success.
- DECISION FLAGGED FOR REVIEW: `POST /voice/gpu/enable` during an install answers `202` with the view; `409` is for a machine with no card or pack.
- DECISION FLAGGED FOR REVIEW: dictation switched off gives `409` on the new route.
- DECISION FLAGGED FOR REVIEW: the language of the recommendation is the one of the settings, else the locale of the server process.
- DECISION FLAGGED FOR REVIEW: `engines[].reason` is a translation key `voice.engine.*`, and `limits` is `{ maxRecordingSeconds, silenceSeconds, noiseGate }` - the plan names no shape.
- DECISION FLAGGED FOR REVIEW: health rows gained an optional `shown()`, so the `gpu` row is registered at once and listed only with a card.
- DECISION FLAGGED FOR REVIEW: the Parakeet child gets `LD_LIBRARY_PATH` of its platform package on Linux; the DSH sets none.
- Under `auto` the chat button still looks enabled when the light model is present, and its press answers `409` (the roadmap accepts this until step 4).
- The check C32 lists the rows; the health `fix` of `model` installs the model only, the engine has its own row.

### Security (self review)

- Downloads: `https`, pinned hashes, no address from a request. Native code loads only in a child with the scrubbed environment. No redirect is followed to the endpoint. No text, audio or key in a log (C31).
- The open point on a saved key following a new `endpoint` was closed after the review (below).
- A server killed during a piece leaves that WAV in a `0700` folder of the temporary directory.
- Pieces wait in one queue with no limit; the route needs the token.

### Changed files

`plugins/voice/src/{shared,backend}/**`, `src/ui/i18n/{en,pt}.json`, `tests/unit/**`, `README.md`, `AGENTS.md`, `PARITY.md`, `tests/integration/server/voice-transcriptions.test.ts`.
Outside the list: `plugins/voice/src/ui/components/mic-button/mic-button.component.spec.ts` (its mocks of the status lacked the new fields).

### Documented symbols

`catalog.ts` types and `VOICE_MODELS`, `VOICE_ENGINE_PACKAGES`, `VOICE_GPU_PACKS`, `gpuVariants`, `parseNvidiaSmi`, `parseLspci`, `recommendModel`; `VoiceTranscriptionError`; `VoiceEngineId`, `VoiceEngineState`, the new settings fields; the plan functions of `plans.ts`; `toWav`, `SpeechWorker`, `transcriptionUrl`, `transcribeRemote`, `transcribeWithForOs`, `EngineResolver`, `AUTO_ORDER`; the three services and two controllers; `VoiceService.describeWith`.
Commits: `007c22a7`, `f9c30492`, `23924964`, and the spec-mock fix and report commits after them.
Prompt read for the documentation: the start of `prompts/documentation/typescript/doc.md` only.

Tokens (lane A implementer): not available

## Lane A: fixes after the review (`evidence/review-head-probes.txt`)

1. Saved key and another origin: a patch that moves `endpoint` to another origin with the key reference (kept or resent) answers `400` naming `credential`; a path-only change keeps the key. With a new key the row is first saved without a reference, the old secret deleted, then the new one stored and referenced. Saves run one at a time. Test `R1`.
2. Only `${credential:HARNESS_VOICE_API_KEY}`: another reference in a patch answers `400` (the unchanged one of an old row passes, so the other fields can be saved), and `resolveKey()` follows no other. Test `R2`.
3. A model whose engine fails to install answers `failed` with the code, until the next install, cancel or removal. Test `R3`.
4. Cancelling a model stops the engine install only when no other model waits for it. Test `R4`.

Proofs: plugin unit suite `Tests: 127 passed` with the reviewer's six probes copied in for that run (`121` without them); `voice-transcriptions.test.ts` and `voice-health.test.ts` `8 passed`; plugin `typecheck` and eslint clean.
`tests/unit/structure`: `1 failed, 90 passed` - `plugins/voice/src/ui/layout names every drawn property` finds no layout: a folder of step 3, still being written; not touched.

- DECISION FLAGGED FOR REVIEW: an emptied `endpoint` keeps the key, and any address saved after it needs the key again, also the former one - nothing stores the origin of a key.
- DECISION FLAGGED FOR REVIEW: a key saved before any address has to be typed again when the address comes in a later save.
- A request already running while the key is replaced reads its settings and its key a few instructions apart.

No text key is needed in the files of step 3: the `400` message is the server's, shown under the field.
