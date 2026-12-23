# Harness chat plugin - report

**Base commit:** 4c8f1a73

## Playbook

refactoring with two redone components. Route: spec. No planner run: the orchestrator session wrote the plan from the conversation with the owner.

## Trace

- Of the 137 source files of `src/ui/agent`, 69 are needed (about 11,800 lines): 24 components, 11 services, the 2 token files, `types.ts`, the fallback pipe and 4 utilities. The rest serves `agent-chat`, which no screen draws and which the harness used only as a type.
- Users outside the folder: `plugins/providers` (2 files), `plugins/voice` (1), `src/frontend` (4), `src/ui/files` (4), `src/ui/harness` (13).
- `src/ui/harness` reaches the running chat from `WorkspaceService`, which stays: the right panel, the sidebar, the top bar and the terminal and files plugins read it from `@harness/ui`.

## Decision

Decouple first, then one mechanical move, then the visual change, then the split. Moving component by component would make `src/ui` import a plugin between two commits, and mixing the move with the split would leave no way to prove that nothing changed.

## Complexity

**9** - 40 checks, 6 one-way doors, about 11,800 lines moved and a 1,700-line component split; the main screen of the product. It runs in batches with a handoff between them.
