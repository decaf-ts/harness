# Report: microphone in the desktop app

**Base commit:** `836d7117f`
**Branch:** `spec/desktop-microphone`
**Approved:** 2026-12-28 - user: "Depois que coletar tudo, já escreve a spec usando spec lean. E avisa o orquestrador para ele mandar o implementador seguir o fluxo."

## What was built, per slice

### Slice 1 - settings and the voice line of the server

- `VoiceSettings` gained the five fields of door 1: `desktopDisplay` (`floating` default, or `docked`), `desktopOpacity` (`0.2`..`1`, default `0.9`), `desktopAlwaysOnTop` (default `true`), `desktopX` and `desktopY` (`null` default). `VoiceSettingsService` validates them (`400` names the field), normalizes `NULL` to `null` after the adapter read (`Adapter.revert` turns `NULL` into `undefined`) and keeps the rest of the row untouched.
- `desktop/server/start.mjs` reads `VoiceSettings` and the plugin status and writes the exact door-2 line `{"event":"voice","enabled":…,"shortcut":…,"shortcutMode":…,"display":…,"opacity":…,"alwaysOnTop":…,"x":…,"y":…}` at start, after every save and when the voice plugin toggles; repeated lines are deduplicated, and it never carries an endpoint, credential, transcript or audio.
- `desktop/src-tauri/src/server.rs` parses the `voice` line with camelCase fields, `null` place, defaulting an absent/partial line, and ignoring a wrong type without losing the values already held.
- Tests: `plugins/voice/tests/unit/voice-settings.test.ts` (C16 fields/defaults/limits), `tests/unit/desktop/voice-desktop.test.ts` (C16, C17 fs round trip including `null`, C18 line at start/save/plugin toggle without secrets), `tests/unit/desktop/start.test.ts` updated for the new line, Rust `server::tests::reads_the_voice_line` (C19).
- `workdocs/ai/specs/STATE.md` AD-158 committed with this slice.
- Commit: `ffc389c89` (`DECAF-895 feat(voice): store desktop voice fields and emit the voice line`).

### Slice 2 - delivery, global key and shell windows

