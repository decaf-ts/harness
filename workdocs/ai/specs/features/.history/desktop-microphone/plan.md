# Microphone in the desktop app

**Approved**: 2026-12-28 - user: "Depois que coletar tudo, já escreve a spec usando spec lean. E avisa o orquestrador para ele mandar o implementador seguir o fluxo."

## Problem

The owner dictates into any program with the DSH: a small movable microphone stays on the screen, `F8` works everywhere, and the text is pasted where the cursor is. That needs the DSH running, with a second native program and a second tray icon. Our installed app has none of it: its tray has only "Open" and "Quit", and its dictation lives in the chat button, which cancels when the window loses focus. The request gives no numbers.

When this ships, the person with our app installed dictates into any program with the same microphone and the same key, and finds the microphone and its settings in the one tray icon of the app. The browser does not change.

## Shape

This copies the code of the owner's DSH and reuses what we have: the shell and its tray, `VoiceSettings`, `POST /voice/transcriptions`, `begin_pipeline`, the log file and the voice components. The rules that change an outcome run in Rust modules with no window (`cargo test`), in the settings service (Vitest) and in the orb page (Playwright, as the opening window).

**What to copy.** `DSH` is `/home/demerson/development/saaskit/harness/dsh`; `ENGINE` is `/home/demerson/development/saaskit/harness/engine/apps/desktop-tauri/src-tauri/src`. Both are read-only. They are the owner's: "pode copiar, não tem que atribuir nada, porque fui eu que fiz".

| Take from | Lines | Into |
| --- | --- | --- |
| `DSH/src/native/desktop/core/src/deliver.rs` | all | `desktop/src-tauri/src/deliver.rs` |
| `DSH/src/native/desktop/core/src/hotkeys.rs` | all, for one key | `desktop/src-tauri/src/hotkey.rs` |
| `DSH/src/native/desktop/core/src/platform/linux.rs` | all | `desktop/src-tauri/src/linux/session.rs` |
| `DSH/src/native/desktop/core/src/window.rs` | orb 55-72, panel 77-92, panel place 812-824, display 902-1025 | `desktop/src-tauri/src/orb.rs` |
| `DSH/src/native/desktop/core/src/app.rs` | drag 71-79, 284-341, 563-591; position 593-621; panel blur 526-533 | `desktop/src-tauri/src/orb.rs` |
| `DSH/src/widget/assets/shell.html` | orb, waveform, capture, states; not Note Record (465-605), not polish (939-956) | `plugins/voice/src/desktop/orb.html` |
| `DSH/src/widget/panel/panel.tsx`, `panel.module.css` | `VoiceControls` 191-303, `SettingsControls` 328-417, `PanelApp` 608-729 | look and behaviour of the panel, in Angular |
| `ENGINE/tray.rs` | menu 79-206, open a file 225-246 | `desktop/src-tauri/src/app.rs`, `tray.rs` |

**The path**

1. the server is ready -> `desktop/server/start.mjs` (exists) - reads `VoiceSettings` and whether the voice plugin is on, and writes the `voice` line (door 2), again after each change
2. `desktop/src-tauri/src/server.rs` (exists) - parses the line and hands it on
3. `desktop/src-tauri/src/orb.rs` (new) - opens the orb window on `/desktop/orb.html` of the local page, places it, shows or hides it; the window never takes the focus
4. `desktop/src-tauri/src/hotkey.rs` (new) - holds the global key; press and release reach the orb page. A click on the orb does the same as a press in `toggle`
5. `plugins/voice/src/desktop/orb.html` (new) - records raw PCM, ends on the second trigger, on silence or at 600 seconds, resamples to 16 kHz mono
6. `VoiceTranscriptionController` (exists) - `POST /api/voice/transcriptions` answers the text
7. `desktop/src-tauri/src/deliver.rs` (new) - cleans the text, writes the clipboard, waits 100 ms, sends the paste key to the program in front
8. out: the orb says "pasted", "copied" or the reason
9. the tray (exists, new items) - "Voice capture" and "Settings" open the panel window on `/desktop/panel`
10. the panel (new) - reads and saves `VoiceSettings` (door 1); the save comes back to the shell by hop 1

