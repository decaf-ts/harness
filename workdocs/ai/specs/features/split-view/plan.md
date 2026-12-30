# Two conversations side by side

**Approved**: 2026-12-26 - user: "Tu tem que se virar sozinho agora aí."

The words above were said while the queue of work was handed over; the owner said nothing about this plan itself, and the behaviour below was decided without him. Each choice is in `REPORT.md`, "Decisions for the owner".

## Problem

The Workspace shows one conversation. Who follows an answer that takes minutes and wants to read or write in another conversation has to leave the first one, or open a second window of the browser, with a second side menu, side panel and connection.
The code is the reason: one service holds "the active conversation", one chat object draws it, and one transport carries it. Leaving a conversation empties all three.

When this ships, a person opens a second conversation beside the one on screen, each with its own messages, composer, model, approval mode, queue and running answer. Who never opens a second one sees no difference.

## Shape

It reuses the chat component, its transport, the follower of the updates entry, the stored drafts and queues and the side panel as they are; what is new is that the objects of one conversation are made once for each pane.
The rules (which pane has the focus, where a conversation opens, what the address says, when a pane rests) run in `DcfHarnessPanesService`, and the rules of a conversation in `DcfHarnessConversationService`: both are reached by the Angular specs with no screen.

1. address, or a click in the side menu or the top bar -> `WorkspaceService` (exists) - keeps the lists, and asks the panes to open
2. `DcfHarnessPanesService` (new) - one owner of the one or two panes, the focus and the address (door 1); makes the objects of a pane when it comes on screen and ends them when it leaves
3. `HARNESS_CHAT_PARTS` (door 2) - the providers of one chat: transport, command transport, `AgentChatService`, command list
4. `DcfHarnessConversationService` (door 3) - one conversation: messages, turn, queue, composer, model, approvals, goal, worktree choice
5. `DcfHarnessDraftsService` (new) - what is kept by conversation and not by pane: drafts, picks, workspace of each unstarted conversation
6. `HarnessAgentChatTransport` (exists), one for each pane -> `HarnessSessionFollower` (exists) - an item `Session` for each running turn, all on the connection the page already has
7. `DcfHarnessWorkspacesPanesComponent` (new) - draws one or two `DcfHarnessWorkspacesChatComponent` (exists)
8. out: `WorkspaceService` (exists) gives the conversation with the focus to the side panel, the bottom part, the top bar and the session info, and to the other plugins by `HARNESS_WORKSPACE_PAGE`, the contract that the move creates

```mermaid
flowchart LR
    W[WorkspaceService] -- 1 --> P[DcfHarnessPanesService]
    P -- "2. one for each pane" --> C[DcfHarnessConversationService]
    K[HARNESS_CHAT_PARTS] -- 3 --> P
    C -- 4 --> T[HarnessAgentChatTransport]
    C -- 5 --> D[DcfHarnessDraftsService]
    T -- "6. one connection" --> F[HarnessSessionFollower]
    P -- 7 --> S[DcfHarnessWorkspacesPanesComponent]
    S -- "7. one or two" --> B[DcfHarnessWorkspacesChatComponent]
    P -- "8. the focused one" --> W
```

Data: none - panes, focus and widths live in the memory of the page and in the address. What is stored today (drafts, queues, fast mode) is already by conversation, and its keys do not change.

```mermaid
stateDiagram-v2
    [*] --> One
    One --> Two : open in split view
    Two --> One : close a pane, or its conversation is gone
    Two --> Resting : no room for two, or the page is left
    Resting --> Two : room again, or the page is back
    Resting --> One : close a pane
```

One rule: **the pane with the focus always has its objects; the other has them only while it is drawn.** So in `Resting` the other is only an address, with no object, item followed, timer or request; and with one pane, also when another page of the application is open, all is as today.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "the active conversation" meant the only one; now it means the one with the focus. Who is inside a pane asks for its own |
| stored data | nothing to migrate |
| readers | the table below, complete by a search of 2026-12-26 at `fbe4bb6e` |

### Who asks for "the active one"

