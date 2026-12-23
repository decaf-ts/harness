# Voice 5b: each engine with its own rule, and the test beside the choice - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`
Run ui: `NO_COLOR=1 npm run test:frontend -- "../../../plugins/voice/src/ui/**/*.spec.ts" "../../../plugins/workspaces/src/ui/components/chat/*.spec.ts"`
Run server: `NO_COLOR=1 npm --prefix plugins/voice run test:unit -- --verbose`
Run host: `NO_COLOR=1 NODE_OPTIONS=--experimental-vm-modules npx jest --verbose --testPathPatterns="tests/unit/server/voice-raw-body"`

12 checks in 3 slices · 2 one-way doors · 0 open. The title of each test begins with its check, as `N1`.

## Intent

Asked by the owner on 2026-12-23 while walking the screen of voice 5a. "Automático" tries Parakeet first, which the owner has not tested,
and never for-os. The test of the capture is far below the choice it tests. The settings do not say which engines an option changes. Every
recording is cut in pieces of 20 seconds, though only for-os (30 seconds) and Parakeet need it: the DSH gives Whisper and the remote server the
whole recording (`host/voice.ts` `runLocal`, only `sherpa-onnx` calls `splitAtSilence`). And a field asks the user for a longest
recording, when each engine has its own rule.

After this: for-os first; the test under the language; small badges with the engines an option applies to; the whole recording to
Whisper and to the remote server; no field for the duration, the rules are constants in the code.

## One-way doors

1. Body of `POST /voice/transcriptions`: `application/octet-stream`, the raw 16 kHz mono PCM16LE of one whole recording, at most 19200000 bytes
   (600 seconds); answer `{ text, engine, device }` as today. `isRawBodyRequest` of `src/backend/server/bootstrap.ts` lets it in. Rejected: base64 in
   JSON, as the DSH, because our server takes 2 MB of JSON and ten minutes are 26 MB.
2. The field `maxRecordingSeconds` leaves `VoiceSettings`, `PUT /voice/settings` and `limits` of `GET /voice/status`. A stored row that has it goes on being
   read and saved, without it in the answer. Rejected: keeping it hidden, because nothing would read it.

## Checks

### S1 - The order of "Automático"

**C1** - `AUTO_ORDER` is `["native", "whisper", "parakeet", "remote", "browser"]`, and `auto` resolves to the first usable one in it: for-os when its package is there, even with every other engine ready; Whisper, Parakeet, remote and browser as each one before is missing
Proof: run server | ✓ N1 automatic follows the constant, for-os first

**C2** - When for-os fails to load or to transcribe under `auto`, the same recording goes to the next engine and for-os is left out until the settings change
Proof: run server | ✓ N2 automatic goes on when for-os fails

### S2 - The recording of each engine

**C3** - A recording of 65 s reaches Whisper and the remote server in one piece of 65 s, for-os in pieces of at most 29 s and Parakeet in pieces of at most 20 s, and the texts are joined in order
Proof: run server | ✓ N3 gives each engine the recording it takes

**C4** - One constant holds the piece of each engine: for-os 30 minus 1, Parakeet 20, none for the others; a recording of 29 s is one piece for for-os and one of 30 s is two
Proof: run server | ✓ N4 cuts for-os at 30 minus 1

**C5** - The browser sends one request with the raw samples for one recording, for every engine but the browser, and tries once more when it fails; a second failure shows the reason, and no part is given as if it were all
Proof: run ui | ✓ N5 sends the whole recording once

**C6** - The route answers 200 to a raw body, 415 to JSON, 413 over 19200000 bytes, 400 to an empty or odd body, on the host with its guard
Proof: run host | ✓ N6 takes the raw recording

**C7** - An engine has 120 s or twice the length of the recording, the longer of the two, and then the answer is 504
Proof: run server | ✓ N7 gives a long recording more time

**C8** - `maxRecordingSeconds` is not in the settings, the status or the screen; a patch with it answers 400; a stored row with it is read and saved again; every recording ends at 600 s
Proof: run server | ✓ N8 has no longest recording to choose
Proof: run ui | ✓ N8 ends a forgotten recording at 600 seconds

### S3 - The screen

**C9** - In "Reconhecimento" the row "Testar captura" is right under "Idioma" and above "Palavras-chave", and there is no card of its own any more
Proof: run ui | ✓ N9 tests the capture under the language

**C10** - Changing the engine shows at once, in the test, the name of the engine that would be used; with "Automático" it is the one the server resolves; a test that is recording is cancelled and the text of the engine before goes away
Proof: run ui | ✓ N10 names the engine as soon as it is chosen

**C11** - Each option that not every engine uses has, under its text, one small badge for each engine it applies to, from one table in `shared`; an option for all has none
Proof: run ui | ✓ N11 shows the engines of each option

**C12** - The badges are readable by a screen reader as one phrase ("Vale para: ...") and exist in the two languages
Proof: run ui | ✓ N12 says the engines in words

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1, statuses this change decides (4) | 200 C6 · 415 C6 · 413 C6 · 400 C6 | - |
| door 2, places the field leaves (4) | settings C8 · status C8 · patch C8 · screen C8 | - |
| `AUTO_ORDER` (5) | `native` C1 · `whisper` C1 · `parakeet` C1 · `remote` C1 · `browser` C1 | - |
| piece of each engine (5) | for-os C3 · Whisper C3 · Parakeet C3 · remote C3 · browser C5 | - |
| options of for-os, Whisper, Parakeet and OpenAI (7) | echo C11 · noise reduction C11 · automatic gain C11 · normalize C11 · noise threshold C11 · device C11 · volume C11 | - |
| options of fewer engines (2) | keywords: for-os C11 · language: for-os, browser, Whisper, OpenAI C11 | - |
| options for all, no badge (2) | engine C11 · stop after silence C11 | - |

## Swept

- validation: C6, C8
- failure modes: C2, C5, C7
- idempotency: C5 - the second try sends the same recording
- authorization: existing - the guard of the server answers 401 on every `/voice` route
- concurrency: existing - the queue of `VoiceTranscriptionService`, one recording at a time for the local engines
- data lifecycle: C8
- dependency failure: C2
- state transitions: C10
- observability: n/a - audio, text and key never go to a log

## Out of scope

- No automatic mode, the browser as the only fallback, for-os as the default, order and spacing of the cards, models: later specs (AD-083).

## Handoff

- **Settled mid-build:** none
- **Dispatched:** implementer, subagent Sonnet medium, 2026-12-23, at the commit of this file
- **Boundary:** none
- **Abandoned:** none
- **Walked:** the owner validates in the browser: "EU VALIDO NO BROWSER"
