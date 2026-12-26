# Report: two conversations side by side

**Base commit:** fbe4bb6e8e2f45a3be647c4768c0fa6711f1ed63

It is the head of the planning. Each run of the implementer writes the head it starts from in its own report.

## Playbook

feature, with slices 1 and 3 done by the rules of refactoring (a pin, no change of behaviour). Route: spec, because about 50 files of the product change.

- **Source:** `workdocs/ai/artifacts/TICKET-26-12-2026-04-two-conversations-side-by-side.md`.
- **Already there:** no. No code opens a second conversation, and the menu of a conversation has only Archive.
- **Pin:** `plan.md`, "The pin".

## Throughput

- Blocking first steps: the review of step 3B of `connections`; for slices 3 to 6 also parts 1, 2 and 3 of `src-ui-move`.
- Independent workstreams: none inside. Slices 1 and 2 may run beside work that touches neither the chat, the voice plugin nor `src/ui`.
- Shared mutable state: today the state of one conversation, in one service. It is split first (slice 3), and only then there are two.
- Smallest safe decomposition: one implementer; two runs, 1 and 2, then 3 to 6, each with its review. Slice 3 is worth a review of its own.

## Decision

Three shapes were written before judging.

| | Where it changes | Reach | For | Against |
| --- | --- | --- | --- | --- |
| P1, minimal: the second pane is the page again inside a frame, or a second window | the page model | 3 files | the state is apart by nature | a second connection, menu and panel; the panels cannot follow the focus; the first load twice. It is what a person can do today |
| P2, at the boundary: the objects of one conversation are made once for each pane; who is outside asks for the focused one | `WorkspaceService` split, one factory for the chat | about 50 files | the rules stay as they are and exist once; readers outside do not change; leaving the screen ends the objects, so the cost is zero by construction | the split of a class of 3,300 lines |
| P3, structural: every service holds a map of conversations, and each signal takes a key | service, chat, transport, chat component, all readers | over 80 files | any number of conversations alive at once | each reader and each test changes; what is not on screen has to be put to sleep by hand |

**Chosen: P2.** P1 lost because the ticket asks for one page whose panels follow the focus, and one connection. P3 lost on the size of the change, and because no reader wants "all".

Inside P2, `WorkspaceService` keeps its name for the focused conversation, and the conversation gets a new class. The opposite (the class made for each pane, a new name for the focused) would leave the specs untouched, but each plugin that asks for the page would silently get the first pane.

## What a search of today showed

- `HarnessAgentChatTransport.detach()` ends every run of the page and `stop()` takes the first one: with two chats on one transport, opening a conversation in one pane would cut the answer of the other.
- `composerBusy` comes from `isOpenPage()`, which compares with the active workspace: with two workspaces the composer without the focus would be disabled. "On screen" and "with the focus" become two things.
- `DcfHarnessCommandDirectoryService` has one session and one list, and `/context` belongs to the chat that came first and leaves with it.
- Each chat listens to `window:drop`, and only `disabled` holds it: a file dropped would go to both.
- `DcfHarnessWorkspacesConversationComponent` keeps `page.activeSession` and `page.selectedModel` in fields: they would stay with the pane of the moment in which the box was drawn.
- `leaveWorkspaceGuard` compares the target with the active workspace: with the focus in a pane of another workspace it would ask about unsaved files at each move. It has to go on comparing with what the service holds, which has already moved when the service asked, or the question comes twice, also with one pane.
- `DcfHarnessGitHostService.openSessionAt` waits for the server and then goes to a workspace: from the branch seat of one pane it could move the other.
- `selectWorkspace`, `newSession` and the reading of the route empty the stored queue (`clearQueueState(true)`): closing a pane, resting it or making the second the first may not pass by them.
- Moving the focus between two workspaces needs no question: the side panel keeps every tab mounted, and only hides those of other sessions.
- The open state and the width of the side panel are by session: a click in the other pane would open or close it, and move the page under the pointer.
- A path that changes builds the page again: the focus cannot be in the path.
- The move gives the other plugins a contract, `HARNESS_WORKSPACE_PAGE`. Provided again by the chat of a pane, it answers a seat inside a composer with no change in the plugin that draws it. Git cannot name a class of the workspaces plugin: it would close a circle.
- `tests/unit/structure/chat-split.test.ts` holds that the page mounts `DcfHarnessWorkspacesChatComponent` (C34), and that the two chat components have at most 900 lines; the one of the chat plugin has 885.

## Decisions for the owner

None stops the work. Each is easy to change later, but for the address (6).