```mermaid
sequenceDiagram
    participant N as desktop/server/start.mjs
    participant S as desktop/src-tauri/src/server.rs
    participant O as desktop/src-tauri/src/orb.rs
    participant H as desktop/src-tauri/src/hotkey.rs
    participant P as plugins/voice/src/desktop/orb.html
    participant V as VoiceTranscriptionController
    participant D as desktop/src-tauri/src/deliver.rs
    participant T as tray
    participant W as panel
    N-->>S: 1. voice line
    S->>O: 2. values
    O->>P: 3. opens the page
    H->>P: 4. press, release
    P->>P: 5. records
    P->>V: 6. PCM
    V-->>P: 6. text
    P->>D: 7. text
    D-->>P: 8. pasted, copied or reason
    T->>W: 9. opens at a row
    W->>N: 10. saves VoiceSettings
```

**One owner for each decision**

| Decision | Owner |
| --- | --- |
| Key, mode, microphone, silence, display, opacity, on top, position | `VoiceSettings` |
| Whether the microphone exists at all | the switch of the voice plugin |
| Hide or quit on close | `GeneralSettings.closeToTray` |
| Paste key, terminal, Wayland | `deliver.rs` and `linux/session.rs` |

**Changes underneath**

| Front | What changes |
| --- | --- |
| stored data | `VoiceSettings` gains five fields; an older row reads their defaults through the constructor, nothing to migrate |
| domain | `F8` meant "the chat button of the page in front"; with the app open and the plugin on it means "the orb", in every program, our own window and a browser included - as in the DSH |
| readers | `VoiceLayoutModel` (settings page) does not draw the five fields; the panel does |
| shell | `quit_app`, `begin_pipeline` and the end of the server know only `main` and `splash` today; they gain `orb` and `panel` |

```mermaid
erDiagram
    VoiceSettings ||--|| Orb : "places and shows"
    GeneralSettings ||--|| Tray : "marks the close choice"
```

New: no entity; five fields of `VoiceSettings` (door 1).

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Recording : key or click
    Recording --> Transcribing : key, click, release in hold, silence or 600 s
    Recording --> Idle : microphone lost, with a notice
    Transcribing --> Notice : text delivered, empty or failed
    Idle --> Notice : no usable engine or no microphone
    Notice --> Idle : 2.2 s
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /voice/settings` | also `desktopDisplay`, `desktopOpacity`, `desktopAlwaysOnTop`, `desktopX`, `desktopY` | the row | `200`, `400`, `403` | as today: the computer or a device with full access; a limited device gets `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Fields of `VoiceSettings` | `desktopDisplay: "floating" \| "docked"` default `"floating"`; `desktopOpacity: number` 0.2 to 1, default `0.9`; `desktopAlwaysOnTop: boolean` default `true`; `desktopX: number \| null`, `desktopY: number \| null` default `null` | a settings model or file of the shell - the owner wants one settings model per plugin |
| 2. New line from server to shell | `{"event":"voice","enabled":true,"shortcut":"F8","shortcutMode":"toggle","display":"floating","opacity":0.9,"alwaysOnTop":true,"x":null,"y":null}` | the shell asking by HTTP - a second reader and polling; AD-146 already has this channel |
| 3. Rust dependencies, Linux | `global-hotkey` 0.9, `arboard` 3, `enigo` 0.6, `x11rb` 0.13 | `xdotool`, `xclip` - programs the person may not have; the DSH works with these four |
| 4. Commands of the shell pages | window `orb` alone: `orb_drag_start`, `orb_drag_end`, `orb_resize`, `orb_phase`, `dictation_deliver`; window `panel` alone: `panel_ready`, `panel_close`, `orb_show`, `voice_state` | one capability for all windows - the main page shows content of models and could then type into any program |
| 5. Pages of the local page | `/desktop/orb.html` (static file of the voice plugin, copied by the `assets` of `angular.json`) and the route `/desktop/panel` (no menu, no header) | pages on `tauri://localhost` - another origin, so the local page refuses their writes with `403` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The text goes where the cursor is (P1)

A text handed to the shell reaches the program in front, or stays on the clipboard with the reason.

**Acceptance Criteria**

1. WHEN the shell delivers a text on X11 THEN it SHALL write it to the clipboard and to the primary selection, wait 100 ms, send the paste key and answer `clipboard: true, pasted: true`
2. The shell SHALL choose the paste key by the class of the window in front: `Shift+Insert` for a terminal, `Ctrl+V` for any other
   - `gnome-terminal-server`, `kitty`, `org.wezfurlong.wezterm`, `xterm` → `Shift+Insert`; `code`, `firefox` → `Ctrl+V`
   - the strong case: `postman` and `rustdesk` contain `st` and → `Ctrl+V`, because whole names are compared
