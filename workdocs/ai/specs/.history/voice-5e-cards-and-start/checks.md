# Voice 5e: the cards follow the engine, and `npm start` never runs an old build - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`
Run ui: `NO_COLOR=1 npm run test:frontend -- "../../../plugins/voice/src/ui/**/*.spec.ts"`
Run server: `NO_COLOR=1 npm --prefix plugins/voice run test:unit -- --verbose`
Run bin: `NO_COLOR=1 NODE_OPTIONS=--experimental-vm-modules npx jest --verbose --testPathPatterns="tests/unit/bin/ng-serve"`

9 checks in 3 slices · 0 one-way doors · 0 open. The title of each test begins with its check, as `S1`.

## Intent

What is left of the owner's list of 2026-12-23 (AD-083, and the plan `voice-5-one-engine`, S1 and S2): health is the last card and should be the first;
the cards are 12 px apart where the other settings pages have 24 px; cards of an engine that is not the chosen one are shown; and
`npm start` runs whatever was built before, so a new screen ran on an old server and the owner tested a build that did not have the
work. And his word of the same day on a chosen for-os: "você coloca lá uma badgezinha também, que ele não funciona no idioma da aplicação. Porque não
vai ser só para português, né?".

## Checks

### S1 - The cards

**C1** - The cards come in this order: Saúde, Reconhecimento, Modelos, Aceleração por GPU, Microfone, Atalho
Proof: run ui | ✓ S1 draws health first

**C2** - "Modelos" shows only with Whisper (its six) or Parakeet (its one), right under "Reconhecimento"; "Aceleração por GPU" only with Whisper and a card in the machine; both appear and leave at once when the engine changes
Proof: run ui | ✓ S2 shows the cards of the chosen engine

**C3** - "Saúde" has only what the chosen engine needs: for-os → for-os and FFmpeg; Whisper → its engine, its model and, with the acceleration on, the graphics libraries; Parakeet → its engine and its model; browser and OpenAI → one line that says nothing has to be installed
Proof: run ui | ✓ S3 shows the health of the chosen engine

**C4** - The cards are in one column 24 px apart (`gap-6`, as the settings page of the core), and a card that is not shown leaves no element and no space
Proof: run ui | ✓ S4 leaves no space for a hidden card

**C5** - The state while the settings are read, and its error show, as today, in the place of the cards
Proof: run ui | ✓ S5 says that it is reading and that it failed

### S2 - The language of the application

**C6** - WHILE the chosen engine does not know the language to recognise, a small warning badge under the choice of the engine names that language in the language of the application ("Não funciona em português"); it is not tied to one language: with the application in Chinese it names Chinese; it leaves when another engine or a language that the engine knows is chosen
Proof: run ui | ✓ S6 warns that the engine does not know the language

**C7** - The reason sent by the server is one for every language, and the sentence of the screen names the language: "O for-os não reconhece português. Usando o reconhecimento do navegador."
Proof: run server | ✓ S7 gives one reason for any unknown language
Proof: run ui | ✓ S7 names the language in the sentence

### S3 - The build that runs

**C8** - WHEN `npm start` runs and a source of the server (`src/shared`, `src/backend`) or of a plugin (its `src` but `src/ui`, its `package.json`) is newer than its build, or the build is missing, THEN that part is built before anything starts, and its name is said; a change only in `src/ui`, a test or a document builds nothing; the server is built before the plugins
Proof: run bin | ✓ S8 builds what is older than its source

**C9** - IF a build fails THEN `npm start` ends with a code other than 0, says which part failed and starts nothing; `--no-build` skips the whole step; `environment.ts` is left as the start patches it, never as the build left it
Proof: run bin | ✓ S9 does not start on a build that failed

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| cards by engine, C2 (5) | for-os C2 · browser C2 · Whisper C2 · Parakeet C2 · OpenAI C2 | - |
| health by engine, C3 (5) | for-os C3 · browser C3 · Whisper C3 · Parakeet C3 · OpenAI C3 | - |
| what makes a build old, C8 (4) | server C8 · plugin C8 · missing build C8 · only the screen C8 | - |

## Swept

- validation: n/a - no input is added
- failure modes: C5, C9
- idempotency: C8 - a second start builds nothing
- authorization: n/a - no route is added
- concurrency: n/a - one start at a time, as today
- data lifecycle: n/a - nothing stored changes
- dependency failure: C9
- state transitions: C2, C6
- observability: C8, C9

## Handoff

- **Settled mid-build:** none
- **Dispatched:** implementer, Claude B Sonnet medium, 2026-12-23, at the commit of this file
- **Boundary:** none
- **Abandoned:** none
- **Walked:** the owner validates in the browser: "EU VALIDO NO BROWSER"