| Reader | Asks for | From now on |
| --- | --- | --- |
| side panel, through `registerRightPanelPage` in `WorkspacesPlugin` | session, draft, workspace, folder | the focused pane; its code does not change |
| `RootShellComponent` | the key of the side panel | the same, by the panel |
| bottom part, `DcfHarnessWorkspacesBottomComponent` | workspace, session | focused; no change |
| top bar and its host, `HarnessWorkspaceTopbarComponent`, `HarnessWorkspaceTopbarHostComponent` | open tabs, session, workspace | focused; a tab already on screen gets the focus |
| side menu, `HarnessWorkspaceSidebarComponent` and the list of conversations | lists, session, workspace | focused; the same |
| `DcfHarnessWorkspacesInfoComponent`, `DcfHarnessWorkspacesConversationComponent` | session, model, effort, approval mode | focused. The second keeps two signals in fields (`session`, `model`): they become `computed`, or they would stay with one pane |
| terminal plugin: `DcfHarnessTerminalPanelService`, terminal component | session, draft, workspace, title | focused, by `HARNESS_WORKSPACE_PAGE`; no change |
| git plugin: pull request store | session, workspace | the same; no change |
| git plugin: `DcfHarnessGitHostService`, made in the injector of the plugin | goes to a new worktree after it waited for the server (`openSessionAt`) | focused, but for the branch seat of a composer: `DcfHarnessGitBranchComponent` gives its own page to `openSessionAt`, or a click in the other pane meanwhile would send the wrong one there |
| files plugin: `DcfHarnessFilesChatService` | session | the same; no change |
| `HarnessAgentCommandTransport` | workspace of a conversation, and the active workspace | its pane |
| `HarnessAgentChatTransport` | `recordLiveFrame`, `lastSeqOf`, `followedStreamOpens`, workspace | its pane |
| `DcfHarnessWorkspacesChatComponent` | everything | its pane |
| `HarnessWorkspaceApprovalSelectorComponent` | mode; keeps `approvalMode` in a field | its pane, so the field is right |
| git plugin: `DcfHarnessGitWorktreeToggleComponent`, drawn inside the composer | the worktree choice of the new conversation | its pane, by the same `HARNESS_WORKSPACE_PAGE`, which the chat of a pane gives to what is drawn in it; its code does not change |
| `leaveWorkspaceGuard` | active workspace, against the target | the workspace **of the first pane as the service holds it**, already moved when the service asked before; never the one of the focus, nor the address still on screen |
| `DcfHarnessWorkspacesEnvironmentComponent` | the list of workspaces only | no change |

### What serves many already, and what does not

| Already for many | Only one today | What it becomes |
| --- | --- | --- |
| the updates entry and `HarnessSessionFollower`: each `follow()` has its own state | `HarnessAgentChatTransport`: `detach()` ends every run and `stop()` stops the first one it finds | one for each pane |
| the server: turns, approvals and permission by conversation | `AgentChatService`: one `Chat`, one `running`, one `error` | one for each pane |
| tabs, layout and closed tabs of the side panel, by session | `WorkspaceService`: about 60 fields of one conversation | `DcfHarnessConversationService`, one for each pane |
| stored drafts, queue and fast mode, by conversation | `DcfHarnessCommandDirectoryService`: one session, one list of commands | one for each pane |
| chips of the composer, by conversation | `/context` in `DcfHarnessClientCommandsService`: tied to the chat that came first, and gone with it | one for each pane |
| the double Escape that stops, listened inside each chat | `draftScope`, `request`, `focusRequest` and the caret of `DcfHarnessComposerInsertService` | the focused pane takes them; `draftScope` is the workspace of the first pane |
| actions of drawn screens, which name their session | paste and drop of files, listened on the whole window by each chat | see AC 14 |
| | `workspaceComposerMicExpanded` and the key of the microphone | only the focused pane |
| | fixed ids: `workspace-command-menu`, `workspace-approval-secret`, `workspace-composer-workspace-menu`, those of the microphone and the context meter | one for each chat |

Each workspace has one unstarted conversation, "the draft", which has no id for the rest of the application. Only the first pane may hold it. The second pane always has a conversation with an id, as "New session" makes it; so the chips and the side panel never have two drafts to tell apart.

### Slices

Each one is one commit or more, and leaves the application working. 1 to 4 change nothing on the screen.

