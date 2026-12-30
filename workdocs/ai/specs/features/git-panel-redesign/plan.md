# Git side panel redesign

**Approved**: 2026-12-30 - user: "usa claudeb com sonnet para planejar esse, manda usar spec lean para escrever a spec, passa tudo que te mandei com prints e e bem detalhado" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The Changes tab of the right panel (`plugins/git`) stacks, in one narrow column: a Git/Session
switch, worktree, repository and branch selects, a commit box, Changes/History tabs, two bands of
files as folder trees, a commit graph, commit details, a footer and a preview pane at the bottom.
The diff of a file is read in a small pane under the list, one file at a time. There is no push, no
way to commit a chosen set of files, no comparison with the base branch, no "last turn" view, no
search, no line comment and no view option. The owner asked for the panel to look and work as
organised as the diff panel of another tool, with the filter dropdown of a second one
(`evidence/refs/1.png` .. `14.png`).

When this ships, the person reads every changed file as one scrollable list of expandable diffs
under a single header bar, filters it in one click, commits and pushes from a modal, opens the
graph in a modal, and sends comments on lines to the conversation. Nothing the panel does today is
lost.

## Shape

Reuses the git plugin's routes, transport, diff component (folds, syntax colours, redaction,
rendered views), commit rows, settings row, the core artifact diff, `ngx-decaf-harness-menu` (the
only menu) and `ngx-decaf-harness-modal`. Rules that change an outcome (scope filtering, large-diff
thresholds, commit selection, push eligibility) live in pure helpers under
`plugins/git/src/ui/helpers` and in `plugins/git/src/backend`, both reached by Vitest.

1. the person opens the Changes tab -> `DcfHarnessGitChangesComponent` (exists) - composes header, file list and diff list
2. `GitClient` (exists) - calls the git routes, with three new ones and new parameters (door 1, door 2)
3. `GitController` (exists) - loopback rule for changes, body and query validation
4. `GitRepositoryService` (exists) - branch changes, diff against a base, commit of chosen paths, push (door 1, door 2)
5. `GitSettingsService` (exists) - keeps the view options in the one settings row (door 3)
6. `DcfHarnessComposerInsertService` (exists) - gains `submit` for a line comment (door 4)
7. out: `DcfHarnessGitDiffComponent` (exists) draws each expanded file, embedded

