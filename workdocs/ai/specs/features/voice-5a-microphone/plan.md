# Voice 5a: the microphone, as in the DSH

**Status**: waiting for the owner's approval. Nothing is built before it.

## Problem

The microphone does not behave as the one of the DSH, which the owner uses and asked for. Both sources were read whole on 2026-12-23. The
row, the 80 bars and the busy icon are already ported; these are the differences that remain:

| Where | DSH | Ours today |
| --- | --- | --- |
| Settings, list | opens the microphone when the card is drawn, so the browser asks for the permission and gives the names (`MicrophonePicker.tsx:27-44`) | never opens it, so the list has only "Padrão do sistema" |
| Settings, level | 8 bars beside the list | none |
| Settings, errors | says in the card what is wrong | says nothing until a test is recorded |
| Chat, bars | follow the voice while the audio is captured | dead line when the engine is the browser, which is the one used while no model is installed: `level()` answers 0 |
| Chat, send button | stays in the row (`InputBar.tsx:542-600`) | disappears |
| Chat, leaving the window or the tab | cancels the recording (`MicButton.tsx:216-220`) | goes on recording |
| Chat, Escape | cancels only a recording | also throws away a text being transcribed |
| Chat, shortcut | one press starts, another stops | mixes two behaviours: a short press starts or stops, and a key held over 500 ms stops when let go; the user cannot choose |
| Filters and volume | work for the engines that receive our audio; with the recognition of the browser the card says they do not apply | the same, but the note shows only when "Reconhecimento do navegador" is chosen: with "Automático" falling to the browser, the four switches and the volume change nothing and nobody is told |
| Browser recognition, language | the language of the application when none is chosen | the language of the browser |

When this ships, the microphones of the device are in the list, and dictating in the chat looks and acts as in the DSH, with the way of the shortcut chosen by the user.

## Shape

It reuses the recorder, the capture row, the busy button and the settings store of the voice plugin; only the differences above change.
The rules run in `plugins/voice/src/ui/helpers`, `services` and the two components, reached by the Angular specs beside them.

1. the user opens Settings, Voice -> `DcfHarnessVoiceMicrophoneComponent` (exists) - lists, opens the chosen microphone, lists again
2. `VoiceRecorder` (exists) - gains an opening without recording, as `Recording.preview()`; gives the level; released when the card goes
3. the user chooses a microphone -> `DcfHarnessVoiceSettingsService` (exists) - saves its name in the settings row
4. the user presses the microphone of the chat, or F8 -> `DcfHarnessVoiceMicButtonComponent` (exists) - takes the place of the caret; the way of the key is `shortcutMode` (door 1), chosen in `DcfHarnessVoiceShortcutComponent` (exists)
5. `DictationRun` (exists) - opens the microphone; with the browser engine also one only for the level, released with the recognition
6. `DcfHarnessVoiceCaptureBarComponent` (exists) - draws the bars; `DcfHarnessWorkspacesChatComponent` (exists) hides the other controls
7. out: the text at the caret, and the microphone icon again

```mermaid
flowchart TD
    A[1. DcfHarnessVoiceMicrophoneComponent] -->|opens without recording| B[2. VoiceRecorder]
    B -->|names and level| A
    A -->|chosen name| C[3. DcfHarnessVoiceSettingsService]
    D[4. DcfHarnessVoiceMicButtonComponent] --> E[5. DictationRun]
    H[4. DcfHarnessVoiceShortcutComponent] -->|shortcutMode| C
    C -->|device| E
    C -->|shortcutMode| D
    E -->|level| F[6. DcfHarnessVoiceCaptureBarComponent]
    D -->|recording| G[6. DcfHarnessWorkspacesChatComponent hides the controls]
    E -->|text| G
```

```mermaid
stateDiagram-v2
    [*] --> Microphone
    Microphone --> Recording : press or F8, permission given
    Microphone --> Microphone : denied, no device, not HTTPS (reason in the tooltip)
    Recording --> Transcribing : stop, press on the row, F8 pressed or let go, silence, limit
    Recording --> Microphone : X, Escape, leaves the window or the tab, other conversation
    Transcribing --> Microphone : text at the caret, or the reason
```

```mermaid
erDiagram
    VoiceSettings
```

