# The menu of a conversation offers every action

**Approved**: 2026-12-26 - user: "E apagar vai entrar. Só que vai entrar como settings do workspace. Habilita e desabilita. Se tiver habilitado, tem que deixar apagar." and "lembre, é com você agora até o final da fila." (what the menu has is his; he has not read this plan)

## Problem

The menu of a conversation in the side menu has one row, Archive. To rename one, fork it, export it or keep it on top a person writes a command, or cannot: the server pins and unpins, and no screen asks it, so the section "Pinned" is always empty. A conversation can never be deleted, which who keeps private work in it has
to know. The tools a user already has offer more: Claude Code Desktop has Open in with a new window and the installed editors, Rename and Archive; its pages describe no Delete in that menu. Codex asks to archive first and deletes from Settings (`evidence/PRODUCTS.md`).

When this ships, everything is in one menu, each row with its key, and who turns it on in Settings can delete a conversation for good.

## Shape

It reuses the pins, the archive with its stop of what runs, the fork, the export and the title service of the core, the menu component and the Open in client. The rules that change an outcome (what is refused, what is removed, in which order) run in `WorkspaceRegistry` and in one new service of the core, reached by Vitest without a screen.

1. the row of a conversation -> `DcfHarnessMenuComponent` (exists) - draws the rows, the box of "Open in" and the key of each one, and runs the row of a key
2. `DcfHarnessWorkspacesListStore` (exists), made by part 1 of `src-ui-move` - says which rows there are for a conversation, and does them
3. `WorkspaceController` (exists), `SessionsController` (exists) - pin, unread, rename, fork, export, delete (door 1)
4. `WorkspaceRegistry` (exists) - keeps pins, archived and unread in `WorkspaceRegistryState` (door 2), and tells the pages
5. `SessionDeletionService` (new) - asks the setting (door 3), stops the work, lets each owner remove what is of the conversation (door 4), and has the log remove the rest
6. `SessionLogService` (exists) - removes the events and the row of one conversation, the one exception to a log that only grows
7. out: `HarnessNotice` (exists) - `session-marks` and `session-deleted`, to every page

```mermaid
flowchart LR
    M[DcfHarnessMenuComponent] -- 1 --> L[DcfHarnessWorkspacesListStore]
    L -- 2 --> W[WorkspaceController]
    L -- 2 --> S[SessionsController]
    W -- 3 --> R[WorkspaceRegistry]
    S -- 3 --> D[SessionDeletionService]
    D -- 5 --> R
    D -- 6 --> G[SessionLogService]
    R -- 4 --> N[HarnessNotice]
    G -- 7 --> N
```

**The rows**, in this order. A key works while the menu is open, alone, with no Ctrl, Alt or Meta.

| Row | Key | What it needs | Archived too | State on 2026-12-26 |
| --- | --- | --- | --- | --- |
| Open in, a box beside it | O | | no | nothing |
| - New window | N | the address of the conversation, `/workspace/<workspace>?sessionId=<id>` | | the address exists |
| - each application of this computer | - | `GET /open-in-app/apps`, its icons, `POST /open-in-app/launch`; the folder of the workspace | | exists; none while that plugin is off or refuses |
| Pin, Unpin | P | `POST /workspaces/sessions/:id/pin`, `/unpin`; the list reads what is pinned | no: the server refuses it | the routes exist; the list never reads the pins |
| Mark as unread, Mark as read | U | `unreadSessionIds`, two routes | no | nothing |
| Rename | R | `PATCH /sessions/:id`, over `SessionTitleService.rename` | yes | the service exists and nothing calls it |
| Fork | F | `POST /sessions/:id/fork` with no message | no | the route wants a message id |
| Export | E | `GET /sessions/:id/export` | yes | exists; `/export` in the chat uses it |
| Archive, Unarchive | A | as today | yes | exists |
| Delete, after a line, in the danger colour | D | `DELETE /sessions/:id`; only when the setting is on | yes | nothing |

**Unread** is a mark a person puts, as in a mail program: a dot in the row and the title in bold, on every page and device. It leaves when the conversation is opened, when it is marked as read, or when it is archived. Nothing marks one by itself.

