# The Default project takes what has no project

**Approved**: 2027-01-01 - user: "aprovo, faz logo"

**Requested**: 2027-01-01, owner (ticket `TICKET-01-01-2027-02`); approved

## Problem

Every installation has a project named Default, and nothing goes into it by itself. A new folder that matches no project stays without one, so its conversations, tasks and costs show under "No project" and the Projects page does not count them. The person has to remember to choose Default for each folder. The ticket gives as evidence the owner's own data, where no folder has a project.

When this ships, a new folder goes into the project that matches it or, when none does, into Default; "No project" stays as a choice. The new-workspace window shows that before Create is pressed, and a folder put in another project moves there, whichever project it was in. The owner's existing data is put in Default once, by hand, outside the product.

## Shape

This reuses `ProjectService.suggestFor`, the one rule both the window and `POST /workspaces` already ask, and the folder move inside `ProjectService.addWorkspace`. The rules that change an outcome stay in `src/backend/core/project`, tested with the real service and over HTTP; the preselection is in the dialog component, tested by its spec.

1. a person opens the new-workspace window -> `NewWorkspaceDialog` (exists) - preselects Default from the catalog of projects
2. the folder is committed -> `HostController` (exists) - `GET /host/directory/project-suggest` asks the rule
3. `ProjectService` (exists) - folder rule, then repository rule, both without Default, then Default (door 1)
4. Create, the onboarding step or any caller that names no project -> `WorkspaceController` (exists) - a new folder takes the answer of the same rule
5. `ProjectService` (exists) - persists the folder in the project and takes it out of the project it was in (door 2)
6. out: the created workspace; board, tasks, costs and budgets read its project through `projectOf` as today