3. The shell SHALL keep one clipboard owner for its whole life, so the text can still be pasted by hand 5 seconds after the delivery
4. WHILE the session is Wayland the shell SHALL write the clipboard only and answer `pasted: false` with a reason
5. IF the clipboard refuses the text THEN the shell SHALL send no key and answer `clipboard: false, pasted: false` with the reason
6. The shell SHALL remove control characters from a text before it is delivered, and in a terminal turn each line break into one space
   - `ls\n` in a terminal → `ls`, and nothing runs; `a\nb` in an editor → two lines
7. IF a window other than `orb` calls `dictation_deliver` THEN the shell SHALL refuse the call and paste nothing

### S2: The key works in any program (P1)

The key of the voice settings starts and ends a dictation with our window in front, behind or hidden.

**Acceptance Criteria**

8. WHILE the voice plugin is on and the session is X11 the shell SHALL hold the key of `VoiceSettings.shortcut` for the whole computer
9. WHILE `shortcutMode` is `toggle`, WHEN the key is pressed THEN the orb SHALL start a recording, or end the one running; the release does nothing
   - one quick tap → exactly one recording
10. WHILE `shortcutMode` is `hold` the orb SHALL record from the press to the release
    - released before the microphone opened → no recording, and the microphone is closed
11. WHEN the key changes in the settings THEN the shell SHALL release the old one and hold the new one with no restart
12. IF another program already holds the key THEN the app SHALL go on, and the panel SHALL say that the key is taken; a click on the orb still records
13. WHEN the voice plugin is turned off THEN the shell SHALL release the key and close the orb window

### S3: The movable microphone (P1)

The orb of the DSH appears on the screen of the person who has our app.

**Acceptance Criteria**

14. WHEN the server is ready and the voice plugin is on THEN the app SHALL show the orb, 44 by 44, also when it started hidden in the tray
15. The orb window SHALL never take the focus: the program in front before a click on it is in front after it
16. WHEN the person drags the orb more than 4 pixels THEN it SHALL follow the pointer, start no recording, and be at the same place after the app is opened again
    - a stored place outside every monitor → inside the main one
17. WHEN the person clicks the orb THEN it SHALL record and show the waveform; a second click ends the recording
18. WHILE a text is being produced the orb SHALL ignore the key and the click
19. WHEN the sound stays under `noiseGate` for `silenceSeconds` THEN the recording SHALL end; `0` never ends it by silence; at 600 seconds it always ends
20. The orb SHALL record raw samples with the microphone, volume and filters of `VoiceSettings` and send 16 kHz mono PCM16 with `?locale=` of the app; `MediaRecorder` is not used
    - the saved microphone is not there → the default one records
21. WHEN the delivery ends THEN the orb SHALL say for 2.2 seconds what really happened: pasted, only copied, nothing heard, or the reason of the failure
    - an empty text → "nothing heard" and no paste
22. IF the engine that would be used is the one of the browser THEN the orb SHALL open no microphone and say why the chosen engine cannot be used
23. WHILE `desktopDisplay` is `docked` the orb SHALL appear only while it records, transcribes or gives a notice; `floating` keeps it on the screen
24. WHEN the server restarts or ends THEN the app SHALL close the orb and the panel, and open the orb again when the server is ready

### S4: The panel (P1)

The microphone and its settings open from the tray, next to it.

**Acceptance Criteria**

25. WHEN the person uses "Voice capture" in the tray THEN the app SHALL open the panel of `.specs/features/desktop-microphone/captures/panel.png`, 320 by 420, near the top right of the main monitor
26. WHEN the panel is opened by "Voice capture" THEN the voice row SHALL be open; by "Settings", the settings row
27. WHEN the person uses a control of the voice row THEN the app SHALL save it at once and the row SHALL show the saved value: the plugin on or off, the microphone, the key
28. WHEN the person uses "Show" or "Hide" of the orb THEN the orb SHALL appear or go until the next start of the app, and the key goes on working
29. WHEN the person changes display, opacity or "Always on top" in the settings row THEN the orb SHALL change with no restart
30. The voice row SHALL name the engine in use, or the reason why the chosen one cannot be used
31. IF a save fails THEN the panel SHALL show the reason and go back to the stored value
32. WHEN the panel loses the focus for 300 ms, or `Escape` is pressed, THEN it SHALL hide; a list opened inside it does not hide it
33. WHILE the voice plugin is off the panel SHALL still open, with the switch to turn it on

