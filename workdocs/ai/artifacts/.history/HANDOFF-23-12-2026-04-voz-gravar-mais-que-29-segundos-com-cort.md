---
generated_at: 2026-12-23T14:24:45Z
author: claude-code/claude-opus-5-6
session: fd8b5386-90a5-4c4d-8606-c0a7b4f6958f
goal: "Voz: gravar mais que 29 segundos com cortes no audio"
resolved_by: "claude/sonnet-5.6"
resolved_session: "5aeeac65-subagent"
resolved_at: "2026-12-23"
resolution: "resumed"
---

# Handoff — 2026-12-23

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

## Goal of next session

Let a dictation of the voice plugin last more than 29 seconds. One recording runs without a stop; the audio is cut in pauses before the 30 second limit of the model; the pieces are transcribed while the person still speaks; the text comes out joined, in order. Everything in `plugins/voice`: `@decaf-ts/for-os` is used as it is and its package is not changed (owner's decision).

## State of play

- Done: first version of the plugin, approved in three reviews and in `refactoring` at `a3daa16f`, pushed. Reports in `workdocs/ai/tasks/.history/voice-plugin/`.
- Done: comparison with SKT Voice and the order of what is missing, `workdocs/ai/analisys/ANALYSIS-23-12-2026-voice-from-skt-voice.md`; this work is item 1 of its section 4.
- Not started: the cuts. No code, no spec, no measure.
- Done: the microphone button stayed disabled until a first recording, because the engine was only probed by a start. Fixed in `3ad52bd6` (`workdocs/ai/tasks/voice-mic-disabled/REPORT.md`), **not pushed and not reviewed yet**. The engine is now built and probed at the start of the server and after a change of settings; `VoiceService` changed, so read it again before planning.
- Not verified: **no recording was ever run from the microphone to the text**, by the owner or by an agent. He tests it in the browser (`workdocs/ai/reviews/HANDOFF-23-12-2026-02-validar-uso-clis-do-claude-e-voz.md`), in English, as the local model does not list Portuguese. What he finds comes before this work.

First steps of the next session, in order: ask the owner how the test went; an independent review of `3ad52bd6`; push it on his word and move `workdocs/ai/tasks/voice-mic-disabled` to `.history`; then the cuts.

### Where the 29 seconds live (read in the code, 2026-12-23)

| Where | What |
| --- | --- |
| `node_modules/cactus-needle` 0.3.0 | The real limit: the local model refuses an audio over 30 seconds ("Audio must contain between one sample and 30 seconds of sound") |
| `node_modules/@decaf-ts/for-os/lib/esm/voice/config.js:371` | `parseConfig` accepts 2 to 29. The plugin never calls it: it builds the configuration in code (`buildForOsConfig`) |
| `node_modules/@decaf-ts/for-os/lib/esm/voice/capture.js` | The capture has **no limit**: ffmpeg writes one 16 kHz mono 16-bit WAV until it is told to stop. The timer is in the for-os service, which the plugin does not start |
| `plugins/voice/src/shared/models/VoiceSettings.ts:21-24` | `VOICE_MAX_SECONDS_LIMIT = 29`, also the default |
| `plugins/voice/src/backend/services/VoiceSettingsService.ts:264` | Validation of the setting |
| `plugins/voice/src/backend/services/VoiceService.ts` | `armLimitTimer` and `finishByLimit` end the recording |

### A way that needs no change in for-os

1. `start()` of for-os returns a session that carries `file` and `directory` (type `CaptureSession`). The WAV grows on disk while the person speaks.
2. The engine (`plugins/voice/src/backend/engines/for-os.ts`) reads the new samples of that file from time to time, finds a pause, and writes the piece as its own WAV in the same `directory`, so the present `cleanup()` removes it on every path.
3. `transcript(context, session)` reads only `session.file`: it takes a copy of the session that points to the piece. The `native` and `remote` engines both work this way.
4. The text of the pieces is kept by number and joined in order at the end. The last piece is what is left when the recording stops.

The contract of the engine (`engines/contract.ts`) can stay as it is: `stop()` still answers one text. The cut and the join are pure functions in a file of their own, so the engines to come (Parakeet, Whisper) use them too.

To copy from SKT Voice (the owner's code, read only, `/home/demerson/development/saaskit/harness/dsh/src/tools/voice/host`): `splitAtSilence` in `sherpa.ts` (quietest 100 ms window between 15 and 20 seconds) and `deduplicateChunkSeam` in `note-record/processing/chunker.ts` (removes the words repeated in an overlap). The second one is marked there as ported from a third party under MIT: keep its notice.

### Found today, not weighed yet: live transcription of the model

`cactus-needle` has `speech.stream(chunks)`: pieces of about one second go in, and text comes out while the person speaks, marked as final or still pending (`node_modules/cactus-needle/docs/usage.md`, "Live transcription"). It could give long dictation with no cut of ours. Against it: for-os does not expose it, so the plugin would import the model package directly; it serves only the local model, not the endpoint nor the next engines; whether it has a total limit is not known. The owner decided the cuts; prove this one for half an hour before starting, and tell him if it is clearly better.

### Prove first

1. The speed of the local model on the owner's machine: seconds to transcribe a piece of 25 seconds. If it is faster than the speech, one copy of the model is enough and the pieces only wait in line: calls on one session run in arrival order. A real parallel run needs a second engine instance, with its own process and memory.
2. That the growing WAV can be read while ffmpeg writes: how often it reaches the disk, and where the samples start (read the header, do not assume 44 bytes; the sizes in it are wrong until ffmpeg ends).

Use a recorded file, never the microphone of the owner without asking.

### Cases the plan must have

- Speech with no pause: cut at the limit with an overlap of 1 to 2 seconds, and remove the repeated words.
- Seams: no word cut, no capital letter or full stop invented in the middle of a sentence, one space between pieces.
- Silence: an empty piece adds nothing. Whisper-like endpoints invent sentences in silence.
- A piece that fails: the others are not lost. Say what was missed, or try it once more. To decide in the plan.
- Escape, the plugin turned off, the server stopped: no text, no process, no file left, also with pieces in the line.
- The end by the limit still keeps the text for the stop that comes later, once, and only for the tab that owns the recording. These are the fixes of the three reviews: `REVIEW.md`, `REVIEW-2.md` and `REVIEW-3.md`; their tests must stay green.
- `remote`: each piece is one request, in order; for-os stops waiting after 60 seconds for each one.
- The transcript, the audio and the key never go to a log.

### Files

`plugins/voice/src/backend/engines/for-os.ts` and a new file for cut and join; `VoiceService.ts` and `VoiceSettingsService.ts`; `VoiceSettings.ts`; texts `en` and `pt` ("Limite da gravação (segundos)"); the button (`src/ui/components/mic-button/`: time and tooltip of a long recording); `README.md` and `AGENTS.md` of the plugin; root `README.md`, `workdocs/5-HowToUse.md` and `PARITY.md`, which say 29 seconds. Tests: `plugins/voice/tests/unit/`, with recorded or made samples, no microphone, model or network.

## Open decisions

- **The new limit.** SKT Voice: default 120 seconds, maximum 600. Lean: the same. For the owner.
- **Rows already saved with 29.** The present default is saved as 29, so who already saved the settings keeps the short limit. Lean: leave it, and say it in the help text of the field.
- **Show the text while the person speaks?** Not asked. Lean: no, deliver at the end as today.
- **Stop by silence** (SKT Voice: 1.5 seconds) is item 3 of the analysis, another round. Do not mix it here.
- **Portuguese.** The local model does not list it. Longer recordings do not fix that; the engines that do are item 2 of the analysis.

## Skills to use

- `harness-plugin` - the plugin rules: one file imports for-os, one settings model, processes that end with the plugin.
- `harness-settings` - the field of the limit, its validation and its text.
- `spec-lean` - the owner works from a spec with checks; this one is small and can be `checks.md` alone.
- `decaf-angular-testing` - the specs of the button.
- `skt-code-documenter` - the comments of the new functions.

## Artifacts

- `workdocs/ai/analisys/ANALYSIS-23-12-2026-voice-from-skt-voice.md`
- `workdocs/ai/tasks/.history/voice-plugin/` (`REPORT.md`, `REVIEW.md`, `REVIEW-2.md`, `REVIEW-3.md`)
- `plugins/voice/AGENTS.md`, `plugins/voice/README.md`, `plugins/voice/src/backend/engines/contract.ts`
- `workdocs/ai/artifacts/TICKET-23-12-2026-16-voice-settings-routes-stop-with-the-plugin.md`
- Branch `refactoring`, `3ad52bd6`

## Agreed with the owner, outside this work

- **Voice in the harness:** the rest of SKT Voice comes later (engines with Portuguese, stop by silence, review of the text, speech, GPU, microphone of the browser, meetings). He still has to send the numbers of the models that stay (section 7 of the analysis) and to decide what goes to for-os and what stays here.
- **Pocket TTS in the DSH:** `/home/demerson/development/saaskit/harness/dsh/workdocs/ai/artifacts/TICKET-23-12-2026-01-integrate-pocket-tts-as-a-narrator-model.md`, not committed. Open: his yes to ship the model that clones inside the plugin in place of a token; the female voice (Lola, or a clone of Dora, Capitu or Adriana).
- **Screens to look at** and four decisions: the walk named above.
- **"Usar permissões do agente"** will follow the permissions of the agent created in the harness, when they exist.
- Small tickets of the reviews: `TICKET-23-12-2026-04` to `-09` and `-16`.

Owner's rules for the work: no browser validation by agents (he walks the screens), no attribution of an AI in commits, `DECAF-895` in every subject, no push without his word.