| Slice | What | Before the move of `src/ui`? | Product files | Score |
| --- | --- | --- | --- | --- |
| 1 | `HARNESS_CHAT_PARTS`: a whole chat can be made twice | **yes**: chat plugin only | 2 | 4 |
| 2 | two chats in one page do not disturb each other: ids, paste, drop, microphone | **yes**: chat and voice plugins, and the chat of the workspaces plugin | 10 | 4 |
| 3 | `WorkspaceService` split: one class for a conversation, one for what is kept by conversation, and the owner of the panes, with one pane | after | 15 | 8 |
| 4 | two panes, focus, address, rest; nobody opens the second yet | after | 6 | 6 |
| 5 | the two panes on screen: heading, divider, narrow region, what follows the focus | after | 11 | 7 |
| 6 | how to open and close: menu, Alt+click, keys; documents | after | 8 | 4 |

"The move" is `TICKET-26-12-2026-02`, planned in `workdocs/ai/specs/features/src-ui-move/`. Slices 3 to 6 need its parts 1, 2 and 3: they take the side menu, `WorkspaceService` with its helpers and components, and the contracts between plugins; part 4 (the other screens) does not matter here.
Slices 1 and 2 touch no file that the move takes away; the move only changes import lines of theirs, so whichever comes first, the second reads the file again. They never run at the same time as a part of the move.
Slice 3 could technically come first, but it makes three files of one that the scripts of the move name: it waits. New classes of slices 3 to 5 are born in `plugins/workspaces/src/ui/`, in `services/` and `components/panes/`. Everything else is named here by its class: find it where the move put it.

## Surface

None - nothing consumed outside. No route of the server changes. The address of the page is door 1.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the address of the second pane | `/workspace/<workspace of the first>?sessionId=<first>&split=<conversation of the second>&splitWorkspace=<its workspace>`; `splitWorkspace` only when it is not the one of the path; the focus is not in the address | the focused conversation in the path - a change of path builds the page again, so each click in the other pane would |
| 2. how one chat is made | token `HARNESS_CHAT_PARTS`: `InjectionToken<readonly Provider[]>` of `@decaf-ts/harness-chat/ui/shell`, bound by `provideHarnessChat`, used as `createEnvironmentInjector([...parts, ...], parent)` | a map of conversations inside `AgentChatService` and the transport - every signal of the two would need a key, and the chat component with them |
| 3. who answers `HARNESS_WORKSPACE_PAGE` | bound in the application to `WorkspaceService`: the conversation with the focus. Provided again by `DcfHarnessWorkspacesChatComponent`: for a component drawn inside a chat that asks it (the worktree and branch seats), the conversation of that chat; a service of a plugin still gets the focused one. The workspaces plugin and the two transports of the application ask `DcfHarnessConversationService` for their own pane | `WorkspaceService` made for each pane - some 14 readers outside a pane would silently stay with the first one; a second token - each plugin would have to know where it is drawn |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a whole chat can be made twice (P1)

**Acceptance Criteria**

1. WHERE two chats are made from `HARNESS_CHAT_PARTS`, WHEN one is stopped, emptied or left THEN the other SHALL go on with its answer, by SSE and by WebSocket
   - two turns run; Stop in A -> A cancelled in the server, B gets its last piece and its message
2. WHILE two conversations have a running turn the page SHALL hold one connection, and each chat SHALL show only its own events and pieces, once and in order
3. The system SHALL give each chat the list of commands of its own conversation, and `/context` SHALL go to the meter of its own chat, also after the other chat is gone

### S2: two chats in one page (P1)

**Acceptance Criteria**

4. WHILE two chats are on the page no `id` SHALL be there twice
5. WHERE `isOpen()` of its host is false a chat SHALL not take a paste made outside it, a text sent to the composer, nor the key of the microphone; its composer SHALL still work when used directly
   - one chat only, as today: `isOpen()` is true and nothing changes

### S3: one class for one conversation (P1)

It ends with the same screen, the same one pane and `WorkspaceService` as a thin owner of the lists.

**Acceptance Criteria**

6. WHILE there is one pane the system SHALL do everything it does today: the pin below passes with no expectation changed
7. The rules of a conversation SHALL exist once, in `DcfHarnessConversationService`; `WorkspaceService` SHALL keep the lists and give the members of the focused conversation that somebody outside a chat reads, and no other; a seat inside a composer SHALL be given its own conversation

**The pin.** Counts of `it(` at `fbe4bb6e`: service of the Workspace 121, chat of the Workspace 88, chat component 71, chat transport 33, opening of a running conversation 25, `session-follow.test.ts` 21; and the specs of every reader of the table above.
In slices 1 to 3 a case may change only the name of the object it calls or prepares. A claim, a value expected or a title does not change, and no case leaves. In slices 4 to 6 the same specs run with one pane.