```mermaid
sequenceDiagram
    participant U as Person
    participant P as DcfHarnessGitChangesComponent
    participant D as DcfHarnessGitDiffComponent
    participant C as GitClient
    participant K as GitController
    participant R as GitRepositoryService
    participant S as GitSettingsService
    participant I as DcfHarnessComposerInsertService
    U->>P: 1. open Changes
    P->>C: 2. status, branch changes, config
    C->>K: 3. HTTP
    K->>R: 4. read or change git
    K->>S: 5. view options
    U->>P: 6. comment on a line
    P->>I: 6. submit or reference chip
    P->>D: 7. expanded file
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "Commit" no longer means "commit the index only": the modal commits everything (default) or the chosen files. The route keeps the old meaning for a body with only `message`. |
| stored data | `GitSettings` gains six view fields; a row without them reads the defaults. No migration. |
| readers | The diff tab (`git.diff`), the footer branch selector (graph dialog) and gen-ui (artifact diff) read the changed components and must behave as today unless a criterion says otherwise. |

```mermaid
erDiagram
    GitSettings ||--o{ ViewOption : "holds"
```

New: view options on the `GitSettings` singleton (door 3). One-way constraints: a saved settings
form never resets them.

```mermaid
stateDiagram-v2
    [*] --> Changes
    Changes --> SessionHistory : menu "Session history"
    SessionHistory --> Changes : back button
    Changes --> CommitDialog : header Commit
    CommitDialog --> Changes : success or close
    Changes --> GraphDialog : header graph button
    GraphDialog --> Changes : close or View diff
```

## Surface

All under `/workspaces/:workspaceId/git`. Every route answers `404` while the plugin is off, for an
unknown workspace or outside a repository, and `401` without the token when one is configured.
Change routes answer `403` to a non-loopback peer before any lookup. New and changed routes:

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /branch-changes` | `repo?`, `worktree?` | `{ base: { name, hash } or null, entries: [{ path, from?, letter, counts? }], truncated, commitCount }` | `200`, `401`, `404`, `502` | token holders, limited devices included (read) |
| `GET /diff` | adds `base?` (`HEAD` or hash), `from?`, `whitespace=ignore?` | `{ diff }` | `200`, `400`, `401`, `404`, `413` | token holders |
| `GET /commit-diff` | adds `whitespace=ignore?` | `{ diff }` | `200`, `400`, `401`, `404`, `413` | token holders |
| `GET /push` | `repo?`, `worktree?` | `{ branch?, remote?, upstream?, ahead?, blocked? }`, `blocked` being `detached` or `no-remote` | `200`, `401`, `404` | token holders, limited devices included (read) |
| `POST /push` | `{ repo?, worktree? }` | `{ ok: true }` or `{ ok: false, code }`, code one of `detached`, `no-remote`, `behind`, `push-signed-out`, `push-refused`, `push-timeout` | `200`, `401`, `403`, `404` | loopback peer only; `403` otherwise |
| `POST /commit` | `{ message, includeUnstaged?, paths?, repo?, worktree? }` | `{ ok: true }` | `200`, `400`, `401`, `403`, `404`, `502` | loopback peer only |
| `POST /suggest` | adds `includeUnstaged?`, `paths?` | `{ message, provider, model }` | `200`, `400`, `401`, `403`, `404`, `502` | loopback peer only |
| `POST /view-options` | partial of the six view fields | the six fields | `200`, `400`, `401`, `403`, `404` | loopback peer only |
| `GET /config` | unchanged | adds the six view fields | `200`, `401`, `404` | token holders |

`POST` routes stay out of `src/shared/remote/device-routes.ts` (a limited device is refused); the
two new `GET` routes are added to its read list.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Commit of chosen files | `POST /commit` `{ message, includeUnstaged: true }` or `{ message, paths: string[] }`; neither field = commit the index, as today | a separate `/commit-paths` route: two routes with one rule to keep alike |
| 2. Push route | `GET`/`POST /push`, refusals as codes, never git text, never force | reuse of `POST /pull-request`: needs `gh`, GitHub and a title |
| 3. View options | `GitSettings.diffSideBySide`, `diffWrap`, `diffHideWhitespace`, `fileListOpen`, `fileListPosition` (`auto`, `left` or `right`), `fileTree`; saved by `POST /view-options`, like `redactDiff` | browser storage: the owner's rule puts persistent options in the plugin's one settings model |
| 4. Composer submit and side conversation | `DcfHarnessComposerInsertService.submit(text): boolean`; `HarnessWorkspacePage.openSideConversation?(): Promise<void>` | the git plugin importing chat or workspaces: it may not |
| 5. Optional dependency | `@decaf-ts/harness-open-in-app` as an optional `peerDependencies` entry of `plugins/git` | a second launcher inside git |

- Nothing else in this change is hard to reverse

## Screen specification

The screenshots are the reference for structure, order, labels and behaviour. Colours, fonts and
primitives are the harness's (AD-004). "Panel width" is the width of the Changes tab body, measured
with Tailwind container queries, never the window.

### Regions, top to bottom

| Region | Content | Screenshot |
| --- | --- | --- |
| R1 header | file-list toggle, graph button, branch dropdown, filter dropdown, "Large diff" chip; on the right: Commit, `⋯` | 1, 4, 8, 9 |
| R2 selector row | worktree select and repository select, only when there is more than one choice | not drawn (AD-002) |
| R3 message line | loading, not-a-repository, truncated, read error, action error | not drawn |
| R4 body | file list column (optional) and diff list | 1, 3 |
| R5 find bar | over the top right of the diff list | not drawn |

### R1 header

One line, never wraps; bottom border. Left to right:

1. **File-list toggle**: icon button, pressed state while the list is shown (`3.png`, `9.png`). Name "Show file list".
2. **Graph**: icon button, opens the graph dialog. Name "Git Graph".
3. **Branch dropdown**: `base → branch ⌄` (`1.png`): base muted, arrow, current branch. Base part is
   drawn only when a base exists and differs from the current branch. After the name, `↑n ↓m` when
   the branch has an upstream and n or m is above 0. Opens a searchable menu of local branches, the
   current one checked; choosing one switches (errors as today, in R3). Detached: the label is `HEAD`.
4. **Filter dropdown**: the label of the current filter plus `⌄` (`4.png`); menu with `Unstaged`,
   `Staged`, `All branch changes`, `Last turn`, the current one checked (`5.png`). A filter chosen in
   the Commits section (below) shows its own label: `Uncommitted`, or the short hash of a commit.
5. **Large diff chip** (`1.png`): shown when the current filter has more than 100 files or more than
   5000 changed lines.
6. **Commit** (far right group): button with commit icon and label "Commit"; icon only below 480 px.
   Always enabled in a repository (the dialog also pushes).
7. **`⋯`**: the panel menu (`1.png`, `8.png`, `14.png`).

### Panel `⋯` menu

In this order, `|` marks a separator; hints sit right-aligned and muted.

| Row | Hint / mark | Behaviour |
| --- | --- | --- |
| Go to file | `Ctrl+P` | searchable menu of the files of the current filter; choosing one expands it, scrolls to it and focuses its row |
| \| Show file list | `Ctrl+Shift+Y`, checked while shown | same as the header toggle |
| File position | current value, submenu `Automatic`, `Left`, `Right`, current checked (`2.png`) | where the file list sits |
| \| Find in changes | `Ctrl+F` | opens R5 |
| Collapse all files | | collapses every file |
| Expand all files | disabled with the Large diff chip or when all are open (`1.png`) | expands every file |
| \| Side by side | checked when on | two columns |
| Line wrap | checked when on (default) | long lines wrap; off = horizontal scroll per file |
| Hide whitespace changes | checked when on | reloads diffs with `whitespace=ignore` |
| More settings `>` | submenu | `Group by folder` (checkbox), `Hide secrets` (checkbox, the existing redaction choice), `Git settings` (goes to `/settings/git`) |
| \| Stage all | disabled with nothing unstaged | today's Stage all (AD-002) |
| Unstage all | disabled with nothing staged | today's Unstage all (AD-002) |
| Session history | | replaces R4 with today's session list (AD-002) |
| \| Reload | | reads status, worktrees, branches, commits, branch changes and every expanded diff again; keeps expansion |

The rows need a right-aligned hint: `IHarnessMenuItem` gains `hint?: string` (core menu).

### Filters: what each lists and compares

| Filter | Files | Diff of a file |
| --- | --- | --- |
| Unstaged (default) | entries with worktree changes, untracked included | index to worktree; untracked shown as all added |
| Staged | entries with index changes | `HEAD` to index |
| All branch changes | `branch-changes`: everything that differs between the merge-base of `HEAD` with the base and the worktree (commits of the branch, staged, unstaged, untracked) | merge-base to worktree |
| Last turn | files written or edited by the file tools of this conversation after its last `turn/start` | the diff of each operation, as the session preview draws it today |
| Uncommitted (Commits section only) | every status entry | `HEAD` to worktree |
| a commit (Commits section only) | files of the commit | the commit against its first parent |

The **base** is `origin/HEAD`, else local `main`, else local `master`; with none, `All branch changes`
is disabled in the menu with the title "No base branch found". `Last turn` reads the history of the
active conversation; with no conversation or no change in the last turn the list shows "No files
changed in the last turn. Changes made by shell commands are not listed.". The chosen filter is kept
with the tab (`saveState`), not in settings; commit and uncommitted choices are not kept.

Empty texts: Unstaged "No unstaged changes" plus, when something is staged, a link "n staged files"
that switches to Staged; Staged "No staged changes"; All branch changes "No changes against {base}".

### R4 file list column (`3.png`)

Shown while "Show file list" is on. Width 220 px, resizable 180 to 360 px with
`ngx-decaf-harness-resize-handle`. Position: `Left` (default) or `Right`; `Automatic` is left at panel
width 640 px or more and stacked above the diff list (at most 40 % of the height) below it. Below
480 px every position is an overlay drawer over the diff list, closed by choosing a file, Escape or
the toggle.

- Upper part, scrolls on its own: one row per file: type icon, name (middle-truncated, full path as
  title), status letter and counts (`A +101`, `D −95`, `+5 −20`). Pressing it expands the file in the
  diff list, scrolls to it and marks the row as current. Right click or Shift+F10 opens the file menu.
  With `Group by folder` on, rows are the folder tree of today with change counts and collapse.
- Lower part "Commits", collapsible, with the total number of commits of the branch at the right
  (locale digit grouping). Rows: `All changes` (sets All branch changes), `Uncommitted changes` (sets
  Uncommitted), then commits, newest first: subject (one line, truncated), then `hash · author · age`
  and ref chips. Pressing a commit shows its files. Right click: View diff (tab), Copy short hash,
  Copy full hash, Copy subject, Revert, Cherry-pick (both confirm, with today's "target changed"
  guard). "Load more" adds 20. This replaces today's History tab.

### R4 diff list (`1.png`, `7.png`, `13.png`, `14.png`)

One scroll. One row per file, header sticky while its diff is on screen:

`› [type icon] name  folder(muted)            A +46  ○  ↗  ⋯`

- Chevron and name toggle the diff. Name colour: added or untracked green, deleted red, conflict red,
  others the foreground; the letter `A`, `D`, `R`, `U` before the counts (none for modified).
  Counts use locale digit grouping; binary shows "binary". Renamed: `old → new` as title.
- `○` **Mark as viewed**: toggle; a viewed file collapses, its row dims and the control is pressed.
  Kept with the tab, keyed by repository, worktree, filter and path, and dropped when the file's
  counts or status change (at most 500 entries).
- `↗` **Open file** (tooltip "Open file", `7.png`): the harness file viewer (`GIT_HOST.openFile`).
  Disabled for a deleted file; not drawn outside the workspace or with the files plugin off.
- `⋯` file menu, below.
- A file starts expanded by today's rule (`startsOpen`: source yes; tests, documents, generated no);
  with the Large diff chip all start collapsed. A diff is read only when its file is expanded and
  near the viewport; 600 rows per file, then "Show n more lines" (today).
- A status change of a file reloads its open diff; other files keep expansion and scroll.

**Diff body** (the diff component, embedded: no header, no resize handle): two line-number columns,
sign column, syntax colours, changed words, a 3 px bar at the left of added (green) and removed (red)
lines (`3.png`, `6.png`). **Folds** (`14.png`): a row "n unchanged lines" followed by the hunk's
section text (for example `interface CompiledControllerRoute {`). The first fold of a file has an up
arrow, the last a down arrow, a fold between two hunks both; an arrow reveals 20 lines on that side,
the text reveals all. **Side by side**: old left, new right, filler rows where one side has none;
forced inline below 640 px. Loading, error, too large, binary and "fold unavailable" texts as today.
Operations (Last turn) keep the Reading / Render / Source toggle and the secrets toggle as a small
bar above their diff.

### File `⋯` menu (`13.png`)

| Row | Behaviour |
| --- | --- |
| Attach as context | `@path` reference in the composer (`addReference`); disabled for a deleted file or outside the workspace |
| Ask in side conversation | opens a new conversation beside this one and puts the `@path` reference in its composer; not drawn when the page offers no side conversation |
| Copy `>` | Relative path, Absolute path, File name, Diff (the patch of this row) |
| \| Mark as viewed | checked when viewed |
| \| Open file | as `↗` |
| Open in `>` | installed applications (open-in-app), each with its icon; launches on this file |
| Show in file manager | opens the file's folder in the file manager; this and "Open in" are not drawn when the open-in-app plugin is off or finds no application |
| \| Stage file / Unstage file | by the filter's side (AD-002) |
| Discard changes | danger, confirms, today's guard; not for untracked (AD-002) |
| Open diff in tab | today's arrow of the preview (AD-002) |

In a commit view and in Last turn, Stage, Unstage and Discard are not drawn.

### Line comment (`6.png`, `12.png`)

Hovering or focusing a diff line shows a round `+` in the gutter, tooltip and name "Add comment".
It opens one box under that line (only one at a time): label "Line 13" ("Line 13 (removed)" on a
removed line), textarea with placeholder "Tell the agent what to change" (AD-001), a pencil button
"Add to next message" and a send arrow "Send", both disabled while empty. Enter sends, Shift+Enter
is a new line, Escape closes and drops the text. Focus border is the brand colour. After closing,
focus returns to the line's `+`.

- **Send**: submits `` `path` line 13: <text> `` to the active conversation at once (queued while the
  agent is running), leaving the composer draft alone. Disabled with a title "No conversation on
  screen" when no chat can take it.
- **Pencil**: adds the comment to one chip over the composer ("Comments on changes (n)"), one row per
  comment with a remove control; the chip's text goes with the next message and the chip clears.

### Commit dialog (`11.png`)

`ngx-decaf-harness-modal`, `headless`, size `small`, accessible name "Commit". Closes by Escape and
mask unless an action is running. Top to bottom:

1. Row: branch dropdown (same menu as the header) at the left; totals `+266,854 -59` (green, red) at
   the right, of what would be committed.
2. Message textarea, 5 rows, placeholder "Commit message"; sparkle icon button "Generate" at its top
   right, drawn only when `commitAiEnabled`, spinning while it runs; pressing Generate writes the
   generated text into the box.
3. Checkbox "Include unstaged changes" (checked by default) with "104 files" at the right.
4. Only while unchecked: the changed files with checkboxes (staged ones checked at first), name,
   folder, letter and counts; the right text becomes "n of m files selected". At most 240 px high,
   scrolls, rows added 100 at a time while scrolling. A partially staged file that is checked says
   "whole file will be committed" when the selection differs from the staged set.
5. Error line (`role="alert"`).
6. Divider, then three action rows: **Commit** (hint `Ctrl+⏎`), **Commit and push**, **Push**.

Rules: Commit and Commit and push are disabled when busy, when nothing would be committed, or while
the message is empty (a commit needs a message). Generate writes the generated message (from what
will be committed) into the box; a failed generation leaves the box empty and shows the error; the
person reviews the text and presses Commit. Push is disabled
when the push state is blocked (title says why: detached head, no remote) or when the branch has an
upstream and is 0 ahead. Commit and push is disabled when either of the two is. While an action runs
all rows are disabled and the running one shows a spinner. Success closes the dialog and shows a
toast "Committed", "Committed and pushed" or "Pushed". A commit that succeeds with a push that fails
keeps the dialog open with "Committed. Push failed: {reason}", Push enabled. The typed message stays
on failure and after closing without committing; it is dropped after a commit and on another
checkout. Server rule for `paths`: when the chosen set equals the staged set, the index is committed
(as today); otherwise the chosen files are added (`git add -A --`) and committed with
`git commit -F - -- <paths>` (rename sources included), leaving other staged files staged.

### Graph dialog (`10.png`)

A new `ngx-decaf-harness-git-graph` inside `ngx-decaf-harness-modal` size `xlarge`, used by the panel
and by the footer branch selector. Title icon and "Git Graph"; header actions: branch filter (today's
"all branches" select), refresh; close. Sticky column header **Graph · Description · Date · Author ·
Commit**. Graph: the existing lane lines and dots. Description: ref chips (`HEAD` highlighted with the
brand colour, local branches, `origin/...`, tags), then the subject, truncated with the full text as
title. Date `MM/DD, hh:mm` by locale; author truncated; short hash in monospace. The `HEAD` row is
highlighted. Its own vertical scroll; "Load more" at the bottom up to 1000. Date and Author hide
below 560 px. Pressing a row shows the details under the table (subject, author, date, full hash,
parents, message, copy hash). From the panel, the row menu adds View diff (closes the dialog and
shows the commit), the three copies, Revert and Cherry-pick; from the footer selector the dialog
stays read-only as today. Loading, error and empty texts as today.

### Selector row, messages and session history

- R2: today's worktree select (when more than one) and repository select (searchable above six).
- R3: "Loading", "Not a git repository", "Only the first 2000 files are listed", read and action
  errors, unchanged in meaning.
- Session history: a "Back to changes" button, today's session component (all, read, write and edit
  filters with counts, running and failed marks) and today's preview pane with resize, open in tab,
  redaction and rendered views. The count beside the tab title stays.

