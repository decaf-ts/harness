# The session info opens from an icon in a floating box: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend/core src/backend/server src/backend/plugins plugins/core/src plugins/workspaces/src plugins/git/src plugins/usage/src plugins/memory/src`
Run core: `npx vitest run tests/unit/core/info tests/unit/core/subagent tests/unit/core/context tests/integration/core/mcp tests/integration/jobs --reporter=verbose`
Run routes: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/session-info.test.ts --reporter=verbose`
Run rules: `npx vitest run tests/unit/structure --reporter=verbose`
Run shell: `npm run test:frontend -- '**/components/shell/*.spec.ts' '**/pages/workspace/*.spec.ts' '**/services/page-slots.contract.spec.ts'`
Run box: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/info-group/*.spec.ts'`
Run git: `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`
Run others: `npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts' '../../../plugins/memory/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/session-info/plan.md`

Each test starts its title with the number of its check, so the line is found in the output. The text after `|` is the line to look for; when a run shows it is written in another way, correct it here with the line copied from the run.
`Run routes` boots the server from the builds on disk: `npm run build` goes first when `lib` is older than `src/backend`.

34 checks in 7 slices · 4 one-way doors · 1 open, of which 0 block

## Checks

### S1 - connectors

**C1** - Two servers in the setting, the first a program that exits at once, the second the fixture of the repository: the answer is `failed` and `connected`, in the order of the setting, and `mcp__echo__echo` is registered; asked while a server is still starting, that one is `connecting` (AC 1, 2)
Proof: run core | ✓ C1 a connector that fails does not stop the next

**C2** - Each error of the MCP manager gives one reason of the closed list: `timeout`, `connection`, `protocol`, `refused` with `status: 401`, `unavailable` when the manager cannot be loaded, `unknown` for the rest (AC 2)
Proof: run core | ✓ C2 every failure has a reason of the list

**C3** - A server with a fake token in `env`, `headers`, `args` and address, whose error repeats it: the JSON of the answer and every line given to the log hold neither the token, the address nor the command (AC 3)
Proof: run core | ✓ C3 neither the answer nor the log holds a secret

**C4** - `enabled: false` answers `off` and no process starts (AC 4)
Proof: run core | ✓ C4 a connector that is off never starts

**C5** - `HARNESS__MCP__SERVERS={` answers `{ connectors: [], failed: "configuration" }`, the server boots, and one line of error is logged without the value (AC 5)
Proof: run core | ✓ C5 a setting that is not valid is said

### S2 - tasks

**C6** - Commands of this conversation, of another and of none, an agent and an agent of that agent: `running` has the first command and the two agents; `ended` counts one command and one agent that ended (AC 6)
Proof: run core | ✓ C6 lists what the conversation owns

**C7** - An agent continued after it ended has `startedAt` of the continuation, not of its creation (AC 6)
Proof: run core | ✓ C7 a continued agent counts from the continuation

**C8** - Stop: a command answers `true` and then shows `stopping`; an agent has its turn aborted; one that ended answers `false`; a command of another conversation, a command of none, an agent of another conversation and an unknown id all reject with 404, and those that exist go on running (AC 7)
Proof: run core | ✓ C8 stops only a task of the conversation

**C9** - The source tells start, stop and end of a command and of an agent, and is silent for 100 lines of output; closed, it holds no listener of either service (AC 8)
Proof: run core | ✓ C9 tells what changes the list and not the output

**C10** - `check` rejects an unknown conversation (AC 9)
Proof: run core | ✓ C10 refuses an unknown conversation

### S3 - instructions

**C11** - The answer is the `included` list of the loader, in its order: with the same text twice, with the total limit reached, with one cut to fit, and with none (AC 10)
Proof: run core | ✓ C11 lists what entered the prompt and nothing else

**C12** - `path` is given for a file of the folder of the conversation; not for one in the home folder (`~/...`), in another folder, nor for a link inside that leads outside (AC 11)
Proof: run core | ✓ C12 gives a path only inside the folder

**C13** - On the real server the four routes answer `200` for a conversation, `401` without the token and `404` for an unknown conversation; stop of an unknown task is `404` (AC 1, 6, 7, 10, doors 3 and 4)
Proof: run routes | ✓ C13 answers, refuses and does not find

**C14** - On the real server a page that listens to `SessionTasks` by the real adapter, SSE and WebSocket, is told when a command of its conversation starts and ends, and the list read then has it (AC 8)
Proof: run routes | ✓ C14 the page is told

### S4 - icon and box

