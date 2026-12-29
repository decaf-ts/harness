# Dictation from the tray of our desktop app, with the behaviour of the owner's DSH

> **Superseded by the spec** `workdocs/ai/specs/features/desktop-microphone/` (2026-12-28). The owner decided later that the movable orb comes in and that the tray opens the microphone and its settings instead of starting a dictation. Where this file says otherwise, the spec wins.

Study and plan only. No code was changed, nothing was installed, no microphone was opened and no keystroke was sent.

The only reference is the owner's DSH, `<dsh>`, written `DSH` below. Its Rust core is `DSH/src/native/desktop/core/src`, written `CORE`. Paths without a prefix are in this repository.

Marks: **[ran]** executed on 2026-12-28 on the owner's computer (Ubuntu 24.04, GNOME on X11, WebKitGTK 2.52.6); **[read]** seen in source; **[inferred]** follows from the source; **[unverified]** not checked.

## 1. The request

- Copy the **behaviour** of the DSH: capture the voice, then paste the text where the cursor of the person is, in any program. Owner: "Lá tá funcionando perfeitamente. Eu capturo, onde o mouse tá, ele cola e tudo certo."
- The trigger lives in the **tray of our installed desktop app**.
- The orb and a second program do not come in.
- In a browser nothing changes.

"Where the mouse is" means the field that has the **text cursor**. The DSH never clicks at the pointer; it sends a paste key to the program in front (`CORE/deliver.rs:54-72`).

## 2. How the DSH does it [read]

### 2.1 Trigger

| Way | What happens | Source |
|:--|:--|:--|
| Global key, `F8` by default | Registered system-wide with the `global-hotkey` crate; the event goes to the page | `CORE/hotkeys.rs:33-98`, `CORE/app.rs:492-509` |
| Click on the orb | Starts, or stops when recording | `DSH/src/widget/assets/shell.html:344-360` |
| Tray | **Does not record.** "Voice" opens the panel | `CORE/tray.rs:246-248`, `CORE/app.rs:461-469` |

- The key comes from the voice settings (`DSH/src/widget/host.ts:218-223`), and a change registers it again with no restart (`:336-347`).
- A key taken by another program is reported as `bad-hotkey`, and the app goes on (`CORE/hotkeys.rs:72-79`).
- The core treats key press and key release alike (`CORE/app.rs:492` does not read the state). A short tap can therefore ask for two starts before the first one is ready [inferred]. We must not copy this.

### 2.2 Start, capture and stop

1. The page refuses to record when the engine is the one of the browser or there is none: `shell.html:749-752`.
2. It opens the chosen microphone, or the default one when that fails: `:757-777`.
3. It records **raw PCM** with a `ScriptProcessor`: `:796-811`. It avoids `MediaRecorder` because "WebKit webviews may yield empty chunks": `:641-642`.
4. It stops on the second trigger, on silence or at the longest duration: `:690-699`, `:828-834`. A trigger during transcription is ignored: `:693`.
5. It resamples to 16 kHz mono and lifts quiet speech: `:866-896`.
6. The server transcribes: `:924-937`. An optional polish step follows: `:940-956`.
7. An empty text is not delivered: `:958`, `:964-965`.

### 2.3 Focus

- The orb window cannot take focus (`CORE/window.rs:60`), so the program of the person stays in front.
- The DSH does not remember the window where the dictation began. It pastes in whatever is in front **at delivery time** (`CORE/platform/linux.rs:42-66` reads the active window then).

### 2.4 Delivery

1. Puts the text on the clipboard and, on Linux, on the primary selection too: `CORE/deliver.rs:30-46`.
2. Keeps **one** clipboard object for the whole session (`CORE/app.rs:40-42`). On X11 the text disappears when its owner is dropped. This was a real defect there: `deliver.rs:10-18`.
3. Waits 100 ms: `deliver.rs:49`.
4. Sends `Ctrl+V`, or `Shift+Insert` when the program in front is a terminal: `deliver.rs:57-72`. Terminals are found by window class: `CORE/platform/linux.rs:28-105`.
5. Answers `clipboard`, `pasted` and `reason`: `deliver.rs:97-102`. The page shows "Copied & Pasted", "Copied to clipboard" or the reason: `shell.html:609-619`.

The previous clipboard content is **not** restored. `pasted: true` means "the key was sent", not "the text arrived".

### 2.5 Systems

| System | Global key | Paste | Source |
|:--|:--|:--|:--|
| Linux X11 | yes | yes | `CORE/platform/linux.rs:17-24` |
| Linux Wayland | no | no; clipboard only | `:7-15` |
| Windows | yes | yes, always `Ctrl+V` | `CORE/platform/windows.rs:3-16` |