### Find bar

Input "Find in changes", "n of m", previous (Shift+Enter), next (Enter), close (Escape). Case
insensitive over file paths and the diff text of every file of the filter (one whole-scope diff read
when it opens; if that answers `413`, only loaded diffs, with "Only opened files were searched").
Moving to a match expands its file, scrolls to it and marks the matched text.

### Keyboard

`Ctrl+P` (Meta on macOS), `Ctrl+Shift+Y`, `Ctrl+F` act only while the focus is inside the panel: a
`window` capture listener that calls `preventDefault`, so the side panel's `Ctrl+P` quick open (a
`document` capture listener that skips a prevented event) does not also run. Outside the panel nothing
changes. `Ctrl+Enter` commits in the dialog. Every control is reachable by Tab, has a name (file
controls include the file name) and a visible focus.

### Narrow widths

| Panel width | Change |
| --- | --- |
| < 640 px | side by side drawn inline; `Automatic` list stacked |
| < 480 px | file list is an overlay drawer; Commit is icon only |
| 390 px window | header stays one line: the branch label truncates, the chip hides; rows keep `○ ↗ ⋯`, the folder text hides; the commit dialog and graph fill the width |

### Capability inventory (today → new home)

| Today | New home |
| --- | --- |
| Git / Session switch | filter `Last turn`; menu `Session history` |
| Refresh button | menu `Reload` |
| Worktree, repository selects | R2 |
| Branch select | branch dropdown (header and commit dialog) |
| Message field, Generate, Commit, Ctrl+Enter | commit dialog |
| Staged and Unstaged bands, counts | filters `Staged`, `Unstaged` |
| Stage all, Unstage all | panel menu |
| Row stage / unstage button | file menu |
| Folder tree with collapse | `Group by folder` |
| Open in editor, discard, copy paths | file menu, `↗` |
| History tab, its commit menu, load more | Commits section |
| Graph section, filter, refresh, load more, details, copy hash | graph dialog |
| Footer branch, upstream, ahead, behind | branch dropdown label and title (upstream name in the title) |
| Preview pane: folds, rows cap, untracked, open in tab, refresh, rendered views, redaction | embedded diffs, file menu, menu `Reload`; pane kept in Session history |
| Polling, late answers dropped, commit message keeps the worktree | unchanged |

