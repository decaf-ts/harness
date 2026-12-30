# Voice 2: Whisper, Parakeet, graphics card, long recordings and the fallback - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run typecheck`; `npx eslint plugins/voice`
Run settings: `cd plugins/voice && NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config jest.config.cjs tests/unit/voice-settings.test.ts tests/unit/voice-engine-for-os.test.ts --verbose`
Run models: `cd plugins/voice && NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config jest.config.cjs tests/unit/voice-models.test.ts tests/unit/voice-gpu.test.ts --verbose`
Run engines: `cd plugins/voice && NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config jest.config.cjs tests/unit/voice-worker.test.ts tests/unit/voice-transcription.test.ts --verbose`
Run audio: `cd plugins/voice && NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config jest.config.cjs tests/unit/voice-audio.test.ts --verbose`
Run server: `npm run build && npm --prefix plugins/voice run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/voice-transcriptions.test.ts --verbose`
Plan: `workdocs/ai/specs/features/voice-2-local-engines/plan.md`

Each `it` starts with its check id. The native engines, the card and the endpoint are fakes: a child process of ours that answers
like the real one, a fake `nvidia-smi` and a local HTTP server. No test downloads a model or a driver or opens a microphone. The
samples are made in the test.

33 checks in 6 slices · 4 one-way doors · 4 open, of which 1 blocks

## Checks

### S1 - Settings of the new engines

**C1** - A stored row `{ backend: "native", maxRecordingSeconds: 29 }` reads back with both values, `silenceSeconds` 1.5 and `noiseGate` 0.01; a new row has `backend: "auto"` and 120 seconds (AC 1, door 1)
Proof: run settings | ✓ C1 an old row keeps its values

**C2** - Each value of AC 2 and one wrong value of every new field give the result named there, and the message has the name of the field (AC 2)
Proof: run settings | ✓ C2 refuses a value outside the limits

**C3** - `buildForOsConfig` with `pt` has no `language` (AC 3)
Proof: run settings | ✓ C3 never gives Portuguese to for-os

### S2 - Models and their downloads

**C4** - The list has the seven ids with the sizes of the catalogue, and the four machines of AC 4 give `base`, `turbo`, `parakeet-tdt-0.6b-v3` and `small` (AC 4)
Proof: run models | ✓ C4 lists the models and recommends one

**C5** - Installing `turbo` starts the plan of the engine first, then the plan with destination `models/whisper/turbo` and the hash of the catalogue; Parakeet has four files in `models/parakeet/parakeet-tdt-0.6b-v3` (AC 5)
Proof: run models | ✓ C5 installs a model in the models folder

**C6** - After the removal of the active model its folder does not exist and `whisperModel` is empty (AC 6)
Proof: run models | ✓ C6 removes a model

**C7** - A removal during a transcription and one during an install each give 409, and the files stay (AC 7)
Proof: run models | ✓ C7 keeps a model in use

### S3 - Whisper and Parakeet

**C8** - The worker of Whisper receives the path of the active model and `pt`, and `auto` when the setting is `auto` (AC 8)
Proof: run engines | ✓ C8 whisper gets the model and the language

**C9** - The worker of Parakeet receives its four files, provider `cpu` and no language (AC 9)
Proof: run engines | ✓ C9 parakeet runs on the processor

**C10** - Three pieces give one process and three texts in order; 60 seconds later (fake time) the process ended (AC 10)
Proof: run engines | ✓ C10 loads the model once for a dictation

**C11** - An aborted request, the disposal of the plugin and a crash each leave no process and no file in the temporary folder (AC 11)
Proof: run engines | ✓ C11 leaves nothing behind

**C12** - A missing model, an engine that does not load and 120 seconds of silence from the process give 422, 503 and 504 with a reason (AC 12)
Proof: run engines | ✓ C12 names why there is no text

### S4 - Graphics card

**C13** - The outputs of `nvidia-smi` for compute 8.9 and 5.2, of `lspci` for AMD and Intel, and none of the two, give the variants of AC 13 (AC 13)
Proof: run models | ✓ C13 the card decides the driver

**C14** - The pack counts as ready only after the load check of a process apart ends with 0 (AC 14)
Proof: run models | ✓ C14 loads the pack before it is ready

**C15** - CUDA that fails gives Vulkan with the reason of CUDA kept; both failing leaves `gpuEnabled: false` and the two reasons (AC 15)
Proof: run models | ✓ C15 tries the next driver and ends in the processor

**C16** - Reasons with `libvulkan`, `libnccl` and `libcublas` give a row `admin` with `libvulkan1`, `libnccl2` and `nvidia-cuda-toolkit` (AC 16)
Proof: run models | ✓ C16 names the packages of a missing library

**C17** - A variant that fails in a piece gives the text of the processor and `device: "cpu"` (AC 17)
Proof: run engines | ✓ C17 the processor finishes the piece

**C18** - Turning it off removes the folder of the pack, and the next piece has `device: "cpu"` (AC 18)
Proof: run models | ✓ C18 turns the acceleration off

### S5 - Long recordings

**C19** - 20 s, 20.1 s and 600 s give 1 piece, 2 pieces and pieces of at most 20 s whose samples together are the recording; a pause at 17.3 s is the cut (AC 19, door 4)
Proof: run audio | ✓ C19 cuts in the quietest moment