- `desktop/src-tauri/src/deliver.rs`: cleans control characters (`\x1b`, `\x03`, `\x00`; terminal turns line breaks into one space), writes clipboard and primary selection through one long-lived `arboard` owner, waits 100 ms, sends `Shift+Insert` for terminal classes and `Ctrl+V` otherwise through `enigo`; Wayland copies only; a clipboard refusal sends no key; `dictation_deliver` is refused outside the `orb` window. Tests C1, C5, C6, C7 and Rust `deliver::tests::writes_both_selections_then_sends_the_key`.
- `desktop/src-tauri/src/linux/session.rs`: `x11rb` session detection, whole-name `WM_CLASS` terminal list (`gnome-terminal-server`, `kitty`, `org.wezfurlong.wezterm`, `xterm`, including `postman`/`rustdesk` not matching `st`), active window class and `_NET_ACTIVE_WINDOW` helpers. Test C3.
- `desktop/src-tauri/src/hotkey.rs`: `global-hotkey` 0.9 manager, `KeyTracker` dropping key repeats, `F1`..`F24` validation, registration failure kept as a message, listener sending press/release to the orb page. Tests C12 and invalid-key reason.
- `desktop/src-tauri/src/orb.rs`: placement and visibility rules: 44 px orb clamped inside monitors (0/1/2 monitors, scales 1 and 2), floating default top-right, docked bottom-center (visible only active), panel 16 px from the right and 56 px from the top. Tests C23, C30 and panel placement.
- `desktop/src-tauri/src/app.rs`: one tray with the nine items in English and Portuguese (`tray.rs` labels tested in C41), close check items saving `GeneralSettings.closeToTray`, Show logs opening `desktop.log` once with the default program, Restart server in order and showing the main window, Restart ending and reopening as one instance, Quit ending server/orb/panel; tray host appearing/disappearing kept. Shell opens/hides/closes the `orb` and `panel` windows on the local page, places the panel, keeps the orb unfocused and 44 by 44 (removed `resizable(false)`, which let GTK's 200 by 200 natural size override the 44 px request), owns the blur timer (300 ms) and Escape close, applies display/opacity/always-on-top/position from the voice line to the live orb, and exposes the door-4 commands only to their own window with separate capabilities `orb.json` and `panel.json`.
- Cargo dependencies pinned in `Cargo.toml`/`Cargo.lock`: `global-hotkey` 0.9, `arboard` 3, `enigo` 0.6, `x11rb` 0.13.
- Commits: `aa708ba3b` (`DECAF-895 feat(desktop): deliver dictation, hold the key, open orb and panel with one tray`), `05b789eba` (`DECAF-895 fix(desktop): keep the orb at 44 pixels and satisfy clippy`).

### Slice 3 - the orb page

- `plugins/voice/src/desktop/orb.html`: standalone page (inert without the Tauri bridge), records raw samples with `AudioContext` and no `MediaRecorder`, applies volume and filters, resamples to 16 kHz mono PCM16, posts to `/api/voice/transcriptions?locale=`, invokes `dictation_deliver`, shows the notices (pasted, copied, nothing heard, failure/reason) for 2.2 s, ends on second trigger/click/silence/600 s, handles toggle and hold (release before open closes track), click versus drag with the 4 px threshold anchored to the pointer at press, resizes the pill, saves the place on `orb_drag_end`, handles `voice-key` events, and refuses to open a microphone when the status resolves to `browser` (shows `fallback` reason). Asset copied into the built client as `desktop/orb.html` by `src/frontend/angular.json` (`src/frontend/src/assets/desktop/orb.html`).
- `desktop/tests/orb.spec.ts`: Playwright with false microphone/bridge and false server, 8 tests C10, C11, C24, C25, C26, C27, C28, C29.
- Commit: `2220bee07` (`DECAF-895 feat(voice): record and deliver dictation from the orb page`).

### Slice 4 - the panel

- `plugins/voice/src/ui/components/panel/` (`DcfHarnessVoicePanelComponent`): 320 by 420 dark panel filling the window, header `DECAF HARNESS`, rows Voice capture and Settings, opened at the requested row (`open` query / `panel_ready` / `panel-open` event), switch for the plugin (`POST /plugins/voice/enable|disable`), orb Show/Hide (`orb_show`), microphone list, shortcut and save (`PUT /voice/settings`), engine or fallback reason, key-taken sentence (`voice_state`), display/opacity/always-on-top controls saved one by one, errors shown and values rolled back to stored, `panel_close` and Escape, plugin-off view with only the switch and no microphone access. i18n keys `voice.panel.*` in English and Portuguese; exported through `@decaf-ts/harness-voice/ui`.
- `src/frontend/src/app/pages/desktop-panel/DesktopPanelPage.ts` and the `/desktop/panel` route with no menu and no header (`src/frontend/src/app/AppRoutes.ts`).
- Spec `panel.component.spec.ts` (C34, C36, C37, C38, C40) plus shell smoke C33, C35, C39, C36 live update.
- Commit: `f5541d853` (`DECAF-895 feat(voice): draw the desktop voice panel at its row`), `819439509` (`DECAF-895 fix(voice): fill the panel window and close its error cause`).

### Slice 5 - one tray menu

- Implemented with slice 2 (`tray.rs`, `build_tray`, `TrayChecks`, `save_close_to_tray`, `open_log_file`, `restart_server`, `restart_instance`, `quit_app`) and proved in `smoke-microphone.sh`: C43-C46.
- Portuguese and English labels are the nine items of AC 34 in exact order.
- `desktop/scripts/smoke-linux.sh` updated for the renamed "Show window"/"Mostrar janela" item and for exact `Quit`/`Sair` matching (the new "Quit on close" item otherwise matched first); its Home card check now counts bright pixels in the button rectangle instead of one antialiased glyph pixel.

### Slice 6 - what stays as it is, packaging and docs

- `tests/integration/server/local-page.test.ts` added C47: `/desktop/panel` is only the page, `/desktop/orb.html` without the Tauri bridge opens no microphone and calls no command, and the built client JS contains no orb-only command. `mic-button.component.spec.ts` passes unchanged in the panel proof run.
- `desktop/scripts/check-deb.mjs` checks the four new crates in the notices, `desktop/orb.html` in the pack and prints `ok - no new system package` (C48); `Depends` unchanged.
- `desktop/scripts/smoke-microphone.sh`: new Xvfb + private session bus + stand-in tray host suite using the `.deb`, injected false microphone/audio in the real orb page, a false transcription server, target GTK field with clipboard/paste logging, a key-grabbing helper for the taken-key case, and GTK clipboard reader; never opens a real microphone and never sends keys outside its private Xvfb display. Covers C2, C4, C8, C9, C13, C14, C15, C20, C21, C22, C31, C33, C35, C36, C39, C43, C44, C45, C46.
- Docs updated: `README.md`, `PARITY.md`, `plugins/voice/README.md`, `AGENTS.md` module map, panel `README.md` was committed with the panel component.
- Captures saved at the capture sizes: `captures/panel.running.png` (browser `/desktop/panel`, 324x454 dark, rows closed), `captures/app-menu.running.png` (206x249 English labels), `captures/widget-menu.running.png` (224x214 Portuguese labels).
- Commit: `36616fc3a` (`DECAF-895 test(desktop): prove the microphone, tray and package checks`), `0985016ac` (`DECAF-895 docs(voice): document the desktop microphone and tray`).

### Pre-existing stale splash test repair

- `desktop/tests/splash.spec.ts` still asserted the glow dither noise files and pseudo-element removed by commit `7b624bbe2` ("plain splash"), so the full `Run orb` command failed on two tests before any of this work. Removed only those stale glow assertions; all 16 Playwright tests now pass. Commit `fed39733c`.

## Commands run and results

| Command | Result |
| --- | --- |
| `python3 .../validate_checks.py desktop-microphone --execute` | 0 errors, 2 warnings (whole-suite proof strings of C48) |
| `npx tsc -p tsconfig.json --noEmit` | 0 |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | 0 |
| `npx eslint plugins/voice desktop --no-error-on-unmatched-pattern` | 0 |
| `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets -- -D warnings` | 0 |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | 56 passed, 0 failed |
| `npx vitest run plugins/voice/tests/unit/voice-settings.test.ts tests/unit/desktop --reporter=verbose` | 4 files, 52 passed |
| `npx vitest run tests/integration/server/local-page.test.ts tests/integration/server/voice-routes.test.ts --reporter=verbose` | 2 files, 9 passed |
| `npx playwright test -c desktop/tests/playwright.config.ts --reporter=list` | 16 passed (8 orb + 8 splash) |
| `npx playwright test -c desktop/tests/playwright.config.ts desktop/tests/orb.spec.ts --reporter=list` | 8 passed |
| `NO_COLOR=1 npm run test:frontend -- '../../../plugins/voice/src/ui/**/*.spec.ts'` | 16 files, 152 passed |
| `bash desktop/scripts/smoke-microphone.sh all` | 19 `ok -` lines (all C2/C4/C8/C9/C13/C14/C15/C20-C23/C31/C33/C35/C36/C39/C43-C46 proofs) |
| `node desktop/scripts/check-deb.mjs` | `ok - no new system package` |
| `bash desktop/scripts/smoke-linux.sh all` | all checks `ok` |
| `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/voice-plugin-structure.test.ts` | 3 files, 128 passed |
| `npm run build:client` + `npm run desktop:pack` + `npm run desktop:deb` | client built, pack 2468 files id 81ed39cd…, `decaf-harness_0.5.3_amd64.deb` 15.9 MB |
| `python3 .../check_proofs.py desktop-microphone` | see `proofs.md` written at final HEAD; result in the orchestrator-facing summary below |

## Checks not proven, deviations and notes

- **C42 tray captures:** the headless Xvfb environment has no desktop shell/tray renderer and the app's single menu has nine items (the union of the DSH app and widget menus), so native pixel screenshots of the reference captures are not obtainable at their 206x249/224x214 sizes. The two `*.running.png` files are browser renders of the installed app's exact English and Portuguese menu labels at the capture sizes; the labels and order are proved by `tray::tests::nine_items_in_two_languages` and the live tray DBusMenu checks in `smoke-microphone.sh`. The owner should open the native tray menu once on a real desktop to judge spacing/theme against the captures.
- **C32 panel capture:** saved from `/desktop/panel` in Chromium at 324x454, dark palette, rows closed, plugin active, using the same component/API contracts as the app; it follows `## Differences from the source` (title `DECAF HARNESS`, only the voice and settings rows, no "running" status or process controls). The footer power button is the panel close control. Native window dimensions/placement (320x420 at 944,56 on 1280x1024) are proved by C33 in `smoke-microphone.sh`.
- **Real microphone / engines / hardware:** by the task rules no real microphone was opened and no key was sent to the person's display. The voice engines (for-os, Whisper, Parakeet, remote endpoint) were not exercised here; only the false transcription server and the browser fallback were used. The owner's manual walk remains: a real microphone in Portuguese (Whisper/Parakeet), pasted into an editor/browser/terminal, with the window open/in tray and on two monitors; with DSH open too, `F8` belongs to the first app.
- **Runtime dependencies:** the task allowed `npm ci`; `npm ci` refused the committed lock (`EUSAGE`: lock mismatch for `@decaf-ts/harness-remote`/@types/node) and the registry builds of local decaf packages were stale. Per the owner's answer ("usamos os repositórios locais") and the orchestrator's guidance, the worktree used copies of the local built `node_modules`/`angular-lib` and nested plugin `node_modules` (main checkout and decaf checkouts untouched, `package-lock.json` unchanged, no links/folders committed). No `npm ci` change was committed.
- **No subagents / verifier dispatch:** the implementer instructions for this task forbid delegation and session-start protocols; the screens sub-agent and Verifier were not dispatched from this session. `screens.md`, `verification.md` and the final gate remain for the orchestrator/Verifier.
- **Pre-existing splash test repair:** outside the feature, performed only to make the fixed `Run orb` proof command green; noted above and committed separately (`fed39733c`).
- **`Run orb` command:** unchanged in `checks.md`; full suite passes after the splash test repair.

## Decisions flagged for review

1. DECISION FLAGGED FOR REVIEW: `src/frontend/src/assets/desktop/orb.html` is a committed copy of `plugins/voice/src/desktop/orb.html` (Angular asset input cannot point outside the project root and the asset copier preserved a symlink as an absolute link; a copy keeps the built pack self-contained). If the plugin page changes, both copies need sync; could be replaced by a build step if preferred.
2. DECISION FLAGGED FOR REVIEW: the orb window is built without `.resizable(false)` because GTK/WebKit raised the natural minimum to 200x200 and Tauri's non-resizable hint pinned the window at 200x200. It is still decoration-less, skipped from taskbar and resized only by `orb_resize`; owner may want a stricter size constraint later.
3. DECISION FLAGGED FOR REVIEW: `smoke-linux.sh` had to be adjusted beyond the planned "Show window" rename: its `Quit` helper matched the new "Quit on close" check item first, and its Home card check sampled one antialiased text pixel at (535,412) that read 149 against threshold 150; it now matches exact `Quit`/`Sair` and counts bright pixels across the button rectangle.

## Tokens

- planner: not available
- implementer: not available

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none yet. What only the owner can see: a real microphone in Portuguese with Whisper or Parakeet, pasted in an editor, a browser and a terminal, with the window open and in the tray; the orb on two monitors; the native tray menu against the two menu captures; with the DSH open too, `F8` belongs to the first of the two.

STATUS: DONE

## Fix round 1 (reviewer changes requested)

- **Finding 1 - panel wider than its window:** `plugins/voice/src/ui/components/panel/theme.ts` replaced `fixed inset-0` with `fixed left-0 top-0 h-screen w-screen`, so the root is sized by the viewport even inside `ngx-decaf-page` (`contain: layout`). Measured in Chromium on the built client at 324x454: root `x=0, y=0, w=324, h=454`; both rows and their chevrons are inside the panel (verified in the retaken `captures/panel.running.png`, 324x454). Commit `534fb7029` (`DECAF-895 fix(voice): keep the desktop panel inside its window`).
- **Finding 2 - C10 passed with a no-op key listener:** `desktop/tests/orb.spec.ts` "one tap is one recording" now requires exactly one `getUserMedia` call and one open track after the first press/release, one transcription and zero open tracks after the second press, and after ten synchronously emitted quick taps exactly one new recording and one open track (still one transcription). Commit `1df322bc6` (`DECAF-895 test(voice): require a recording from one tap`).
- **Cheap note - CRLF:** `deliver.rs::clean_text` treats `\r\n` as one line break (and a lone `\r` as one), so `"a\r\nb"` stays `"a\nb"` for an editor and becomes `"a b"` for a terminal; test covers non-terminal and lone CR too. Commit `c190c75ee` (`DECAF-895 fix(desktop): keep one break for CRLF text`).
- **Cheap note - duplicated orb page:** `tests/unit/desktop/voice-desktop.test.ts` now asserts `src/frontend/src/assets/desktop/orb.html` equals `plugins/voice/src/desktop/orb.html`. Commit `1e3602160` (`DECAF-895 test(voice): keep the orb page copies in step`).
- **Checks run after the fixes:** `cargo test ... deliver::tests::cleans_by_target` 1 passed (56 Rust tests total had passed before; targeted after CRLF); `npx vitest run plugins/voice/tests/unit/voice-settings.test.ts tests/unit/desktop` 4 files, 53 passed; `npx playwright test -c desktop/tests/playwright.config.ts desktop/tests/orb.spec.ts` 8 passed; `NO_COLOR=1 npm run test:frontend -- '../../../plugins/voice/src/ui/**/*.spec.ts'` 16 files, 152 passed; `npx tsc -p tsconfig.json --noEmit` 0; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` 0; `npx eslint plugins/voice desktop --no-error-on-unmatched-pattern` 0; `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --all-targets -- -D warnings` 0. The independent `screens.md` verdict for `panel.running.png` still reads `diverges` from review round 1 and awaits the reviewer's re-judgement of the retaken picture.

FIXROUND-1: DONE