### Components

New, under `plugins/git/src/ui/components/`, each with `theme.ts`, spec and README
(`harness-ui-components`): `header` (`ngx-decaf-harness-git-header`), `file-list`, `file-row`,
`comment-box`, `find-bar`, `commit-dialog`, `graph`. Changed: `changes` (composition only),
`diff` (embedded mode), `commit-rows` (table), `branch` (uses `graph`). Core: `menu` (`hint`),
`artifact-diff` (split, wrap, gutter bar, line action and line footer slot; defaults unchanged).

### Texts (both catalogues, same keys)

English and Portuguese of the source labels: Go to file / Ir para arquivo; Show file list / Mostrar
lista de arquivos; File position / Posição dos arquivos; Automatic / Automático; Left / Esquerda;
Right / Direita; Find in changes / Localizar nas alterações; Collapse all files / Recolher todos os
arquivos; Expand all files / Expandir todos os arquivos; Side by side / Lado a lado; Line wrap /
Quebra de linha; Hide whitespace changes / Ocultar alterações de espaço em branco; More settings /
Mais configurações; Reload / Recarregar; Attach as context / Anexar como contexto; Ask in side
conversation / Perguntar na conversa paralela; Copy / Copiar; Mark as viewed / Marcar como
visualizado; Open file / Abrir arquivo; Open in / Abrir em; Show in file manager / Mostrar no
gerenciador de arquivos; Add comment / Adicionar comentário; Line {n} / Linha {n}; Tell the agent
what to change / Diga ao agente o que mudar; Large diff / Diff grande; {n} unchanged lines / {n}
linhas não modificadas; All changes / Todas as alterações; Uncommitted changes / Alterações não
commitadas; Commits / Commits. The commit dialog, filters and graph columns use the English of
`4.png`, `5.png`, `10.png`, `11.png` with Portuguese: Não preparadas, Preparadas, Todas as
alterações da branch, Último turno; Mensagem do commit; Incluir alterações
não preparadas; Commit; Commit e push; Push; Grafo; Descrição; Data; Autor; Commit.

