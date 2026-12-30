# Voice 3: the voice settings screen and the capture test - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run typecheck`; `npx eslint plugins/voice`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run screen: `npm run test:frontend -- '../../../plugins/voice/src/ui/layout/**/*.spec.ts' '../../../plugins/voice/src/ui/components/**/*.spec.ts'`
Run capture: `npm run test:frontend -- '../../../plugins/voice/src/ui/helpers/**/*.spec.ts'`
Run structure: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure --verbose`
Plan: `workdocs/ai/specs/features/voice-3-settings-screen/plan.md`

Each `it` starts with its check id. The specs draw the real section from its layout model, as
`plugins/skills/src/ui/layout/SkillsLayoutModel.spec.ts` does, with a fake transport and a fake `MediaStream`, `AudioContext` and
`SpeechRecognition`. No check opens a browser: the owner walks the screen (his decision of 2026-12-23), and the steps are in
`IMPLEMENTER-PROMPT.md`.

28 checks in 3 slices · 2 one-way doors · 3 open, of which 1 block

## Checks

### S1 - Cards and fields

**C1** - The section draws the seven titles of AC 1 in that order, each outside its card (AC 1, door 1)
Proof: run screen | ✓ C1 draws the cards in order

**C2** - The list has the six names of AC 2 (AC 2)
Proof: run screen | ✓ C2 lists the engines

**C3** - Choosing each of the six engines shows the three remote fields only for "Compatível com OpenAI" (AC 3)
Proof: run screen | ✓ C3 shows the remote fields only for the remote engine

**C4** - The three limits are in the page for each of the six engines (AC 4)
Proof: run screen | ✓ C4 keeps the limits for every engine

**C5** - A change of silence sends `{ silenceSeconds: 3 }` and nothing else; an empty number sends nothing; a `400` leaves the typed value and the message in the row (AC 5)
Proof: run screen | ✓ C5 saves the field that changed

**C6** - "Restaurar padrões" of each card sends the fields of that card only (AC 6)
Proof: run screen | ✓ C6 restores one card

**C7** - F9 is saved, `a` shows the refusal, and Tab is not prevented (AC 7)
Proof: run screen | ✓ C7 takes a function key

**C8** - Before the answer there is a loading state; after a failure there is an alert, and trying again draws the cards (AC 8)
Proof: run screen | ✓ C8 says that it is reading and that it failed

**C9** - `en.json` and `pt.json` have the same keys, no key of the section is drawn as a key, and the labels of the three prints are in `pt.json` (AC 9)
Proof: run screen | ✓ C9 has every text in the two languages

### S2 - Graphics card, models and health

**C10** - With a card the title has its name and "100 MB" for a pack of that size; without one the card is not in the page (AC 10)
Proof: run screen | ✓ C10 draws the card only when there is one

**C11** - Progress 40, then ready; and CUDA failed with Vulkan in use shows the two names and the reason (AC 11)
Proof: run screen | ✓ C11 shows the driver being installed

**C12** - "Baixar", progress, "Cancelar", "Ativar" and "Remover" each ask their route when used; "Remover" only after the confirmation (AC 12)
Proof: run screen | ✓ C12 downloads, activates and removes a model

**C13** - The four cases of AC 13 save the values named there (AC 13)
Proof: run screen | ✓ C13 an active model chooses its engine

**C14** - A row that is ok, one of each kind of repair and a warning have their state in words and their button (AC 14)
Proof: run screen | ✓ C14 draws the health rows

**C15** - `declined` and `unavailable` show a text of their own and the command, and "Copiar comando" copies it (AC 15)
Proof: run screen | ✓ C15 gives the command when the password was not given

**C16** - With fake time, a running install is asked once a second, and not again after it ends or the section is destroyed (AC 16)
Proof: run screen | ✓ C16 asks only while something runs

### S3 - Microphone and capture test

**C17** - The list has the default and two microphones, and a saved name that is missing has "indisponível" (AC 17)
Proof: run screen | ✓ C17 lists the microphones

**C18** - The five controls save their field, and the next `getUserMedia` and gain have those values (AC 18)
Proof: run capture | ✓ C18 records with the chosen filters

**C19** - Drawing the section makes no call to `getUserMedia` (AC 19)
Proof: run screen | ✓ C19 does not open the microphone by itself

**C20** - A test with Whisper shows the bar at the measured level, the name of the engine, "Processando áudio…" and the text (AC 20)
Proof: run screen | ✓ C20 tests the chosen engine

**C21** - With the engine of the browser the live text shows, the final text is the result, and the transport saw no piece (AC 21)
Proof: run screen | ✓ C21 tests the recognition of the browser

**C22** - The two levels of AC 22, silence 0 and the longest duration end the recording as named there, with fake time (AC 22)
Proof: run capture | ✓ C22 ends in silence or at the limit

**C23** - Each of the six failures of AC 23 has its own text (AC 23)
Proof: run screen | ✓ C23 says what is wrong with the microphone

**C24** - A piece that fails once gives the whole text; one that fails twice gives the others and `missed: 1` (AC 24, door 2)
Proof: run capture | ✓ C24 loses only the piece that failed

**C25** - Closing the section, turning the plugin off and Escape each stop every track and give no text, also with pieces waiting (AC 25)
Proof: run capture | ✓ C25 releases the microphone

**C26** - After a test the insertion service of the chat has no request (AC 26)
Proof: run screen | ✓ C26 never writes in the chat

**C27** - The plugin gives a layout and no model form, its `package.json` has no `settings` block, the positions of the layout have the six names, and `ui` imports nothing of `backend` (door 1)
Proof: run structure | ✓ C27 the voice section is a layout

**C28** - The present structure tests pass, `one file of the plugin imports for-os` included (regression)
Proof: run structure | ✓ one file of the plugin imports for-os, and it is not enabled by default

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| cards, AC 1 (7) | GPU C1 · Microfone C1 · Reconhecimento C1 · Modelos C1 · Testar captura C1 · Atalho C1 · Saúde C1 | - |
| engines, AC 2 (6) | auto C2 · browser C2 · whisper C2 · parakeet C2 · native C2 · remote C2 | - |
| source controls: print 1 (7) | engine C2 · endpoint C3 · credential C3 · duration C5 · silence C5 · noise C5 · restore C6 | - |
| source controls: print 2 (7) | GPU switch C11 · input device C17 · volume C18 · echo C18 · noise reduction C18 · automatic gain C18 · normalize C18 | - |
| source controls: print 3 (3) | record test C20 · shortcut C7 · restore C6 | - |
| choice of the model, AC 13 (4) | Whisper with automatic C13 · Whisper with Parakeet C13 · Whisper with the light model C13 · Parakeet C13 | - |
| kinds of repair (3) | install C14 · admin C14 · manual C14 | - |
| failures of the capture, AC 23 (6) | denied C23 · missing C23 · taken away C23 · not secure C23 · no recognition C23 · refused by the server C23 | - |
| ends of a recording, AC 22 (4) | silence C22 · silence off C22 · limit C22 · button C20 | - |

## Swept

- validation: C5, C7
- failure modes: C8, C11, C23, C24
- idempotency: existing - `DcfHarnessSettingsSaveQueueService` sends one request at a time, the newest values last
- authorization: existing - the server refuses installs from another machine (specs 1 and 2); the row shows the refusal
- concurrency: C25
- data lifecycle: C5, C25
- dependency failure: C15, C24
- state transitions: C11, C12, C20
- observability: n/a - the screen writes no log, and the text of a test is never kept

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** `28529911..8fa6b5d8`; `proofs.md` 32 pass, 0 fail; no Verifier dispatched by the implementer
- **Abandoned:** none
- **Walked:** the owner walks the screen; no agent opens a browser (his decision of 2026-12-23)
