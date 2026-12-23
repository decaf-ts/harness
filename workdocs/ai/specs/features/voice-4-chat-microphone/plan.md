# Voice 4: the chat microphone works like the one of the DSH

**Status**: waiting for the owner's approval. Nothing is built before he gives it.

## Problem

The microphone of the chat only turns red while it records: nothing shows that the voice is being heard. It asks the server for its
state every second, records the microphone of the server machine with FFmpeg, ends at 29 seconds, and puts the text where the
caret is when the text arrives, which may not be where it was when the person began to speak. The owner reported that it works
"more or less", with no detail yet.

When this ships, a press opens a bar that moves with the voice, another press ends it, and the text of the engine chosen in the
settings appears where the caret was.

## Skills

- `harness-ui-components` (`workdocs/ai/skills`), `references/transport.md`: the button and the capture bar.
- `harness-plugin` (`workdocs/ai/skills`): the seat `chat-region.composer.microphone` and the routes that leave.
- `decaf-angular-component` and `decaf-angular-styling` (`workdocs/ai/skills`): structure, `theme.ts`, tokens, reduced motion.
- `decaf-code-smells` (`workdocs/ai/skills`): before each class string and wrapper.
- `decaf-angular-testing` (`workdocs/ai/skills`): the specs of the button and of the chat.
- `accessibility-audit` (global): states said in words, focus after the bar closes.
- `skt-code-documenter` (global): JSDoc and the pages that say 29 seconds.

## Shape

It reuses `DictationRun` of `voice-3-settings-screen` whole, the shortcut, hold and Escape rules of the present button, and the
drawing of DSH `src/tools/voice/client/Waveform.tsx` and `settings.module.css:712-815`. The rules (where the text goes, what ends a
recording) run in the button and in `DcfHarnessComposerInsertService`, which the Angular specs reach.

1. `DcfHarnessVoiceMicButtonComponent` (exists) - click, key or Escape; asks the caret and starts `DictationRun`
2. `DcfHarnessComposerInsertService` (exists) - keeps where the caret was, and puts the text there (door 1)
3. `DictationRun` (exists) - records, cuts, transcribes with the engine of the settings
4. `DcfHarnessVoiceCaptureBarComponent` (new) - the bars that follow the voice, cancel and stop
5. `HarnessWorkspaceChatComponent` (exists) - gives the whole row of the composer to the seat while it records (door 2)
6. out: the text in the draft; it is never sent by itself

```mermaid
sequenceDiagram
    participant B as DcfHarnessVoiceMicButtonComponent
    participant I as DcfHarnessComposerInsertService
    participant R as DictationRun
    participant W as DcfHarnessVoiceCaptureBarComponent
    participant C as HarnessWorkspaceChatComponent
    B->>I: 1. where is the caret
    B->>R: 3. start
    B->>C: 5. the seat takes the row
    R-->>W: 4. level of the voice
    B->>R: stop
    R-->>B: text and engine
    B->>I: 2. put the text there
    I-->>C: 6. text in the draft
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `phase` was the state of one recording of the server, seen by every tab; it becomes the state of the tab that records |
| routes | `POST /voice/start`, `/voice/stop` and `/voice/cancel` leave, with the recording part of `VoiceService` and of `engines/for-os.ts`; only the button uses them |
| status | `GET /voice/status` loses `phase`, `recording`, `hasPendingText`, `recordingId`, `engineAvailable` and `detail` (`engines` says it for each one; the test C16 of `voice-1` then reads `engines`); the button asks for it when it is drawn, before it starts and after a change of the settings, not every second |
| stored data | nothing |
| readers | `README.md`, `workdocs/5-HowToUse.md` and `PARITY.md` say 29 seconds and name the old routes |

Data: none - the text goes to the draft and is kept nowhere else.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /voice/status` | nothing | `{ enabled, shortcut, backend, resolved, engines, limits }` | `200`, `401` | same guard as today |
| `POST /voice/start`, `POST /voice/stop`, `POST /voice/cancel` | removed | nothing | `404` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Text where the caret was | `captureInsertion(): ComposerInsertionPoint \| null` and `insert(text: string, at?: ComposerInsertionPoint)` in `DcfHarnessComposerInsertService`; `ComposerInsertionPoint = { sessionId: string; start: number; end: number; draft: string }` | the present `insert(text)` alone: it uses the caret of the moment the text arrives |
| 2. The seat asks for the row | `workspaceComposerMicExpanded: WritableSignal<boolean>` in `composer-mic.registry.ts`; while true the chat hides the other controls of the row, without destroying them | an output of the component: the seat is drawn by `ngComponentOutlet`, which binds inputs only |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Press, speak, press (P1)

