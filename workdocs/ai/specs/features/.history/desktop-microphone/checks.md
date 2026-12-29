# Microphone in the desktop app - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/voice desktop --no-error-on-unmatched-pattern`; `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets -- -D warnings`
Run rust: `cargo test --manifest-path desktop/src-tauri/Cargo.toml`
Run settings: `npx vitest run plugins/voice/tests/unit/voice-settings.test.ts tests/unit/desktop --reporter=verbose`
Run routes: `npx vitest run tests/integration/server/local-page.test.ts tests/integration/server/voice-routes.test.ts --reporter=verbose`
Run orb: `npx playwright test -c desktop/tests/playwright.config.ts --reporter=list`
Run panel: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/voice/src/ui/**/*.spec.ts'`
Run mic: `bash desktop/scripts/smoke-microphone.sh all`
Run package: `node desktop/scripts/check-deb.mjs`
Plan: `.specs/features/desktop-microphone/plan.md`

A test or script that does not exist yet is written by its slice, in the file and with the title given here. The commands run from the root, one at a time.

- `Run orb` serves `plugins/voice/src/desktop/orb.html` with a false microphone, a false server and a recording bridge in the place of Tauri, as `splash.spec.ts` does.
- `Run mic` is new and shares the helpers of `smoke-linux.sh`: Xvfb with a small window manager, a private session bus, the folders of the app in a temporary place, a simulated microphone and a false transcription server. **It never sends a key to the screen of the person and never opens a real microphone.**
- `Run mic`, `Run package` and `smoke-linux.sh` need the `.deb` of `npm run desktop:deb`.
- `smoke-linux.sh` clicks "Open" in the tray today; S5 changes it to "Show window" in the commit that renames the item.

48 checks in 6 slices · 5 one-way doors · 0 open, of which 0 block

## Checks

### S1 - The text goes where the cursor is

**C1** - On X11 a delivery puts the text in the clipboard and in the primary selection, sends the key at least 100 ms later and answers `clipboard: true, pasted: true` (AC 1)
Proof: run rust | deliver::tests::writes_both_selections_then_sends_the_key ... ok

**C2** - A text delivered while a text field of another program has the focus appears in that field (AC 1)
Proof: run mic | ok - the text arrives in the field in front

**C3** - `gnome-terminal-server`, `kitty`, `org.wezfurlong.wezterm` and `xterm` get `Shift+Insert`; `code`, `firefox`, `postman` and `rustdesk` get `Ctrl+V` (AC 2)
Proof: run rust | session::tests::terminal_by_whole_name ... ok

**C4** - Five seconds after a delivery another program still reads the text from the clipboard (AC 3)
Proof: run mic | ok - the clipboard outlives the delivery

**C5** - With `XDG_SESSION_TYPE=wayland` no key is sent, and the answer is `clipboard: true, pasted: false` with a reason (AC 4)
Proof: run rust | deliver::tests::wayland_only_copies ... ok

**C6** - A clipboard that refuses the text gives `clipboard: false, pasted: false` with the reason, and no key is sent (AC 5)
Proof: run rust | deliver::tests::no_key_without_clipboard ... ok

**C7** - `ls\n` becomes `ls` and `a\nb` becomes `a b` for a terminal; `a\nb` stays for an editor; `\x1b`, `\x03` and `\x00` leave in both (AC 6)
Proof: run rust | deliver::tests::cleans_by_target ... ok

**C8** - `dictation_deliver` called from `main` and from `panel` is refused and the field in front stays empty (AC 7)
Proof: run mic | ok - only the orb may deliver

### S2 - The key works in any program

**C9** - With the main window hidden and another program in front, `F8` starts a recording and that program receives no `F8` (AC 8)
Proof: run mic | ok - the key works with the window hidden

**C10** - In `toggle`, press, release, press, release gives one start and one end; ten quick taps never leave two recordings open (AC 9)
Proof: run orb | ✓ one tap is one recording

**C11** - In `hold`, press starts and release ends; a release before the microphone opened closes its track and sends nothing (AC 10)
Proof: run orb | ✓ hold records while the key is down

**C12** - Press and release reach the page as two different events, and a key that repeats gives one press (AC 9, AC 10)
Proof: run rust | hotkey::tests::press_and_release_are_apart ... ok

**C13** - `PUT /api/voice/settings` with `shortcut: "F9"`: `F9` records and `F8` reaches the program in front, with the same process of the app (AC 11)
Proof: run mic | ok - a new key without a restart

**C14** - With `F8` held by another program the app stays open, `voice_state` says that the key is taken, and a click on the orb records (AC 12)
Proof: run mic | ok - a taken key is told and the orb still records

**C15** - Turning the voice plugin off closes the orb window and gives the key back; turning it on brings both (AC 13)
Proof: run mic | ok - the plugin switch owns orb and key

### S3 - The movable microphone

