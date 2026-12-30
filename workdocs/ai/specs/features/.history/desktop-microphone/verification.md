# Microphone in the desktop app verification

**Verdict**: PASS
**Proofs**: `proofs.md` at `f32ea8677` (56 pass, 0 fail, clean tree; its C32/C42 rows read the `screens.md` that stood before this review). Fix round 1 ran the incremental proofs at `6c68631e3`: `orb.spec.ts` 8 passed, the 4 settings/desktop unit files 53 passed, `deliver::tests::cleans_by_target` ok.
**Verifier**: independent reviewer session (author != verifier); fix round 1 re-reviewed at `6c68631e3`

The review base was `836d7117f`; the builder committed `75d4d87b1`, `1d9e88416` while this review
ran and the reviewer committed the documentation fixes of `f32ea8677`. The code under judgement is
the tip of `spec/desktop-microphone` (`f32ea8677`); every command below ran at that commit unless
stated.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `desktop/src-tauri/src/deliver.rs` `deliver::tests::writes_both_selections_then_sends_the_key` | yes - asserts clipboard, primary, 100 ms wait and the chord before `pasted: true` |
| C2 | `desktop/scripts/smoke-microphone.sh` `check_delivery` ("the text arrives in the field in front") | yes - real `.deb` under Xvfb, GTK target entry receives the text |
| C3 | `desktop/src-tauri/src/linux/session.rs` `session::tests::terminal_by_whole_name` | yes - the four terminals and the four non-terminals of AC 2 |
| C4 | `desktop/scripts/smoke-microphone.sh` `check_delivery` ("the clipboard outlives the delivery") | yes - GTK clipboard reader five seconds later |
| C5 | `desktop/src-tauri/src/deliver.rs` `deliver::tests::wayland_only_copies` | yes |
| C6 | `desktop/src-tauri/src/deliver.rs` `deliver::tests::no_key_without_clipboard` | yes - no `paste:` event when the clipboard refuses |
| C7 | `desktop/src-tauri/src/deliver.rs` `deliver::tests::cleans_by_target` | yes - `ls\n`, `a\nb` terminal and editor, `\x1b`, `\x03`, `\x00`, and since `c190c75ee` `a\r\nb` -> `a\nb` (editor) / `a b` (terminal) and lone CR |
| C8 | `desktop/scripts/smoke-microphone.sh` `check_delivery` ("only the orb may deliver") | yes - `main` and `panel` refused, target empty |
| C9 | `desktop/scripts/smoke-microphone.sh` `check_keys` ("the key works with the window hidden") | yes - `--hidden`, F8 records, F8 never reaches the target |
| C10 | `desktop/tests/orb.spec.ts` "one tap is one recording" | yes after `1df322bc6` - requires one `getUserMedia` call and one open track after the first tap, one transcription and zero tracks after the second press, and after ten quick taps one new recording and one open track; re-run at `6c68631e3`: 8 passed, and the same spec fails (`1 failed`) against the no-op-key probe that passed in round 1 |
| C11 | `desktop/tests/orb.spec.ts` "hold records while the key is down" | yes - release before the microphone opens closes the track and sends nothing; held open records and releases once |
| C12 | `desktop/src-tauri/src/hotkey.rs` `hotkey::tests::press_and_release_are_apart` | yes - repeats dropped, press and release apart |
| C13 | `desktop/scripts/smoke-microphone.sh` `check_keys` ("a new key without a restart") | yes - F9 records and F8 reaches the target on the running app |
| C14 | `desktop/scripts/smoke-microphone.sh` `check_keys` ("a taken key is told and the orb still records") | yes - `keyTaken: true` in `voice_state`, orb click records |
| C15 | `desktop/scripts/smoke-microphone.sh` `check_keys` ("the plugin switch owns orb and key") | yes |
| C16 | `tests/unit/desktop/voice-desktop.test.ts` "the desktop fields have defaults and limits" | yes - defaults, five limits (400 names the field), older row |
| C17 | `tests/unit/desktop/voice-desktop.test.ts` "the desktop fields come back as saved" | yes - fs round trip including `null` |
| C18 | `tests/unit/desktop/voice-desktop.test.ts` "the voice line follows the settings and the plugin" | yes - real `start.mjs`, exact shape, save and plugin toggle, no secret, endpoint or text |
| C19 | `desktop/src-tauri/src/server.rs` `server::tests::reads_the_voice_line` | yes - null places, wrong types and bad JSON return `None` (and only `Some` is forwarded, so held values stay) |
| C20 | `desktop/scripts/smoke-microphone.sh` `check_orb_window` ("the orb appears also on a hidden start") | yes - 44x44 with main open and with `--hidden` |
| C21 | `desktop/scripts/smoke-microphone.sh` `check_orb_window` ("the orb never takes the focus") | yes - focused window before and after the click is the target |
| C22 | `desktop/scripts/smoke-microphone.sh` `check_orb_window` ("the orb stays where it was left") | yes - 60 px drag moves 54..66 and records nothing; 3 px is a click; same place after reopening |
| C23 | `desktop/src-tauri/src/orb.rs` `orb::tests::place_stays_on_a_monitor` | yes - 0, 1 and 2 monitors, scale 1 and 2 |
| C24 | `desktop/tests/orb.spec.ts` "click records, click ends, busy ignores" | yes - waveform bars move, click and key ignored while transcribing |
| C25 | `desktop/tests/orb.spec.ts` "silence and the longest time end it" | yes - silence ends, 0 never ends by silence, 600 s ends |
| C26 | `desktop/tests/orb.spec.ts` "sends raw samples at 16 kHz" | yes - 4096 samples PCM16 with gain, filters, `locale`, `MediaRecorder` throwing has no effect |
| C27 | `desktop/tests/orb.spec.ts` "a missing microphone falls back to the default" | yes |
| C28 | `desktop/tests/orb.spec.ts` "every end says what happened" | yes - five notices and only the first two deliver; note: the 2.2 s duration is not pinned, see finding 5 |
| C29 | `desktop/tests/orb.spec.ts` "no usable engine opens no microphone" | yes |
| C30 | `desktop/src-tauri/src/orb.rs` `orb::tests::visible_by_display_and_phase` | yes - all four phases, floating and docked |
| C31 | `desktop/scripts/smoke-microphone.sh` `check_tray` ("the orb follows the life of the server") | yes |
| C32 | `captures/panel.running.png` against `captures/panel.png` | yes after `534fb7029` - the retaken picture (324x454) draws both rows complete with their chevrons; re-probed on the rebuilt client at `6c68631e3`: root equals the viewport (320x420 / 324x454), row heads `x=9 w=302/306`, chevrons `x=287..301 / 291..305` inside the window; see `screens.md` round 2 |
| C33 | `desktop/scripts/smoke-microphone.sh` `check_panel` ("the panel opens at the row of the item") | yes for the shell (320x420 at 944,56; `panel_ready` voice, `panel-open` settings) with a fixture page; the real component's row opening is untested, see finding 3 |
| C34 | `plugins/voice/src/ui/components/panel/panel.component.spec.ts` "saves each control of the voice row" | yes |
| C35 | `desktop/scripts/smoke-microphone.sh` `check_panel` ("hide lasts until the next start") | yes |
| C36 | `panel.component.spec.ts` "saves each control of the settings row" + smoke `check_panel` ("display, opacity and on top without a restart") | yes for display and for the values reaching the orb page; note opacity and always-on-top effects are not observed, see finding 4 |
| C37 | `panel.component.spec.ts` "says the engine or why not" | yes |
| C38 | `panel.component.spec.ts` "a refused save goes back" | yes |
| C39 | `desktop/scripts/smoke-microphone.sh` `check_panel` ("the panel hides on blur and Escape") | yes with a fixture page; the real component's Escape and `panel_close` are untested, see finding 3 |
| C40 | `panel.component.spec.ts` "opens with the plugin off" | yes - switch only, no microphone ask, no status poll |
| C41 | `desktop/src-tauri/src/tray.rs` `tray::tests::nine_items_in_two_languages` | yes - exact labels and order in both languages |
| C42 | `captures/app-menu.running.png` and `captures/widget-menu.running.png` against their captures | yes visually (see `screens.md`); note: browser renders of the labels, not the native tray, see finding 7 |
| C43 | `desktop/scripts/smoke-microphone.sh` `check_tray` ("the tray never records") | yes |
| C44 | `desktop/scripts/smoke-microphone.sh` `check_tray` ("the close items and the settings agree") | yes - marks alone, PUT moves them, failed save keeps them |
| C45 | `desktop/scripts/smoke-microphone.sh` `check_tray` ("logs and restart of the server") | yes |
| C46 | `desktop/scripts/smoke-microphone.sh` `check_tray` ("restart and quit leave nothing behind") | yes |
| C47 | `tests/integration/server/local-page.test.ts` "the desktop pages do nothing outside the app" + `mic-button.component.spec.ts` | yes; note the test reads the untracked `build/client/browser` like C09 already does, see finding 8 |
| C48 | `node desktop/scripts/check-deb.mjs` + `bash desktop/scripts/smoke-linux.sh all` + structure tests | yes - `ok - no new system package`, smoke-linux all ok, 128 structure tests |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1. The panel was wider than its window: both rows cut at the right edge and their chevrons outside the window (C32, AC 25) | `captures/panel.running.png`; repro at `f32ea8677`: root rect 360 px wide, row heads x=9 w=342 (right edge x=351), chevrons x=327..341; `fixed inset-0` resolved against `ngx-decaf-page` (`contain: layout`) | constrain the panel overlay to the viewport, then retake `captures/panel.running.png` | `534fb7029` (C32, screens.md round 2) |
| 2. C10's test passed when AC 9 was false: `micCalls <= 1` and a phase set including `idle` accepted zero starts | probe at `f32ea8677`: no-op `voice-key` listener + same spec -> 1 passed | require one recording, one transcription and one open track | `1df322bc6` (C10) |
| 3. `clean_text` doubled line breaks for CRLF in a non-terminal target | `desktop/src-tauri/src/deliver.rs:54-59` | treat `\r\n` as one break | `c190c75ee` (C7) |
| 4. `src/frontend/src/assets/desktop/orb.html` duplicated `plugins/voice/src/desktop/orb.html` with nothing keeping them in step | both identical (559 lines, 23 KB) | a test or build copy that keeps them equal | `1e3602160` (`tests/unit/desktop/voice-desktop.test.ts`) |

## Notes
- Open, not refusing (reported in `REVIEW.md`): the real panel component's bridge to the shell
  (`?open=`, `panel_ready` result, `panel-open`, Escape and `panel_close`) has no test (C33, C39);
  C36 does not observe the orb's opacity or always-on-top on the window; C28/C21 do not pin the
  2.2 s notice; C42's pictures are browser renders of the labels, not the native tray menu.

- The new C47 test reads the untracked `build/client/browser` directory; the same file's pre-existing
  C09 test already needs that build, so a clean checkout without `npm run build:client` fails this
  file before and after the change (same pattern as `tests/integration/server/remote.test.ts`,
  which skips instead).
- `REPORT.md` said `check_proofs.py` wrote `proofs.md` at the final HEAD, but no `proofs.md` was on
  disk when this review started; the reviewer ran `check_proofs.py desktop-microphone` at
  `f32ea8677` (56 pass, 0 fail, clean tree) and the builder committed a different earlier copy.
- `deliver.rs`, `hotkey.rs`, `orb.rs`, `linux/session.rs` and the tray code have no `unsafe` outside
  the pre-existing `app.rs` GTK block; no secrets, credentials or endpoints appear in the diff, the
  spec folder or the captures.
