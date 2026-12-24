# Voice 5d verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at df224f2d; the two groups run again at 824f4d8b (server 97 pass, ui 89 pass); both typechecks and eslint of the changed sources clean
**Verifier**: independent sub-agent (author != verifier)

"Broken by hand" means that the code was changed so the claim is false, and the test was seen to fail.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `VoiceLayoutModel.spec.ts` `R1 asks before it downloads another Whisper model` | yes - broken by hand (never asks; Parakeet counted as an old model; a model not installed counted as one) |
| C2 | `VoiceLayoutModel.spec.ts` `R2 downloads with the answer of the user` | yes - broken by hand (closing downloads; "keep" sends `replace`; the settings not read at the end) |
| C3 | `voice-models.test.ts` `R3 removes the old models at the end` | yes - broken by hand (removal without waiting for the download) |
| C4 | `voice-models.test.ts` `R4 keeps the old models when the download does not end well` | yes - broken by hand (no look at the final state; a later install keeps the earlier `replace`). It passes when `cancel` does not drop the intention: see the notes |
| C5 | `voice-models.test.ts` `R5 passes the place of the active model to the new one` | in part - broken by hand (place never passed; passed always; passed after the removal). "Never without a model" is tried with one replacement only, and is false with two: finding 1 |
| C6 | `voice-models.test.ts` `R6 waits for a model in use` | yes - broken by hand (no wait; the use ignored) |
| C7 | `voice-models.test.ts` `R7 refuses a wrong list` | yes - broken by hand (list not checked; the model itself accepted; Parakeet accepted as the target) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Major: an old answer removes a model that was asked for again later. (a) `turbo` downloads with `replace: ["base"]`; the user removes `base` by hand, downloads it again and activates it; when `turbo` ends, the new `base` is deleted and `turbo` takes its place. (b) `turbo` and `large`, each replacing the other, both ready and waiting for the same model in use: both can be deleted, and Whisper is left with no model (C5) | `VoiceModelsService.ts` `install` drops only the intention of its own id, and `replaceWhenReady` goes on with the list of the first answer. Temporary tests with the real 500 ms interval: (a) `base before=true after=false active=turbo`, every time; (b) `turbo=false large=false base=false active=""` when the two requests came 0 or 2 ms apart; one model stayed at 10, 50 and 250 ms. Required: `base` stays in (a), one model stays in (b). (a) takes only normal presses on the screen; (b) needs two requests almost together, so in practice the API | `install(id)` also takes `id` out of the lists of the other intentions: the last request wins. Tried in a temporary change: (b) then keeps one model and the whole `voice-models.test.ts` passes. Add a test for (a) and one for (b) | |

## Tried by hand, right at HEAD

- The save of the settings fails: no old model leaves, the active one stays, the new one is ready.
- The same model asked again with another list: the last list counts. Without a list: nothing is removed.
- An old model activated during the download: it is removed, the new one takes its place, the chosen engine does not change.
- The engine install fails or is cancelled, or the plugin goes off meanwhile: the old model stays.
- `cancel` right as the download ends: the old model stays and the new one is ready.
- `turbo` and `large` both replacing `base`: the first to end takes the place, both stay.
- Two that replace each other and end together, with nothing in use: both stay, and the log says it.

## Notes, not refusing

- No test falls when `cancel` leaves the intention alive (`VoiceModelsService.ts`, `cancel`): R4 cancels a held download, which is then absent. Only a cancel right as the download ends shows it.
- While an old model is in use, its row stays on the screen after it is removed, until the next read ("Ativar" would then choose a model that is gone). Told by the implementer.
- While old models are being removed, the row of the new one shows "Cancelar". Pressing it keeps the ones not yet removed; the new one stays.
- The question is read in the tests only in Portuguese; the English keys are there and complete.
- Not verified: browser, visual and a real download, by the limits of the review.