**C16** - `VoiceSettings` stores the five fields with their defaults, an older row reads them, `desktopOpacity` 0.1 and 1.1, `desktopDisplay` `both` and `desktopX` `"a"` get `400` naming the field (door 1)
Proof: run settings | ✓ the desktop fields have defaults and limits

**C17** - The new fields survive a round trip of the fs adapter, `null` included (door 1)
Proof: run settings | ✓ the desktop fields come back as saved

**C18** - `start.mjs` writes one `voice` line of the shape of door 2 at start, one after each save and one when the plugin goes on or off; nothing of the endpoint, the credential or a text is in it (door 2)
Proof: run settings | ✓ the voice line follows the settings and the plugin

**C19** - The shell parses the `voice` line, takes `null` as no place, and ignores a line with a wrong type without losing the values it had (door 2)
Proof: run rust | server::tests::reads_the_voice_line ... ok

**C20** - The orb appears 44 by 44 with the main window open and with a start by `--hidden` (AC 14)
Proof: run mic | ok - the orb appears also on a hidden start

**C21** - After a click on the orb the active window is the one from before (AC 15)
Proof: run mic | ok - the orb never takes the focus

**C22** - A drag of 60 pixels moves the orb by 60, records nothing and is the place after the app opens again; a move of 3 pixels is a click (AC 16)
Proof: run mic | ok - the orb stays where it was left

**C23** - A place outside every monitor is moved inside the main one, for 0, 1 and 2 monitors and scales 1 and 2 (AC 16)
Proof: run rust | orb::tests::place_stays_on_a_monitor ... ok

**C24** - A click records and shows moving bars, a second click ends, and a click or key while transcribing does nothing (AC 17, AC 18)
Proof: run orb | ✓ click records, click ends, busy ignores

**C25** - With `silenceSeconds` 1.5 a quiet recording ends; with 0 it goes on; at 600 seconds it ends in both (AC 19)
Proof: run orb | ✓ silence and the longest time end it

**C26** - The body sent is 16 kHz mono PCM16 with the volume applied, `locale` is in the address, and `MediaRecorder` replaced by a function that throws changes nothing (AC 20)
Proof: run orb | ✓ sends raw samples at 16 kHz

**C27** - The saved microphone is asked by its name; when it is not there the default one records (AC 20)
Proof: run orb | ✓ a missing microphone falls back to the default

**C28** - `pasted: true`, `clipboard: true` alone, an empty text, a refused microphone and a `503` each show their own notice for 2.2 seconds, and only the first two called `dictation_deliver` (AC 21)
Proof: run orb | ✓ every end says what happened

**C29** - With `resolved: "browser"` in the status `getUserMedia` is never called and the notice has the reason of `fallback` (AC 22)
Proof: run orb | ✓ no usable engine opens no microphone

**C30** - `docked` hides the orb at rest and shows it while it records, transcribes and gives a notice; `floating` always shows it (AC 23)
Proof: run rust | orb::tests::visible_by_display_and_phase ... ok

**C31** - "Restart server" closes orb and panel and one orb comes back; a server that ends by itself leaves no orb (AC 24)
Proof: run mic | ok - the orb follows the life of the server

### S4 - The panel

**C32** - The panel opened by "Voice capture" with its rows closed matches `.specs/features/desktop-microphone/captures/panel.png` (AC 25)
Proof: browser - open `/desktop/panel` in a window of 324 by 454 with the dark theme, close the voice row, save `captures/panel.running.png`

**C33** - The panel window is 320 by 420, 16 pixels from the right edge and 56 from the top of the main monitor; "Voice capture" opens the voice row and "Settings" the settings row (AC 25, AC 26)
Proof: run mic | ok - the panel opens at the row of the item

**C34** - The switch turns the plugin on and off, and the microphone and the key are sent by `PUT /voice/settings` and shown as the server answered (AC 27)
Proof: run panel | ✓ panel.component.spec.ts saves each control of the voice row

**C35** - "Hide" takes the orb away and the key still records; "Show" brings it back; a new start of the app shows it (AC 28)
Proof: run mic | ok - hide lasts until the next start

**C36** - Display, opacity and on top are saved one by one, and the window of the orb changes with the same process of the app (AC 29)
Proof: run panel | ✓ panel.component.spec.ts saves each control of the settings row
Proof: run mic | ok - display, opacity and on top without a restart

**C37** - The voice row names the engine in use; with `fallback` it shows that reason; a taken key shows its sentence (AC 12, AC 30)
Proof: run panel | ✓ panel.component.spec.ts says the engine or why not

**C38** - A `PUT` answered with `400` shows its message and the control goes back to the stored value (AC 31)
Proof: run panel | ✓ panel.component.spec.ts a refused save goes back

**C39** - The panel hides 300 ms after it loses the focus and on `Escape`; opening the list of microphones does not hide it (AC 32)
Proof: run mic | ok - the panel hides on blur and Escape