**C15** - The region is drawn between the two buttons, in this order in the document; with only the region projected the group of buttons is still drawn; at 390 px it stands before the button of the panel (AC 12, door 1)
Proof: run shell | ✓ C15 draws the actions between the two buttons

**C16** - `WorkspacePageModel` fills `actions`, Home and Settings do not (AC 12)
Proof: run shell | ✓ WorkspacePageModel.spec.ts regions of the routed pages

**C17** - With no conversation, and with only `draftSessionId`: `aria-disabled="true"`, it takes the focus, click, Enter and Space open nothing, and the accessible name has the reason (AC 13)
Proof: run box | ✓ C17 is off without a conversation and says why

**C18** - Click, Enter and Space open it: `role="dialog"` with a name, the focus inside, `aria-expanded="true"`, `aria-controls` with its id (AC 14)
Proof: run box | ✓ C18 opens with the focus inside

**C19** - Escape and the icon close it and the focus is on the icon; the Escape does not reach a listener of the document, so the turn goes on (AC 15)
Proof: run box | ✓ C19 closes and gives the focus back

**C20** - A click outside and Tab past the last control close it, and the focus is where the person put it (AC 16)
Proof: run box | ✓ C20 closes when the person leaves

**C21** - Another conversation while it is open: the new data is drawn and the late answer of the old one is not; none left: it closes (AC 17)
Proof: run box | ✓ C21 follows the conversation

**C22** - The conversation group draws the 9 facts of the old card and the cost group its 6, from the same sources (AC 18)
Proof: run box | ✓ C22 keeps what the old card showed

**C23** - A group whose request fails shows its text and "Try again", which asks again; the others are drawn; a group that waits says so with `role="status"`; a component that does not load is a failed group (AC 19)
Proof: run box | ✓ C23 one failure stays in its group

**C24** - An entry of a plugin that is off: with `settingsKey` its name, "Off" and a link to `/settings/<key>`; without it nothing, and no line between groups is left over; on again, its component is drawn (AC 21, door 2)
Proof: run box | ✓ C24 an entry that is off

**C25** - No file names the old card, but for the ticket, the specs and the reports (AC 20)
Proof: `! git grep -nE "workspace\.inspector|harness-workspace-inspector|HarnessWorkspaceInspector|inspector-panel\.registration" -- ':!workdocs/ai/specs' ':!workdocs/ai/artifacts' ':!workdocs/ai/reports' ':!workdocs/ai/analisys' ':!workdocs/ai/tasks' ':!workdocs/ui-ux-proposal' ':!graphify-out'`
Proof: `node -e "for (const l of ['en','pt']) { const w = require('./src/frontend/src/assets/i18n/' + l + '.json').harness.workspace; if (w.inspector || w.rightPanel.inspector) process.exit(1); }"`

**C26** - The structure rules pass with no new row of pending work, the application names no plugin beyond the one import of the page model, and en and pt have the same keys (AC 22)
Proof: run rules | ✓ plugin-structure.test.ts
Proof: run rules | ✓ plugin-list.test.ts is the only file of the application that names them

**C27** - In the running application, light and dark, wide and 390 px: the box beside the icon and whole inside the window, a long folder, title and command cut with the whole text on hover, the box scrolling when it is taller than the window, and the measured contrast of faded text and of the icon that is off, each 4.5:1 or more (AC 14, 22)
Proof: walk - open a conversation, start a command and open the box; measure and write the numbers in `REPORT.md`

### S5 - instructions, connectors and tasks

**C28** - A file with `path` is a button that calls `WORKSPACE_FILES_TABS.openFile` with it and closes the box; without `path`, or with Files off, it is text (AC 23)
Proof: run box | ✓ C28 opens an instruction file

**C29** - Five connectors, two of them failed: 3 rows, the failed ones first, "Show 2 more" that shows 5; each reason has a text of its own; none, `failed: "configuration"` too (AC 24)
Proof: run box | ✓ C29 shows the connectors

**C30** - With a fake clock the time goes on with no request; the name of each button has the name of the task; stop: the button is off and says "Stopping"; refused: it comes back and the row says why; `SessionTasks` changed: the list is read again; closed: the observer and the clock stop (AC 25, 26)
Proof: run box | ✓ C30 follows and stops a task

**C31** - Provider `x-cli`: neither instruction files nor connectors, and neither is asked for (AC 27)
Proof: run box | ✓ C31 says nothing of a program of this computer

### S6 - git

**C32** - The six cases of the lines, one request for both places, and a new one when `GitWorkspace` changes; staged 3/1 and not staged 2/2 give `+5 −3` (AC 28, 29)
Proof: run git | ✓ C32 branch and changes from one read