## Criteria

### S1: server reads and writes (P1)

The panel has the data and the actions it needs.

**Acceptance Criteria**

1. WHEN `GET /branch-changes` is read THEN the system SHALL answer the files that differ between the merge-base of `HEAD` with `origin/HEAD`, else `main`, else `master`, and the worktree, untracked included, with letter and line counts, and `commitCount`
   - no base → `base: null` and `entries: []`; a repository without commits → `200`, `base: null`, `commitCount: 0`
2. WHEN `GET /diff` carries `base`, `from` or `whitespace=ignore` THEN the system SHALL diff that path from the base to the worktree, follow the rename from `from`, and ignore whitespace (`git diff -w`); `GET /commit-diff` SHALL honour `whitespace=ignore`
   - `base=--output=x` → `400`
3. WHEN `POST /commit` carries `includeUnstaged: true` THEN the system SHALL commit every change, untracked included; WHEN it carries `paths` THEN it SHALL commit exactly those files and leave other staged files staged; with only `message` it SHALL commit the index
   - chosen set equal to the staged set → index commit; renamed file → both sides committed
4. IF `paths` is empty, over 2000 entries, over 131072 bytes, holds an unchanged or unsafe path, or comes with `includeUnstaged: true` THEN the system SHALL answer `400` and change nothing
5. WHEN `POST /push` runs THEN the system SHALL push the current branch to its push remote without force, set the upstream when it had none, and answer `{ ok: false, code }` for a refusal; `GET /push` SHALL report branch, remote, upstream, ahead and `blocked`
   - detached → `detached`; no remote → `no-remote`; remote ahead → `behind`
