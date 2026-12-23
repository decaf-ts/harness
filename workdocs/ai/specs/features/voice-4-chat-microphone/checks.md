# Voice 4: the chat microphone works like the one of the DSH - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run typecheck`; `npx eslint plugins/voice src/ui/harness/workspaces`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run mic: `npm run test:frontend -- '../../../plugins/voice/src/ui/components/mic-button/*.spec.ts' '../../../plugins/voice/src/ui/components/capture-bar/*.spec.ts'`
Run chat: `npm run test:frontend -- '../../ui/harness/workspaces/**/*.spec.ts'`
Run structure: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure --verbose`
Run server: `npm run build && npm --prefix plugins/voice run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/voice-routes.test.ts --verbose`
Plan: `workdocs/ai/specs/features/voice-4-chat-microphone/plan.md`

Each `it` starts with its check id. The microphone, the engines and the server are fakes. No check opens a browser: the owner walks
the screen (his decision of 2026-12-23), and the steps are in `IMPLEMENTER-PROMPT.md`.

21 checks in 3 slices · 2 one-way doors · 4 open, of which 1 blocks

## Checks

### S1 - Press, speak, press

**C1** - After a press the row has "Cancelar gravação", the bars and "Parar gravação", and the other controls are hidden but still in the page with their state (AC 1, door 2)
Proof: run chat | ✓ C1 the capture row takes the place of the controls

**C2** - Levels 0, 0.1 and 0.2 give bars of 2, 19 and 36 units, and after 100 ms the last two bars have the last two levels (AC 2)
Proof: run mic | ✓ C2 the bars follow the voice

**C3** - With `prefers-reduced-motion` no class of animation is used, and a live region says "Gravando" and "Transcrevendo…" (AC 3)
Proof: run mic | ✓ C3 says the state in words

**C4** - A press on the row ends the recording, the controls are back, and the button has the four bars until the text arrives (AC 4)
Proof: run mic | ✓ C4 shows that it is transcribing

**C5** - "abc" with the caret after "a" and the text "x" gives "axbc" with the caret at 2, a selection is replaced, and nothing is sent (AC 5, door 1)
Proof: run chat | ✓ C5 puts the text where the caret was

**C6** - A letter typed at the end while speaking stays, and the text goes to the present caret (AC 6)
Proof: run chat | ✓ C6 loses no typed letter

**C7** - With another conversation open the two drafts are unchanged, and "Inserir aqui" puts the text in the open one (AC 7)
Proof: run chat | ✓ C7 keeps the text of another conversation

**C8** - An empty text changes nothing in the draft (AC 8)
Proof: run mic | ✓ C8 an empty text changes nothing

**C9** - A change of engine and of limits saved after the button was drawn is used by the next press (AC 9)
Proof: run mic | ✓ C9 uses the settings of the moment

### S2 - Shortcut, cancel and failures

**C10** - A short press of F8 begins and the next one ends; 600 ms held ends at the release; a repeated key and a key with Ctrl do nothing (AC 10)
Proof: run mic | ✓ C10 the key works tapped and held

**C11** - Escape and "Cancelar gravação" stop the tracks and give no text, also with a piece waiting; with a dialog open Escape is not prevented (AC 11)
Proof: run mic | ✓ C11 cancels without a text

**C12** - A `blur` of the window leaves the recording on (AC 12)
Proof: run mic | ✓ C12 goes on without the focus

**C13** - A refused microphone and an engine with 503 each leave the button usable with the reason in its name; `missed: 2` inserts the text and says 2 (AC 13)
Proof: run mic | ✓ C13 says why it failed

**C14** - With `resolved` Parakeet and an answer of Whisper, the tooltip has "Whisper local" (AC 14)
Proof: run mic | ✓ C14 says which engine answered

**C15** - Plugin off gives the disabled button of the chat; no usable engine gives the disabled one of the plugin with the reason (AC 15)
Proof: run mic | ✓ C15 is disabled with a reason

**C16** - Destroying the component during a recording stops every track, and `workspaceComposerMicExpanded` is false (AC 16)
Proof: run mic | ✓ C16 releases the microphone when it goes away

**C17** - With an agent running, the button that stops it is in the page and a press on it sends one stop request during a recording (AC 17)
Proof: run chat | ✓ C17 keeps the stop button of the agent

### S3 - What leaves

**C18** - The three old routes answer 404; the status answers 200 without the six fields that leave, and 401 without a token (AC 18)
Proof: run server | ✓ C18 the old recording routes are gone

**C19** - No file of `plugins/voice/src` starts a capture of FFmpeg, and one file imports for-os (AC 19)
Proof: run structure | ✓ C19 the server opens no microphone

**C20** - No guide in use says 29 seconds of recording, and the four guides have `externals/models` (AC 20)
Proof: run structure | ✓ C20 the guides have the new limits

**C21** - The present specs of the workspace chat and of its composer pass (regression)
Proof: `npm run test:frontend -- '../../ui/harness/workspaces/**/*.spec.ts' '../../ui/agent/components/chat-composer/*.spec.ts'`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| states of the button (4) | idle C10 · recording C1 · transcribing C4 · disabled C15 | - |
| controls of the capture row (3) | cancel C11 · bars C2 · stop C4 | - |
| ways to end a recording (5) | button C4 · key C10 · release of the key C10 · Escape C11 · component gone C16 | - |
| where the text goes (4) | caret C5 · selection C5 · changed draft C6 · other conversation C7 | - |
| `GET /voice/status` statuses (2) | 200 C18 · 401 C18 | - |
| `POST /voice/start`, `POST /voice/stop`, `POST /voice/cancel` statuses (1) | 404 C18 | - |
| guides (4) | plugin README C20 · root README C20 · HowToUse C20 · PARITY C20 | - |

## Swept

- validation: existing - the server checks each piece (spec 2)
- failure modes: C13
- idempotency: C10
- authorization: C18
- concurrency: C7, C11
- data lifecycle: C5, C7, C16
- dependency failure: C13, C15
- state transitions: C4, C10, C16
- observability: n/a - the text is never logged, and the reason shows in the button

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** `c2a9359c`..`917f8e79`; C1 to C21 run green, see `REPORT.md`; C16 of `voice-1` changed, flagged there
- **Abandoned:** none
- **Walked:** the owner walks the screen; no agent opens a browser (his decision of 2026-12-23)
