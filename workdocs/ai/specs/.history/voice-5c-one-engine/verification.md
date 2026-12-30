# Voice 5c verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 80a8caa9; the groups run again at 2b8e8f5a (server 89 pass); the fixes checked at 64676321
**Verifier**: independent sub-agent (author != verifier)

"Broken by hand" means that the code was changed so the claim is false, and the test was seen to fail.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `voice-settings.test.ts` `P1 has no automatic mode` | yes - broken by hand (stored `auto` kept) |
| C2 | `voice-transcription.test.ts` `P2 falls to the browser and to no other engine` | yes - broken by hand (first usable engine taken). Since 64676321 also `noActiveModel` for a downloaded model that is not active, broken by hand; an active Whisper model that is not on disk has no case left |
| C3 | `voice-transcription.test.ts` `P3 leaves Portuguese to the browser` | yes - broken by hand (`pt-BR` not split; the application before the chosen language; no language taken as unknown; the tag not validated) |
| C4 | `voice-transcription.test.ts` `P4 uses the browser after an engine that failed` | yes - broken by hand (nothing left out; `504` not left out; the settings not asking again). `remote` left out on a `504` falls only in `N7 gives a long recording more time` |
| C5 | `voice-transcription.test.ts` `P5 saves the remote engine without an address` | yes - read |
| C6 | `VoiceLayoutModel.spec.ts` `P6 tells the language of the application` | yes - broken by hand (no `locale` in the transcription; the section, then the button, deaf to a change of language) |
| C7 | `VoiceLayoutModel.spec.ts` `P7 lists five engines` | yes - exact list, in order |
| C8 | `VoiceLayoutModel.spec.ts` `P8 says why the browser is used` | yes - broken by hand (the reason taken from each of the three places; no question after a failure of the test, then of the chat) |
| C9 | `VoiceLayoutModel.spec.ts` `P9 dictates with the browser in its place` | yes - broken by hand (the chat, then the test, recording with the chosen engine) |
| C10 | `VoiceLayoutModel.spec.ts` `P10 says when nothing can recognise` | yes - exact text in the two places |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Major: with Whisper chosen, a model that was downloaded but not activated still shows "O modelo não está instalado. Usando o reconhecimento do navegador." under the engine, in the test and in the tooltip. The sentence is false, and the user who just downloaded it is not told to press "Ativar" | `resolver.ts` `whisper: !whisperModel ? "noModel"`, also true for an empty `whisperModel`. The base has the line, but this change puts its sentence under the choice and in the test row, and C8 makes the reason the purpose of the feature. Temporary server test: `downloaded: modelReady(turbo)=true engineReady=true resolved=browser fallback=voice.engine.noModel`; `activated: resolved=whisper`. Temporary screen test, the real resolver behind the fake server: the row reads "Ativar Remover" while the three places say that the model is not installed | a reason of its own when no model is active, for example `noActiveModel`, "Nenhum modelo do Whisper está ativo. Baixe ou ative um em Modelos.", in the two languages; the case in P2 with the model ready and `whisperModel` empty. Or, if the owner prefers, activate the downloaded model when Whisper is chosen and none is active | 64676321 - P2, C12 (C2) |

## Notes, not refusing

Closed by 64676321:

- A Whisper model reads "Ativo" only while Whisper is chosen, and "Ativar" always chooses it (`shows a Whisper model as active only while Whisper is chosen`, C13).
- The model row of Saúde is there only for Whisper and Parakeet (`warns about a missing model only for the engines that have one`, broken by hand).
- The failure of a local engine is said in the language of the application, in the chat and in the test. Tried: `:` and a path in the detail (shown whole), braces and `$&`
  (left as they are), an empty detail ("O for-os falhou: ."), 200 characters. An unknown engine id shows its translation key; the server sends none.
  The detail may name a folder of this machine, as before; it goes only to the caller.

Open, Minor:

- `mic-button.component.ts` `label`: after a failure the tooltip goes on saying "A próxima gravação usa o reconhecimento do navegador." when the engine can be used again (a saved
  change), until the next press. Fix: show the `whole` text only while `status().fallback` is there.
- `health.component.ts` reads the rows again only after an install: from Whisper to for-os with the section open, "Nenhum modelo baixado para o mecanismo escolhido." stays, and from for-os to
  Whisper the row does not appear, until the section is opened again. Fix: refresh also when the saved engine changes.
- No test holds `noModel` for an active Whisper model that is not on disk (`resolver.ts`); right at HEAD by reading.
- `VoiceTranscriptionService.ts` `!signal.aborted`: no test falls without it. A cancel normally ends with `499`, which is not left out anyway.
- Two rules no test holds: the language of a browser is not part of what clears a failed engine (`resolver.ts`, `installs`), and the answer about
  another engine is ignored (`settings.service.ts`, `current`). Both are right at HEAD; breaking them leaves every test green.

## Own examples

- New row in Portuguese: browser, with the reason in the three places. English chosen: for-os. OpenAI with no address: browser, with its reason.
- Questions of the status: 0 while idle, 0 for three keys typed and not committed, 3 for one saved change (1 of the section, 2 of the button of the chat).
- A key typed before the address is refused with the address (`400`, type it again); address and key together are saved. A server that gives no answer: `504`, and it stays the engine.