6. IF a non-loopback peer calls a new `POST` route THEN the system SHALL answer `403` before any lookup, and the limited-device policy SHALL allow the two new `GET` routes and no new `POST`
7. WHEN `POST /suggest` carries `includeUnstaged` or `paths` THEN the system SHALL build the prompt from the changes that would be committed
8. WHEN view options are posted THEN the system SHALL keep them in the `GitSettings` row, `GET /config` SHALL answer them, and a later `PUT /git/settings` SHALL keep them
   - absent row fields → `false, true, false, false, "left", false`; unknown field or value → `400`

### S2: shared primitives (P1)

The kit pieces draw what the screenshots need, without changing their current users.

**Acceptance Criteria**

9. WHEN a menu item has `hint` THEN the system SHALL draw it muted at the end of the row (`evidence/refs/1.png`)
10. WHEN the artifact diff is given split, wrap off or a line action THEN it SHALL draw two columns, scroll long lines, and show a named `+` on the hovered or focused line with a slot under it (`evidence/refs/6.png`, `evidence/refs/12.png`); with none of them it SHALL draw as today
11. WHEN `submit(text)` is called with a chat on screen THEN that chat SHALL send the text as a message, queued while running, and keep its draft; without a chat it SHALL answer `false`
12. WHEN `openSideConversation()` is called THEN the workspace page SHALL show a new conversation of the same workspace beside the current one with the focus

### S3: header, filters and menu (P1)

One header bar drives the panel.

**Acceptance Criteria**

13. WHEN the panel opens in a repository THEN the system SHALL show file-list toggle, graph, branch dropdown, filter dropdown, then Commit and `⋯`, in that order (`evidence/refs/1.png`, `evidence/refs/9.png`)
14. WHEN the branch dropdown is used THEN the system SHALL show `base → branch` and switch to the chosen branch (`evidence/refs/1.png`)
15. WHEN the filter dropdown is opened THEN the system SHALL show the four filters with the current one checked, and choosing one SHALL list its files (`evidence/refs/4.png`, `evidence/refs/5.png`)
    - the four filter rules of the table above; `Last turn` uses only operations after the last `turn/start`