A handoff of the DSH (`HANDOFF-08-11-2026-02`, line 45) says that the Wayland path and the Windows build had not been exercised at that date.

### 2.6 External tools

None. No `xdotool`, `ydotool`, `xclip` or `wl-copy` is called. Everything is in Rust crates (`DSH/src/native/desktop/core/Cargo.toml`): `global-hotkey` 0.9, `arboard` 3, `enigo` 0.6 with `x11rb`, `x11rb` 0.13.

## 3. Our side today

| # | Finding | How known |
|:--|:--|:--|
| 1 | The tray has only "Open" and "Quit" (`desktop/src-tauri/src/app.rs:910-932`) | [read] |
| 2 | The shell already allows the microphone for our page (`app.rs:761-776`, `window.rs:109-121`) | [read] |
| 3 | Closing to the tray only hides the main window (`app.rs:1205-1206`), so the page is still there | [read] |
| 4 | WebKitGTK keeps capturing with the window hidden: 5.94 s recorded | [ran] simulated microphone, test page |
| 5 | Our recorder uses `MediaRecorder` (`plugins/voice/src/ui/helpers/recorder.ts:115`), which the DSH avoids. It also fails here without `gstreamer1.0-plugins-bad`, which our `.deb` does not ask for (`desktop/scripts/build-deb.mjs:276`) | [read] + [ran] |
| 6 | The capture way of the DSH works here even without those codecs | [ran] simulated microphone, test page |
| 7 | The dictation belongs to the button of the chat (`mic-button.component.ts:120`) and is cancelled when the window loses focus or is hidden (`:419-426`). From the tray it would always be cancelled | [read] |
| 8 | Key `F8`, silence of 1.5 s, and `toggle` or `hold` already exist in our settings (`plugins/voice/src/shared/models/VoiceSettings.ts`) | [read] |
| 9 | The default engine does not know Portuguese and falls back to the browser engine, which does not exist in WebKitGTK (`plugins/voice/src/backend/engines/resolver.ts:98-109`) | [read] + [ran] |
| 10 | The voice plugin was off in the running installed app | [ran] |

## 4. How it has to be done here

### 4.1 Flow

```
tray "Dictate" or global key            (Rust, our app)
  -> event to the main page, shown or hidden
     -> dictation service of the voice plugin: raw PCM
        -> POST /voice/transcriptions -> text
     -> command deliver_dictation(text)
  -> clipboard, 100 ms, Ctrl+V or Shift+Insert in the program in front
  -> result: icon of the tray, and a notification when it was not pasted
```

### 4.2 Rules

1. **One owner of the run.** `DictationRun` moves from the button to a root service of the voice plugin. Button, tray and global key use it, so two recordings never overlap.
2. **Origin.** Each run is `composer` or `desktop`. A `desktop` run is not cancelled by lost focus or a hidden window, and its text goes to the shell. A `composer` run stays as today.
3. **Never bring our window forward** during a `desktop` run. This replaces the non-focusable orb.
4. **Paste target:** the program in front at delivery time, as in the DSH.
5. **Tray item:** "Dictate", "Stop dictation" while recording, disabled while transcribing or while the voice plugin is off. The icon changes while recording, because there is no orb to show it.
6. **Press and release are read apart**, by our `toggle` and `hold` setting. This avoids the double start of 2.1.
7. **Raw PCM** inside `VoiceRecorder`, only in the app window. The browser keeps `MediaRecorder`.
8. **Delivery** copies `CORE/deliver.rs`, with one clipboard object for the life of the app.
9. **Failure:** the text stays on the clipboard and a notification says why. An engine error, or no usable engine, also gives a notification and no recording starts.

### 4.3 Safety of the paste command

The page would gain a way to type into any program. Limits:

- The shell accepts **one** delivery for each `desktop` run that the tray or the key started, and refuses any other call.
- Control characters are removed. Line breaks become spaces when the target is a terminal, so a dictation never runs a command by itself. The DSH has neither limit.

### 4.4 How the installed app is detected

- The start comes only from the tray or key of the app, so a browser never starts a `desktop` run.
- Raw PCM needs both `isDesktopApplication()` (`plugins/core/src/ui/helpers/desktop.ts:17`) and the `__TAURI__` bridge. The first alone is also true in a normal browser that opens the local page of the app.

### 4.5 Files

