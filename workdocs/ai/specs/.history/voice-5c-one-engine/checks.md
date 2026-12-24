# Voice 5c: the user chooses the engine, and the browser takes over - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`
Run ui: `NO_COLOR=1 npm run test:frontend -- "../../../plugins/voice/src/ui/**/*.spec.ts" "../../../plugins/workspaces/src/ui/components/chat/*.spec.ts"`
Run server: `NO_COLOR=1 npm --prefix plugins/voice run test:unit -- --verbose`

10 checks in 2 slices · 2 one-way doors · 0 open. The title of each test begins with its check, as `P1`.

## Intent

The list of engines has "Automático", which the owner decided against (AD-083) and complained about again on 2026-12-23: "por mim nem tinha esse
automático [...] o usuário escolhe o motor e o motor cai para o browser se não conseguir ser utilizado". It also sent Portuguese to for-os, which
does not know it. After this there is no automatic mode: the user chooses one of five engines, for-os is the default, and when the chosen one
cannot be used, for whatever reason known before the recording, the browser recognises instead and the screen says why.

## One-way doors

1. `backend: "native" | "browser" | "whisper" | "parakeet" | "remote"`, default `native`. A stored `auto` reads as `native`; a patch with `auto` answers 400. Rejected:
   keeping `auto` hidden, because the owner said there is no automatic mode.
2. `GET /voice/status` answers `resolved` (the chosen engine, or `browser`) and `fallback` (translation key of the reason, absent when there is none). The status and
   `POST /voice/transcriptions` take `?locale=<language of the application>`, because only the browser knows it. Rejected: saving that language in the settings,
   because it is of each browser.

## Checks

### S1 - One engine, and the browser

**C1** - The settings take the five engines; a new row has `native`; a stored `auto` reads as `native`; a patch with `auto` answers 400
Proof: run server | ✓ P1 has no automatic mode

**C2** - The chosen engine resolves to itself when it can be used, and to `browser` with its reason when it cannot: for-os without its package or without FFmpeg, Whisper without an active model or without its engine, Parakeet without its model or without its engine, OpenAI without an address; no other engine is ever taken
Proof: run server | ✓ P2 falls to the browser and to no other engine

**C3** - for-os falls to the browser when the language to recognise is not one it knows: application in Portuguese and "Detectar automaticamente", or Portuguese chosen; with the application in Portuguese and English chosen, or the application in English, it stays for-os
Proof: run server | ✓ P3 leaves Portuguese to the browser

**C4** - A local engine that does not load, stops or takes too long ends that recording with its reason, and the next ones use the browser until the settings or the installs change; the server OpenAI compatible that answers an error shows the reason each time and stays the engine
Proof: run server | ✓ P4 uses the browser after an engine that failed

**C5** - OpenAI can be chosen before it has an address: the choice is saved, and the browser is used until there is one
Proof: run server | ✓ P5 saves the remote engine without an address

**C6** - The browser tells the server the language of the application in the status and in each transcription, and asks the status again when that language changes
Proof: run ui | ✓ P6 tells the language of the application

### S2 - What the user sees

**C7** - The list has five choices, "Modelo leve (for-os, sem português)" first, and no "Automático"
Proof: run ui | ✓ P7 lists five engines

**C8** - While the browser takes the place of the chosen engine, its reason shows under the choice of the engine, in "Testar captura" and in the tooltip of the microphone of the chat, as "<razão> Usando o reconhecimento do navegador."; it goes away when the engine can be used
Proof: run ui | ✓ P8 says why the browser is used

**C9** - With the chosen engine replaced, the microphone of the chat and the test record with the recognition of the browser and send no audio to the server
Proof: run ui | ✓ P9 dictates with the browser in its place

**C10** - IF the browser has no recognition either, THEN the button and the test say that this browser does not recognise speech and to choose or install another engine; "Restaurar padrões" saves `native`
Proof: run ui | ✓ P10 says when nothing can recognise

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1 (7) | `native` C1 · `browser` C1 · `whisper` C1 · `parakeet` C1 · `remote` C1 · stored `auto` C1 · patch `auto` C1 | - |
| door 2 (3) | `resolved` C2 · `fallback` C2 · `locale` C3 | - |
| reasons to fall (8) | no package C2 · no FFmpeg C2 · no Whisper model C2 · no Whisper engine C2 · no Parakeet model C2 · no Parakeet engine C2 · no address C2 · language C3 | - |
| language examples (4) | application pt C3 · chosen pt C3 · application pt and chosen en C3 · application en C3 | - |
| places of the reason (3) | engine C8 · test C8 · chat C8 | - |

## Swept

- validation: C1
- failure modes: C4, C10
- idempotency: existing - a second try sends the same recording
- authorization: existing - the guard of the server answers 401 on every `/voice` route
- concurrency: C4 - the engine left out is one for the server, with its reason
- data lifecycle: C1
- dependency failure: C2, C4
- state transitions: C8
- observability: n/a - audio, text and key never go to a log

## Out of scope

- Health first, order and spacing of the cards, the models card by engine: later specs (AD-083).

## Handoff

- **Settled mid-build:** none
- **Dispatched:** implementer, subagent Sonnet medium, 2026-12-23, at the commit of this file
- **Boundary:** none
- **Abandoned:** the order of "Automático" (`AUTO_ORDER`, voice 5b C1 and C2): leaves with this change
- **Walked:** the owner validates in the browser: "EU VALIDO NO BROWSER"