**C20** - Without a pause the next piece begins 16000 samples before the cut, and the two texts of AC 20 give one sentence (AC 20)
Proof: run audio | ✓ C20 removes the words said twice

**C21** - `["a", "", "b"]` gives `a b`; an empty list gives an empty text (AC 21)
Proof: run audio | ✓ C21 joins the pieces in order

**C22** - The three texts of AC 22, with every phrase of the list of DSH, give the result named there (AC 22)
Proof: run audio | ✓ C22 drops what is invented in silence

### S6 - Choice of the engine and fallback

**C23** - The table of the order: Parakeet, Whisper, endpoint, browser, each with the ones before it missing (AC 23, door 2)
Proof: run engines | ✓ C23 automatic takes the first usable engine

**C24** - A 503 of Parakeet gives the text of Whisper for the same piece, and the next piece goes to Whisper with no call to Parakeet; a saved setting makes Parakeet be asked again (AC 24)
Proof: run engines | ✓ C24 automatic goes to the next engine

**C25** - With `backend: "whisper"` and an engine that fails, the answer is its error and the fake endpoint saw no request (AC 25)
Proof: run engines | ✓ C25 an explicit choice never changes engine

**C26** - With the browser as engine the route answers 409 (AC 26)
Proof: run server | ✓ C26 the browser engine takes no audio here

**C27** - The three addresses of AC 27 give the paths named there, with the remote model and the key; a redirect and a 500 each give 502, and the message has no key (AC 27)
Proof: run engines | ✓ C27 asks the endpoint for each piece

**C28** - The fake for-os receives a WAV of 16 kHz inside a folder with mode 700, which is gone after a text, a failure and a cancel (AC 28)
Proof: run engines | ✓ C28 gives for-os a file and removes it

**C29** - The status has `resolved` and a line for each of the five engines, with a reason for the ones not usable (AC 29)
Proof: run server | ✓ C29 says which engine a dictation uses

**C30** - Text that is not base64, an odd number of bytes and 30.1 seconds give 400, 400 and 413; a good piece gives 200 (AC 30)
Proof: run server | ✓ C30 checks the piece it receives

**C31** - With the text "segredo falado" and a key, no line of the captured log has either (AC 31)
Proof: run engines | ✓ C31 keeps speech and key out of the log

**C32** - The health list has the rows `whisper-engine`, `parakeet-engine`, `model` and, with a card, `gpu` (AC 32)
Proof: run models | ✓ C32 the health list has the engines

**C33** - The routes of models and card answer 401 without a token, 403 from another machine when they change something, 404 for an unknown model, and 200 or 202 as in the table of the plan (AC 4, 5, 6, 13, 14, 18, door 3)
Proof: run server | ✓ C33 answers the statuses of models and card

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| values of `backend` (6) | auto C23 · browser C26 · whisper C8 · parakeet C9 · native C28 · remote C27 | - |
| new fields with limits (11) | backend C2 · whisperModel C2 · maxRecordingSeconds C2 · silenceSeconds C2 · noiseGate C2 · gpuEnabled C2 · gpuVariant C2 · gain C2 · echoCancellation and noiseSuppression C2 · autoGainControl C2 · normalize C2 | - |
| models (7) | tiny C4 · base C4 · small C4 · medium C4 · large C4 · turbo C4 · parakeet C4 | - |
| recommendation, AC 4 (4) | small machine C4 · card C4 · Portuguese C4 · other language C4 | - |
| cards, AC 13 (5) | NVIDIA new C13 · NVIDIA old C13 · AMD C13 · Intel C13 · none C13 | - |
| order of automatic (4) | Parakeet C23 · Whisper C23 · endpoint C23 · browser C23 | - |
| `POST /voice/transcriptions` statuses (9) | 200 C30 · 400 C30 · 401 C33 · 409 C26 · 413 C30 · 422 C12 · 502 C27 · 503 C12 · 504 C12 | - |
| `GET /voice/status` statuses (2) | 200 C29 · 401 C33 | - |
| `GET /voice/models` statuses (2) | 200 C33 · 401 C33 | - |
| `POST /voice/models/:id/install` statuses (4) | 202 C33 · 401 C33 · 403 C33 · 404 C33 | - |
| `POST /voice/models/:id/cancel` statuses (4) | 200 C33 · 401 C33 · 403 C33 · 404 C33 | - |
| `DELETE /voice/models/:id` statuses (5) | 200 C33 · 401 C33 · 403 C33 · 404 C33 · 409 C7 | - |
| `GET /voice/gpu` statuses (2) | 200 C33 · 401 C33 | - |
| `POST /voice/gpu/enable` statuses (4) | 202 C33 · 401 C33 · 403 C33 · 409 C33 | - |
| `POST /voice/gpu/disable` statuses (3) | 200 C33 · 401 C33 · 403 C33 | - |

## Swept

- validation: C2, C30
- failure modes: C11, C12, C15, C17
- idempotency: existing - the installer of `voice-1-installer-and-health` makes one download of two starts
- authorization: C33
- concurrency: C7, C10
- data lifecycle: C1, C6, C11, C28
- dependency failure: C15, C24, C25, C27
- state transitions: C14, C24
- observability: C31

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** all 33 checks closed by `007c22a7`, `f9c30492` (C19 to C22 by `8c1203a9`); no Verifier yet
- **Abandoned:** none
- **Walked:** no new screen in this spec
