# Git plugin checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p plugins/git/tsconfig.json --noEmit; npx tsc -p plugins/files/tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint --no-error-on-unmatched-pattern plugins/git/src plugins/files/src src/ui/harness/right-panel src/ui/harness/workspaces src/ui/agent/components/chat-artifact-diff src/ui/harness/shell src/frontend/src/app/plugins src/frontend/src/app/components/shell
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/plugins/git tests/unit/server/boot-config.test.ts tests/unit/structure --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/git-read.test.ts tests/integration/server/git-write.test.ts tests/integration/server/git-branches.test.ts tests/integration/server/git-commit-message.test.ts tests/integration/server/git-preview.test.ts tests/integration/server/git-plugin.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'
Run host: NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.spec.ts' '../ui/harness/workspaces/workspace.service.spec.ts' '../ui/agent/components/chat-artifact-diff/*.spec.ts' '../ui/harness/shell/resize-handle/*.spec.ts' 'src/app/components/shell/**/*.spec.ts' 'src/app/plugins/*.spec.ts' 'src/app/pages/settings/*.spec.ts' '../ui/harness/modal/**/*.spec.ts'
Plan: workdocs/ai/specs/features/git-plugin/plan.md

Before `Run integration`: `npm --prefix plugins/git run build` and `npm --prefix plugins/files run build`. Test titles start with the check id. Tests use real temporary repositories.

39 checks in 12 slices · 8 one-way doors · 1 open (states to confirm, stops nothing)

## Checks

### K1 - Package and contracts

**C1** - `resolveEnabledPlugins([], [])` contains `@decaf-ts/harness-git`; the manifest has id `git` and the six defaults of door 7; `worktreesPath` `../x` and blank are refused (AC 1)
Proof: run unit | ✓ C1 the git plugin is on by default with its own defaults

**C2** - `plugins/git/src/ui` imports neither `backend` nor another plugin; files imports `@decaf-ts/harness-git/shared` as types only; `build:plugins` builds git before files (AC 31)
Proof: run unit | ✓ C2 git and files keep their boundaries

### B1 - Runner and reads

**C3** - The child gets no inherited `GIT_*`: with `GIT_DIR`, `GIT_WORK_TREE` and `GIT_INDEX_FILE` of another repository set, status reads the workspace; the argument list never goes through a shell (AC 2)
Proof: run unit | ✓ C3 inherited git variables never redirect a command

**C4** - A repository with `diff.external`, a text conversion, `core.fsmonitor` and hooks that each write a marker: status, diff, commit-diff, show, blame, log and graph leave no marker (AC 2)
Proof: run unit | ✓ C4 reads run no program of the repository

**C5** - Output over 8388608 bytes: diff answers `413`; status keeps complete records and says `truncated`; 2001 entries give 2000 and `truncated`; a command over the time answers `503` and its process is gone; stopping the plugin ends running commands (AC 2)
Proof: run unit | ✓ C5 output and time limits hold

**C6** - `repo` and `worktree` outside the lists of git answer `400` on a read and on discard, with no command run; no `repo` in a folder of two repositories reads the first (AC 3)
Proof: run integration | ✓ C6 an unlisted repository or checkout is refused

**C7** - `/etc/passwd`, `../x`, NUL, 4097 characters, `--output=x` as hash, `HEAD~1` and `main:x` as rev answer `400`; a file named `:(top)x` is staged as that file (AC 4)
Proof: run integration | ✓ C7 paths hashes and revisions are validated

**C8** - `status` parses renames, copies, untracked folders, spaces, accents, numstat and binary files, ahead and behind, no upstream, no commit yet; no repository gives `isRepo: false` (AC 6)
Proof: run unit | ✓ C8 status reads every kind of entry

**C9** - Each read route answers the shape and each status of the Surface table; a non-loopback peer reads, a missing token gets `401` (AC 3, AC 4)
Proof: run integration | ✓ C9 read routes answer their contract

**C10** - `marks` gives the seven codes, `lines` joins staged and unstaged changes, `blame` gives author, date and subject or `null`; paths are right when the workspace is a folder inside the repository (AC 31)
Proof: run integration | ✓ C10 marks lines and blame are relative to the workspace

### B2 - Writes

**C11** - Stage and unstage one file and all, commit, discard, revert and cherry-pick change the repository; a commit runs a `pre-commit` hook, and a hook that fails answers `502` with its text and leaves the index; a message starting with `-` is a message (AC 8, AC 9)
Proof: run integration | ✓ C11 writes change the repository and commits run hooks

**C12** - Every Change route answers `403` to a non-loopback peer before the workspace is looked up, and each other status of its row (AC 8)
Proof: run integration | ✓ C12 changes are local only

### B3 - Branches, worktrees, events

**C13** - Switch refuses, with the fixed code and without changing `HEAD`: conflicts, merge in progress, branch in another worktree, tracked and untracked files that would be overwritten (two names and the count), unknown branch, invalid name (AC 21)
Proof: run integration | ✓ C13 a guarded switch refuses with stable codes

**C14** - Create branch makes it from the current commit and switches; an existing name and an invalid one are refused (AC 20)
Proof: run integration | ✓ C14 a branch is created from the current commit

