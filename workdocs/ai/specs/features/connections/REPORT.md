# Report: every live connection of the browser goes through the one entry

**Base commit:** 21b2fd2c16d9026e97f1f8748493e799f0aa30e3

## Playbook

feature. Route: spec, because the steps together touch far more than 10 product files and remove routes.

## Throughput

- Blocking first steps: step 0 (constructor, own connection, skills), then step 1.
- Independent workstreams: none; the steps share the entry, and the owner tests each one before the next.
- Shared mutable state: the adapters of the page, owned by `DcfHarnessConnectionService`; the items, owned by `UpdateSourceService`.
- Smallest safe decomposition: one implementer for each step, one commit for each slice.

## Decision

The entry gains one thing for steps 2 to 5: `changed(data?)`, which gives back a promise. One obvious shape, so no proposals: decaf already carries a fourth element, the services already have the state after a drop,
and the request refuses a class for each stream. Replay inside the entry was not taken: the log, the runs and the terminal already answer "from here on" by their routes or by attaching again.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: terminal and live image always by WebSocket vs following the setting - only WebSocket tells the source that the reader is behind, and it does not use the six. Its cost: `package.json` allows Node 22, where the server
   does not take a WebSocket (it needs 24.9); the terminal works there today and would stop. Recommended: yes, and raise the minimum Node in the same step. Needed before step 5.
2. DECISION FLAGGED FOR REVIEW: step 1 also makes a hidden page let go of its SSE connection vs only moving Git - the election between tabs that the Git plugin has leaves with it, and without this rule each hidden tab would hold a connection.
3. DECISION FLAGGED FOR REVIEW: keys and clicks stay on HTTP vs a `send` in the entry - they arrive in order today; the gain is one trip for a burst of keys on a slow network. If wanted: one message `{ send: [topic, data] }`, `receive(id, data)` in the source and one route for SSE.
4. DECISION FLAGGED FOR REVIEW: no binary frames vs binary for the image - 0.5 ms for each frame of 130 kB as text; binary saves a third of the bytes.
5. DECISION FLAGGED FOR REVIEW: data in an update lands in step 2 vs step 3 - a notice says which conversation runs; without it each notice would read the whole list.
6. DECISION FLAGGED FOR REVIEW: `approvals/stream`, `interactions/stream`, `jobs/stream` and `workspaces/stream` stay vs being removed - nobody in the browser reads them, but the server offers them to programs outside.
7. DECISION FLAGGED FOR REVIEW: Files writes no constructor vs writing one with the defaults - it has nothing special, and the rule is that such a plugin writes none.
8. DECISION FLAGGED FOR REVIEW: the text of a step in progress is given to a page that comes back (step 3) vs as today, only when the message ends - "after a drop the present state".

## Found outside the list of the request

- The drawing engine of the gen-ui plugin asks its install job every second while it runs, and has a class of the old WebSocket. Step 2.
- The browser plugin has a second stream, for the download of the browser. Step 5, with its plugin.
- `WorkspaceService.followGenuiAction` opens a stream of the conversation for the answer to a click in a drawn screen. Step 3.
- `HarnessApiClient.startApprovalStream` has no caller. Removed in step 3.
- `persistent-connections.test.ts` lets any new class that extends `DcfHarnessLiveStream` open a stream, and its comments tell people to write one. Closed in step 0.

## Where other work meets this

- `plugins/side-panel` and the right panel: steps 0 and 1 touch neither. Step 5 changes the terminal and browser panels: after the switch to the new plugin.
- `workdocs/ai/specs/features/shell-wrap`: it also edits `instructions.md`, `PARITY.md` and skills. Read each file again before editing, and commit only your paths.
- `src/frontend/src/app/app.config.ts` is edited by that work and by steps 2 and 4 here.

## Baseline gates

| Gate, at the base commit | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src/shared src/backend/server src/backend/core plugins/core/src plugins/files/src plugins/git/src` | exit 0 |
| Vitest: `tests/unit/structure`, `connection`, `updates`, `update-source-service`, `tests/unit/plugins/git` | 45 files, 500 passed |
| Vitest: `updates`, `git-branches`, `live-door`, `live-phase2` (builds on disk) | 4 files, 75 passed, 1 skipped |
| `npm run test:frontend` on `plugins/core/src/ui/plugin` and `plugins/git/src/ui` | 15 files, 95 passed |
| `validate_plan.py` | 0 errors |
| `validate_checks.py` | 1 error: the missing approval, as expected |

Not run: the builds, the full lint, the full suite.

## Complexity

8 - the conversation and the terminal are the heart of the product, and each moves to another carrier. By step:

| Step | Score | Why |
| --- | --- | --- |
| 0 | 3 | one constructor and one key; most of it is documents and the skill |
| 1 | 5 | a small source; the rule of the hidden page touches every item already in the entry |
| 2 | 6 | the piece with data and order lands; notices feed the lists of the whole application |
| 3 | 8 | text while it is written, queued messages, return after a drop, three readers |
| 4 | 5 | three sources over routes that already read "after" |
| 5 | 7 | waiting for a slow reader without losing output or killing a shell |
| last | 4 | deletion, with the rules of Host and Origin moved first |

## Regression test

required: `tests/integration/server/updates.test.ts` (existing), which guards that each page receives what it asked for, after a drop and a restart, for both types; in step 1 also its new C33 (hidden page) and C17 of `git-branches.test.ts`, moved to the entry.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `evidence/PROBE.md`, `IMPLEMENTER-PROMPT-0.md`, `IMPLEMENTER-PROMPT-1.md`, `REVIEWER-PROMPT.md`. No product code, no commit.

## Tokens

- planner: not available
- implementer: not available
