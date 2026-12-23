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