**C15** - Worktree add creates `wt/<name>` in the relative folder and one `.gitignore` line, not two on a second run; an absolute path uses a folder per repository and leaves `.gitignore`; `origin/HEAD` without a remote uses `HEAD` (AC 22)
Proof: run integration | ✓ C15 worktrees are created in the configured folder

**C16** - Worktree remove refuses the main checkout, an unmanaged path, a link to one, and one that would lose something `acceptLosses` does not name; the branch goes only when asked and only with prefix `wt/` (AC 23)
Proof: run integration | ✓ C16 only managed worktrees are removed

**C17** - `events` sends `ready`, then `change` after a branch switched, a commit and a worktree added from a shell, with the poll time shortened by a seam; the last reader stops the poll; polls never overlap (AC 25)
Proof: run integration | ✓ C17 outside changes reach the stream

**C18** - `git_worktree` exists only while `agentTool` is on, without a restart; create registers the workspace and remove unregisters it; read-only mode refuses create and remove as `fs_write` does (AC 27)
Proof: run integration | ✓ C18 the worktree tool follows its setting and the sandbox

### B4 - Commit message

**C19** - The cases: staged, unstaged, untracked, 12000-character cut, model chosen, `403` with neither git nor model run, `400`, `503`, `502` (AC 12)
Proof: run integration | ✓ C19 the message comes from the pending changes

**C38** - With a token configured: `preview` needs it, the address it gives does not; a page and its `./style.css`, `img/x.png` and `../shared/a.js` load with the headers of door 8. `400`, `403` for `..` (plain and encoded) and for a link that leaves the workspace, `404` for a wrong ticket, the ticket of a stopped plugin and the oldest of 65, `413` over the limit. `/git-preview/../sessions` and each spelling of it still ask for the token (AC 17)
Proof: run integration | ✓ C38 the preview address serves a page with its folder and nothing else

### P1 - Panels of plugins that are off

**C20** - An entry whose plugin is off has a dimmed card with one control, "Enable to use", whose accessible name also has the entry and the settings; the card, its shortcut and `requestRightPanelEntry` open nothing; not known yet counts as on (AC 29)
Proof: run host | ✓ [C20] a card of a plugin that is off does not open

**C21** - For `git`, `files`, `browser` and `terminal`: turning the plugin off and on through the server changes the card without a reload; an open tab stays (AC 30)
Proof: browser - "Live walk" in `REPORT.md`

### D1 - Diff, preview, diff tab

**C22** - The rows of the patch: added, removed, changed words, folds between hunks, renames, new, deleted and binary files, untracked file as added, no newline at the end (AC 14)
Proof: run fe | ✓ C22 a patch becomes rows and folds

**C23** - `DcfChatArtifactDiffComponent` numbers from the given first lines, hides its header and draws a line through a given template; without the new inputs its DOM and its present tests do not change (AC 14)
Proof: run host | ✓ C23 the shared diff takes first lines and a line template
Proof: run fe | ✓ C23 a fold between hunks loads its lines or says unavailable

**C39** - Every known extension gives its tokens on one sample line each; a comment opened in one line keeps its colour in the next lines, and in the first line of a fold that was opened (AC 14)
Proof: run fe | ✓ C39 the diff colours each known language and long comments

**C24** - Source files start open; tests, documents and generated files closed; the requested side empty shows the other (AC 14)
Proof: run fe | ✓ C24 files open by their kind

**C25** - A click on a changed file opens the preview at the bottom of the same tab, marks the row, and asks the host for no tab and no split; a second click changes its content; close brings the history back. With the moved resize handle, whose spec moves unchanged, the pane opens at 300, moves 24 by arrow key, stays between 140 and 70 % of the window, and closes; the side and the height go to the saved state of the tab and come back from it (AC 13)
Proof: run fe | ✓ C25 the preview is resized by keyboard and pointer

**C26** - Only the arrow "Open in a diff tab" of the preview splits the panel and opens the change in the lower pane, with the title of the change; a second change joins that pane; the same change again activates it (AC 15)
Proof: run host | ✓ C26 a diff opens in the lower pane

### L1 - Git lens

**C27** - Sections in the order of AC 5 and the screens table, the Worktree select with branch, folder and count only with linked worktrees, "Unstage all" and "Stage all", counts of folders, one button per row, a file in both bands, folded folders, every state line of AC 6 (AC 5, AC 6)
Proof: run fe | ✓ C27 the git lens draws status in bands and folders

**C28** - 2000 ms status, worktrees each 15th; the only dirty linked worktree is picked until the user chooses; after a choice a late answer of the old one is dropped and its rows are gone (AC 7)
Proof: run fe | ✓ C28 the git lens polls and never mixes checkouts

**C29** - By gesture: stage, unstage, both "all", commit by button and by Ctrl+Enter, failed commit keeps the message, branch select without a question and its refusal text, Generate fills the field and does not commit (AC 8, AC 10, AC 12)
Proof: run fe | ✓ C29 the git lens acts by its controls

