# Report: voice-1-installer-and-health

**Base commit:** f99f4470



## Playbook

feature

## Data shape

`InstallPlan`, a closed union (downloads, or system packages), and `InstallState`, its state machine

## Throughput

- blocking first steps: the core installer, before the routes
- independent workstreams: n/a: the slices share the bundle, the settings model and the texts
- shared mutable state: `VoiceSettings`, `bundle.ts`, `i18n/*.json`, the guides
- smallest safe decomposition: one implementer, the slices of `checks.md` in order, one commit each

## Decision

Fixed plans registered in code and started by id, in the core. Rejected: a handler that receives a command, and a copy of the runner in each plugin. Proposals by the planner itself: it runs as a subagent.

## Live scenario

a machine without `ffmpeg`: health says it is missing, the fix installs it from the release of a fake `fetch`, the next status has the engine available (C15, C16). On fakes, in the named tests: no browser in this round, by the owner's decision.

## Baseline

In `workdocs/ai/specs/VOICE-ROADMAP.md`, measured at `f99f4470`.

## Complexity

- Score: 6
- Justification: about 25 files, 22 checks, 4 one-way doors, code that runs as root; isolated in the core and one plugin

## Regression test

required: `npm --prefix plugins/voice run test:unit` (C22), the 83 present tests; the capture environment and the engine probe are touched

## Tokens

- Planner: not available