16. WHEN `⋯` is opened THEN the system SHALL show the panel menu in the specified order with hints, marks and disabled rows (`evidence/refs/1.png`, `evidence/refs/8.png`, `evidence/refs/14.png`)
17. WHEN File position is opened THEN the system SHALL show Automatic, Left, Right with the current one checked, and the list SHALL move there (`evidence/refs/2.png`)
18. WHILE the filter has more than 100 files or 5000 changed lines, the system SHALL show "Large diff", start every file collapsed and disable Expand all (`evidence/refs/1.png`)
19. WHEN a view option is changed THEN the system SHALL apply it at once and post it; a failed post SHALL keep the choice on screen
20. WHEN Session history is chosen THEN the system SHALL show today's session list and preview with a back button, and the tab count SHALL stay
21. WHEN there is more than one worktree or repository THEN the system SHALL show their selects and switch checkout as today

### S4: file list and diff list (P1)

Every change is read in one place.

**Acceptance Criteria**

22. WHEN files are listed THEN each row SHALL show chevron, type icon, name, folder, letter and counts, viewed toggle, open arrow and `⋯`, coloured by status (`evidence/refs/1.png`, `evidence/refs/7.png`)
23. WHEN a row is expanded THEN the system SHALL show its diff inline with folds, syntax colours and both line numbers, read only then (`evidence/refs/7.png`, `evidence/refs/14.png`)
24. WHEN a fold arrow is pressed THEN the system SHALL reveal 20 more lines on that side, and the fold text SHALL reveal all (`evidence/refs/14.png`)
25. WHEN the file list is shown THEN the system SHALL show the files and the Commits section, and pressing a file SHALL expand and scroll to it (`evidence/refs/3.png`)
26. WHEN a Commits row is pressed THEN the system SHALL show all branch changes, the uncommitted changes or that commit's files; its menu SHALL offer the copies, View diff, Revert and Cherry-pick with confirmation; Load more SHALL add 20
27. WHEN a file is marked as viewed THEN the system SHALL collapse and dim it, keep the mark with the tab, and drop it when the file changes
28. WHEN the status poll reports a change THEN the system SHALL reload only the changed open diffs and SHALL drop answers of a checkout or filter left behind

### S5: commit dialog (P1)

Commit and push from one dialog.

**Acceptance Criteria**

29. WHEN Commit is pressed in the header THEN the system SHALL show the dialog with branch, totals, message, Generate, the checkbox with the file count and the three actions (`evidence/refs/11.png`)
30. WHILE "Include unstaged changes" is off, the system SHALL list every changed file with a checkbox, staged ones checked, adding rows as the list scrolls, and SHALL commit exactly the checked files
31. WHEN Commit, Commit and push or Push is used THEN the system SHALL call commit and push in that order, close on success with a toast, and on a push failure after a commit keep the dialog with the reason
32. WHILE the message is empty the system SHALL keep Commit and Commit and push disabled; WHEN Generate is pressed it SHALL write the generated message into the box for the person to commit; a failed generation SHALL leave the box empty with the error and commit nothing
33. WHILE an action of the dialog runs, the system SHALL disable the actions and refuse to close

### S6: graph dialog (P2)

The graph is a table in a dialog.

**Acceptance Criteria**

34. WHEN the graph button is pressed THEN the system SHALL show the Git Graph dialog with the columns Graph, Description, Date, Author, Commit, ref chips, the `HEAD` row highlighted and its own scroll (`evidence/refs/10.png`)
35. WHEN a graph row is used THEN the system SHALL show details, and from the panel offer View diff, copies, Revert and Cherry-pick; filter, refresh and Load more (to 1000) SHALL work
36. WHEN the footer branch selector opens its graph THEN the system SHALL show the same table, read-only

### S7: file actions and line comments (P2)

Changes reach the conversation and the computer.

**Acceptance Criteria**

37. WHEN the file menu is opened THEN the system SHALL show its rows in the specified order, hiding or disabling as specified (`evidence/refs/13.png`)
38. WHEN Attach as context or Ask in side conversation is used THEN the system SHALL put the `@path` reference in the current or the new side composer
39. WHEN Open file, Open in, Show in file manager, Copy, Stage, Unstage, Discard or Open diff in tab is used THEN the system SHALL do it on that file; Discard asks first
40. WHEN the `+` of a line is pressed THEN the system SHALL open the box "Line n" with pencil and send (`evidence/refs/6.png`, `evidence/refs/12.png`)
41. WHEN Send or the pencil is used THEN the system SHALL submit `` `path` line n: text `` to the conversation, or add it to the comments chip that goes with the next message

### S8: find, keys, narrow widths and documents (P2)

The panel is usable by keyboard and at 390 px.

**Acceptance Criteria**

