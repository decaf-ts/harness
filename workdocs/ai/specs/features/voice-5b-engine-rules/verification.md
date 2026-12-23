# Voice 5b verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 676aa4e4; server, screen and host groups run again at 62f97399 (89, 137 and 1 pass)
**Verifier**: independent sub-agent (author != verifier)

"Broken by hand" means that the code was changed so the claim is false, and the test was seen to fail.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `voice-transcription.test.ts` `N1 automatic follows the constant, for-os first` | yes - broken by hand (order) |
| C2 | `voice-transcription.test.ts` `N2 automatic goes on when for-os fails` | no - only a for-os that throws; one that does not answer ends in 504 and is tried again each time |
| C3 | `voice-transcription.test.ts` `N3 gives each engine the recording it takes` | partly - sizes and order hold (broken by hand for Whisper and remote); the recording is silent, so no piece overlaps and dropping `overlapMs` in the service fails no test |
| C4 | `voice-transcription.test.ts` `N4 cuts for-os at 30 minus 1` | yes - broken by hand (30 in place of 29) |
| C5 | `dictation.spec.ts` `N5 sends the whole recording once` | yes - broken by hand (no second try) |
| C6 | `voice-raw-body.test.ts` `N6 takes the raw recording` | yes - read, and 18 more requests sent to the same host |
| C7 | `voice-transcription.test.ts` `N7 gives a long recording more time` | yes - broken by hand (one time the length) |
| C8 | `voice-settings.test.ts` `N8 has no longest recording to choose` | yes - broken by hand (field back in `limits`) |
| C8 | `dictation.spec.ts` `N8 ends a forgotten recording at 600 seconds` | yes - 599.9 s goes on, 600 s ends, samples cut at 600 s |
| C9 | `VoiceLayoutModel.spec.ts` `N9 tests the capture under the language` | yes - exact order of the three rows |
| C10 | `VoiceLayoutModel.spec.ts` `N10 names the engine as soon as it is chosen` | yes - broken by hand (no cancel) |
| C11 | `VoiceLayoutModel.spec.ts` `N11 shows the engines of each option` | yes - broken by hand (one option with one engine) |
| C12 | `VoiceLayoutModel.spec.ts` `N12 says the engines in words` | yes - exact phrase in the two languages |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Major: under "Automatic" a for-os that gives no answer (its first use downloads about 17 MB inside the limit) ends the dictation, though Whisper is ready, and for-os is tried first again each time. C2 asks for the next engine when for-os fails to load | `VoiceTranscriptionService.ts` `transcribe`, `error.code === 503`. Temporary test, for-os `prepare()` that never ends, Whisper ready, three dictations: `504`, `504`, `504`; for-os tried 3 times, Whisper 0 | under `auto`, a `504` of for-os also goes to the next engine and leaves for-os out; keep `504` for an explicit choice; add the case to N2 | |
| Minor: a for-os call that times out (or is cancelled) while it prepares opens its model after `dispose()`, and nobody closes it; the next call downloads at the same time | `for-os.ts` `transcribeWithForOs`, `run` and `finally`. Temporary test, `prepare()` slower than the limit, two calls: 2 models left open, 2 preparations at once. The cancel did this before; the time limit is a new way to it | when `prepare()` ends after the call was given up, dispose again and do not transcribe | |
| Minor: two rules of the service have no test: the overlap given to `joinPieces`, and the stop before the next piece on a cancel | with `overlapMs: 0`, and then without the `signal.aborted` check of `each`, all 89 tests pass. The behaviour is right at HEAD: a cancel in piece 1 of 3 gave `499` after 1 piece | a loud recording with a repeated word in N3; a cancel between pieces | |

## Own examples

- Loud recording of 65 s at 29 s: pieces of 28.95, 28.95 and 9.1 s, the last two with 1 s of overlap.
- Two for-os recordings at once, bodies that begin at an odd byte: the pieces ran 1 1 1 2 2 2, samples intact.
- Second piece of for-os fails: `503`, no part of the text.
- Raw door: open with a trailing slash, a query and capitals; `415` with dot segments, encoded paths, a double slash, another method or a longer path; `403` for another Origin or Host, also without a content type; `401` with a wrong token.
- Remote server: multipart read back right; `307` not followed; body cut short `502`; body that stalls `504`; cancel `499`; HTTPS to a server without TLS `502`; no address or key in a message.
