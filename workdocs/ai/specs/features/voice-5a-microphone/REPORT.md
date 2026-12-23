# Voice 5a: implementation report

Branch `voice-microphone`. Commits `2fec2aa0` (server), `e7ee85fc` (chat), `3202f85a` (settings).

## What changed

| File | Change |
| --- | --- |
| `plugins/voice/src/shared/models/VoiceSettings.ts` | `VoiceShortcutMode`, field `shortcutMode` (default `toggle`), `voiceShortcutModeOptions`, `VoiceStatusView.shortcutMode` |
| `plugins/voice/src/backend/services/{VoiceSettingsService,VoiceService}.ts` | accepts `toggle`/`hold`, `400` otherwise; status carries it |
| `plugins/voice/src/ui/helpers/recorder.ts` | `preview` (opens without recording, used by `start`), `setGain` |
| `plugins/voice/src/ui/helpers/dictation.ts` | browser engine: level-only microphone first, on the system default; language of the application (`locale`) |
| `plugins/voice/src/ui/components/mic-button/*` | `HOLD_MS` gone; `toggle`/`hold`; only a recording is cancelled by Escape, blur, hidden tab, other conversation |
| `plugins/voice/src/ui/components/microphone/*` (new `theme.ts`) | opens the chosen microphone when drawn, 8 level bars, error text, browser-engine note |
| `plugins/voice/src/ui/components/shortcut/*` | list "Modo do atalho"; restore puts back F8 and `toggle` |
| `plugins/voice/src/ui/components/capture-test/capture-test.component.ts` | passes the application language |
| `plugins/voice/src/ui/services/devices.service.ts` | drops entries without id; answers unnamed ids |
| `plugins/voice/src/ui/i18n/{en,pt}.json` | new texts; old "record a test to see the names" and old note replaced |
| `plugins/chat/src/ui/components/chat/theme.ts` | send button stays in the capture row |
| `PARITY.md`, `plugins/voice/{AGENTS.md,README.md}`, component READMEs | current behaviour |
| specs and `helpers/fakes.ts`, `chat.component.spec.ts`, `voice-settings.test.ts` | tests `M1`-`M23`, changed claims below |

## Where each behaviour came from (DSH `dsh/src/tools/voice/client`)

| Behaviour | DSH |
| --- | --- |
| Card opens, meters every 50 ms, lists again, releases when hidden, reopens when shown, follows `devicechange` | `MicrophonePicker.tsx:19-55` |
| Open without recording, volume on the open microphone | `audio.ts` `Recording.preview` and the gain subscription |
| Cancel only while recording; blur, hidden, Escape | `MicButton.tsx:145-150`, `214-220` |
| Language: chosen, else the application's | `MicButton.tsx:50`, `106-108` |
| Silence of the browser engine follows speech events, not the level | `MicButton.tsx:183-196` |
| Send button stays, tools and selectors hide | `InputBar.tsx:542-600` |

Not from the DSH (approved in the plan): level microphone for the browser engine, hold to talk, "Inserir aqui", retry after a failed opening.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: tests the plan did not list were changed, because approved criteria contradict them. Layout spec: C6 (restore also saves `shortcutMode`), C21 (one level microphone now opens; language `pt`, not the browser's `pt-BR`), C9 (note text), C20 "waits", C23 "refused choice" and "engine that cannot run" (`mockClear` after open, since the card itself asks status and microphone; claim unchanged), C19 retitled "opens the microphone only for the card". Server: the defaults test lists `shortcutMode`. Mic spec C12 retitled.
- DECISION FLAGGED FOR REVIEW: the microphone card also releases when another route is shown (`Router` `NavigationEnd`) vs only on destroy and hidden tab (DSH). `IonicRouteStrategy` can keep a left page alive (AC 7).
- DECISION FLAGGED FOR REVIEW: a microphone that has an id but no name is listed as "Microfone sem nome", and choosing it saves the system default vs not listing it. The row keeps names.
- DECISION FLAGGED FOR REVIEW: `shortcutMode` has no `@required`, like the other later fields, so a row without it is accepted and reads `toggle`.
- DECISION FLAGGED FOR REVIEW: the capture test card keeps its level bar hidden with the browser engine (its look must not change), although its level microphone now opens.
- DECISION FLAGGED FOR REVIEW: the level microphone of the browser engine uses the saved filters and volume, on the default device.
- DECISION FLAGGED FOR REVIEW: in `hold`, if the permission prompt swallows the key release, the recording starts and the next press stops it (vs cancelling on blur while opening, which AC 13 forbids).
- DECISION FLAGGED FOR REVIEW: a microphone taken away while the card is open is released without a text (DSH does the same); the bars go dark.
- DECISION FLAGGED FOR REVIEW: the bar count subtracts `1e-5` so that a level of 0.05 lights 2 bars, not 3 (32-bit samples).
- DECISION FLAGGED FOR REVIEW: files outside the plan's list: capture-test component, `microphone/theme.ts`, chat spec, `PARITY.md`.

## Proofs

- `check_proofs.py voice-5a-microphone`: 26 pass, 0 fail (`proofs.md`), at `3202f85a`.
- Screen specs: 131 passed, 6 files. Server: 86 passed, 9 suites.
- `tsc` (root, app) and the voice build: no error. `eslint` on the changed files: clean.
- `tests/unit/structure`: 118 passed, 1 failed (`usage plugin structure > C48`, the task says it fails on the base too; not re-run there, not touched).
- The chat spec prints `this.api.sessionApprovals is not a function` four times and still passes; the chat spec fake has no such method, not checked on the base.

## Not verified

Nothing was run in a browser or with a real microphone: the permission prompt, the real levels, the look of the 8 bars beside the list, the capture row, window blur and the route release in the running application.

## Tokens

- implementer: not available