**What Delete removes, and what stays**

| Removed | By whom |
| --- | --- |
| the conversation and its events | `SessionLogService` |
| the conversations it delegated (`subagent`, `agentic`, `workflow`), at any depth | `SessionDeletionService`, each the same way |
| its place in pinned, archived, unread and in its workspace | `WorkspaceRegistry` |
| turns, commands, terminals, browser tabs and agents that run for it; schedules that write to it, and their deliveries | the owners that already stop them for an archive; the schedule service |
| its folder `.harness/sessions/<id>` in the workspace | `SessionDeletionService` |
| the attachments only it cites, record and bytes; its folder of copies | `AttachmentService` |
| questions and approvals, permission choice, secrets, deliverable records, quotes of files, browser tabs, terminal questions, marks of recovery, the link to the session of a CLI, items of the inbox | the service that keeps each |
| what the page keeps in this browser: draft, queue, fast mode, tabs of the side panel | the page, by the notice |

| Stays | Why |
| --- | --- |
| forks and rewinds of it | each has its own copy of the events, and is a conversation of the user. Its fork mark stays; it moves to the first level of the list |
| the files the agent wrote, a worktree and its branch | they are the work of the user |
| a one-way hash of its id | so that a late write for it is refused after a restart too; neither the id nor any text can be read from it |
| cost rows and the activity trail | money already spent, and a trail that only grows; neither has the text of the conversation |
| memories the agent kept, tasks and projects that name it | they have a life of their own; a dead link shows nothing |
| what a CLI (Claude Code, Codex) keeps of its own session, and exported files | they are of another program, or of the user |

There is no way back and no hidden copy: a bin would keep what the person asked to remove. Archive is the way back, one row above, and Export the backup; the question says both. A conversation that runs is stopped first, by the same question.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `session-removed` meant "left the list", for an archive; a deleted one is `session-deleted`, since the list shows archived ones |
| stored data | two new fields, read with a default when an older row lacks them: nothing to migrate |
| readers | the list (pins, unread, deleted); the page (a deleted open conversation); side panel; search of conversations |

```mermaid
erDiagram
    WorkspaceRegistryState ||--o{ Session : "pins, archives, marks unread"
    Session ||--o{ SessionEvent : "has"
    Session ||--o{ Session : "forks, delegates"
    SessionEvent }o--o{ Attachment : "cites"
    WorkspaceSettings ||--|| SessionDeletionService : "allows"
```

New: `WorkspaceRegistryState.unreadSessionIds`, `WorkspaceSettings.deleteConversations`; no entity. One-way constraints: both optional in a stored row (doors 2 and 3).

