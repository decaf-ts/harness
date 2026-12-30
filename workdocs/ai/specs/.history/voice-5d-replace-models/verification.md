# Voice 5d verification

**Verdict**: PASS
**Proofs**: `proofs.md` at df224f2d; the two groups run again at 824f4d8b (server 97 pass, ui 89 pass); both typechecks and eslint of the changed sources clean; the fix a736dde4 checked at 369ca3dc (server 100 pass, ui 90 pass)
**Verifier**: independent sub-agent (author != verifier)

"Broken by hand" means that the code was changed so the claim is false, and the test was seen to fail.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `VoiceLayoutModel.spec.ts` `R1 asks before it downloads another Whisper model` | yes - broken by hand (never asks; Parakeet counted as an old model; a model not installed counted as one) |
| C2 | `VoiceLayoutModel.spec.ts` `R2 downloads with the answer of the user` | yes - broken by hand (closing downloads; "keep" sends `replace`; the settings not read at the end) |
| C3 | `voice-models.test.ts` `R3 removes the old models at the end` | yes - broken by hand (removal without waiting for the download) |
| C4 | `voice-models.test.ts` `R4 keeps the old models when the download does not end well` | yes - broken by hand (no look at the final state; a later install keeps the earlier `replace`). Since a736dde4 also a cancel right as the download ends |
| C5 | `voice-models.test.ts` `R5 passes the place of the active model to the new one` | yes - broken by hand (place never passed; passed always; passed after the removal). Since a736dde4 also `R5 keeps a model removed by hand and downloaded again` and `R5 keeps one of two models that replace each other`, both broken by hand (the older lists not changed) |
| C6 | `voice-models.test.ts` `R6 waits for a model in use` | yes - broken by hand (no wait; the use ignored) |
| C7 | `voice-models.test.ts` `R7 refuses a wrong list` | yes - broken by hand (list not checked; the model itself accepted; Parakeet accepted as the target) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Major: an old answer removes a model that was asked for again later. (a) `turbo` downloads with `replace: ["base"]`; the user removes `base` by hand, downloads it again and activates it; when `turbo` ends, the new `base` is deleted and `turbo` takes its place. (b) `turbo` and `large`, each replacing the other, both ready and waiting for the same model in use: both can be deleted, and Whisper is left with no model (C5) | `VoiceModelsService.ts` `install` drops only the intention of its own id, and `replaceWhenReady` goes on with the list of the first answer. Temporary tests with the real 500 ms interval: (a) `base before=true after=false active=turbo`, every time; (b) `turbo=false large=false base=false active=""` when the two requests came 0 or 2 ms apart; one model stayed at 10, 50 and 250 ms. Required: `base` stays in (a), one model stays in (b). (a) takes only normal presses on the screen; (b) needs two requests almost together, so in practice the API | `install(id)` also takes `id` out of the lists of the other intentions: the last request wins. Tried in a temporary change: (b) then keeps one model and the whole `voice-models.test.ts` passes. Add a test for (a) and one for (b) | a736dde4 - the two `R5 keeps ...` tests (C5) |

## Tried by hand, right at HEAD

- The save of the settings fails: no old model leaves, the active one stays, the new one is ready.
- The same model asked again with another list: the last list counts. Without a list: nothing is removed.
- An old model activated during the download: it is removed, the new one takes its place, the chosen engine does not change.
- The engine install fails or is cancelled, or the plugin goes off meanwhile: the old model stays.
- `cancel` right as the download ends: the old model stays and the new one is ready.
- `turbo` and `large` both replacing `base`: the first to end takes the place, both stay.
- Two that replace each other and end together, with nothing in use: both stay, and the log says it.

## The fix, checked at 369ca3dc

- The two cases of the finding with the real 500 ms interval: (a) `base` stays and stays active; (b) one model stays and is the active one, with the requests 0, 2, 10, 50 and 250 ms apart.
- `removing`: gone when the wait ends and when the new model is removed by hand meanwhile. The screen reads only `/voice/models`, once a second, while it waits, and stops
  with the component (3 reads in 3.3 s; none of health, graphics card or settings; none after it closed). `R6 reads the models until a removal that waits ends` falls without the reading.
- Left open by the implementer, `install(id)` while `remove(id)` runs: not reached by normal presses. Tried with the real installer on small files, manual and automatic removal, 0 to
  40 ms apart. With a download of 50 ms or more the new model is always ready. Only an instant download, asked for before the row offers "Baixar", ended `failed`, which the row says; the
  smallest model has 77 MB. The new files are written in a folder apart, so the removal does not reach them. Nothing is lost but the old copy, already being removed.

## Notes, not refusing

Closed by a736dde4: the cancel right as the download ends has a test; the row of an old model in use is read again until it goes.

Open, Minor:

- While old models are being removed, the row of the new one shows "Cancelar". Pressing it keeps the ones not yet removed; the new one stays.
- The question is read in the tests only in Portuguese; the English keys are there and complete.
- Not verified: browser, visual and a real download, by the limits of the review.