### S4: two panes, the focus and the address (P1)

**Acceptance Criteria**

8. WHEN a conversation is opened in split view THEN the system SHALL put it in the second pane, with the focus, and the address SHALL have `split`; there SHALL never be more than two panes
   - two panes already -> it takes the place of the one without the focus; the first pane shows the unstarted conversation -> it stays there
9. IF a conversation to be opened is already in a pane THEN the system SHALL give that pane the focus and SHALL not show it twice, from the side menu, a tab, the address, a fork or a rewind
   - `split` equal to `sessionId` -> one pane, and the address is corrected
10. WHEN a conversation, a new session or a workspace is chosen THEN it SHALL open in the pane with the focus, and the other SHALL stay as it is, with its running answer
    - a workspace chosen in the second pane -> a new conversation with an id, not the draft of the workspace
11. WHEN the page is loaded again THEN both panes SHALL come back with their conversations and workspaces, and the first SHALL have the focus; WHEN the person goes back in the browser THEN the panes SHALL be those of that address
    - the second is unstarted and of another workspace -> the same workspace, by `splitWorkspace`; its written text comes back as today
12. WHEN a pane is closed THEN the other SHALL stay with its running answer and take the focus and the whole width, and nothing SHALL be stopped, archived or lost of the closed one
    - the first is closed -> the second becomes the first, and the path is of its workspace; an unsaved file and the person stays -> nothing closes
    - a message waiting in the queue of the closed one -> still there when it is opened again
13. IF the conversation of a pane is archived, or its workspace removed, WHILE there are two THEN that pane SHALL close and the other SHALL stay; both in the removed workspace -> Home with the message, as today
    - `split` names a removed workspace -> one pane, no trip to Home

### S5: on the screen (P1)

**Acceptance Criteria**

14. WHEN the person clicks, or moves the keyboard focus, into a pane THEN it SHALL get the focus, and the side panel, the bottom part, the top bar, the session info, the branch and "Add to chat" SHALL follow it, with no question about unsaved files, since no tab closes
    - the pane without the focus asks for a token, or ends the making of a worktree -> it does not take the keyboard
    - a file dropped on a pane goes to that pane; dropped or pasted elsewhere, to the focused one; never to both
15. WHILE there are two panes each SHALL have a heading with the title of its conversation and a close button, and the focused one SHALL be told by its heading and by `aria-current="true"`; the text of the other heading SHALL keep a contrast of 4.5:1 or more; the conversation of the other SHALL not be dimmed
16. WHILE there are two panes, WHEN the focus changes THEN the side panel SHALL stay open or closed, and as wide, as it was; only what is inside changes
17. WHILE there is one pane the page SHALL have no heading, no divider and no other new element that is seen or read aloud
18. The two panes SHALL begin with the same width; WHEN the person drags the divider, or uses the arrow keys on it, THEN the widths SHALL change, with 360 px as the least for each
    - closed and opened again, or loaded again -> equal halves
19. IF the region of the conversations is narrower than 721 px THEN the system SHALL show only the pane with the focus, whose heading SHALL offer the other one; WHEN there is room again THEN both SHALL show
20. WHILE the pane without the focus is not drawn the system SHALL follow nothing, ask nothing and keep no timer for it, and its turn SHALL go on in the server; WHEN it comes back THEN it SHALL show what was written meanwhile, once
    - narrow region; another page of the application is open; a page of another workspace that the router keeps behind
    - the pane with the focus goes on in the three cases, first or second, as the only one does today
    - a message in its queue waits, and leaves when the pane is back
21. The reading column of each pane SHALL be the width the person saved, or less when the pane is narrower; the handles to change it SHALL show only in a pane of 832 px or more, as today

### S6: how to open and close (P1)

**Acceptance Criteria**

22. WHEN the person chooses "Split view" in "Open in" of the menu of a conversation, or clicks the conversation with Alt held THEN AC 8 SHALL happen; an archived conversation SHALL not offer it
23. WHEN the person presses Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) with two panes, or uses the close button of a pane, THEN that pane SHALL close and the keyboard focus SHALL go to the composer of the other; with one pane the keys SHALL do nothing
    - not inside a dialog, a menu or a terminal; not with AltGr