```mermaid
stateDiagram-v2
    [*] --> Active
    Active --> Archived : archive
    Archived --> Active : unarchive
    Active --> Deleting : delete, setting on
    Archived --> Deleting : delete, setting on
    Deleting --> Deleting : delete again after a failure or a restart
    Deleting --> [*] : events, then row, then marks
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /workspaces/sessions/:sessionId/unread`, `/read` | - | `{ unreadSessionIds }` | `200`, `401`, `404`, `409` archived | whoever may pin, a device too |
| `GET /workspaces/baseline` | - | as today, and `unreadSessionIds` | `200`, `401` | as today |
| `PATCH /sessions/:id` | `{ title }` | `{ sessionId, title }`, as kept | `200`, `400` empty or not a text, `401`, `404` | whoever may write in it, a device too |
| `POST /sessions/:id/fork` | `{ messageId?, title? }` | `{ sessionId, sourceSessionId, boundarySeq }`, as today | `200`, `400` unknown message, `401`, `404`, and new `409` with nothing finished to fork | whoever may write in it, a device too |
| `DELETE /sessions/:id` | query `stopActivity=true` | `{ sessionId, removed: string[] }` | `200`, `401`, `403` off or from a device, `404`, `409` `WORKSPACE_SESSION_ACTIVE` with `activity` | this computer only |
| `GET /workspace-settings` | - | as today, and `deleteConversations` | `200`, `401` | as today, the rest `401` |
| `PUT /workspace-settings` | `deleteConversations?: boolean` | the same field | `200`, `400` not a boolean, `401` | as today, the rest `401` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the route of delete | `DELETE /sessions/:id?stopActivity=true` -> `{ sessionId, removed }` | a body in a `DELETE`: some proxies drop it; `POST .../delete`: the workspace has `DELETE` for the same |
| 2. unread | `WorkspaceRegistryState.unreadSessionIds?: string[]`, beside `pinnedSessionIds`; frame `{ type: "unread", unreadSessionIds }`; notice `{ type: "session-marks", sessionId }` for pins too | an event in the log: a mark is not of the conversation, and the log would grow with each click; a table: one more for a list of ids |
| 3. the setting | `WorkspaceSettings.deleteConversations: boolean`, `false`; the core asks `Service.get("harness-workspace-settings")` for `conversationsDeletable(): Promise<boolean>`, and refuses when it is absent or fails | an environment variable: the owner asked for a setting; the check in the screen only: the server has to refuse too |
| 4. how owners remove what they keep | channel `workspace/session-deleted`, parallel, `{ sessionId }`, sent before the events go; an owner that fails is logged and the delete goes on | the service knowing every table: the core does not name plugins; the archive channel: it also comes for an archive |
| 5. the exception to the log | `SessionLogService.deleteSession(id)`, called by `SessionDeletionService` alone; root `AGENTS.md`, "Conventions": "The log never updates or deletes an event row, but for a conversation the user deletes for good (`SessionDeletionService`), which goes whole" | overwrite the events with empty ones: the files stay, and so does the shape of the conversation |
| 6. the key of a row | `IHarnessMenuItem.key?: string`, one letter; drawn at the end of the row, `aria-keyshortcuts`; read by the menu, at the level of the focus | a list of keys in each caller: the owner asked for it once, for every menu |

- Nothing else in this change is hard to reverse

## Criteria

### S1: pins and unread (P1)

It ends when two windows show the same marks.

**Acceptance Criteria**

1. WHEN a conversation is marked as unread or as read THEN the system SHALL keep it, and give it after a restart; twice SHALL change nothing; an unknown one SHALL be `404`, an archived one `409`
2. WHEN a conversation is archived THEN the system SHALL take it out of unread, as it does out of pinned
3. WHEN a pin or an unread mark changes THEN every page SHALL show it with no reload, in "Pinned" or with its dot
4. WHEN the list is loaded THEN the system SHALL show what is pinned and unread, by `GET /workspaces/baseline`, with no call more than today

### S2: rename and fork (P1)

**Acceptance Criteria**

5. WHEN a person gives a title THEN the system SHALL clean it as `SessionTitleService` does, keep it, tell every page, and never change it by itself later
   - control characters and line breaks -> one line; 300 letters -> cut at 120 bytes with no half letter; only spaces -> `400`, and the title of before
6. WHEN a fork is asked with no message THEN the system SHALL fork after the last turn that ended
   - a turn runs -> the fork ends before it; nothing ended -> `409`; a message id -> as today

### S3: delete, in the server (P1)

It ends when the data folder has nothing of the conversation but what the table keeps.

**Acceptance Criteria**

7. WHERE the setting is off, absent or cannot be read, the system SHALL refuse to delete with `403` and remove nothing; a new and an older settings row SHALL be off
8. IF a remote device asks to delete THEN the system SHALL refuse with `403`, whatever the setting says
9. IF something runs for the conversation and `stopActivity` is not given THEN the system SHALL answer `409` with what runs and remove nothing; WHEN it is given THEN it SHALL stop it, wait at most 10 s for the turn to end, and delete
10. WHEN a conversation is deleted THEN the system SHALL remove everything of the first table of "What Delete removes", and keep everything of the second
    - an attachment also cited by a fork -> stays; cited by this one only -> record and bytes go; same bytes in another record -> the bytes stay
    - a session folder that is a link, or whose parent is one -> nothing behind it is touched
11. IF an event, a schedule or a message arrives for a deleted conversation THEN the system SHALL refuse it with `404`, and the conversation SHALL not come back
12. IF the server stops or a write fails in the middle THEN the conversation SHALL be left archived, and a second delete SHALL finish the work
13. The log SHALL refuse any other way to change or remove an event

