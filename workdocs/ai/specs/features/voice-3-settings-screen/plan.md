# Voice 3: the voice settings screen and the capture test

**Status**: waiting for the owner's approval. Nothing is built before he gives it.

## Problem

The voice settings are one list of eleven fields. The ones of the remote server show always, with "(somente remoto)" in the
label; the microphone is a text to be typed; nothing lets the user try a capture before going to the chat; and there is no
place to download a model, turn on the graphics card or see what is missing. The owner calls it "mal organizado e não funciona
bem". Three prints of the DSH show what he expects.

When this ships, the voice section has the cards of the DSH, each choice shows only the fields it needs, and "Gravar teste"
records and transcribes with the engine that is chosen.

## Skills

- `harness-settings` (`workdocs/ai/skills`), `references/layout.md`, `components.md` and `saving.md`: the section becomes a layout.
- `harness-ui-components` (`workdocs/ai/skills`): search first, folder, names, transport.
- `decaf-angular`, `decaf-angular-renderer`, `decaf-angular-component` and `decaf-angular-styling` (`workdocs/ai/skills`): layout models, component structure and tokens.
- `decaf-code-smells` (`workdocs/ai/skills`): before each class string and wrapper.
- `decaf-angular-testing` (`workdocs/ai/skills`): the specs.
- `accessibility-audit` (global): live regions, names, keyboard.
- `frontend-design` (global): craft only; the kit of the repository wins.

## Shape

It reuses the settings card, item, tabs and save queue of `@decaf-ts/harness-core/ui`, the row with progress of the files extras
(`plugins/files/src/ui/components/extras`), and the capture code of DSH `src/tools/voice/client/audio.ts`, `MicTest.tsx` and
`MicrophonePicker.tsx`, rewritten in Angular. The rules that change a result (which fields show, when a recording ends, the
order of the pieces) run in `plugins/voice/src/ui/helpers`, which the Angular specs reach without a screen.

1. `VoicePlugin` (exists) - gives a layout in place of the form of the model
2. `VoiceLayoutModel` (door 1) - puts the cards in order
3. `VoiceSettingsStore` (new) - reads and saves `VoiceSettings` through `DcfHarnessSettingsSaveQueueService` (exists), one field for each change
4. `VoiceRecorder` (door 2) - microphone of the browser: level, limits, 16 kHz samples
5. `BrowserSpeech` (new) - speech recognition of the browser, with the text while it listens
6. `DictationRun` (door 2) - cuts the samples, sends each piece in order, joins the text
7. out: the text in the test card, with the name of the engine that made it