### S5: One tray menu (P1)

The tray of the app has the microphone and the window choices of the DSH app.

**Acceptance Criteria**

34. WHEN the person opens the tray menu THEN it SHALL have the window items of `.specs/features/desktop-microphone/captures/app-menu.png` and the voice and settings items of `.specs/features/desktop-microphone/captures/widget-menu.png`, in this order: "Show window", "Voice capture", "Settings", "Minimize to tray on close", "Quit on close", "Show logs", "Restart server", "Restart", "Quit"; in Portuguese "Mostrar janela", "Captura de Voz", "Configurações", "Minimizar para a bandeja ao fechar", "Sair ao fechar", "Mostrar logs", "Reiniciar servidor", "Reiniciar", "Sair"
35. The tray menu SHALL never start or end a recording
36. WHEN the person uses one of the two close items THEN the app SHALL save `closeToTray`, mark that item alone, and Settings > General SHALL show the same; a change there marks the menu
37. WHEN the person uses "Show logs" THEN the app SHALL open `desktop.log` in the default program
38. WHEN the person uses "Restart server" THEN the app SHALL stop the server in order, start it and show the main window again
39. WHEN the person uses "Restart" THEN the app SHALL stop the server in order, end, and open again as one single instance
40. WHEN the person uses "Quit", or closes the main window with "Quit on close", THEN the app SHALL end with its server, orb and panel; the orb never keeps it alive

### S6: What stays as it is (P1)

**Acceptance Criteria**

41. The page in a browser and on a remote device SHALL open no orb, hold no key and keep the button of the chat with its `MediaRecorder`
42. The `.deb` SHALL install and open with no new system package in `Depends`

## Out of scope

| Excluded | Why |
| --- | --- |
| Vault, converter and video downloader of the widget | they do not exist in this app |
| Meeting recording (Note Record) and polishing the text | this server has no route for them |
| Paste and global key on Wayland | the DSH does not have them either; the text is copied |
| Windows | its shell is another spec (`desktop-windows`); the same four crates work there, so the new code keeps X11 inside `linux/` |
| `MediaRecorder` of the chat button inside the app | not changed here; recorded in `BUG-28-12-2026-03` |
| Giving back what the clipboard held | the DSH does not, and the text stays there when a paste misses |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Start and end of a dictation | the key and the orb, never the tray | user: "não é para colocar, ativar e desativar a captura" | y |
| The movable microphone comes in | yes, as a window of our app | user: "Da casca do microfone que eu posso mover, a parte de captura" | y |
| One tray | the tray of the app | user: "utilizar a mesma bandeja do próprio app desktop" | y |
| Global key | on with the plugin, `F8` | it is how the DSH works and is in its panel | n |
| Press and release | read apart | the DSH reacts to both, so a tap can ask for two starts | n |
| "Both" of the display | left out | in the DSH it does the same as "Orb" (`window.rs:907`) | n |
| First start | the voice plugin stays off, as today; the panel turns it on | turning a plugin on by default is another decision | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Rows and items of the vault, converter and downloader | nothing | y - AD-158 |
| The title "SKT DESKTOP" | "DECAF HARNESS" | y - AD-158 |
| The word "running" in the settings row, and its process controls | nothing: there is no second process | y - AD-158 |
| "Restart Host" | "Restart server" | y - AD-158 |

## Sources

- the owner's DSH, folders and lines in Shape - binding - behaviour
- ![panel](captures/panel.png) `captures/panel.png` - binding - the panel
- ![menu of the widget](captures/widget-menu.png) `captures/widget-menu.png` - binding - the items "Captura de Voz" and "Configurações"
- ![menu of the DSH app](captures/app-menu.png) `captures/app-menu.png` - binding - the window items
- `workdocs/ai/analisys/ANALYSIS-28-12-2026-dsh-desktop-mic-capture.md` - non-binding - user: "Aqui a gente vai colocar dentro da própria bandeja da aplicação desktop" - where it differs from this plan (tray item "Dictate", no orb), this plan wins

**Skills for the implementer and the reviewer:** `harness-plugin` (settings line, plugin, decorators), `harness-ui-components` and `harness-ui` (panel), `harness-settings` (new fields), `decaf-angular`, `decaf-angular-pages` (route), `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`, `playwright-tests` (orb page), `spec-lean` (the flow).
