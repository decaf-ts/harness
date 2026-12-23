# Report: voice-3-settings-screen

**Base commit:** f99f4470

When this step is dispatched, replace the base commit above by the commit that closed `voice-2-local-engines`.

## Playbook

feature

## Data shape

one `VoiceSettings` saved field by field, and `DictationRun` with its phases (idle, recording, transcribing)

## Throughput

- blocking first steps: `voice-2-local-engines` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

A layout with one component for each card, and one capture class shared with the chat. Rejected: the model form, which draws no list of models, no test and no health. Proposals by the planner itself: it runs as a subagent.

## Live scenario

open the section, choose "Compatível com OpenAI", see the three fields; choose Whisper, press "Gravar teste", stop, read the text and the engine (C3, C20). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 7
- Justification: about 45 files with specs, 28 checks, 2 one-way doors, one screen of seven cards; no server change

## Regression test

required: `tests/unit/structure` (C28) and the present spec `plugins/voice/src/ui/plugin.spec.ts`, changed only where the form becomes a layout

## Tokens

- Planner: not available