```mermaid
flowchart TD
    A[1. VoicePlugin] --> B[2. VoiceLayoutModel]
    B --> C[3. VoiceSettingsStore]
    C --> S[DcfHarnessSettingsSaveQueueService]
    B --> F[6. DictationRun]
    F --> D[4. VoiceRecorder]
    F --> E[5. BrowserSpeech]
    D --> G[7. text and engine]
    E --> G
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `device` was the name of an input of FFmpeg on the server; it becomes the name of a microphone as the browser gives it, found again by name in each browser |
| stored data | nothing to migrate; a `device` that no microphone has reads as "indisponível" and the default of the system is offered |
| settings section | the plugin gives `layout`; the block `decaf.plugin.settings` of its `package.json` and the `@panel` of the model leave, as in `plugins/skills` |
| saving | on each change, with no "Update" button, as every section with a layout |

Data: none - the fields come from `voice-2-local-engines`; this spec only draws and saves them.

## Surface

None - the routes come from the two specs before this one

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Address and order of the section | `@panel({ id: "voice.settings", pluginId: "voice", slot: "sidebar.settings", title: "voice.settings.title", order: 210 })` on `VoicePlugin`, address `/settings/voice` as today | a page of its own: the settings of a plugin live in the settings |
| 2. Capture shared by the test and the chat | `DictationRun` in `plugins/voice/src/ui/helpers/dictation.ts`: `start(options): Promise<void>`, `stop(): Promise<DictationResult>`, `cancel(): void`, `level(): number`, signals `phase` and `live`; `DictationResult = { text: string; engine: string; missed: number }` | one capture for the test and another for the chat: the test would not prove the chat |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Cards and fields (P1)

Each choice shows only what it needs.

**Acceptance Criteria**

1. WHEN the user opens Settings, Voz THEN the system SHALL show the cards "Aceleração por GPU", "Microfone", "Reconhecimento", "Modelos", "Testar captura", "Atalho" and "Saúde", in this order, each title above its card
2. WHEN the user opens the list "Mecanismo de reconhecimento" THEN the system SHALL show Automático, Reconhecimento do navegador, Whisper local, Parakeet local, Modelo leve (for-os, sem português) and Compatível com OpenAI
3. WHEN the user chooses "Compatível com OpenAI" THEN the system SHALL show "Endpoint compatível com OpenAI", "Referência da credencial" and "Modelo remoto"; WHEN the user chooses any other engine THEN the system SHALL hide the three
4. The system SHALL show "Duração máxima da gravação (segundos)", "Parar após silêncio (segundos)" and "Limiar de ruído (nível do microfone)" for every engine
5. WHEN the user changes a field THEN the system SHALL save only that field, and SHALL keep what was typed and show the reason under the field when the server refuses it
   - number field left empty → nothing is sent and the saved value comes back
6. WHEN the user presses "Restaurar padrões" in "Reconhecimento" THEN the system SHALL save the defaults of the fields of that card only; in "Atalho", only `F8`
7. WHEN the user presses a key from F1 to F24 with the focus in "Atalho" THEN the system SHALL save it; another key SHALL show why it is refused, and Tab SHALL still move the focus
8. WHILE the settings are being read the system SHALL show the loading state; IF the reading fails THEN the system SHALL show the error with a way to try again
9. The texts SHALL exist in `en` and `pt`, and the ones that the prints draw SHALL be the same, letter by letter, in `pt`

### S2: Graphics card, models and health (P1)

What the machine needs is installed from the screen.

**Acceptance Criteria**

10. WHEN the machine has a card THEN the system SHALL show its name and the size of the driver in "Aceleração por GPU", with a switch; WHEN it has none THEN the system SHALL hide the card
11. WHEN the user turns the switch on THEN the system SHALL show the progress until it is ready; IF a driver fails THEN the system SHALL show which one, why, and the one in use, and the switch SHALL show what is really on
12. WHEN the user presses "Baixar" in a model THEN the system SHALL show the progress and "Cancelar"; WHEN it is ready THEN "Ativar", and "Remover" with a confirmation
13. WHEN the user activates a Whisper model THEN the system SHALL save it as the active one and leave the engine as it is, except when the engine is Parakeet or the light model, which become "Whisper local"; activating Parakeet SHALL save the engine "Parakeet local"
14. The system SHALL show one row for each item of the health list, with its state in words and not only in colour; a row with a repair SHALL show "Instalar" or "Rodar com direitos de administrador", and a manual one the command with "Copiar comando"
15. IF the administrator step is declined or not possible THEN the system SHALL show the reason and the command to run by hand
16. WHILE something is being installed the system SHALL ask for its state once a second, and SHALL stop asking when nothing runs or the section closes

### S3: Microphone and capture test (P1)

The user knows that it works before going to the chat.

**Acceptance Criteria**

17. WHEN the user opens the list "Dispositivo de entrada" THEN the system SHALL show "Padrão do sistema" and the microphones the browser gives; a saved one that is not there SHALL show as "indisponível"
18. The system SHALL show "Volume do microfone" from 25% to 400%, "Cancelamento de eco", "Redução de ruído", "Controle automático de ganho" and "Normalizar volume", and the next recording SHALL use them
19. The system SHALL open the microphone only after the user presses "Gravar teste", never when the section opens
20. WHEN the user presses "Gravar teste" with an engine that receives audio THEN the system SHALL show a bar that follows the voice and the name of the engine, and "Parar"; WHEN the user presses "Parar" THEN "Processando áudio…" and then the text in "Transcrição"
21. WHEN the engine is the one of the browser THEN the test SHALL use the recognition of the browser and SHALL show the text while the person speaks, with no audio sent to our server
22. WHEN no voice passes the noise threshold for the seconds of "Parar após silêncio" THEN the recording SHALL end by itself; with 0 it SHALL go on until "Parar" or the longest duration
    - level at 0.02 with a threshold of 0.01 → goes on; 0.005 for 1.5 s → ends
23. IF the microphone is denied, missing or taken away, the page is not on HTTPS or localhost, or the browser has no recognition THEN the system SHALL show one text for each case that says what to do
24. IF a piece fails THEN the system SHALL try it once more; IF it fails again THEN the system SHALL give the text of the others and say how many parts were not transcribed
25. WHEN the section closes, the plugin goes off or the user presses Escape during a test THEN the microphone SHALL be released and no text SHALL come
26. The test SHALL never put its text in the chat

## Out of scope

| Excluded | Why |
| --- | --- |
| Card "Voz no Desktop" of the second print | it turns on the floating widget of the DSH, which the harness does not have, and he did not ask for it (Q4) |
| Tabs "Modelos de linguagem", "Estúdio", "Narrador", "Note Record" | other parts of the DSH, not asked |
| Live level beside the list of microphones | in DSH it opens the microphone when the page opens; the bar of the test shows the level |
| Validation in a browser by an agent | owner: "Nessa sessão não vai ter validação em browser" |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where the sound is captured | in the browser, as the DSH, for every engine that receives audio | the bar, the list of microphones, the volume and the filters of his prints exist only there | n |
| Duration, silence and noise with OpenAI | they stay visible | his words can mean that they leave, but his print and the DSH show them together with the endpoint, and they act there too | n |
| Language, keywords and remote model | stay, in "Reconhecimento" | they exist today and removing them was not asked | n |
| Saving | on each change | rule of the repository for a section with a layout, and what DSH does | n |

**Open questions:** Q1 (`blocks`) - capture in the browser, as the DSH, and no more through the FFmpeg of the machine? Default: yes.
Q2 (`open`) - with "Compatível com OpenAI", do duration, silence and noise leave the screen? Default: they stay. Q4 (`open`) - is the
card "Voz no Desktop" wanted? Default: no.

## Sources

- Print 1, card "Reconhecimento", in `evidence/` - binding - labels, order and values
- Print 2, cards "Aceleração por GPU" and "Microfone", in `evidence/` - binding - labels and controls; its card "Voz no Desktop" is in Out of scope
- Print 3, cards "Testar captura" and "Atalho", in `evidence/` - binding - labels and controls
- Owner's dictation of 2026-12-23, items 1 to 5, 10 and 12 - binding - what each part does
- DSH `src/tools/voice/client` and `src/core/self-install/client/HealthPanel.tsx` - binding - behaviour

The prints are compared by the owner in his walk: no picture of the running screen is owed, by his decision of 2026-12-23.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Whisper local" as the only local engine | also "Parakeet local" | y - AD-074 |
