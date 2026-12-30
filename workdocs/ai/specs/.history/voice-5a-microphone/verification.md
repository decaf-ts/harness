# Voice 5a verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 51e96f1b; the review ran at e5e1d10a, and the fix 51e96f1b was checked again by the Verifier
**Verifier**: independent sub-agent (author != verifier)

## Checks

`mic` is `mic-button.component.spec.ts`, `layout` is `VoiceLayoutModel.spec.ts`, `chat` is `chat.component.spec.ts` of the workspaces plugin. "red" means that the code was broken by hand, the named test failed, and the code was restored.

| Check | Test | Holds |
| --- | --- | --- |
| C1 | layout `M1 opens the chosen microphone when the card is drawn and lists again` | yes - one opening, no recorder, list after the permission |
| C2 | layout `M2 lists the microphones by name` | yes - exact lists |
| C3 | layout `M3 lights the bars by the level` | yes - the four values and the 50 ms |
| C4 | layout `M4 changes the microphone and opens nothing for another field` | yes - red when the effect follows the whole row |
| C5 | layout `M5 follows the volume while it is open` | yes - red without `setGain` |
| C6 | layout `M6 follows the devices that come and go` | yes - exact list after `devicechange` |
| C7 | layout `M7 releases the microphone when nobody looks` | yes - red without the release in the handlers, and without the late-permission guard |
| C8 | layout `M8 says what is wrong in the card` | yes - the three texts, and a switch saves |
| C9 | layout `M9 says when the filters do not apply` | yes - four engine cases |
| C10 | chat `M10 keeps the send button in the capture row` | yes - red with the send button hidden |
| C11 | mic `M11 moves the bars with the engine of the browser` | yes, since 51e96f1b - red when the chosen device is opened, when the `denied` rethrow is deleted, and when the recognition is not looked for first |
| C12 | mic `M12 shows the busy bars until the text arrives` | yes - the five ways |
| C13 | chat `M13 writes at the caret and does not send` | yes - exact draft, send not called |
| C14 | mic and chat `M14 cancels only a recording` | yes - red when Escape ends a transcription, and when blur ends an opening |
| C15 | mic `M15 starts and stops by press` | yes - red when the release always stops |
| C16 | mic `M16 records while the key is held` | yes - red when a release during the opening is ignored |
| C17 | mic `M17 records with the default microphone when the chosen one is gone` | yes |
| C18 | mic `M18 says why it failed and tries again` | yes, with the local engine |
| C19 | mic `M19 listens in the language of the application` | yes - red with `navigator.language` |
| C20 | mic `M20 leaves no microphone open` | yes - red without the release of the level microphone |
| C21 | layout `M21 chooses the way of the shortcut` | yes - the chat uses the new way at the next press |
| C22 | `voice-settings.test.ts` `M22 keeps the way of the shortcut` | yes - both values, five refused ones, the old row, the status |
| C23 | mic `M23 applies the filters and the normalization` | yes - red when it always normalizes |

Own examples, run as throwaway tests at HEAD, all as expected: two quick choices leave only the last microphone open; hide and show with no detection between leaves one, hide-show-hide leaves none; level 0.051 lights 3 and 0.001 lights 1; with the browser engine, a denied permission starts no recognition, a late permission after the chat goes is released, hold let go and pressed again while it opens records once, and a recognition that is missing or throws on start releases the level microphone.

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1. No test holds "denied" with the browser engine | with the `denied`/`notSecure` rethrow removed from `dictation.ts:110`, all 132 screen tests stay green; the code at HEAD is right | in `M11`, reject the level microphone with `NotAllowedError`: no recognition starts and the tooltip gives the reason | 51e96f1b - C11 |
| 2. A browser without speech recognition is asked for the microphone before it says it has none | `dictation.ts:101-113` opens the level microphone, then `browser-speech.ts:74` throws `noRecognition`; the DSH looks for the API first and opens nothing (`MicButton.tsx:179-180`) | look for the recognition before `meter.preview` | 51e96f1b - C11 |

## Decided, not findings

- Language `pt` instead of `pt-BR`: the same as the DSH, which passes the active locale id (`MicButton.tsx:108`, `index.tsx:127`), and that id is `pt` in its engine (`engine/packages/client/locale/src/client/index.ts:583`). `web_speech_gets_full_tag` covers only a tag typed in the settings. AC 17 holds. The base sent the region of the browser, so a later improvement can send the entry of `navigator.languages` that begins with the application language, else the language alone. The recognition itself was not tried.
- Focus that goes to an iframe of the page cancels a recording: the same as the DSH (`MicButton.tsx`, listener of `blur`).
- The permission with the browser engine is asked before the phase `recording`, so the permission bubble cancels nothing.