**C40** - With the plugin off the panel opens with the switch and no other control of the voice, and asks no microphone (AC 33)
Proof: run panel | ✓ panel.component.spec.ts opens with the plugin off

### S5 - One tray menu

**C41** - The menu has the nine items of AC 34 in that order, in English and in Portuguese (AC 34)
Proof: run rust | tray::tests::nine_items_in_two_languages ... ok

**C42** - The menu on the real desktop matches `.specs/features/desktop-microphone/captures/app-menu.png` and `.specs/features/desktop-microphone/captures/widget-menu.png` but for `Differences from the source` (AC 34)
Proof: browser - open the tray menu of the installed app, save the same picture as `captures/app-menu.running.png` and `captures/widget-menu.running.png`

**C43** - After each of the nine items but "Quit" and "Restart" is used, the false microphone was never opened by the tray (AC 35)
Proof: run mic | ok - the tray never records

**C44** - Each close item saves `closeToTray` and marks itself alone; a `PUT /api/general-settings` moves the mark; a save that fails leaves the mark where it was (AC 36)
Proof: run mic | ok - the close items and the settings agree

**C45** - "Show logs" opens `desktop.log` once with the default program; "Restart server" ends the old server and shows the main window (AC 37, AC 38)
Proof: run mic | ok - logs and restart of the server

**C46** - "Restart" leaves one process of the app with a new number, one server and no old one; "Quit" and closing with "Quit on close" leave no process, orb included (AC 39, AC 40)
Proof: run mic | ok - restart and quit leave nothing behind

### S6 - What stays as it is

**C47** - The page served to a browser and to a remote device has no orb and calls no command, `/desktop/orb.html` with no Tauri bridge opens no microphone, and the specs of the chat button pass unchanged (AC 41)
Proof: run routes | ✓ the desktop pages do nothing outside the app
Proof: run panel | ✓ mic-button.component.spec.ts

**C48** - `Depends` of the `.deb` is the one of version 0.5.3, the pack carries `desktop/orb.html`, the licences of the four crates are in the notices, and the checks of the Linux shell still pass (AC 42, door 3)
Proof: run package | ok - no new system package
Proof: `bash desktop/scripts/smoke-linux.sh all`
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/voice-plugin-structure.test.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| one-way doors (5) | fields C16 · line C18 · crates C48 · commands C8 · pages C47 | - |
| `PUT /voice/settings` statuses (3) | 200 C17 · 400 C16 · 403 existing guard of the route, C47 | - |
| desktop fields (5) | `desktopDisplay` C16 · `desktopOpacity` C16 · `desktopAlwaysOnTop` C36 · `desktopX` C17 · `desktopY` C17 | - |
| who may deliver (3) | `orb` C2 · `main` C8 · `panel` C8 | - |
| session (2) | X11 C1 · Wayland C5 | - |
| paste key by class, AC 2 (8 examples) | `gnome-terminal-server` C3 · `kitty` C3 · `org.wezfurlong.wezterm` C3 · `xterm` C3 · `code` C3 · `firefox` C3 · `postman` C3 · `rustdesk` C3 | - |
| text cleaning, AC 6 (2 targets) | terminal C7 · editor C7 | - |
| key mode (2) | `toggle` C10 · `hold` C11 | - |
| ends of a recording (6) | key C10 · click C24 · release C11 · silence C25 · 600 seconds C25 · microphone lost C28 | - |
| states of the orb (4) | idle C30 · recording C24 · transcribing C24 · notice C28 | - |
| notices (5) | pasted C28 · copied C28 · nothing heard C28 · no microphone C28 · server failure C28 | - |
| display (2) | `floating` C30 · `docked` C30 | - |
| source controls: panel, voice row (5) | switch C34 · orb show and hide C35 · microphone C34 · key C34 · engine C37 | - |
| source controls: panel, settings row (3) | display C36 · opacity C36 · on top C36 | - |
| tray items (9) | show window C43 · voice capture C33 · settings C33 · minimize on close C44 · quit on close C44 · logs C45 · restart server C45 · restart C46 · quit C46 | - |
| ways the orb closes (4) | plugin off C15 · server restart C31 · server end C31 · quit C46 | - |
| places that open the page (3) | app C20 · browser C47 · remote device C47 | - |

## Swept

- validation: C7, C16
- failure modes: C6, C28, C38
- idempotency: C10
- authorization: C8, C47
- concurrency: C10, C24
- data lifecycle: C17, C22
- dependency failure: C14, C29
- state transitions: C24, C30, C31
- observability: C18 - the log never has a text, a key or audio; C45 opens it

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none yet. What only the owner can see, asked when S5 ends: a real microphone in Portuguese with Whisper or Parakeet, pasted in an editor, a browser and a terminal, with the window open and in the tray; the orb on two monitors. With the DSH open too, `F8` belongs to the first of the two.
