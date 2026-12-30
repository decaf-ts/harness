# Voice 5a: the microphone, as in the DSH - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/voice run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`
Run ui: `NO_COLOR=1 npm run test:frontend -- "../../../plugins/voice/src/ui/**/*.spec.ts" "../../../plugins/workspaces/src/ui/components/chat/*.spec.ts"`
Run server: `NO_COLOR=1 npm --prefix plugins/voice run test:unit -- --verbose`
Plan: `.specs/features/voice-5a-microphone/plan.md`

23 checks in 2 slices · 1 one-way door · 0 open. The title of each test begins with its check, as `M1`, so it is not taken for a `C1` of an older spec.

## Checks

### S1 - The microphones of the device

**C1** - Drawing the card asks for the chosen microphone once, records nothing, and lists the devices again after the permission (AC 1)
Proof: run ui | ✓ M1 opens the chosen microphone when the card is drawn and lists again

**C2** - The list has "Padrão do sistema" and each name, without `default` and `communications`; no name reads "Microfone sem nome"; no device reads "Padrão do sistema — indisponível" (AC 2)
Proof: run ui | ✓ M2 lists the microphones by name

**C3** - Level 0 lights 0 of 8 bars, 0.05 lights 2, 0.2 and 1 light 8, read every 50 ms (AC 3)
Proof: run ui | ✓ M3 lights the bars by the level

**C4** - Choosing another microphone stops the track of the one before, opens the new one and saves `{ device }`; saving `echoCancellation` opens nothing (AC 4)
Proof: run ui | ✓ M4 changes the microphone and opens nothing for another field

**C5** - Moving the volume to 250% sets the gain of the open microphone to 2.5 without opening it again, and saves `{ gain: 2.5 }` (AC 5, AC 23)
Proof: run ui | ✓ M5 follows the volume while it is open

**C6** - A `devicechange` changes the list; a chosen microphone that left stays as "<nome> — indisponível" (AC 6)
Proof: run ui | ✓ M6 follows the devices that come and go

**C7** - Leaving the section, hiding the page and a permission given after either leave no track open; showing the page opens it again (AC 7)
Proof: run ui | ✓ M7 releases the microphone when nobody looks

**C8** - Denied, no microphone and not secure each show their own text in the card, and a switch still saves (AC 8)
Proof: run ui | ✓ M8 says what is wrong in the card

**C9** - With the engine of the browser, chosen or resolved from `auto`, the card says that microphone, volume and filters do not change it; with another engine it does not (AC 23)
Proof: run ui | ✓ M9 says when the filters do not apply

### S2 - Dictating in the chat

**C10** - While recording the row has X, 80 bars, stop and the send button; plus, approval, model and context meter are hidden, and all come back after (AC 9, AC 11)
Proof: run ui | ✓ M10 keeps the send button in the capture row

**C11** - The bars move with the level of the microphone with the browser engine as with the others, on the system default; a level microphone that fails for a reason other than the permission leaves the recognition going (AC 10)
Proof: run ui | ✓ M11 moves the bars with the engine of the browser

**C12** - After stop, a press on the row, the shortcut, silence and the limit, the busy button with four bars shows until the text arrives, then the microphone icon (AC 11)
Proof: run ui | ✓ M12 shows the busy bars until the text arrives

**C13** - The text goes where the caret was, and nothing is sent (AC 12)
Proof: run ui | ✓ M13 writes at the caret and does not send

**C14** - X, Escape, leaving the window, hiding the tab and opening another conversation each end a recording with no request and no open track; none of them ends a transcription, and leaving the window while the permission is asked ends nothing (AC 13)
Proof: run ui | ✓ M14 cancels only a recording

**C15** - With `toggle`, a press starts and the next stops, and a key held 2 seconds and let go goes on recording (AC 14)
Proof: run ui | ✓ M15 starts and stops by press

**C16** - With `hold`, letting go stops and transcribes; letting go while it opens records nothing; repeated keydown makes one recording; the button still starts and stops by press (AC 19)
Proof: run ui | ✓ M16 records while the key is held

**C17** - A chosen microphone that is gone records with the default one (AC 15)
Proof: run ui | ✓ M17 records with the default microphone when the chosen one is gone

**C18** - A denied permission and an interrupted capture bring the icon back with the reason in the tooltip, and the next press opens again (AC 16)
Proof: run ui | ✓ M18 says why it failed and tries again

**C19** - With no language chosen the recognition of the browser gets the language of the application; with one chosen, that one (AC 17)
Proof: run ui | ✓ M19 listens in the language of the application

**C20** - After each way a recording ends, every track that was opened is stopped, the one of the level included (AC 18)
Proof: run ui | ✓ M20 leaves no microphone open

**C21** - The card "Atalho" lists the two ways, saves `{ shortcutMode }`, and "Restaurar padrões" saves F8 and `toggle`; the chat uses the new way at the next press (AC 20)
Proof: run ui | ✓ M21 chooses the way of the shortcut

**C22** - The server takes `toggle` and `hold`, answers 400 to any other value, reads a row without the field as `toggle`, and gives it in the status (AC 20, door 1)
Proof: run server | ✓ M22 keeps the way of the shortcut

**C23** - The filters reach the opening of the microphone as saved, a change holds for the next recording, and peaks 0.05, 0.25, 0.6 and 0 end as 0.4, 0.9, 0.6 and 0 with "Normalizar volume" on, and unchanged with it off (AC 21, AC 22)
Proof: run ui | ✓ M23 applies the filters and the normalization

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1, `shortcutMode` (4) | `toggle` C15, C22 · `hold` C16, C22 · other value C22 · absent C22 | - |
| `PUT /voice/settings` statuses this change decides (2) | 200 C22 · 400 C22 | - |
| `GET /voice/status` statuses this change decides (1) | 200 C22 | - |
| level examples, AC 3 (3) | 0 C3 · 0.05 C3 · 0.2 or more C3 | - |
| peak examples, AC 22 (4) | 0.05 C23 · 0.25 C23 · 0.6 C23 · 0 C23 | - |
| ways a recording ends (10) | stop C12 · row C12 · shortcut C12 · silence C12 · limit C12 · X C14 · Escape C14 · window C14 · tab C14 · other conversation C14 | - |
| failures in the card (3) | denied C8 · none C8 · not secure C8 | - |
| stored entity `VoiceSettings` (1) | `shortcutMode` C22 | - |

## Swept

- validation: C22
- failure modes: C8, C18
- idempotency: C16 - a repeated keydown makes one recording
- authorization: existing - the guard of the server answers 401 on every `/voice` route, unchanged
- concurrency: C7 - a permission that arrives after the card left
- data lifecycle: C22 - a row saved before the field exists
- dependency failure: C11, C17
- state transitions: C12, C14
- observability: n/a - transcript, audio and level never go to a log

## Handoff

- **Settled mid-build:** none
- **Dispatched:** implementer, subagent Sonnet medium, 2026-12-23, at the commit of this file
- **Boundary:** none
- **Abandoned:** none
- **Walked:** the owner validates in the browser: "EU VALIDO NO BROWSER"
