# Git plugin

**Approved**: 2026-12-22 - user: "Traga o plugin dos arquivos em paridade de funcionamento. Mesma coisa para o Geek, pode separar, mas é em paridade." (team mode: plan review waived; verification is the team reviewer's)

**Approved** (amend 1 - parity of the differences, verbatim): 2026-12-22 - user: "O diff abre em uma aba, porque o nosso painel não divide a tela. AGOra vai dividir", "quero que conte", "quero porra de paridade"

Also approved, verbatim: "nao eh melhor o git virar um plugin proprio?"; "se nao tiver ativo, apenas nao exibe na right panel, deixa o stub desativado com o badge \"ative para usar\""; "tenho esse plugin tmbm, que eh pra trocar o branch, so que aqui vai ficar abaixo do chat".

## Problem

The user of the harness sees what the agent changed only in another program. The right panel has a Review card that opens a placeholder. The footer below the chat prints the branch as text: to change it the user goes to a terminal. The files plugin has contracts for git marks and no server behind them. Here all of this is missing.

A second problem shows in the same panel: the card of a plugin that is off opens and then fails, because its routes answer 404.

When this ships, the user reviews, stages, commits and reverts in the right panel, changes branch below the chat, starts a session in a worktree, and sees at the launcher which panels need to be enabled.

## Shape

The work is one plugin with one git runner (tabs `git` and `diff`, and the git graph screens); it reuses the workspace registry, the session history route, the provider list, the plugin config mechanism, the shared dialogs, the dropdowns of the model selector and of Open with, and the topbar registry pattern. Rules that change an outcome run in `plugins/git/src/shared`, in pure modules of `plugins/git/src/ui/helpers` and in the backend services, all reached by the present test commands.

1. A screen asks its transport (door 2), which calls `GitController` (new) under the routes of door 1.
2. `GitController` finds the workspace root through `WorkspaceRegistry` (exists) and hands it to `GitRepositoryService` (new), which accepts only a repository and a checkout that git itself lists for that root.
3. `GitRunner` (new) runs `git` with an argument list, without a shell, with the limits of door 3.
4. `GitBranchService` (new) switches and creates branches, adds and removes worktrees and feeds the event stream; `GitCommitMessageService` (new) asks the `LlmSelector` (exists) for a message.
5. The Changes entry of the right panel mounts `DcfHarnessGitChangesComponent` (new); "open in a diff tab" asks the host token (door 2), which opens it in the lower pane of the split panel. The panel gives the tab its saved state and draws its count.
6. The session lens reads `GET /sessions/:id/history` through `SessionsController` (exists).
7. The footer of `HarnessWorkspaceChatComponent` (exists) draws the entry registered in its branch seat (door 4), or its present label.
8. `HarnessRightPanelComponent` (exists) and the seat read one signal that says which plugins are active (door 5), fed by the application from `GET /plugins` and `GET /catalog/stream` (exist).
9. Out: the changed repository, the drawn lists and diffs, a session opened in a worktree.

```mermaid
sequenceDiagram
    participant T as DcfHarnessGitChangesComponent (new)
    participant H as HarnessWorkspaceChatComponent (exists)
    participant C as GitController (new)
    participant W as WorkspaceRegistry (exists)
    participant S as GitRepositoryService (new)
    participant B as GitBranchService (new)
    participant M as GitCommitMessageService (new)
    participant L as LlmSelector (exists)
    participant G as GitRunner (new)
    participant E as SessionsController (exists)
    participant P as HarnessRightPanelComponent (exists)
    T->>C: 1. route of door 1
    C->>W: 2. workspace root
    C->>S: 2. root, repository, checkout
    S->>G: 3. argument list
    G-->>T: 9. parsed answer
    C->>B: 4. switch, create, worktrees
    B-->>H: 4. change frame
    C->>M: 4. suggest
    M->>L: 4. prompt
    T->>P: 5. diff in the lower pane, count, saved state
    T->>E: 6. history
    H->>C: 7. branch selector in the seat
    P->>P: 8. active plugins decide what opens
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Review" stub becomes the Changes entry of the git plugin. `workspace-footer-branch` stays the label shown while git is off. |
| ownership | The git types of `plugins/files/src/shared/workspace-files.ts:668-701` move to `plugins/git/src/shared`; files imports them as types. The routes `files/git/*` planned in `workspace-files-tab-parity` (slice B6) are not built; these replace them. |
| stored data | Nothing to migrate. Settings live in the plugin config the loader already keeps. |
| readers | The right panel and files read the active-plugin signal. The core route `GET /workspaces/:id/branch` keeps its contract and feeds the label only. |
| right panel | Slice R5 of `workspace-files-tab-parity`, built by its client lane before the client lane of this plan, gives: a panel that splits and a request that opens a tab in the lower pane, a count or short text on a tab, and a small saved state per tab, kept with the layout. This plan only feeds them. |
| plugin off | Files, browser and terminal no longer open while off. The read-only tree of files for the disabled plugin (its AC 256) is no longer reached from the launcher. |

Data: none - git keeps the data; the plugin stores only its settings.

## Screens and reuse


Order of choice for every piece: ours as it is; ours wrapped (its element inside the HTML of our component, what is missing on top; no class inheritance); a new one only when no base exists, with its reason below.

| Screen piece | What is used |
| --- | --- |
| Branch selector: branch icon, name, chevron; search focused; branches with icon and a check on the current one; then Create and switch, Git graph, New session in a worktree, Manage worktrees | the markup and the classes of the model selector, `src/ui/agent/components/chat-model-selector`, panel variant (`chatModelSelectorTheme`: `panelTrigger`, `panelPopover`, `panelSearchWrap`, `panelSearchField`, `panelDivider`, `panelList`, `panelRow`); only the content changes, the model selector is not touched |
| Git graph: title, "n commits in n lanes", close; rows with dot, short hash, subject, then refs (current filled), author and relative date; "Load more" at the foot | `DcfHarnessModalComponent`, commit rows below, `ngx-decaf-badge` |
| Worktree manager: "No managed worktree", then the main checkout with icon, branch, badge, hash and path; Close | `DcfHarnessModalComponent`, `ngx-decaf-badge`, `ngx-decaf-checkbox`, `ngx-decaf-button` |
| Create branch: title, close, description, labelled field, Cancel, "Create and switch" off while empty | `DcfHarnessModalComponent`, `ngx-decaf-input`, `ngx-decaf-button` |
| Create worktree | the same frame, with `ngx-decaf-select` for the base |
| Confirmations, alerts | `presentModalConfirm`, `presentModalAlert`, as `harness-workspaces-list.component.ts:427` |
| Changes tab, top: Git and Session; with linked worktrees, the Worktree select "branch · folder (count)"; branch select and refresh; Changes title; commit field, Generate, Commit | `ngx-decaf-tab`, `ngx-decaf-select`, `ngx-decaf-input`, `ngx-decaf-button` |
| Staged with its count and "Unstage all", Unstaged with its count and "Stage all", "No changes"; tree of folders with chevron, icon and count; file rows with type icon, letter badge, name and one button, a bin when staged, a plus when not; History; footer with branch and upstream | `ngx-decaf-badge`, `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-empty-state` |
| Commit graph: title, collapse, Refresh; "All branches" select; rows with rail, hash, subject, refs, author and date; the chosen commit with its details at the bottom and "Copy full hash" | commit rows below, `ngx-decaf-select`, `ngx-decaf-badge` |
| Session: All, Write, Edit, Read with counts; "No file operations in this session yet" | `ngx-decaf-button`, `ngx-decaf-badge`, `ngx-decaf-empty-state` |
| Row menu of a file, by right click, in this order: Open editor, Stage or Unstage, Discard changes (danger); line; Copy relative path, Copy absolute path. Row menu of a commit | `ngx-decaf-dropdown` with the panel and item classes of Open with, `src/ui/harness/open-with/open-with-button.component.html` |
| Preview at the bottom of the same tab: handle; badge of the side, name, added and removed, refresh, arrow "open in a diff tab", close; below, one row per file that opens | `ngx-decaf-badge`, `ngx-decaf-button`, inside `DcfHarnessGitDiffComponent` |
| Lines of an open file in the preview, the diff tab and the operations | `DcfChatArtifactDiffComponent` (`@harness/agent`), inline, one element per hunk, wrapped by `DcfHarnessGitDiffComponent` |
| Text diff of an operation | `diffAgentChatArtifactText` (`@harness/agent`) |
| Syntax colours | the token classes and theme of `chat-code-block`; the scanner is a pure module of ours: `tokenizeAgentChatCode` knows three keyword lists and starts each line anew |
| HTML and PDF render modes | a sandboxed frame inside `DcfHarnessGitDiffComponent` |
| Markdown reading mode | `HarnessFilePreviewComponent` (`@harness/ui`) |
| Dragging the height of the preview | `ShellResizeHandleComponent`, edge `top`, moved from `src/frontend/src/app/components/shell/resize-handle` to `src/ui/harness/shell` so that a plugin may import it; its code does not change |
| Diff in the lower pane, count on the tab, saved state | the right panel after R5 |
| Loading and errors | `ngx-decaf-loading`, `ngx-decaf-alert` |
| Settings of the plugin: title, description, switch or select per row | no component: the decorated model `GitSettings` (`@uimodel`, `@uielement`) of `plugins/git/src/shared/models`, drawn by the decaf renderer as the sections files, terminal and workflow | settings-04 for the row; the git rows to confirm |
| Card of a plugin that is off | the present card and `ngx-decaf-badge` | owner's decision |
| Relative times | `relativeTime` of `harness-session-list.model.ts:138`, exported | none needed |

New components. The owner wants to know each one before it is written.

| Component | Shows | Base it wraps, or what was looked at |
| --- | --- | --- |
| `DcfHarnessGitChangesComponent` | the Changes tab, Git side: selects, commit, staged and unstaged, history, graph, footer; the folders and files are flat rows with a depth | wraps the decaf elements of the table above; there is no screen of changes to start from |
| `DcfHarnessGitSessionComponent` | the Session side: filters and operations by file | wraps `ngx-decaf-button`, `ngx-decaf-badge`, `ngx-decaf-empty-state` |
| `DcfHarnessGitDiffComponent` | the preview pane and the diff tab: header, files that fold, hunks, folds between them | wraps `DcfChatArtifactDiffComponent`, `HarnessFilePreviewComponent` and the resize handle |
| `DcfHarnessGitCommitRowsComponent` | commit rows with their rails, in the tab and in the graph panel | no base: `@decaf-ts/for-angular/diagrams` and `src/ui/harness/graph` draw a free canvas of nodes, `ngx-decaf-list` has no drawing beside its rows |
| `DcfHarnessGitBranchComponent` | the branch selector and its four panels | markup of the model selector, wraps `DcfHarnessModalComponent` |

`DcfChatArtifactDiffComponent` cannot be wrapped as it is: it numbers each hunk from 1 and always draws its header. It gains three optional inputs: the first line of each side, header off, and a template for the text of a line, through which the wrapper draws changed words and colours. Without them it draws what it draws today. `DcfHarnessModalComponent` gains one, whether Escape closes it, `true` when absent: Escape closes neither the graph nor the worktree manager.

## Surface

Prefix `/workspaces/:workspaceId/git`. All answer `404` while the plugin is off and for an unknown workspace, `401` without a required token. Every route but `marks`, `lines`, `blame`, `config`, `suggest` and `events` accepts `repo` and `worktree`; a value git does not list gets `400`. "Read" follows the REST rule (token when configured, loopback bind otherwise). "Change" also needs a loopback peer; any other gets `403` before any lookup.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET .../status` | - | `{ isRepo, branch?, upstream?, ahead?, behind?, root?, repositories, entries: [{ path, xy, staged?, unstaged? }], truncated }` | `200`, `400`, `401`, `404`, `502`, `503` | Read |
| `GET .../marks` | - | `{ repository, entries: [{ path, code }] }`, workspace-relative | `200`, `401`, `404`, `503` | Read |
| `GET .../lines` | `path` | `{ lines: [{ line, kind }] }` | `200`, `400`, `401`, `403`, `404`, `503` | Read |
| `GET .../blame` | `path`, `line` | `{ author, date, summary, commit }` or `null` | `200`, `400`, `401`, `403`, `404`, `503` | Read |
| `GET .../diff` | `path?`, `staged` | `{ diff }` | `200`, `400`, `401`, `404`, `413`, `502`, `503` | Read |
| `GET .../commit-diff` | `hash` | `{ diff }` | `200`, `400`, `401`, `404`, `413`, `502`, `503` | Read |
| `GET .../show` | `rev`, `path` | `{ content }`, `null` when absent | `200`, `400`, `401`, `404`, `413`, `503` | Read |
| `GET .../file` | `path` | `{ kind, content? }`, the file of the checkout; an escape gets `403` | `200`, `400`, `401`, `403`, `404` | Read |
| `GET .../branches` | - | `{ root, branch, branches, dirtyFiles, untrackedFiles, conflicts, operationInProgress }`, `null` outside a repository | `200`, `400`, `401`, `404`, `503` | Read |
| `GET .../log` | `count`, `skip` | `[{ hash, hashFull, subject, author, date, refs }]` | `200`, `400`, `401`, `404`, `502`, `503` | Read |
| `GET .../graph` | `count` (at most 1000), `branch?` | `{ root, branch, entries, hasMore }` | `200`, `400`, `401`, `404`, `502`, `503` | Read |
| `GET .../worktrees` | - | `{ root, worktrees: [{ path, branch, head, main, current, changes }] }` | `200`, `400`, `401`, `404`, `503` | Read |
| `GET .../config` | - | `{ autoIsolate, autoBaseline, worktreesHome }` | `200`, `401`, `404` | Read |
| `GET .../events` | - | SSE `ready`, then `change` | `200`, `401`, `404` | Read |
| `GET .../suggest` | - | `{ enabled, available }` | `200`, `401`, `404` | Read |
| `POST .../suggest` | - | `{ message, provider, model }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | Change |
| `POST .../stage`, `.../unstage` | `{ path? }` | `{ ok: true }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | Change |
| `POST .../commit` | `{ message }` | `{ ok: true }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | Change |
| `POST .../discard` | `{ path }` | `{ ok: true }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | Change |
| `POST .../revert`, `.../cherry-pick` | `{ hash }` | `{ ok: true }` | `201`, `400`, `401`, `403`, `404`, `502`, `503` | Change |
| `POST .../switch` | `{ branch }` | `{ ok: true, branch }` or `{ ok: false, error: { code, message, paths?, moreFiles? } }` | `201`, `400`, `401`, `403`, `404`, `503` | Change |
| `POST .../create-branch` | `{ name }` | as `switch` | `201`, `400`, `401`, `403`, `404`, `503` | Change |
| `POST .../worktree-add` | `{ name, baseRef? }` | `{ ok: true, path, branch, name, warning? }` or the error of `switch` | `201`, `400`, `401`, `403`, `404`, `503` | Change |
| `POST .../worktree-remove` | `{ worktreePath, acceptLosses?, deleteBranch? }` | `{ ok: true }` or the error of `switch` | `201`, `400`, `401`, `403`, `404`, `503` | Change |

| `GET .../preview` | `path` | `{ url }`, an address of door 8 for that file | `200`, `400`, `401`, `403`, `404` | Read |

Outside the prefix, because a frame, an image and a style sheet cannot send the token:

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /git-preview/:ticket/<path>` | the ticket of `preview` and the path inside the workspace, one encoded segment per folder | the file, with the headers of door 8 | `200`, `400`, `403`, `404`, `413` | Whoever holds the ticket, behind the Host guard. An unknown ticket gets `404`, an escape `403`, over 20971520 bytes `413` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Routes | `/workspaces/:workspaceId/git/<verb>` of the Surface table, one set for both screens. The error codes of a refused branch or worktree operation are the fixed set of `shared/contracts`. | The path of the caller: here the registry id is the boundary. Two route sets, one per screen. |
| 2. UI contract | `@decaf-ts/harness-git/ui` exports the components, `GIT_TRANSPORT` with a root default, with every type in `@decaf-ts/harness-git/shared` (each plugin keeps the types it shares in its own `src/shared`), and `GIT_HOST: InjectionToken<{ openFile(path), openDiff(ref), openSessionAt(path), forgetWorkspace(path) }>` which `src/frontend` provides. | Importing `WorkspaceService` or the right panel in the plugin: it could mount in one place only. |
| 3. Runner | `runManagedProcess` of `@decaf-ts/integrations`, one call per command, aborted when the plugin stops; 30000 ms, 8388608 bytes; every inherited `GIT_*` removed, `GIT_OPTIONAL_LOCKS=0`, `--literal-pathspecs`; reads add `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `--no-ext-diff`, `--no-textconv`. | `harness-subprocess`: with the default sandbox mode it refuses every command with `503 SANDBOX_UNAVAILABLE` (`evidence/runner-probe.txt`). One shared `ProcessManager`: it keeps every finished process, and the panel polls each 2 s. |
| 4. Branch seat | `registerWorkspaceBranchEntry({ id, pluginId, component, hostInputs? })` in `@harness/ui`, a copy of `workspace-topbar.registry.ts` for one entry. | The core importing the plugin. A general footer registry: nothing else needs it. |
| 5. Active plugins | `setActivePlugins(ids or null)` and `isPluginActive(id)` in `@harness/ui`; `RightPanelEntry` gains `pluginId?` and `settingsKey?`. `null` (not known yet) counts as active. | A test in each panel. Hiding the card: the owner wants it shown. |
| 6. New session | `registerNewSessionTarget((workspaceId) => Promise<string>)` in `@harness/ui`, asked by `WorkspaceService.newSession`. | Replacing the method at run time: we own this code. |
| 7. Settings | Plugin config of the manifest: `autoIsolate` `false`, `autoBaseline` `current` or `default` (`current`), `worktreesPath` `.harness/worktrees`, `agentTool` `false`, `commitAiEnabled` `true`, `commitModel` `""`. | A settings table: the loader already validates, stores and announces a plugin config. |
| 8. Preview address | `/git-preview/<ticket>/<segments>`. The ticket is 32 random bytes in base64url, for one workspace, given only by the authenticated `preview` route, at most 64 alive, gone when the plugin stops. Exempt from the token by an exact path rule beside `isWebhookIngressRequest`. Headers: `nosniff`, `no-referrer`, `no-cache`, `sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'`. | The session id in the address: here it would let any page read files without the token. Putting the assets into the document: it loses what a script loads. |

- Nothing else in this change is hard to reverse.

## Criteria


### S1: Plugin and runner (P1)

Git commands run in one place, safely.

**Acceptance Criteria**

1. The system SHALL ship `@decaf-ts/harness-git`, id `git`, on by default, with every setting of door 7 at its default.
2. WHEN the runner starts git THEN it SHALL follow door 3. IF the output passes the limit THEN `diff`, `commit-diff` and `show` SHALL answer `413`, and `status` SHALL use only the complete records before the cut with `truncated: true`. IF the time ends THEN the route SHALL answer `503`.
   - `GIT_DIR` of another repository in the server environment -> the workspace is still the one read
   - a repository with an external diff, a text conversion, `core.fsmonitor` and hooks that write a file -> no read writes it
3. IF `repo` or `worktree` is not in the list git gives for the workspace THEN the route SHALL answer `400` and run nothing else. An absent `repo` SHALL mean the first repository found.
4. IF a `path` is absolute, has `..`, NUL or over 4096 characters, a `hash` is not 7 to 64 hexadecimal digits, or `rev` is not `HEAD`, `:0`, a hash or a hash followed by `^` THEN the route SHALL answer `400`. IF a branch fails `git check-ref-format --branch` THEN the answer SHALL carry `invalid-branch-name`.

### S2: Changes tab, Git lens (P1)

The Git lens of the Changes tab.

**Acceptance Criteria**

5. WHEN the user opens the Changes card THEN the tab SHALL show the switch Git and Session, with Git selected, and the Git lens SHALL show, in order: worktree select (more than one), repository select (more than one), branch select, refresh, the commit field and buttons, Staged, Unstaged, History (closed), the commit graph (open), and the footer with branch, upstream, ahead and behind.
6. The Git lens SHALL draw each band as a folded tree with status letter and `+n -n`, a binary file with a dot, a file in both states in both bands, and its lines for loading, no repository, no changes and more than 2000 entries. The `+n -n` SHALL be absent when the changed paths pass 8000 bytes.
7. WHILE the tab is visible it SHALL read the status each 2000 ms and the worktrees each 15th time, and SHALL pick the only dirty linked worktree when the current one is clean and the user chose none. WHEN the user picks a worktree or a repository THEN the old rows SHALL leave the screen before the answer arrives.
8. WHEN the user stages or unstages one file or all, or commits with the button or Ctrl or Cmd and Enter THEN the repository SHALL change and the lists SHALL refresh. Commit SHALL be off with an empty message or nothing staged. The commit SHALL run the hooks of the repository and use the identity of the user; IF a hook refuses it THEN its text SHALL show and the message SHALL stay.
9. WHEN the user chooses Discard, Revert or Cherry-pick in a row menu THEN a confirmation with the fixed text SHALL ask first; nothing SHALL run on Cancel. The file menu SHALL hold Open editor, Stage or Unstage, Discard changes, Copy relative path and Copy absolute path, with "Open editor" only while files is active and the file is inside the workspace. An untracked file SHALL have no Discard.
10. WHEN the user picks a branch in the select THEN the system SHALL switch without a question, through the guarded switch of AC 21, and show the refusal after the text "Failed to switch branch" (`checkoutError`).
11. WHEN the user opens History THEN it SHALL list 20 commits, load 20 more on request, and preview a commit on click. The commit graph SHALL have lines, branch filter, 100 per page up to 1000, details with the hash to copy.

### S3: Commit message (P2)

The Generate button writes the message; it never commits.

**Acceptance Criteria**

12. WHERE `commitAiEnabled` is on the Git lens SHALL show Generate, off with its tip while no model service answers. WHEN the user presses it THEN the message field SHALL receive the text and nothing SHALL be committed. The prompt, the 12000-character cut, the choice of staged, then unstaged, then untracked, the 60000 ms limit and the cleaning SHALL be fixed in the commit message service.
    - switch off -> `403`, neither git nor the model runs; no pending change -> `400`; no model -> `503`; empty text -> `502`

### S4: Preview, diff and Session lens (P1)

One diff renderer serves the preview, the diff tab and the operations of the session.

**Acceptance Criteria**

13. WHEN the user clicks a changed file, a commit of the history or an operation THEN its diff SHALL open as a preview at the bottom of the same tab, where the history was; the list above SHALL keep scrolling and mark the row. No other tab and no split SHALL open. The preview SHALL have the side, the name, the added and removed counts, refresh, the arrow of AC 15 and close; at 300 px, resized by dragging or by the arrow keys in steps of 24 px, from 140 px to 70 % of the window. The chosen side (Git or Session) and the height SHALL be kept in the saved state of the tab and come back after a reload.
14. The diff SHALL draw files that fold, source open and tests, documents and generated files closed, changed words, syntax colours and folded context that opens on click. The colours SHALL cover every language of the scanner, and a comment over several lines SHALL keep its colour from line to line. An untracked file SHALL show as added; an empty side SHALL try the other; IF the context cannot be read THEN the fold SHALL say so.
15. Only WHEN the user presses the arrow "Open in a diff tab" of the preview THEN the change SHALL open in the lower pane of the right panel by these rules: the first one splits the panel, the next ones join the pane that holds diffs, and one already open is activated. The title SHALL name the change. Refresh SHALL read it again.
16. The Session lens SHALL list the read, write and edit operations of the active session by file, newest first, with the filters and marks of each operation, read each 2500 ms while visible, at most 4000 events. The number of operations SHALL show on the tab, nothing for zero. Our tools map as: `fs_read` read; `fs_write` write; `fs_edit`, `str_replace` and each file of `apply_patch` edit.
17. The pane SHALL hide secrets in an operation by default with the masking rules, keep the choice in the browser, and offer the reading mode of Markdown and the render modes of HTML and PDF. HTML SHALL load the saved file from the address of door 8, with its local styles, images and scripts, in a frame with a sandbox and no access to the page. A PDF SHALL be read into a typed blob, and local images of Markdown SHALL load from the same address. None of this depends on the files plugin.

### S5: Branch below the chat (P1)

The branch selector, in the footer of the chat. It is a dropdown.

**Acceptance Criteria**

18. WHILE git is active and the workspace is a repository the footer SHALL show the branch selector in place of the label, for a new and for a running session. WHILE git is off the label of today SHALL stay. WHILE the workspace is not a repository neither SHALL show.
19. WHEN the user presses the selector THEN a dropdown as that of the model selector SHALL open above it, with the search focused, the count of uncommitted files, the branches with the current one checked, and the four actions: create and switch, Git graph, new session in a worktree and manage worktrees. WHEN a branch is picked THEN the success text SHALL show and the list SHALL close after 900 ms.
20. WHEN the user creates a branch THEN the dialog SHALL check the name and create it from the current commit and switch to it.
21. IF there are conflicts, an operation in progress, the branch is checked out elsewhere, or files would be overwritten THEN the switch SHALL NOT happen and the text for that code SHALL show, naming at most two files and the count of the rest.
22. WHEN the user starts a session in a worktree THEN the system SHALL create `wt/<name>` in the folder of `worktreesPath`, add a relative folder to `.gitignore`, register the workspace and open a new session there. IF registering fails THEN the worktree SHALL be removed.
23. WHEN the user removes a worktree in the manager THEN only a managed one SHALL go, with its workspace registration, and with its branch when the box is checked. IF it has uncommitted changes THEN the row SHALL ask in place, naming what would be lost, before forcing.
24. WHEN the user opens the graph THEN the graph panel SHALL show 200 commits and 100 more on request. Escape SHALL leave the graph and the worktree manager open; the close control and a press outside close them.
25. WHEN the branch, the head or a worktree changes outside the harness THEN the selector SHALL follow in at most 30 s, and on window focus at most once each 5 s. Several browser tabs on one workspace SHALL hold one stream.
26. WHERE `autoIsolate` is on New session in a repository SHALL open in a new worktree, from the current commit or the default branch of the remote by `autoBaseline`. IF the workspace is already a managed worktree, or creation fails THEN the session SHALL start as today.
27. WHERE `agentTool` is on the tool `git_worktree` SHALL offer `create`, `list` and `remove` with the parameters and answers of the Surface table, under the approval and sandbox rules of `fs_write`. WHILE it is off the tool SHALL NOT exist.
28. The settings section Git, a decorated model as the other sections, SHALL edit the fields of door 7 with their texts, and take effect without a restart. The model list SHALL be the one of `GET /ai/providers`, with the default first and a stored model that left the list kept.

### S6: Panels of plugins that are off (P1)

One rule in the right panel, for every plugin.

**Acceptance Criteria**

29. WHILE the plugin of an entry is off its card SHALL stay in the launcher, dimmed, with the badge "Enable to use" ("Ative para usar") as the only control, which opens the settings of that plugin and says both things to a screen reader. Nothing SHALL open the entry: neither the card, nor its shortcut, nor `requestRightPanelEntry`.
30. WHEN a plugin is turned on or off THEN its card and the branch seat SHALL follow without a reload, for git, files, browser and terminal. A tab already open SHALL stay.

### S7: Files (P2)

Files draws; git answers.

**Acceptance Criteria**

31. WHILE git is active `marks`, `lines` and `blame` SHALL serve the files plugin: the seven codes, lines from the staged and unstaged diffs, paths relative to the workspace even when it is a folder inside the repository. WHILE git is off files SHALL send none of these requests and show no error.

### S8: Every screen (P1)

Dialogs, texts, keyboard and widths.

**Acceptance Criteria**

32. The kind of each control, its place and its order SHALL be those of the table "Screens and reuse". The dialogs with content (graph, worktree manager, create branch, create worktree) SHALL be content of `DcfHarnessModalComponent` of `@harness/ui`; the branch selector SHALL use the markup and classes of the model selector, and the row menus those of Open with. The confirmations (discard, revert, cherry-pick) SHALL be `presentModalConfirm` of `@decaf-ts/for-angular`, an alert `presentModalAlert`. There SHALL be no other dialog element, overlay or `window.confirm` in `plugins/git/src/ui`, and no existing dialog of the harness SHALL be rewritten.
33. The screens SHALL hold every text in `en.json` and `pt.json` with the same words in both, every control SHALL work by keyboard with a name, and the screens SHALL hold at 320 px and 640 px of panel and 390 px of page, light and dark.

## Out of scope

| Excluded | Why |
| --- | --- |
| Push, pull, fetch, force push, stash, merge, rebase | Not offered. |
| The split of the right panel, its tab counts and saved state | Slice R5 of `workspace-files-tab-parity`; this plan feeds them. |
| Drawing of marks and blame in the tree and the editor | Slice G1 of `workspace-files-tab-parity`. |
| Languages besides English and Portuguese | The harness ships these two. |
| Worktrees made by another program | Not created by this harness. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Git on in a fresh install | Yes, in `DEFAULT_ENABLED_PLUGINS` | Files is on. | n |
| Question before a checkout | None | Owner: only the destructive actions ask. It replaces the first dispatch text. | y |
| Routes that change a repository | Loopback only | The safer choice. | n |
| Name of the card | "Changes" ("Alterações") | What the tab holds. | n |
| Folder of the worktrees | `.harness/worktrees` | The folder of the harness. | n |
| Two graphs | Kept, each with its screen, over one route | Owner: keep each screen. | y |

**Open questions:**

1. `open` - The states marked "to confirm" follow this plan until somebody sees them. They stop no slice; `REPORT.md` lists them for the owner.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Branch selector in the hero row and the session header | Branch selector below the chat | y - AD-066: "so que aqui vai ficar abaixo do chat" |
| Tabs always available | Card with "Enable to use" while the plugin is off | y - AD-067: "deixa o stub desativado com o badge \"ative para usar\"" |
| Two plugins | One plugin | y - AD-068: "pode separar, mas é em paridade" |
| A dialog of its own for the confirmations of discard, revert and cherry-pick | `presentModalConfirm` of decaf | y - AD-069: "Confirmação, essas besteiras, a gente usa a porra do decaf model mesmo" |

What else stays different, with its proof, is in `REPORT.md`, "What stays different".

## Sources

- The owner's words of 2026-12-22 quoted above - binding - scope, placement, badge, dialogs, parity.
- `workdocs/ai/specs/features/workspace-files-tab-parity/` - the neighbour spec, for shared files.
- `evidence/runner-probe.txt` - the runner.

## Skills

| Skill | Why it applies |
| --- | --- |
| `harness-plugin` (repo) | New plugin: manifest, bundle, controller, tool, config. |
| `harness-ui-components` (repo) | Place, wiring and names of the plugin components. |
| `decaf-angular-consumer` (repo) | Library components first. |
| `decaf-angular-component` (repo) | `theme.ts`, `@Dynamic`, folder shape. |
| `decaf-angular-styling` (repo) | Tokens and dark pairs. |
| `decaf-angular-testing` (repo) | Component specs. |
| `security-check` (global) | Arguments, confinement, loopback. |
| `angular`, `typescript`, `frontend-design`, `accessibility-audit` (global) | Signals, pure helpers, frontend gate, WCAG 2.2 AA. |
| `playwright-cli` (global) | The live walk. |
