# Two conversations side by side: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/chat/src plugins/voice/src plugins/workspaces/src plugins/git/src src/frontend/src/app tests/unit/structure tests/integration/frontend`
Run structure: `npx vitest run tests/unit/structure --reporter=verbose`
Run split: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/frontend/split-view.test.ts --reporter=verbose`
Run follow: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/frontend/session-follow.test.ts tests/integration/frontend/session-list-live.test.ts tests/integration/frontend/harness-agent-chat-transport.test.ts --reporter=verbose`
Run chat: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts' '../../../plugins/voice/src/ui/**/*.spec.ts'`
Run conversation: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' 'src/app/transport/*.spec.ts'`
Run readers: `npm run test:frontend -- 'src/app/components/shell/*.spec.ts' 'src/app/plugins/*.spec.ts' 'src/app/pages/workspace/*.spec.ts' '../../../plugins/git/src/ui/**/*.spec.ts' '../../../plugins/terminal/src/ui/**/*.spec.ts' '../../../plugins/files/src/ui/**/*.spec.ts' '../../../plugins/side-panel/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/plugin/*.spec.ts'`
Plan: `workdocs/ai/specs/features/split-view/plan.md`

`P/` below is `plugins/workspaces/src/ui/`. A spec that does not exist yet is written by its slice, with the title given here. `Run structure` and the two `Run` with `NODE_OPTIONS` are Vitest from the root; the others are the Angular runner, which prints one line for each test with a mark, the project, the file and the title.
`Run conversation` names the specs where the move of `src/ui` puts them (`TICKET-26-12-2026-02`); for slices 1 and 2, before the move, add `'../../../src/ui/harness/workspaces/**/*.spec.ts'`. A path that the move put elsewhere is corrected here, in a commit that says so.
`Run split` and `Run follow` boot the server from the builds on disk: build first each plugin that the slice changed (`npm --prefix plugins/<folder> run build`), and `npm run build` when `lib` is older than `src/backend`.

33 checks in 6 slices · 3 one-way doors · 0 open that blocks

## Checks

### S1 - a whole chat can be made twice

**C1** - Two chats made from `HARNESS_CHAT_PARTS`, both with a running turn in the real server: Stop in A cancels the turn of A only, and B receives its last piece and its message, by SSE and by WebSocket (AC 1, door 2)
Proof: run split | ✓ split-view.test.ts sse Stop in one leaves the other writing
Proof: run split | ✓ split-view.test.ts websocket Stop in one leaves the other writing

**C2** - `reset()` and `detach()` of A, and the end of its injector, leave the run of B alive, and A cancels nothing in the server (AC 1)
Proof: run split | ✓ split-view.test.ts sse leaving one leaves the other writing
Proof: run split | ✓ split-view.test.ts websocket leaving one leaves the other writing

**C3** - With two running turns the server counts 1 connection and 2 `Session` items; each chat has every event and piece of its own, once, in order, and none of the other (AC 2)
Proof: run split | ✓ split-view.test.ts sse two conversations on one connection
Proof: run split | ✓ split-view.test.ts websocket two conversations on one connection

**C4** - Two chats with different sessions have different command lists at the same time; with the first destroyed, `/context` is still offered by the second and focuses its meter (AC 3)
Proof: run chat | ✓ each chat has the commands of its own conversation
Proof: run chat | ✓ /context goes to its own meter, also after the other chat is gone

### S2 - two chats in one page

**C5** - Two chats drawn together, with a command menu, the approval secret, the workspace menu and the microphone: no repeated `id` in the document (AC 4)
Proof: run chat | ✓ two chats repeat no id
Proof: run conversation | ✓ two workspace chats repeat no id

**C6** - A paste outside both chats and an inserted text reach only the one whose `isOpen()` is true; a paste inside the other reaches the other (AC 5)
Proof: run chat | ✓ a paste and an insertion go to the open chat only

**C7** - A file dropped inside a chat is attached to it alone; dropped outside both, to the open one alone; with one chat, anywhere, as today (AC 5, 14)
Proof: run chat | ✓ a dropped file goes to one chat

**C8** - The key of the microphone starts a dictation only in the microphone whose seat says it has the focus; with no such input it does as today (AC 5)
Proof: run chat | ✓ only the focused microphone listens to its key

### S3 - one class for one conversation

**C9** - The pin: every case of the specs of the service, the chats, the transports and the readers passes, by name, and the difference of the specs has no `expect` line changed but for the name of the object (AC 6)
Proof: run conversation | ✓ workspace.service
Proof: run readers | ✓ root-shell.component.spec.ts
Proof: run follow | ✓ session-follow.test.ts
Proof: `node workdocs/ai/specs/features/split-view/evidence/pin.mjs`