### S4: the key of a row, once (P1)

**Acceptance Criteria**

14. WHERE a row has a key the menu SHALL draw it at the end of the row, muted with a contrast of 4.5:1, and say it with `aria-keyshortcuts`
15. WHEN the key is pressed in the box that has the focus THEN the menu SHALL do what a click on that row does: choose it, or open its box with the focus in it
    - with Ctrl, Alt or Meta -> nothing; a disabled row -> nothing; a menu with search -> the letter goes to the field; a menu with no keys -> as today

### S5: the rows (P1)

**Acceptance Criteria**

16. WHEN the menu of a conversation is opened THEN the system SHALL show the rows of the table, in its order, with their keys; for an archived one Rename, Export, Unarchive and Delete only
17. WHEN "New window" is chosen THEN the system SHALL open the conversation in another window; WHEN an application is chosen THEN it SHALL open the folder of the workspace, and say why IF it does not open
    - the plugin `open-in-app` off, no application, or a page of another computer -> "New window" only
18. WHEN "Rename" is chosen THEN the system SHALL ask the title with the present one selected; Enter saves, Escape leaves, a refusal shows beside the field, and the focus goes back to the row
19. WHEN "Fork" is chosen THEN the system SHALL open the fork; WHEN "Export" is chosen THEN it SHALL save the file, as `/export` does; IF one fails THEN it SHALL say why
20. WHEN an unread conversation is opened THEN the system SHALL mark it as read; marking the open one as unread SHALL keep the mark until it is opened again
21. The system SHALL show in the section "Pinned" the pinned conversations of the workspace, in the order the list has today

### S6: delete, on the screen (P1)

**Acceptance Criteria**

22. WHERE the setting is off the menu SHALL have no Delete; WHEN it is turned on in Settings > General > Workspace THEN the row SHALL appear with no reload
23. WHEN "Delete" is chosen THEN the system SHALL ask, with the title of the conversation, say that it is for good, that forks stay, what will be stopped, and that Archive and Export exist; the focus SHALL be on Cancel
24. WHEN it is confirmed THEN the row SHALL leave every page, and a page that shows the conversation SHALL go to a new one in the same workspace; IF it is refused THEN the question SHALL stay and say why

## Out of scope

| Excluded | Why |
| --- | --- |
| move to a group, continue in the cloud | the owner left them out |
| side by side | `TICKET-26-12-2026-04`, `split-view`: it adds its row in "Open in" |
| delete several, delete by age, a bin | not asked; delete is off by default |
| a conversation marked as unread by itself when a turn ends | the ticket has the action; the live state already shows what runs and waits |
| a menu with the right button on the row | not asked; the component can do it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| rename | a small window with one field | the same component as the other questions, on a phone too; an edit in the row fights with the drag of the list and its click | n |
| the letters of the keys | the first letter of the English name; the same in every language | a key that changes with the language is learned twice | n |
| delete from a remote device | never | as the delete of a workspace; what a device does cannot be undone at the computer | n |
| delegated conversations | go with their parent | no list shows them; alone they would be data nobody can reach | n |
| a chat the CLI itself keeps | stays, and the guide says so | it is a file of another program | n |

**Open questions:** none

## Differences from the source

None - the ticket draws no screen; its order of the rows is kept

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/persistence.md`, `updates.md`, `decorators.md` | the stored fields, the notices, who keeps what |
| `harness-settings`, with `references/model.md` and `saving.md` | the new field |
| `harness-ui-components`, with `references/menus-and-dialogs.md` and `transport.md` | the menu, the two windows |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing` | the screen |
| `security-check`, `accessibility-audit`, `code-reviewer` (reviewer) | a route that destroys, keys and focus |

## Sources

- `TICKET-26-12-2026-03` - binding - the rows, their order, delete off by default and for good
- `workdocs/ai/project/instructions.md` - binding - one menu, one settings model, never worse than the competition, architecture before tests
- `workdocs/ai/specs/features/src-ui-move/plan.md` - binding - where the row and the list are after part 1
- `evidence/PRODUCTS.md` - what other tools do, read on 2026-12-26; it backs the choice of no bin