New: the field `shortcutMode` in `VoiceSettings` (door 1). `device` stays as it is, with the name of the microphone.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the microphone opens when the card "Microfone" is drawn. `plugins/voice/AGENTS.md` says "never when a screen opens" and is corrected |
| stored data | a row without `shortcutMode` reads as `toggle`, by the default of the model; nothing to migrate |
| code that leaves | the 500 ms rule that mixes the two ways of the key (`HOLD_MS`), the text "Grave um teste e permita o microfone para ver os nomes." |
| tests whose claim changes | settings section C17 and C19 (the card now opens it), mic button C10 (held key), C11 (Escape), C12 (goes on without the focus), chat C1 (send button hidden) |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /voice/settings` | also `shortcutMode`: `"toggle"` or `"hold"` | the row | `200`, `400` for any other value, `401` | same guard as today |
| `GET /voice/status` | nothing | the present view, and `shortcutMode` | `200`, `401` | same guard as today |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Way of the shortcut | field of `VoiceSettings`: `shortcutMode: "toggle" \| "hold"`, default `"toggle"` | keeping both ways at once by the time the key is held: the user cannot choose, and a slow press stops the recording |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The microphones of the device (P1)

Permission, list, choice and level, in Settings, Voice, card "Microfone".

**Acceptance Criteria**

1. WHEN the card is drawn THEN the system SHALL open the chosen microphone, or the default one when the chosen is not there, without recording, which makes the browser ask for the permission, and SHALL list the microphones again once it is given
2. The list SHALL have "Padrão do sistema" and then each microphone by its name, without the entries `default` and `communications` of the browser
   - no name given → "Microfone sem nome"; no microphone at all → "Padrão do sistema — indisponível"
3. WHILE the microphone is open, the system SHALL show 8 small bars at the right of the list, read every 50 ms, lit by `min(8, ceil(level * 40))`
   - level 0 → 0 lit; 0.05 → 2; 0.2 or more → 8
4. WHEN the user chooses another microphone THEN the system SHALL release the one before, open the new one and save its name; saving any other field SHALL NOT open it again
5. WHEN the user moves "Volume do microfone" THEN the 8 bars SHALL follow the new volume at once
6. WHEN a microphone is plugged in or taken out THEN the list SHALL change by itself; IF the chosen one is gone THEN it SHALL stay in the list as "<nome> — indisponível"
7. WHEN the user leaves the section or the page is hidden THEN the microphone SHALL be released, also when the permission arrives after that; WHEN the page is shown again THEN it SHALL be opened again
8. IF the permission is denied, there is no microphone, or the page is not on HTTPS or localhost THEN the card SHALL show the text of that case under the list, and the other controls SHALL go on working
21. WHEN a recording for an engine that is not the browser begins THEN the system SHALL open the microphone with "Cancelamento de eco", "Redução de ruído" and "Controle automático de ganho" exactly as saved, and SHALL apply "Volume do microfone"
    - a switch changed in Settings → holds for the next recording, without opening the chat again
22. WHILE "Normalizar volume" is on, WHEN such a recording ends THEN a recording whose peak is under 0.5 SHALL be raised to 0.9, at most 8 times; WHILE it is off THEN the samples SHALL be sent as they were captured
    - peak 0.05 → 0.4; 0.25 → 0.9; 0.6 → 0.6; 0 → 0
23. WHILE the engine that would be used is the browser, chosen or by "Automático", the card SHALL say that the microphone, the volume and the filters do not change the recognition of the browser, which hears the default microphone by itself
    - the control of "Volume do microfone" keeps its look and its range of 25% to 400%

### S2: Dictating in the chat (P1)

Icon, capture row and animation, in the composer.

**Acceptance Criteria**

9. WHEN the user presses the microphone, or F8, and the permission is given THEN the row of the composer SHALL become: X, the 80 bars, stop, and the send button; the plus, the approval, the model and the context meter SHALL be hidden
10. WHILE it records, the bars SHALL follow the voice every 50 ms, the newest at the right, with every engine
    - engine of the browser → a microphone is opened only for the level, on the system default, which is the one the browser hears; silence → a dotted line
    - that microphone cannot be opened for a reason other than the permission → the recognition goes on with the dotted line
11. WHEN the recording ends by stop, by a press on the row, by the shortcut, by silence or by the limit THEN the controls SHALL come back, and the place of the microphone SHALL show the four bars pulsing on the filled button until the text arrives; then the microphone icon again
12. WHEN the text arrives THEN it SHALL be put where the caret was when the recording began, and SHALL NOT be sent
13. WHEN the user presses X or Escape, leaves the window, hides the tab or opens another conversation while it records THEN the recording SHALL end with no text, nothing SHALL be sent to the server and the microphone SHALL be released
    - while the browser asks for the permission → leaving the window cancels nothing; while transcribing → none of these cancels it
14. WHILE "Modo do atalho" is "Tocar para iniciar e parar", WHEN the key is pressed THEN the recording SHALL start, and the next press SHALL stop it; how long the key is held SHALL change nothing
15. IF the chosen microphone is not there THEN the system SHALL record with the default one, as today
16. IF the permission is denied or the capture is interrupted THEN the microphone icon SHALL come back with the reason in the tooltip, and the next press SHALL try again
17. WHEN no language is chosen and the engine is the browser THEN the recognition SHALL use the language of the application
18. WHEN a recording ends or is cancelled, for any reason THEN no microphone SHALL stay open
19. WHILE "Modo do atalho" is "Segurar para falar", WHEN the key is pressed THEN the recording SHALL start, and WHEN it is let go THEN it SHALL stop and be transcribed
    - let go while the microphone is still opening → nothing is recorded; the key repeating while held → one recording; the button of the chat → always press to start, press to stop
20. The card "Atalho" SHALL have the list "Modo do atalho" with "Tocar para iniciar e parar", the default, and "Segurar para falar"; a choice SHALL be saved and SHALL hold for the next press, without opening the chat again
    - a row saved before this change → "Tocar para iniciar e parar"; "Restaurar padrões" of the card → F8 and "Tocar para iniciar e parar"

**Checked in the code on 2026-12-23**: the filters already go from the switch to the saved row and to the opening of the microphone, and the
rule of "Normalizar volume" is the one of the DSH (the four examples of criterion 22 were run). No test proves criterion 22 today; it gains one.

## Out of scope

Each one is a later small spec, written after the owner validates this one in the browser.

| Excluded | Why |
| --- | --- |
| Choice of one engine, no `auto`, browser as the only fallback, fields by engine | later spec (AD-083) |
| Models to download, graphics card | later spec |
| Whole recording in one request, cut only in the server | later spec, with the engines |
| Health first, order of the cards, space between them | later spec |
| `npm start` that builds what is old | later spec; for this one the worktree is built before it is handed over |
| Card "Testar captura" | keeps its look; it gains criteria 10 and 17 because it uses the same code |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Name of the microphone | the row keeps its name, not the id of the browser | the server is the one store of the settings, and the id changes by browser; two microphones with the same name count as one | n |
| Way of the shortcut | a setting, press by default | owner: "F8, vira settings, o usuario escolhe o comportamento", "por padrão é o toque inicia" | y |
| Chosen microphone that is gone | records with the default one, as today | owner: "Microfone escolhido sumiu - fica omo está" | y |
| Who validates the screen | the owner, in the browser, on the worktree | owner: "EU VALIDO NO BROWSER" | y |

**Open questions:** Q1 (`blocks`) - three things we have and the DSH does not. Default: keep the three; the criteria above are written with them.

- "Inserir aqui": only for a text that arrives after the user opened another conversation. The DSH puts it in its own conversation; our composer has one draft, and without the button the text would be lost.
- After a failure to open, the next press tries again. In the DSH the button answers again only when another microphone is chosen.
- With less motion asked in the system, the bars change height without sliding. In the DSH they always slide.

What is `n` above is approved with this plan.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Dead line while the engine is the browser | the bars follow the voice with every engine: "animar a parte inferior do chat enquanto eu estiver captando" | y - AD-084 |
| The shortcut only starts and stops by press | the user chooses between press and hold to talk; press is the default | y - AD-085 |
| A chosen microphone that is gone stops the recording with an error | records with the default one | y - AD-085 |

## Implementation notes

- Skills: `harness-plugin`, `harness-ui-components`, `harness-settings`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`.
- Read whole before writing, and keep the order of the calls: `MicrophonePicker.tsx`, `MicButton.tsx`, `audio.ts`, `Waveform.tsx`, `settings.module.css`, and their tests in `client/__tests__`. The reviewer compares with these files, not only with this plan.
- No agent opens the browser or a real microphone. Before the handover: dependencies, server and plugins built in the worktree, and every route of `VoiceClient` asked once on the built server.
- `PARITY.md`, `plugins/voice/AGENTS.md` and the README of each changed component go in the same change.

## Sources

- Owner, 2026-12-23, on the filters and the volume - binding - "Você tem que verificar no código se está funcional. Quanto à barra de volume, pode ficar que está agora."
- Owner, 2026-12-23 - binding - "Quero o comportamento em paridade com o DSH. Do cadastro, da listagem, de pedir permissão, do microfone no chat, de quando ativar, mudar o ícone, de animar a parte inferior do chat enquanto eu estiver captando."
- DSH, `/home/demerson/development/saaskit/harness/dsh/src/tools/voice/client` - binding - behaviour, order of the calls, texts and drawing
- DSH, `/home/demerson/development/saaskit/harness/engine/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx` - binding - what the composer hides while it records