**C10** - `WorkspaceService` declares no state of a conversation (turn events, queue, approvals, composer, goal), and only the workspaces plugin and the two transports of the application name `DcfHarnessConversationService` (AC 7, door 3)
Proof: run structure | ✓ split-view.test.ts one class has the rules of a conversation

**C11** - Two chats, each with a seat made with the injector of another plugin: `HARNESS_WORKSPACE_PAGE` gives each seat the conversation of its own chat, and `HARNESS_UPDATES` is still the one of its plugin; outside a chat the token gives the focused one. The real branch seat makes a worktree in A, the focus goes to B while the server answers: A goes there (AC 7, door 3)
Proof: run conversation | ✓ a seat of another plugin receives the conversation of its pane
Proof: run readers | ✓ a new worktree opens in the pane that asked for it

### S4 - two panes, the focus and the address

**C12** - `openSplit(B)` with A on screen: panes A and B, focus on B, address with `split=B`; a third takes the pane without the focus; never three (AC 8, door 1)
Proof: run conversation | ✓ opens in the second pane, and never makes a third

**C13** - A conversation already in a pane only receives the focus, by each of the ways: side menu, tab, split view, address, fork, rewind (AC 9)
Proof: run conversation | ✓ never shows a conversation twice

**C14** - With the focus on the second: `openSession`, `newSession` and `selectWorkspace` change the second only; the run of the first goes on; a workspace chosen there gives a conversation with an id and leaves the draft of the workspace alone (AC 10)
Proof: run conversation | ✓ opens in the pane with the focus

**C15** - The address gives back both panes, with `splitWorkspace` also for an unstarted conversation and its text; the first has the focus; a move of the focus changes no address (AC 11, door 1)
Proof: run conversation | ✓ gives back the two panes of an address

**C16** - Back in the browser from an address with `split` to one without it closes the second pane; forward opens it (AC 11)
Proof: run conversation | ✓ follows the history of the browser

**C17** - `/workspace?workspaceId=w&sessionId=a&split=b&splitWorkspace=x` keeps the four in its redirect (AC 11, door 1)
Proof: `npm run test:frontend -- 'src/app/guards/workspace-entry.guard.spec.ts'`

**C18** - Closing the second, and closing the first: the one that stays keeps its instance, its run and its place in the text; the path is of its workspace; `cancelTurn` and archive are never called; the unsent text and the waiting message of the closed one come back when it is opened; an unsaved file and the person stays: nothing closed (AC 12)
Proof: run conversation | ✓ closes a pane and stops nothing

**C19** - Archived in either pane; workspace of one removed; workspace of both removed; `split` of a removed workspace: the results of the plan (AC 13)
Proof: run conversation | ✓ a conversation that is gone closes its pane

**C20** - The question about unsaved files comes once: one pane, a workspace chosen in the menu; one pane, a link or Back; two panes, the first changes workspace. With the focus in the second, of another workspace, a change of `split` or of the focus asks nothing (AC 14)
Proof: run conversation | ✓ asks about unsaved files once

### S5 - on the screen

**C21** - A click and a keyboard focus inside a pane give it the focus; the readers of the plan (side panel, bottom part, tabs, session info with model and mode, terminal, git, files) then give the session and the workspace of that pane; nothing asks about unsaved files. The box of a token that appears in the other pane does not take the keyboard (AC 14)
Proof: run conversation | ✓ the focus follows the click and the keyboard
Proof: run readers | ✓ follows the pane with the focus

**C22** - Two panes: two regions named by their titles, each with a named close button; `aria-current` on one only, which changes with the focus (AC 15)
Proof: run conversation | ✓ says which pane has the focus

**C23** - The measured contrast of the heading without the focus is 4.5:1 or more, in light and dark, by the values of its tokens (AC 15)
Proof: run conversation | ✓ the other heading keeps 4.5 to 1

**C24** - The panel open at 420 px in A and closed in B: focus on B keeps it open at 420 px with the tabs of B, or "New tab"; closed in A and open in B: it stays closed. With one pane the state of each session is as today (AC 16)
Proof: run readers | ✓ the panel keeps its place when the focus moves between two panes

**C25** - With one pane the page has the elements of today: no region, heading, close button nor separator, and one chat (AC 17)
Proof: run conversation | ✓ one pane draws nothing new