1. DECISION FLAGGED FOR REVIEW: two panes vs three or more - it is what was asked; the list of panes admits more.
2. DECISION FLAGGED FOR REVIEW: opened by Alt+click and "Open in > Split view", closed by a button and Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) vs also dragging - the same ways and keys as the desktop application of Claude Code, and a button for who does not know the keys.
3. DECISION FLAGGED FOR REVIEW: a conversation chosen in the menu opens in the pane with the focus vs always in the first - as there; clicking first in the pane says where.
4. DECISION FLAGGED FOR REVIEW: the focus is told by the heading vs dimming the other pane, as there - two answers are read at once, and faded text must keep 4.5:1.
5. DECISION FLAGGED FOR REVIEW: a conversation is in one pane at most, and asking for it again gives it the focus vs the same one twice - two copies would send the messages of the queue twice.
6. DECISION FLAGGED FOR REVIEW: the address has the first pane in the path and the second in `split` and `splitWorkspace`, and not the focus vs the focused one in the path - the page would be built again at each click. After a reload the first pane has the focus.
7. DECISION FLAGGED FOR REVIEW: side panel, bottom part, top bar, session info and shortcuts follow the focus, and the panel neither opens, closes nor changes width with it vs each session with its own panel state - the page would move under the pointer. With one pane it stays by session, as today.
8. DECISION FLAGGED FOR REVIEW: two workspaces may be side by side vs only one - it was not hard, and the first case one thinks of is two projects.
9. DECISION FLAGGED FOR REVIEW: under 721 px of region only the pane with the focus is shown, with a way to the other vs one above the other - a composer and an answer do not fit in half of the height.
10. DECISION FLAGGED FOR REVIEW: a pane out of the screen stops following, and its queue waits for it to come back vs going on behind - asked by the task; the turn goes on in the server.
11. DECISION FLAGGED FOR REVIEW: in another page of the application the pane with the focus goes on, as the only one does today, and the other rests vs both alike - one pane must not change.
12. DECISION FLAGGED FOR REVIEW: one saved width of the reading column for all, less when the pane is narrower vs one for each pane - it is a preference of reading.
13. DECISION FLAGGED FOR REVIEW: halves at each opening vs remembering the divider - nothing of panes is stored, by `instructions.md`.
14. DECISION FLAGGED FOR REVIEW: archiving a conversation closes its pane when there are two vs showing a new conversation in its place, as with one pane.
15. DECISION FLAGGED FOR REVIEW: slice 3 after the move vs before - before is possible, but the scripts of the move name the file that it splits.
16. DECISION FLAGGED FOR REVIEW: the line "Approved" has the words with which the owner handed over the queue, as in the spec `side-panel` vs waiting for his word on this plan - he is away; he did not approve this plan, and the plan says so.

## Where other work meets this

- `src-ui-move`: `plan.md`, "Slices". Planned at the same time: its map, scripts and doors were read, and its door 2 (`HARNESS_WORKSPACE_PAGE`, 12 members) is what door 3 here builds on. Its plan has no place yet for this one: slices 1 and 2 fit before its part 1 or between two parts, 3 to 6 after its part 3 and the screen half of `conversation-menu`.
- `connections`, step 3B, committed (`9b09366c`, `168cc3e7`, `dbf5c0b8`) and with no verdict yet in `REVIEW.md` when this was written. Step 4 changes `app.config.ts` and the streams of runs; step 5 the terminal and the browser. None changes what is planned here, but no two run at once.
- `TICKET-26-12-2026-03`, the menu of a conversation: whoever comes second adds its rows to the "Open in" of the other.
- `side-panel`: its state service is used as it is (`patch`), with no new method.

## Baseline gates

Not measured: this run was forbidden to run any test. The implementer runs the lines of `checks.md` for its slices once, before the first edit, and writes the result in its report. A failure of then is not of this work: it becomes a `BUG-*.md`.

| Gate | Result |
| --- | --- |
| `validate_plan.py` | 0 errors |
| `validate_checks.py`, without running anything | 0 errors |

## Complexity

- Score: 8
- Justification: about 50 files of the product, 33 checks, 3 one-way doors, and the split of the class that holds the conversation; held by some 360 cases that exist. More than one budget: two runs at least.

By slice: 1 is 4, 2 is 4, 3 is 8, 4 is 6, 5 is 7, 6 is 4.

## Regression test

required: the pin of `plan.md` (C9), which exists, for all that a person does with one pane today; and new, C1 to C3 with the real server, since nothing today proves that ending one chat leaves another alive.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`. No product code, no commit, no test.

## Tokens

- planner: not available
