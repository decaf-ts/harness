# Report: voice-2-local-engines

**Base commit:** f99f4470

When this step is dispatched, replace the base commit above by the commit that closed `voice-1-installer-and-health`.

## Playbook

feature

## Data shape

`VoiceSettings.backend` as the choice, `EngineResolver` as the one place that turns it into an engine, `AudioPiece` as the unit of work

## Throughput

- blocking first steps: `voice-1-installer-and-health` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

Pieces cut by the caller with shared pure functions, one request for each, and one warm child process for each local engine. Rejected: the whole recording in one request (26 MB, the server takes 2 MB of JSON) and a process for each piece, as DSH, which loads the model again every 20 seconds. Proposals by the planner itself: it runs as a subagent.

## Live scenario

`backend: auto` with Parakeet that fails: a recording of 45 seconds in three pieces gives one text made by Whisper (C10, C21, C24). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 8
- Justification: about 35 files, 33 checks, 4 one-way doors, native code in child processes, long context; the largest step

## Regression test

required: the present `voice-settings`, `voice-engine-for-os` and `voice-service` tests stay green (C1, C3); stored rows and the engine contract are touched

## Tokens

- Planner: not available

## Lane B: audio cut and join (AC 19 to 22, door 4)

Done in parallel with step 1, new files only. The rest of this step is not started.

- `plugins/voice/src/shared/audio/cut.ts`: `AudioPiece`, `cutAtPauses`
- `plugins/voice/src/shared/audio/join.ts`: `joinPieces`, with the MIT notice of OpenWhispr
- `plugins/voice/src/shared/audio/silence.ts`: `dropSilenceArtifact`, the list of DSH unchanged
- `plugins/voice/src/shared/audio/index.ts`
- `plugins/voice/tests/unit/voice-audio.test.ts`: C19 to C22

Left for lane A, in `plugins/voice/src/shared/index.ts`: `export * from "./audio/index.js";`

Proof (run audio): `Tests:       4 passed, 4 total` (C19, C20, C21, C22). `npm --prefix plugins/voice run typecheck` and eslint on the new paths: exit 0.

Decisions:

- DECISION FLAGGED FOR REVIEW: a piece has at most 20 s with its overlap included (AC 19) vs 20 s of new audio plus 1 s of overlap (the "at most 21" of the prompt) - the criterion says at most 20.
- DECISION FLAGGED FOR REVIEW: the cut is in the middle of a 100 ms window slid by 10 ms vs DSH's 100 ms grid cut at the window start - finds a pause off the grid and does not clip the next word.
- DECISION FLAGGED FOR REVIEW: at an overlapped seam with no repeated word, the full stop before it is still removed vs kept - the cut was inside speech.
- "um" is in the list of DSH and is also a Portuguese word: a piece with only "um" gives an empty text, as C22 asks.

Tokens (lane B implementer): not available
