# Report: voice-4-chat-microphone

**Base commit:** f99f4470

When this step is dispatched, replace the base commit above by the commit that closed `voice-3-settings-screen`.

## Playbook

feature

## Data shape

`ComposerInsertionPoint`, the place of the text, and the phase of `DictationRun`

## Throughput

- blocking first steps: `voice-3-settings-screen` closed and approved
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

The seat takes the row through a signal of its registry, and the server stops recording. Rejected: a second bar outside the composer, and keeping two ways to record. Proposals by the planner itself: it runs as a subagent.

## Live scenario

caret after "a" in "abc", F8, speak, F8: the bars move, then the draft is "axbc" and nothing was sent (C2, C5, C10). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 6
- Justification: about 25 files, 21 checks, 2 one-way doors; it touches the composer that every conversation uses and removes three routes

## Regression test

required: the present specs of the workspace chat and of the composer (C21), used by every conversation

## Tokens

- Planner: not available