```mermaid
sequenceDiagram
    participant D as NewWorkspaceDialog
    participant H as HostController
    participant W as WorkspaceController
    participant P as ProjectService
    D->>D: 1. Default preselected
    D->>H: 2. folder committed
    H->>P: 3. suggestFor
    P-->>D: 3. project and reason
    D->>W: 4. POST /workspaces
    W->>P: 5. addWorkspace
    W-->>D: 6. workspace
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | Default was a project like any other; it now also receives what matches nothing. Pause, archive, rename, budget and defaults keep working on it as on any project, so pausing or archiving Default now stops the work of every folder in it |
| domain | a folder is still of one project, and being in one no longer refuses another: the last choice wins (replaces the `409` of the decision of 2026-12-30) |
| domain | "folders with no project stay without one" (decision of 2026-12-31) is replaced for new folders |
| stored data | the product migrates nothing: old folders and rows with no project stay without one; the owner's data is updated once by hand (door 3) |
| readers | Projects page, board, cost report, budgets and new-conversation defaults see Default as the project of those folders, with no change in their code |

```mermaid
erDiagram
    Project ||--o{ Workspace : "holds"
```

New: nothing - no entity, relation or field is added.

**Files expected**: `ProjectService.ts` and `models.ts` of `src/backend/core/project`; `projects.controller.ts` (`move` goes away); `plugins/core/src/ui/api/types.ts` and `harness-api.service.ts` (`addProjectWorkspace` loses `move`); the dialog component; `harness-project-settings` of `plugins/projects` (the question `askMoveFolder` and its texts `folder.move` and `folder.moveConfirm`, both languages); JSDoc of `workspace.controller.ts` and `HostController.ts`; the documents of criterion 15.

**Tests that hold the old behaviour and change with it**: `project-folders.test.ts` and `projects-http.test.ts` (the `409` and `move: true`), `workspace-project-suggest.test.ts` (the `null` answer), the specs of `harness-project-settings` (the question) and of the dialog (the empty selection).

**Skills for the build**: `harness-plugin` (rules of a plugin change and its structure test), `harness-ui-components` (the dialog, its README and spec), `decaf-angular-testing` (the dialog spec), `typescript` and `vitest` (service rule and its tests).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /host/directory/project-suggest` | `path` | `projectId`, `reason` (`folder`, `repository` or the new `default`), or `null` | `200`, `401` | who may use the host folder routes today; the rest get `401` |
| `POST /projects/:id/workspaces` | `workspaceId`; `move` goes away and is ignored when sent | the project | `201`, `400`, `401`, `404`; no `409` any more | an admitted caller, as today; the rest get `401` |
| `POST /projects` | unchanged | the project | `201`, `400`, `401`, `404`, `409` only for a key in use | an admitted caller, as today; the rest get `401` |
| `POST /workspaces` | `path`, `title`, `projectId` (a project, `null` for none, or absent) | unchanged; absent now ends in Default | `201`, `400`, `401`, `404`; no `409` any more | an admitted caller, as today; the rest get `401` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. End of the suggestion rule | `{ projectId: "default", reason: "default" }`; `ProjectSuggestionReason = "folder" \| "repository" \| "default"`; `null` only when the row `default` is archived or missing | reusing `reason: "folder"`: the window would say "Its folder is inside Default", which is false |
| 2. A folder put in another project moves | `create`, `update`, `assignWorkspace` and `addWorkspace` take the folder out of every other project in the same exclusive change, from any project; the option `move` is removed | refusing with `409` unless `move`: the owner decided that the change is never refused |
| 3. The owner's data moves to Default | one run by hand by the orchestrator, server stopped and copy kept: each folder with no project goes into `default`; `projectId: "default"` on tasks, on cost rows and on conversations with no folder; the script is not versioned | a migration in the product: it would put back in Default, at each start, what the person left in "No project" |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The rule ends in Default (P1)

A folder that matches no project goes into Default, and a folder put in another project moves.

**Acceptance Criteria**

1. WHEN a folder matches no other project THEN `suggestFor` and `GET /host/directory/project-suggest` SHALL answer `{ projectId: "default", reason: "default" }`
2. The system SHALL leave Default out of the folder rule and of the repository rule
   - Default and project A both hold folders of one repository owner, new folder of that owner → A, `repository`; folder inside a folder of Default and of no other project → Default, `default`
3. WHILE Default is renamed or paused the system SHALL still suggest it, by its id
4. IF Default is archived or its row is missing THEN the system SHALL answer `null` and a new folder SHALL stay without a project
5. WHEN `POST /workspaces` creates a folder with no `projectId` in the body THEN the system SHALL add it to the project of the rule, Default included
   - `projectId: null` → no project; a folder already registered → its project does not change
6. WHEN a folder that is in any project is put in another by `POST /projects` (`workspaceId` or `workspaceIds`), `PATCH /projects/:id`, `PUT /projects/:id/workspaces`, `POST /projects/:id/workspaces`, `POST /workspaces/:id/projects` or `POST /workspaces` with a `projectId` THEN the system SHALL move it with no `409` about the folder and no `move` in the body, exactly one project SHALL hold it, and the folder on disk SHALL not be touched
   - the main folder of the old project leaves → its next folder becomes the main one, or it has none; the project that receives already has a main folder → the two assign routes still need `reassign`, since that replaces it
7. WHEN a main checkout leaves Default THEN its linked worktrees held by Default SHALL leave too, and `projectOf` SHALL answer the new project for them

### S2: The window shows Default (P1)

The person sees the project before creating the workspace.

**Acceptance Criteria**

8. WHEN a person opens the new-workspace window and the catalog has Default not archived THEN the project selector SHALL show Default, under its present name
9. WHEN the suggestion is another project THEN the selector SHALL show it with the reason line of today; WHEN the reason is `default` the selector SHALL show Default with no reason line
10. WHEN a later folder has no other match, or the suggestion request fails, THEN the selector SHALL go back to Default, unless the person chose a project by hand
11. WHEN a person presses Create THEN the request SHALL carry `projectId` only when the person chose by hand or a `folder` or `repository` suggestion is shown, and SHALL omit it otherwise
    - Create pressed before the suggestion arrives → omitted, and the server applies the rule; "No project" chosen by hand → `null`
12. IF Default is archived or the catalog cannot be read THEN the selector SHALL show "No project" and Create SHALL still work
13. WHEN a person finishes the first-workspace onboarding step, or creates from the first-workspace screen (`ngx-decaf-harness-workspaces-first`), with a folder that matches no project THEN the new workspace SHALL be in Default
14. WHEN a person adds a folder of another project in the project settings, or chooses it in the new-project window, THEN the page SHALL show the folder in the new project after that one action, with no question and no error

### S3: The documents (P1)

The documents say the new behaviour.

**Acceptance Criteria**

15. The documents SHALL say the new behaviour: `workdocs/ai/project/instructions.md` (the decision "A folder is of one project", which says `409` unless `move` today, and the one on the Default project), `AGENTS.md`, `PARITY.md`, `workdocs/5-HowToUse.md`, the READMEs of the dialog and of `harness-project-settings`, and the skills `harness-plugin` and `harness-ui-components` where they name this flow

### S4: The owner's data (P1, by hand, no product code)

The orchestrator runs this once after S1 is delivered.

**Acceptance Criteria**

16. WHEN the update runs THEN the server of that data SHALL be stopped and a full copy of the data folder SHALL exist before the first write
17. WHEN the update ends THEN no readable folder, task or cost row, and no conversation without a folder, SHALL be outside a project, the number of rows of each table SHALL be the same as before, and the owner SHALL be told the counts before and after
    - conversation with a folder → not written, it follows its folder; `updatedAt` of a conversation → unchanged; folder record that cannot be read → not touched and told to the owner

## Out of scope

| Excluded | Why |
| --- | --- |
| Migration code in the product, or a "No project" that is read as Default | owner, 2027-01-01: "No project" stays; only his data is updated, by hand |
| A setting for this behaviour | owner: only if it is ever needed |
| Folders registered by the webhook, by the worktree tool and by the worktree of a task | they do not pass through `POST /workspaces`; a worktree already follows its main checkout, and the webhook keeps its present behaviour |
| A project for new tasks, workflows and conversations that have no folder | the ticket is about folders; these stay as today |
| A label or protection of its own for Default in the Projects page | it stays an ordinary project |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Is "No project" still possible? (open in the ticket) | yes, by choosing it in the window or with `projectId: null` | owner, 2027-01-01 (translated): "leave no project too, no problem" | y |
| Archived Default (open in the ticket) | not suggested; the folder stays without a project | an archived project starts nothing, and no archived project is suggested today | n |
| Renamed Default (open in the ticket) | still suggested, under its new name | it is known by its id, not by its name | n |
| Paused Default | still suggested; work in the folder waits for the resume | the same rule any paused project has today | n |
| A folder put in another project, from any project | moves, never refused and with no question | owner, 2027-01-01 (translated): "the change must not be refused; if the user wants, it moves" | y |
| `reassign` of the two assign routes | stays | it guards another thing: replacing the main folder of the project that receives, which would drop the old one | n |
| Worktrees when their main checkout leaves Default | they leave with it | otherwise old conversations would keep charging Default | n |
| The owner's data with no project | goes to Default by one update by hand, with no code in the product | owner, 2027-01-01 (translated): "they go to Default" | y |
| Workflows in that update | not changed; the data has none | a project on a workflow limits its card triggers to that project | n |

**Open questions:** none - all logged above with a default.

## Sources

- `workdocs/ai/artifacts/TICKET-01-01-2027-02-default-project-by-default.md` - the scope
- `workdocs/ai/specs/features/account-login/plan.md` - door 7, the Default project as it is today
- `workdocs/ai/specs/features/projects-page/plan.md` - a folder is of one project (its `409` is replaced here), and the suggestion rule