| File | Change |
|:--|:--|
| `desktop/src-tauri/src/deliver.rs` (new) | Port of `CORE/deliver.rs`, with the limits of 4.3 |
| `desktop/src-tauri/src/hotkey.rs` (new) | Port of `CORE/hotkeys.rs` for one key, with press and release |
| `desktop/src-tauri/src/linux/session.rs` (new) | X11 or Wayland, and terminal detection, from `CORE/platform/linux.rs` |
| `desktop/src-tauri/src/app.rs`, `tray.rs` | Tray item, icon, state, one-delivery rule, notification |
| `desktop/src-tauri/src/lib.rs`, `build.rs`, `capabilities/main.json` | Two commands: dictation state (with the key and mode) and delivery |
| `desktop/src-tauri/Cargo.toml`, `Cargo.lock` | Crates of 4.6 |
| `desktop/src-tauri/icons/` | Recording icon |
| `plugins/voice/src/ui/services/` | New dictation service |
| `plugins/voice/src/ui/plugin.ts` | Hears the shell, reports state, key and mode |
| `plugins/voice/src/ui/components/mic-button/mic-button.component.ts` | Uses the service |
| `plugins/voice/src/ui/helpers/recorder.ts` | Raw PCM way for the app |
| Voice settings model, form and `i18n` | Only if D7 is accepted with its switch |
| READMEs of the voice plugin and button, `plugins/voice/AGENTS.md`, `PARITY.md` | Documentation |

Skills: `harness-plugin`, `harness-ui-components`, `decaf-angular-testing`; `harness-settings` with D7.

### 4.6 Dependencies

- Rust, the same as the DSH: `global-hotkey` 0.9, `arboard` 3, `enigo` 0.6, `x11rb` 0.13. Building them with our Tauri version is [unverified].
- Notification through `zbus`, which the shell already has.
- No new system package and no external tool. `gstreamer1.0-plugins-bad` is no longer needed for this way.

### 4.7 Terminal list: one correction

The DSH searches for pieces of text in the window class (`CORE/platform/linux.rs:104`). The entry `st` also matches any class that contains "st", such as "postman". Compare whole names instead.

### 4.8 Risks

| Risk | Answer |
|:--|:--|
| Opening the tray menu may take the focus from the text field [unverified] | Focus should return when the menu closes, and the paste comes seconds later. Test first. The global key has no such risk |
| Wayland: no paste, as in the DSH. Copying with a hidden window is also [unverified] | Clipboard and notification; if the copy fails, keep the text in the app |
| The DSH and our app running together both want `F8` | The second one gets a registration error; show it |
| The global key takes `F8` from every program, also from our chat and from the harness in a browser | With our window in front, send it to the chat button as today. For the rest, see D7 |
| The previous clipboard content is lost | Same as the DSH; see D8 |
| The person changes window during transcription | The text goes to the new window, as in the DSH |

### 4.9 Order and proof

1. Dictation service, with the button on it and no change of behaviour. Proof: the specs of the button.
2. Raw PCM in the app. Proof: recorder specs, and the browser way unchanged.
3. Delivery in the shell. Proof: Rust tests for key choice, whole-name terminal match, one delivery per run and text cleaning.
4. Tray item, icon and notification. Proof: Rust table test and voice plugin specs.
5. Global key, if D7 is accepted. Proof: tests for press, release and a key already taken.
6. Owner walk on X11: text editor, browser field, terminal, window hidden, Portuguese with Whisper.

## 5. Decisions

### What changed in D1 to D6

| | Before | Now |
|:--|:--|:--|
| D1 destination | Draft of the conversation | **Settled by the owner:** paste in the program in front. My recommendation is dropped |
| D2 recorder | Codec package in the `.deb` | **Changed:** raw PCM, as in the DSH |
| D3 no usable engine | Open the voice settings | **Changed:** a notification, no recording and no window, since opening one takes the focus |
| D4 tray item | Always there, disabled while the plugin is off | Unchanged |
| D5 global key | Not now | **Reopened** as D7 |
| D6 Windows | Linux first | Unchanged. The DSH uses the same crates on Windows |

### Open for the owner

- **D7. Does the global key come in?** The DSH does not record from its tray; the key and the orb do that. The orb is out, so without the key each dictation needs the tray menu.
  **Recommendation:** yes, together with the tray, with the key of the voice settings (`F8`) and a switch to turn it off. While the app is open, no other program receives that key.
- **D8. Restore the previous clipboard content after the paste?**
  **Recommendation:** no, as in the DSH. The text stays available when the paste did not land.
- **D9. Wayland now?**
  **Recommendation:** no. Do what the DSH does: copy and tell the person. The computer of the owner runs X11 [ran].

## 6. Not verified

- The DSH was read, not run. That it works comes from the owner.
- Focus after the tray menu closes, on GNOME or any other desktop.
- Capture with a real microphone in our app; only simulated devices in a test page were used.
- Building the four crates inside our Tauri app.
- Copying with a hidden window on Wayland.
- Everything on Windows.

STATUS: DONE