**C26** - Equal halves at first; drag and arrow keys move the divider; neither side goes under 360 px; closed and opened again, equal (AC 18)
Proof: run conversation | ✓ the divider keeps 360 px for each

**C27** - Region of 721 px: two panes; 720 px: the focused one, with a control that brings the other; 721 px again: two (AC 19)
Proof: run conversation | ✓ shows one pane when there is no room

**C28** - The pane without the focus at rest, in 5 s of fake time: 0 items observed, 0 requests, 0 timers, no component; its turn is not cancelled; back, the text written meanwhile is there once and its queue leaves. For each reason: narrow region, another page, a page of another workspace kept behind; in each, with the focus in the first and in the second, the one with the focus goes on (AC 20)
Proof: run conversation | ✓ a pane out of the screen costs nothing

**C29** - With a saved width of 900 px: a pane of 600 px gives a column that fits and no handles; a pane of 1,000 px gives handles; the saved value is still 900 (AC 21)
Proof: run chat | ✓ the column fits a narrow chat and keeps the saved width

### S6 - how to open and close

**C30** - "Open in > Split view" and Alt+click each open the second pane; a plain click does not; an archived conversation offers neither (AC 22)
Proof: run conversation | ✓ opens a conversation in split view from the list

**C31** - Ctrl+Alt+W, Cmd+Ctrl+W on a Mac, and the close button close the focused pane, and the focus goes to the composer that stays; nothing with one pane, in a dialog, a menu, a terminal, or with AltGr (AC 23)
Proof: run conversation | ✓ the keys close the pane with the focus

**C32** - Each new key of the texts exists in en and pt (AC 24)
Proof: run structure | ✓ split-view.test.ts the texts of the split view exist in both languages

**C33** - The documents say it: the skill `harness-plugin` tells whom `HARNESS_WORKSPACE_PAGE` answers for, inside and outside a chat, and `AGENTS.md` and `PARITY.md` name the panes (door 3)
Proof: `grep -rq HARNESS_WORKSPACE_PAGE workdocs/ai/skills/harness-plugin && grep -q DcfHarnessConversationService plugins/workspaces/AGENTS.md && grep -qi "split view" PARITY.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| doors (3) | 1 C12, C15, C17 · 2 C1, C2 · 3 C10, C11 | - |
| what is one today and becomes one for each pane (6) | transport C1, C2 · chat service C1 · conversation C9, C14 · command list C4 · `/context` C4 · chips and insertions C6 | - |
| what a file or text from outside may do (4) | paste C6 · insertion C6 · drop C7 · dictation C8 | - |
| connection types (2) | SSE C1, C2, C3 · WebSocket C1, C2, C3 | - |
| ways to a conversation that is already in a pane (6) | side menu C13 · tab C13 · split view C13 · address C13 · fork C13 · rewind C13 | - |
| parts of the address (4) | path C15 · `sessionId` C15 · `split` C15, C17 · `splitWorkspace` C15, C17 | - |
| who follows the focus (8) | side panel C21, C24 · bottom part C21 · tabs C21 · session info C21 · terminal C21 · git C21 · files C21 · guard C20 | - |
| who asks its own pane (5) | chat C9, C14 · approval selector C9 · worktree choice C11 · chat transport C1, C3 · command transport C4 | - |
| reasons to rest (3) | narrow C28 · another page C28 · a page kept behind C28 | - |
| ends of a pane (5) | closed second C18 · closed first C18 · archived C19 · workspace removed C19 · unknown in the address C19 | - |
| ways to open and close (5) | menu C30 · Alt+click C30 · address C15 · button C31 · keys C31 | - |
| widths at the edge (4) | 720 C27 · 721 C27 · 360 C26 · 832 C29 | - |

## Swept

- validation: C13, C17, C19 (what comes in the address)
- failure modes: C19; existing - a read that fails is tried again by the follower (`session-follow.test.ts`)
- idempotency: C13, C15, C28
- authorization: existing - nothing new in the server; approvals and permission are by conversation, and what a secret retries is by pane (`workspace.service.spec.ts`)
- concurrency: C1, C2, C3
- data lifecycle: C18, C28; existing - drafts and queues keep their keys
- dependency failure: existing - a server that restarts (`session-follow.test.ts`)
- state transitions: C12, C16, C18, C19, C27, C28
- observability: n/a - only the page changes, and it writes no log today for this

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Implementer:** chosen by the orchestrator, by the score in `REPORT.md`
- **Not walked:** no browser in the planning nor in the build; what the owner tries is in the plan, "Owner validation"
- **Abandoned:** none