What the DSH does, in our composer.

**Acceptance Criteria**

1. WHEN the user presses the microphone THEN the system SHALL show, in the place of the controls of the composer, a row with "Cancelar gravação", bars that follow the voice and "Parar gravação"
2. WHILE the voice is louder, the bars SHALL be taller, with a new level at the end every 50 ms; in silence they SHALL be a line of dots
   - level 0 → every bar 2 units high; level 0.2 or more → 36 units
3. WHERE the system asks for less motion, the bars SHALL change without sliding and the state SHALL be said in words
4. WHEN the user presses "Parar gravação" or the row THEN the system SHALL give the row back and show the four small bars of the DSH in the button, with "Transcrevendo…", until the text arrives
5. WHEN the text arrives THEN the system SHALL put it where the caret was when the recording began, with the caret after it and the focus in the field, and SHALL NOT send the message
   - draft "abc" with the caret after "a", text "x" → "axbc"; a part that was selected → replaced by the text
6. IF the draft changed while the person was speaking THEN the text SHALL go where the caret is when it arrives, and no typed letter SHALL be lost
7. IF another conversation is open when the text arrives THEN the text SHALL go to the draft of neither; the system SHALL keep it and offer "Inserir aqui" in the button
8. IF the text is empty THEN the draft SHALL stay as it was
9. The engine, the limits and the filters SHALL be the ones saved in the settings at the moment of the press

### S2: Shortcut, cancel and failures (P1)

What already worked goes on.

**Acceptance Criteria**

10. WHEN the user presses the key of the settings THEN the recording SHALL begin, and the next press SHALL end it; WHEN the key is held for more than 500 ms THEN letting it go SHALL end it
11. WHEN the user presses Escape or "Cancelar gravação" THEN no text SHALL come, the microphone SHALL be released and the waiting pieces SHALL be dropped; with a dialog or a menu open, Escape SHALL be left to it
12. WHEN the window loses the focus during a recording THEN the recording SHALL go on
13. IF the capture or the engine fails THEN the button SHALL be usable again, with the reason in its name and tooltip
    - some parts were not transcribed → the text of the others is inserted and the button says how many were missed
14. WHEN the engine that answered is not the one of the first choice of "Automático" THEN the button SHALL say in its tooltip which one it was
15. WHILE the plugin is off or no engine is usable, the button SHALL be disabled, with the reason
16. WHEN the conversation is closed or the plugin goes off during a recording THEN the microphone SHALL be released
17. WHILE an agent is running, the button that stops it SHALL stay in the page

### S3: What leaves (P1)

No second way to record stays behind.

**Acceptance Criteria**

18. WHEN `POST /voice/start`, `/voice/stop` or `/voice/cancel` is called THEN the system SHALL answer `404`
19. The system SHALL open no microphone in the server, and only `engines/for-os.ts` SHALL import `@decaf-ts/for-os`
20. The guides that say 29 seconds SHALL say the new limits, the engines, where the downloads go and how to repair what is missing

## Out of scope

| Excluded | Why |
| --- | --- |
| Review of the text by a model | owner: "fica desligado por hora" |
| Sending the message at the end | it never did, and it was not asked |
| Shortcut outside the application | desktop widget of the DSH, not asked |
| Validation in a browser by an agent | owner: "Nessa sessão não vai ter validação em browser" |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| "onde o ponteiro do mouse estiver" | the caret of the text field, where it was when the recording began | it is what DSH does (`captureInsertion`); the mouse arrow has no position inside a text | n |
| "Apertou ... soltou" | press begins, another press ends; the key also works held | it is what DSH does with the button | n |
| Window without focus | the recording goes on | DSH cancels and loses the speech; ours does not cancel today | n |
| Draft changed meanwhile | the text goes to the present caret | in DSH it is lost | n |

**Open questions:** Q1 (`blocks`) - capture in the browser, and the recording by the server leaves? Default: yes. Q7 (`open`) - the text goes
to the caret, not under the mouse arrow? Default: the caret. Q8 (`open`) - holding the mouse on the button and letting it go also
ends the recording? Default: no, a press begins and a press ends, as DSH. Q9 (`open`) - what does "mais ou menos" mean in the use of today?

## Sources

- Owner's dictation of 2026-12-23, item 11 - binding - "Apertou, ele mostra uma animaçãozinha que está capturando o áudio"
- DSH `src/tools/voice/client/MicButton.tsx`, `Waveform.tsx`, `settings.module.css` - binding - behaviour and drawing, his own code

## Differences from the source

None - matches the behaviour of DSH; the three places where DSH loses speech are in Assumptions for the owner