**C30** - Discard, Revert and Cherry-pick call `presentModalConfirm` with the fixed texts; dismissed runs nothing, confirmed runs one request; the file menu has the order of AC 9, Unstage on a staged row; no Discard on an untracked file; "Open editor" only with files on and inside the workspace (AC 9)
Proof: run fe | ✓ C30 destructive actions ask with the decaf confirmation

**C31** - History pages of 20; graph rails for a line, a branch, a merge and an octopus, filter, pages of 100 to 1000, copy of the hash (AC 11, AC 24)
Proof: run fe | ✓ C31 history and graph page through commits

### L2 - Session lens

**C32** - From events of a real session log: `fs_read`, `fs_write`, `fs_edit`, `str_replace`, `apply_patch` of two files, a failure and a running call give the rows, filters and order of AC 16; an ordinary edit with a secret shows `[REDACTED]` until the toggle, and the choice survives a reload; the count of operations reaches the tab, nothing for zero; the HTML frame has its sandbox and the address of door 8, a PDF goes into a typed blob; all with the files plugin off (AC 16, AC 17)
Proof: run fe | ✓ C32 session operations are listed and masked

### F1 - Branch below the chat, X1 - settings

**C33** - Seat: selector with git on, today's label with git off, nothing without a repository, for a new and a running session; the present footer tests pass (AC 18)
Proof: run host | ✓ C33 the footer shows the branch seat with git on, the label with git off and nothing without a repository

**C34** - By gesture: open, search, switch with success text and close after 900 ms, each refusal text, create branch, session in a worktree with rollback when registering fails, remove with and without the branch, a dirty one asks in its row and only then is forced; Escape leaves the graph and the manager open and closes the two forms; one stream for two tabs (AC 19 to AC 25)
Proof: run fe | ✓ C34 opens, searches, switches with the success text, and switches again after a refusal

**C35** - New session with `autoIsolate` on opens in a new worktree; off, already in one, no repository and a failed creation start as today (AC 26)
Proof: run host | ✓ C35 a new session is isolated by the setting

**C36** - The settings section saves each field, keeps a stored model that left the list, hides the model while the switch is off, and has the switch that turns the plugin on as the other sections do; it is the decorated model `GitSettings` drawn by the renderer (AC 28)
Proof: run host | ✓ C36 git settings save their fields

### W1 - Together

**C37** - The live walk of the plugin, every step, checked for each screen: kind, content, place and order of the controls, look of our theme; no dialog and no dropdown in `plugins/git/src/ui` besides those of AC 32; no component outside the list of the plan; both languages, keyboard, widths and palettes of AC 33 (AC 32, AC 33)
Proof: walk - "Live walk" in `REPORT.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| read routes (16) | `/status` C9 · `/marks` C9 · `/lines` C9 · `/blame` C9 · `/diff` C9 · `/commit-diff` C9 · `/show` C9 · `/file` C9 · `/branches` C9 · `/log` C9 · `/graph` C9 · `/worktrees` C9 · `/config` C9 · `/events` C17 · `/suggest` C19 · `/preview` C38 | - |
| public address statuses (5) | `200` C38 · `400` C38 · `403` C38 · `404` C38 · `413` C38 | - |
| read statuses (8) | `200` C9 · `400` C9 · `401` C9 · `403` C9 · `404` C9 · `502` C9 · `413` C5 · `503` C5 | - |
| change routes (11) | `/stage` C11 · `/unstage` C11 · `/commit` C11 · `/discard` C11 · `/revert` C11 · `/cherry-pick` C11 · `/switch` C13 · `/create-branch` C14 · `/worktree-add` C15 · `/worktree-remove` C16 · `/suggest` C19 | - |
| change statuses (7) | `201` C11 · `502` C11 · `400` C12 · `401` C12 · `403` C12 · `404` C12 · `503` C5 | - |
| refusal codes (15) | `conflicts-present` C13 · `operation-in-progress` C13 · `branch-in-other-worktree` C13 · `tracked-changes-would-be-overwritten` C13 · `untracked-changes-would-be-overwritten` C13 · `target-branch-not-found` C13 · `invalid-branch-name` C13 · `internal` C13 · `branch-already-exists` C14 · `invalid-worktree-name` C15 · `worktree-already-exists` C15 · `base-ref-not-found` C15 · `worktree-dirty` C16 · `worktree-not-found` C16 · `worktree-is-main` C16 | - |
| doors (8) | 1 C9 · 2 C26 · 3 C3 · 4 C33 · 5 C20 · 6 C35 · 7 C1 · 8 C38 | - |
| plugins behind a card (4) | `git` C21 · `files` C21 · `browser` C21 · `terminal` C21 | - |
| existing behaviour touched (4) | right panel C20 · footer label C33 · new session C35 · chat diff C23 | - |
| startup lists (3) | default plugins C1 · build order C2 · frontend paths C2 | - |

## Swept

- validation: C7, C13
- failure modes: C5, C11, C34
- idempotency: C15
- authorization: C12, C38
- concurrency: C17, C28
- data lifecycle: C16
- dependency failure: C19, C5
- state transitions: C21, C28
- observability: existing - services log through `logCtx`, without paths content or messages

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none