24. The system SHALL have every new text in en and pt

## Owner validation

| Do | See |
| --- | --- |
| use one conversation as every day, for a while | nothing new on the screen |
| ask for a long answer; Alt+click another conversation; ask there too | both write at the same time; one `updates` line in the network tab |
| Stop in one of them | the other goes on |
| click one and the other, with the Files tab open in one | the panel changes what it shows, and its width does not move |
| two conversations of different workspaces; look at the branch, the terminal and the session info | they are of the pane clicked last |
| press F5 | both come back |
| make the window narrow, then wide | one, with a way to the other; then both |
| close the first pane while the second writes | the second takes the whole width and goes on writing |
| write in both composers without sending, close one, open it again | the text is there |

## Out of scope

| Excluded | Why |
| --- | --- |
| three panes or more, and panes one above the other | two is what was asked; the list of panes admits more later |
| dragging a conversation into a pane, or a pane to the other side | the menu and the click do it; it can come later |
| the other rows of "Open in" and of the menu | `TICKET-26-12-2026-03` |
| side panel, bottom part or terminal for each pane | they follow the focus; two of each do not fit |
| remembering the split of a conversation in the server | the address does it for a reload and for a saved link |
| fewer requests for pending approvals (each pane asks every 1.5 s, as the one of today) | outside of this and of the spec `connections` |
| a mark in the side menu for the conversation without the focus | nobody asked; the heading tells it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| how many panes | two | the documentation of Claude Code for the desktop speaks of "the other pane"; it gives no number | n |
| what opens it | Alt+click and "Open in > Split view" | the same two of Claude Code | n |
| what takes a pane out | a close button, and Ctrl+Alt+W or Cmd+Ctrl+W | the same keys; the button is ours, for who does not know them | n |
| where a click in the side menu opens | the pane with the focus | the same there | n |
| how the focus is seen | by the heading; the other pane is not dimmed | there the other is dimmed; two answers are read at once here, and faded text has its rule of 4.5:1 | n |
| the side panel does not open or close when the focus changes | yes, while there are two panes | its state is by session, and the page would move under the pointer | n |
| narrow region | one pane at a time, by the width of the region and not of the window | the side panel also takes width; 360 px is what the page already gives the conversation as its least | n |
| a pane out of the screen stops following | yes, also its queue | asked in the task: it costs nothing. It is what happens today when a conversation is left | n |
| leaving to another page of the application | the pane with the focus goes on, as the only one does today; the other rests | one pane must not change; two running behind another page would cost | n |
| a dictation when the focus leaves its pane | it is cancelled | as today when the conversation changes | n |

**Open questions:** none blocks.

- `open` - whether the owner wants the other pane dimmed, as in the reference

## Differences from the source

None - no source draws a screen

## Skills

Read in this order by the implementer and the reviewer. The first six are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/decorators.md` and `updates.md` | the plugins that change, seats and panels, the connection |
| `harness-ui-components` | names, folders, what each side may import |
| `harness-settings` | only to know that nothing here is a setting; the widths and the split are not stored |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-pages` | the panes component and the page model that mounts it |
| `decaf-angular-styling` | heading, divider, tokens, dark mode |
| `decaf-angular-testing`; `decaf-code-smells` | specs; review of the template |
| global `safe-refactor` | slice 3, the split of a class of 3,300 lines |
| global `angular`, `typescript`, `vitest`, `accessibility-audit` | injectors, tests, focus and headings |
| global `spec-lean` (its `references/build.md`), `code-reviewer` | building by slices; the review |

## Sources

- request of the owner, 2026-12-26, in `workdocs/ai/artifacts/TICKET-26-12-2026-04-two-conversations-side-by-side.md` - binding - two conversations, each with its composer, model, approvals and running answer; panels follow the focus
- `workdocs/ai/project/instructions.md` - binding - "Live connection", "Architecture before tests", "Right panel", "Faded text", "never worse than the competition"
- `workdocs/ai/specs/STATE.md`, AD-099, AD-114, AD-118 and AD-119 - binding - how the page tells the side panel, and how a conversation is followed
- public documentation of Claude Code for the desktop (code.claude.com/docs/en/desktop, read on 2026-12-26) - consulted, as "never worse than the competition" of `instructions.md` asks; it draws no screen of ours - split view, its keys and its focus
