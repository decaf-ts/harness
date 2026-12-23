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

## Execution

### Batch A

**Baseline** (at `bb3fad03`, docs only on top of base `4c8f1a73`, before any change)

- `Build:` line (without `plugins/chat`, which did not exist): all four commands exit 0.
- `Run fe`: 297 files (2 failed, 295 passed), 3914 tests (4 failed, 3910 passed).
  - `DcfChatMessageEditorComponent > renders library components for every control and state`
  - `DcfHarnessPathInputComponent > [C1] writes the typed text to value and emits it, clearing included`
  - `DcfHarnessPathInputComponent > [C40] closes the list before the modal after the clear button of the field`
  - `DcfHarnessPathInputComponent > [C27] empties the name with the clear button of its input, and only the name`
- `Run jest`: 68 suites (1 failed), 487 tests (1 failed): `usage plugin structure > C48 uses the library and the tokens` (not in the 2026-12-23 record; it is in this one).
- Setup: the worktree had no `src/frontend/node_modules` link (git-ignored), so no stylesheet compiled and both runs failed at first. Created `src/frontend/node_modules -> ../../node_modules`, as the main checkout has it.
