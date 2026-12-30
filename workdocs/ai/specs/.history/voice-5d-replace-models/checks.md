# Voice 5d: replace the Whisper models already installed - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`
Run ui: `NO_COLOR=1 npm run test:frontend -- "../../../plugins/voice/src/ui/**/*.spec.ts"`
Run server: `NO_COLOR=1 npm --prefix plugins/voice run test:unit -- --verbose`

7 checks in 2 slices · 1 one-way door · 0 open. The title of each test begins with its check, as `R1`.

## Intent

Whisper models stay on the disk until each one is removed by hand, up to 3 GB each. The owner, 2026-12-23: "Antes mesmo de começar a instalar, você manda
um [modal] do harness com a pergunta: você já tem tal modelo do Whisper instalado, ou outros modelos do Whisper instalados, se tiver mais
de um. Deseja remover os anteriores [...]? Se sim, faz o download. No final, remove. Porque se der erro no download, os antigos permanecem e o
padrão anterior fica". After this, the download of another Whisper model asks first, and the old ones leave only once the new one is ready.

## One-way doors

1. `POST /voice/models/:id/install` takes an optional body `{ replace?: string[] }`: ids of installed Whisper models that the server removes when this
   model is ready. The answer stays the state of the install. Rejected: removing from the browser, because a closed page would leave the
   old ones, and removing before the download, because a failed download would leave the user with none.

## Checks

### S1 - The question

**C1** - Pressing "Baixar" of a Whisper model while other Whisper models are installed opens the modal of the harness before anything is downloaded; with one, it names it ("Você já tem o modelo Whisper Pequeno instalado."); with more, it lists them all; with none, or for Parakeet, it does not ask
Proof: run ui | ✓ R1 asks before it downloads another Whisper model

**C2** - The modal has "Baixar e remover" with the size that will be freed, and "Baixar e manter": the first sends the ids in `replace`, the second sends none; closing it (X, Escape, outside) downloads nothing
Proof: run ui | ✓ R2 downloads with the answer of the user

### S2 - The replacement

**C3** - The old models leave only when the new one is verified and ready: while it downloads they are on the disk and the active one goes on being used
Proof: run server | ✓ R3 removes the old models at the end

**C4** - IF the download fails, its check fails, or it is cancelled, THEN every old model stays and the active one stays the same; a later install of the same model without `replace` removes nothing
Proof: run server | ✓ R4 keeps the old models when the download does not end well

**C5** - When the active model is one of those removed, the new model becomes the active one before the old one leaves, so Whisper is never without a model; when it is not, the active one does not change; the chosen engine never changes
Proof: run server | ✓ R5 passes the place of the active model to the new one

**C6** - An old model in use by a transcription is removed when that ends, not cut; one already gone is no error; one that cannot be removed stays, the new one stays ready, and the log says it
Proof: run server | ✓ R6 waits for a model in use

**C7** - `replace` with an unknown id, Parakeet, the model itself, or not a list of texts answers 400 and starts nothing; from another machine the route answers 403 as today
Proof: run server | ✓ R7 refuses a wrong list

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1 (3) | with `replace` C3 · without C4 · wrong C7 | - |
| answers of the modal (3) | remove C2 · keep C2 · close C2 | - |
| ends of the download (4) | ready C3 · failed C4 · check failed C4 · cancelled C4 | - |

## Swept

- validation: C7
- failure modes: C4, C6
- idempotency: C4
- authorization: C7
- concurrency: C6
- data lifecycle: C5
- dependency failure: C4
- state transitions: C3, C5
- observability: C6

## Handoff

- **Settled mid-build:** none
- **Dispatched:** implementer, Claude B Sonnet medium, 2026-12-23, at the commit of this file
- **Boundary:** none
- **Abandoned:** none
- **Walked:** the owner validates in the browser: "Eu valido no browser"