### S7 - account and memory

**C33** - Account: balance, quotas, old numbers and each status in words; `unsupported` and 404 draw nothing; the request is `/usage/accounts/<provider>` with no `refresh`. Memory: its `@panel` has `settingsKey` and no component, and the row follows `setActivePlugins` (AC 30, 31)
Proof: run others | ✓ C33 account of the provider
Proof: run others | ✓ C33 memory gives a line and no component

### Regression - what existed goes on

**C34** - A connector still starts with the filtered environment, an agent can still be cancelled and ends as cancelled, and the two buttons of the top bar still open and close their regions (existing tests, not changed)
Proof: run core | ✓ starts a configured stdio MCP server with the filtered environment and its configured entries
Proof: run core | ✓ cancels an active child and settles the run as cancelled
Proof: run shell | ✓ opens and closes right with the toggle of the top bar; no close button inside it
Proof: run shell | ✓ toggles the footer from the top region, before the right sidebar button

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `/sessions/:id/instructions` statuses (3) | 200 C13 · 401 C13 · 404 C13 | - |
| `/sessions/:id/connectors` statuses (3) | 200 C13 · 401 C13 · 404 C13 | - |
| `/sessions/:id/tasks` statuses (3) | 200 C13 · 401 C13 · 404 C13 | - |
| `/sessions/:id/tasks/:taskId/stop` statuses (3) | 200 C8 · 401 C13 · 404 C13 | - |
| connector states (4) | `connecting` C1 · `connected` C1 · `failed` C1 · `off` C4 | - |
| reasons of a failure (6) | `timeout` C2 · `connection` C2 · `protocol` C2 · `refused` C2 · `unavailable` C2 · `unknown` C2 | - |
| who may stop, the refused (4) | command of another C8 · command of none C8 · agent of another C8 · unknown C8 | - |
| owner of a task (5) | this C6 · another C6 · none C6 · agent C6 · agent of an agent C6 | - |
| what tells a change (3) | start C9 · stop C9 · end C9 | - |
| ways to close (5) | Escape C19 · icon C19 · click outside C20 · Tab C20 · no conversation C21 | - |
| facts of the conversation (9) | title C22 · id C22 · state C22 · last change C22 · model C22 · provider C22 · reasoning C22 · approval mode C22 · folder C22 | - |
| facts of the cost (6) | total C22 · tokens in C22 · tokens out C22 · calls C22 · budget C22 · caps C22 | - |
| groups drawn (7) | environment C28 · connectors C29 · changes C32 · tasks C30 · conversation C22 · cost C22 · account C33 | - |
| states of a group (4) | waiting C23 · empty C29 · failed C23 · with data C22 | - |
| plugin off (3) | git C24 · usage C24 · memory C33 | - |
| git, AC 28 (6) | staged and not C32 · new or binary C32 · cut by the limit C32 · clean C32 · no branch C32 · no repository C32 | - |
| account statuses (8) | `ok` C33 · `unsupported` C33 · `unauthorized` C33 · `rate-limited` C33 · `timeout` C33 · `blocked` C33 · `unreadable` C33 · `unavailable` C33 | - |
| doors (4) | region C15 · slots C24 · routes C13 · item C14 | - |

## Swept

- validation: C8, C13, and C5 for the setting
- failure modes: C1, C23, C30
- idempotency: C8, stopping twice
- authorization: C8 for another conversation, C13 for the token, C12 for links that lead outside, C3 for secrets
- concurrency: C21 and C32, late answers; two pages on one conversation: existing - `UpdateSourceService` opens an item once for all
- data lifecycle: C9 and C30, no listener left; nothing is stored
- dependency failure: C2 when the manager cannot be loaded, C33 when the provider does not answer
- state transitions: C8 and C30, running, stopping, ended
- observability: C3 and C5, one line for each connector that failed, with its name and its reason

## Handoff

- **Settled mid-build:** S1 (connectors), S2 (tasks) and S3 (instructions) built by the server implementer run; S4 to S7 built by the screen run (`17d349bc`, `bd95c5d9`, `9adaf2d3`, `77278af4`, `d7f2fc4b`); C15 to C26 and C28 to C34 pass
- **Dispatched:** none
- **Boundary:** doors 3 (routes `/sessions/:id/instructions`, `/connectors`, `/tasks`, `/tasks/:taskId/stop`) and 4 (`SessionTasks` updates item) closed in S2; doors 1 (region `actions`) and 2 (slots of the box) closed in S4
- **Abandoned:** none
- **Walked:** not yet - C27 is the owner's
