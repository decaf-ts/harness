# The menu of a conversation offers every action: report

**Base commit:** e176f22b28cc31988b631fa560a20b3f3d398c77 (planning). Each half writes its own base in its report.

## Playbook: feature

Route: spec. The source is `TICKET-26-12-2026-03`; about 40 product files, two stored fields and a route that destroys data.

## Data shape

Marks of a conversation are lists of ids in the one row of the workspace registry, beside pins and archived. A delete is a small state machine, archived, then owners, then events, then row, then marks, where each step can be done again. The rows of the menu are data from one function; the menu component knows no action.

## Throughput

- blocking first steps: part 1 of `src-ui-move`, which makes the row a component and gives the list its store
- independent workstreams: A (server) beside part 2 of `src-ui-move`; B (screen) after both
- shared mutable state: `SessionLogService` (one owner of the exception), `src/ui/harness/api` and `workspace-api.ts`, which part 3 of the move takes to the core after B
- smallest safe decomposition: two halves, A and B, each with its review; four commits or more in each

## Decision

**Where the delete lives.** P1 minimal: a method of `WorkspaceRegistry`; lost, it would know attachments, schedules and files. P2 at the boundary: one service of the core that decides, with a channel for the owners; chosen. P3 structural: every model with a conversation declares by decorator what happens to it; lost, for twelve models it is a framework, and the structure test holds the same promise.

## Baseline gates

Not measured in this run, which may run no suite in the repository. Each implementer runs the gates of what it touches once before the first edit. What failed at `e176f22b` in a copy: `workdocs/ai/specs/features/src-ui-move/evidence/TRIAL.md`.

## Complexity

Score: 7/10 - A is 7: it destroys data for good, races with a turn being stopped, and has twelve owners in six plugins; B is 5: a shared component gains one field, two windows, eight rows. Six doors, two of them stored.

## Regression test

required: `tests/integration/server/conversation-delete.test.ts` (C7 to C15) and `tests/unit/structure/session-owners.test.ts` (C16, C17), for the log that only grows and for conversations that must survive; the specs of the menu component, which every plugin uses; `activity-archive.test.ts`, `sessions.test.ts` and the archive tests of schedules and sessions, which exist and stay as they are.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: `plan.md` has no `Approved` line vs one written by the planner - no words of the owner about this ticket reached this run, only what the ticket says he decided. The orchestrator writes his words; until then `validate_checks.py` stops at that line, and it passes with it (tried in a copy with a line made for the test).
- DECISION FLAGGED FOR REVIEW: no bin and no copy after a delete vs a bin of some days - for good was asked, delete is off by default, and Archive is the way back; Claude Code and Codex describe no bin either (`evidence/PRODUCTS.md`).
- DECISION FLAGGED FOR REVIEW: delegated conversations are deleted with their parent vs being kept - no list shows them.
- DECISION FLAGGED FOR REVIEW: forks and rewinds stay vs going too - each is a whole copy that a person made.
- DECISION FLAGGED FOR REVIEW: cost and the activity trail stay vs being cleaned - they have no text of the conversation, and the spent money would vanish from Usage.
- DECISION FLAGGED FOR REVIEW: what a CLI keeps of its own session stays vs deleting its file - it belongs to another program; the guide says so.
- DECISION FLAGGED FOR REVIEW: a remote device never deletes, and may rename, mark and fork vs all or nothing - as with a workspace.
- DECISION FLAGGED FOR REVIEW: unread is only a mark a person puts vs also when a turn ends unseen - the ticket names the action.
- DECISION FLAGGED FOR REVIEW: rename in a small window vs in the row - the same piece as the other questions, and it works on a phone.
- DECISION FLAGGED FOR REVIEW: the keys are fixed letters of the English names (O, N, P, U, R, F, E, A, D) vs by language - one key to learn; Delete has a letter, and its question starts on Cancel.
- DECISION FLAGGED FOR REVIEW: Archive runs with its key and no question, as by a click today vs asking.

## Tokens

- planner: not available