42. WHEN Find in changes is used THEN the system SHALL count matches over every file of the filter, move between them expanding files, and say when only opened files were searched
43. WHEN `Ctrl+P`, `Ctrl+Shift+Y` or `Ctrl+F` is pressed with focus in the panel THEN the system SHALL run the panel action and the side panel quick open SHALL NOT run; with focus outside, the panel SHALL ignore them
44. WHEN Go to file is used THEN the system SHALL list the files of the filter in a searchable menu and expand and focus the chosen one
45. WHILE the panel is narrower than 640 or 480 px, the system SHALL apply the narrow rules above
46. The system SHALL have every new text in `en.json` and `pt.json` with the same keys, and no product name of another tool in the UI
47. The system SHALL keep the plugin structure and boundary tests green, and update the READMEs, `plugins/git/AGENTS.md`, `PARITY.md` and `DESIGN.md`

## Out of scope

| Excluded | Why |
| --- | --- |
| Browser validation and screenshots | owner: validates at the end |
| Staging single hunks or lines | not drawn, not asked |
| Force push, pull, fetch, merge, rebase | not drawn, not asked |
| Changes made by shell commands in `Last turn` | the session records file tools only |
| Fixing `package-lock.json` | filed as a BUG |
| The pull-request dialog and button | unchanged |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Filter on first open | Unstaged | first row of the Z-Code menu, checked in `5.png` | n |
| Commits section beside the graph dialog | keep it | drawn in `3.png`; it carries today's History tab | n |
| Header place of the filter and `⋯` | filter after the branch dropdown; `⋯` last, Commit before it | owner fixed list, graph, branch and Commit at the right | n |
| Pencil of the comment box | add to the next message; arrow sends now | the two controls of `12.png` need two meanings | n |
| Partially staged file among chosen files | the whole file is committed, and the dialog says so | git commits paths whole | n |
| Empty message | a commit requires a message; Generate fills the box, the person commits | owner: "5 precisa de mensagem" | y |
| Comparison of All branch changes | merge-base to worktree | the branch's work, committed or not | n |
| Large diff thresholds | 100 files or 5000 lines | none given | n |
| "More settings" content | Group by folder, Hide secrets, Git settings | the submenu is drawn closed | n |
| `Automatic` file position | left when wide, stacked when narrow | the source does not say | n |
| Panel shortcuts in Settings > Keyboard shortcuts | not registered; panel-focus only | registering `Ctrl+P` would conflict with `files.open` and disable both | n |

**Open questions:** the rows marked `n` above; none blocks the build.

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Tell Claude what to change" (`12.png`) | "Tell the agent what to change" | y - AD-001 |
| Menus and header without Stage all, Unstage all, Session history, Stage, Discard, Open diff in tab, worktree and repository selects | those controls added where this plan places them | y - AD-002 |
| Claude Code header without a filter button (`1.png`) | the Z-Code filter dropdown in the header | y - AD-003 |
| Colours, fonts and shapes of the other tools | harness tokens and components | y - AD-004 |

## Owner walkthrough (at the end, by the owner)

1. Open a repository with staged, unstaged, untracked, renamed and deleted files; check the header order and the Large diff chip on a big branch.
2. Each filter, then the file list on the left, on the right and Automatic; Commits: All changes, Uncommitted, one commit, Revert.
3. Expand files, open folds by arrow, side by side, wrap off, hide whitespace, Find, Go to file, the three shortcuts.
4. Comment a line with Send and with the pencil; Attach as context; Ask in side conversation; Open file; Open in; Show in file manager.
5. Commit all with an empty message; commit a chosen subset; Commit and push; Push; a refused push.
6. Graph dialog from the panel and from the footer selector.
7. Light and dark; a narrow panel; a 390 px window; keyboard only.

## Sources

- Owner requirements, verbatim, in the planner page `prompts/git-panel-redesign-planner-k7q2` - binding - "a gente dê um toque lá no side, naquele componente do Git"
- ![1](evidence/refs/1.png) - binding - header, file rows, panel menu
- ![2](evidence/refs/2.png) - binding - File position submenu
- ![3](evidence/refs/3.png) - binding - file list and Commits section
- ![4](evidence/refs/4.png) - binding - filter button
- ![5](evidence/refs/5.png) - binding - filter menu
- ![6](evidence/refs/6.png) - binding - line `+`
- ![7](evidence/refs/7.png) - binding - expanded rows, Open file
- ![8](evidence/refs/8.png) - binding - panel menu
- ![9](evidence/refs/9.png) - binding - header
- ![10](evidence/refs/10.png) - binding - Git Graph dialog
- ![11](evidence/refs/11.png) - binding - commit dialog
- ![12](evidence/refs/12.png) - binding - comment box
- ![13](evidence/refs/13.png) - binding - file menu
- ![14](evidence/refs/14.png) - binding - unified diff and folds

## Skills for this work

In this order, repository first: `workdocs/ai/skills/` `harness-ui-components`, `harness-ui`,
`harness-plugin`, `harness-settings`, `decaf-angular-styling`, `decaf-angular-component`,
`decaf-code-smells`, `decaf-angular-testing`; then `spec-lean`, `frontend-design`, `angular`,
`accessibility-audit`.
