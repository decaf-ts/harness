# Git side panel redesign checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run lint`
Run server: `npx vitest run tests/integration/server/git-changes.test.ts tests/integration/server/git-commit-push.test.ts tests/integration/server/git-plugin.test.ts tests/integration/server/git-read.test.ts tests/integration/server/git-write.test.ts tests/integration/server/git-commit-message.test.ts tests/unit/structure/remote-policy.test.ts --reporter=verbose`
Run ui: `node bin/plugin-list.mjs && cd src/frontend && npx ng test harness-client --watch=false --reporters=verbose --include='../../../plugins/git/src/ui/**/*.spec.ts' --include='../../../plugins/core/src/ui/components/menu/*.spec.ts' --include='../../../plugins/core/src/ui/components/artifact-diff/*.spec.ts' --include='../../../plugins/chat/src/ui/services/insertions.spec.ts' --include='../../../plugins/workspaces/src/ui/services/side-conversation.spec.ts'`
Plan: `.specs` decisions in `.specs/STATE.md`; plan in `plan.md`

48 checks in 8 slices · 5 one-way doors · 11 open defaults, of which 0 block

Test titles carry the tag `[GP-C<n>]`, which is what each proof selects. A proof line that the runner prints in another shape is fixed in the `Run` line, never in the claim.

## Checks

### S1 - server reads and writes

**C1** - Branch-changes lists merge-base-to-worktree files with letters, counts and commitCount; base order origin/HEAD, main, master; no base and unborn repository answer base null with 200 (AC 1)
Proof: run server | ✓ [GP-C1]

**C2** - Diff honours base, from (rename) and whitespace=ignore, commit-diff honours whitespace=ignore, and base=--output=x answers 400 (AC 2)
Proof: run server | ✓ [GP-C2]

**C3** - Commit with includeUnstaged commits untracked too; with paths commits exactly those (rename sources included) and keeps other staged files staged; a set equal to the staged set and a message-only body commit the index (AC 3)
Proof: run server | ✓ [GP-C3]

**C4** - Commit answers 400 and changes nothing for empty, over 2000, over 131072 bytes, unchanged, unsafe or contradictory paths (AC 4)
Proof: run server | ✓ [GP-C4]

**C5** - Push to a bare remote sets the upstream and never forces; detached, no-remote and a remote ahead answer ok false with their codes; GET push reports branch, remote, upstream, ahead and blocked (AC 5)
Proof: run server | ✓ [GP-C5]

**C6** - A non-loopback peer gets 403 from push, commit and view-options POSTs, and the device policy lists GET branch-changes and GET push and none of the new POSTs (AC 6)
Proof: run server | ✓ [GP-C6]

**C7** - Suggest with includeUnstaged or paths builds the prompt from exactly those changes (AC 7)
Proof: run server | ✓ [GP-C7]

**C8** - View options persist with defaults false, true, false, false, left, false, appear in GET config, survive PUT /git/settings, and an unknown field or value answers 400 (AC 8)
Proof: run server | ✓ [GP-C8]

### S2 - shared primitives

**C9** - A menu item with hint draws it muted at the row end, as in evidence/refs/1.png (AC 9)
Proof: run ui | ✓ [GP-C9]

**C10** - The artifact diff draws split columns, unwrapped lines, and a named + with a slot under the line as in evidence/refs/6.png and evidence/refs/12.png; without the new inputs its DOM is unchanged (AC 10)
Proof: run ui | ✓ [GP-C10]

**C11** - Submit sends the text through the chat on screen, queued while running, keeping the draft, and returns false with no chat (AC 11)
Proof: run ui | ✓ [GP-C11]

**C12** - OpenSideConversation shows a new focused conversation of the same workspace beside the current one (AC 12)
Proof: run ui | ✓ [GP-C12]

### S3 - header, filters and menu

**C13** - Header controls appear in the order file list, graph, branch, filter, Commit, more, as in evidence/refs/1.png and evidence/refs/9.png (AC 13)
Proof: run ui | ✓ [GP-C13]

**C14** - The branch dropdown reads base then branch as in evidence/refs/1.png and switches the branch (AC 14)
Proof: run ui | ✓ [GP-C14]

**C15** - The filter menu shows four rows with one checked, as in evidence/refs/4.png and evidence/refs/5.png, and each filter lists its own files, Last turn only those after the last turn/start (AC 15)
Proof: run ui | ✓ [GP-C15]

**C16** - The panel menu rows, order, hints, marks and disabled rows match evidence/refs/1.png, evidence/refs/8.png and evidence/refs/14.png plus the added rows of the plan (AC 16)
Proof: run ui | ✓ [GP-C16]

**C17** - File position shows Automatic, Left, Right checked as in evidence/refs/2.png and moves the list (AC 17)
Proof: run ui | ✓ [GP-C17]

**C18** - 101 files or 5001 changed lines show Large diff, collapse all rows and disable Expand all; 100 files and 5000 lines do not (chip of evidence/refs/1.png) (AC 18)
Proof: run ui | ✓ [GP-C18]

**C19** - A view option applies at once, posts the change and stays on screen when the post fails (AC 19)
Proof: run ui | ✓ [GP-C19]

**C20** - Session history shows today's list, filters and preview with a back button and keeps the tab count (AC 20)
Proof: run ui | ✓ [GP-C20]

**C21** - Worktree and repository selects appear only with more than one choice and switch the checkout (AC 21)
Proof: run ui | ✓ [GP-C21]

### S4 - file list and diff list

**C22** - A file row shows chevron, icon, name, folder, letter, counts, viewed, open and more, coloured by status, as in evidence/refs/1.png and evidence/refs/7.png (AC 22)
Proof: run ui | ✓ [GP-C22]

**C23** - Expanding a row reads its diff then, not before, and draws folds and both line numbers, as in evidence/refs/7.png and evidence/refs/14.png (AC 23)
Proof: run ui | ✓ [GP-C23]

**C24** - A fold arrow reveals 20 lines on its side and its text reveals all, as in evidence/refs/14.png (AC 24)
Proof: run ui | ✓ [GP-C24]

**C25** - The file list shows files and Commits as in evidence/refs/3.png and pressing a file expands and scrolls to it (AC 25)
Proof: run ui | ✓ [GP-C25]

**C26** - Commits rows switch to all changes, uncommitted and one commit; the menu copies, views, reverts and cherry-picks after confirmation; Load more adds 20 (AC 26)
Proof: run ui | ✓ [GP-C26]

**C27** - A viewed file collapses and dims, survives a remount from saveState and loses the mark when its counts change (AC 27)
Proof: run ui | ✓ [GP-C27]

**C28** - A status change reloads only the changed open diffs and a late answer of a left checkout or filter is dropped (AC 28)
Proof: run ui | ✓ [GP-C28]

### S5 - commit dialog

**C29** - The header Commit opens the dialog with branch, totals, message, Generate, checkbox with file count and three actions, as in evidence/refs/11.png (AC 29)
Proof: run ui | ✓ [GP-C29]

**C30** - With the checkbox off every changed file is listed with staged ones checked, rows grow by 100 on scroll, and commit sends exactly the checked paths (AC 30)
Proof: run ui | ✓ [GP-C30]

**C31** - The three actions call commit then push, close with a toast, and keep the dialog with the reason when push fails after a commit (AC 31)
Proof: run ui | ✓ [GP-C31]

**C32** - With the message empty Commit and Commit and push stay disabled; Generate writes the generated text into the box for the person to commit, and a failed generation leaves it empty with the error and commits nothing (AC 32)
Proof: run ui | ✓ [GP-C32]

**C33** - While an action runs the actions are disabled and the dialog does not close (AC 33)
Proof: run ui | ✓ [GP-C33]

### S6 - graph dialog

**C34** - The graph dialog shows Graph, Description, Date, Author, Commit, ref chips and a highlighted HEAD row, as in evidence/refs/10.png (AC 34)
Proof: run ui | ✓ [GP-C34]

**C35** - A graph row shows details and, from the panel, View diff, copies, Revert and Cherry-pick; filter, refresh and Load more work up to 1000 (AC 35)
Proof: run ui | ✓ [GP-C35]

**C36** - The footer branch selector opens the same table with no row actions (AC 36)
Proof: run ui | ✓ [GP-C36]

### S7 - file actions and line comments

**C37** - The file menu rows, order and hidden or disabled states match evidence/refs/13.png and the plan (AC 37)
Proof: run ui | ✓ [GP-C37]

**C38** - Attach as context adds the @path reference; Ask in side conversation opens one then adds it there, and is absent without the method (AC 38)
Proof: run ui | ✓ [GP-C38]

**C39** - Open file, Open in, Show in file manager, Copy, Stage, Unstage, Discard with confirmation and Open diff in tab act on that file (AC 39)
Proof: run ui | ✓ [GP-C39]

**C40** - The line + opens one box labelled Line n with pencil and send, as in evidence/refs/6.png and evidence/refs/12.png; Escape closes it and focus returns (AC 40)
Proof: run ui | ✓ [GP-C40]

**C41** - Send submits the path, line and text to the conversation and the pencil adds a removable row to the comments chip (AC 41)
Proof: run ui | ✓ [GP-C41]

### S8 - find, keys, narrow widths and documents

**C42** - Find counts matches over every file of the filter, steps through them expanding files, and says when only opened files were searched after a 413 (AC 42)
Proof: run ui | ✓ [GP-C42]

**C43** - Ctrl+P, Ctrl+Shift+Y and Ctrl+F with focus in the panel act and prevent the event; with focus outside they do neither (AC 43)
Proof: run ui | ✓ [GP-C43]

**C44** - Go to file lists the filter's files in a searchable menu and expands and focuses the chosen one (AC 44)
Proof: run ui | ✓ [GP-C44]

**C45** - Below 640 px side by side draws inline and Automatic stacks; below 480 px the list is an overlay and Commit is icon only (AC 45)
Proof: run ui | ✓ [GP-C45]

**C46** - En.json and pt.json of the git plugin hold the same keys and no value names another product (AC 46)
Proof: run ui | ✓ [GP-C46]

**C47** - The plugin structure, settings layout, boundary and remote policy tests pass, and `PARITY.md`, `DESIGN.md`, `plugins/git/README.md` and `plugins/git/AGENTS.md` are all changed to describe the new panel (AC 47)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/git-plugin-structure.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/remote-policy.test.ts`
Proof: `test "$(git diff --name-only b76c9429a -- PARITY.md DESIGN.md plugins/git/README.md plugins/git/AGENTS.md | wc -l)" -eq 4`

**C48** - Regression: the composer, gen-ui diff block, plugin menu users and the diff tab behave as before the change (AC 10)
Proof: `node bin/plugin-list.mjs && cd src/frontend && npx ng test harness-client --watch=false --include='../../../plugins/chat/src/ui/**/*.spec.ts' --include='../../../plugins/gen-ui/src/ui/**/*.spec.ts' --include='../../../plugins/git/src/ui/components/diff/*.spec.ts'`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /branch-changes` statuses (4) | 200 C1 · 401 C1 · 404 C1 · 502 C1 | - |
| `GET /diff` statuses (5) | 200 C2 · 400 C2 · 401 C2 · 404 C2 · 413 C2 | - |
| `GET /commit-diff` statuses (5) | 200 C2 · 400 C2 · 401 C2 · 404 C2 · 413 C2 | - |
| `GET /push` statuses (3) | 200 C5 · 401 C5 · 404 C5 | - |
| `POST /push` statuses (4) | 200 C5 · 401 C6 · 403 C6 · 404 C5 | - |
| `POST /commit` statuses (6) | 200 C3 · 400 C4 · 401 C6 · 403 C6 · 404 C3 · 502 C3 | - |
| `POST /suggest` statuses (6) | 200 C7 · 400 C7 · 401 C7 · 403 C6 · 404 C7 · 502 C7 | - |
| `POST /view-options` statuses (5) | 200 C8 · 400 C8 · 401 C6 · 403 C6 · 404 C8 | - |
| `GET /config` statuses (3) | 200 C8 · 401 C8 · 404 C8 | - |
| push codes (6) | detached C5 · no-remote C5 · behind C5 · push-signed-out C5 · push-refused C5 · push-timeout C5 | - |
| filters (6) | unstaged C15 · staged C15 · branch C15 · last turn C15 · uncommitted C26 · commit C26 | - |
| view option fields (6) | diffSideBySide C8 · diffWrap C8 · diffHideWhitespace C8 · fileListOpen C8 · fileListPosition C8 · fileTree C8 | - |
| doors (5) | commit paths C3 · push C5 · view options C8 · composer and side conversation C11 · optional open-in-app peer C47 | - |
| panel menu rows (14) | go to file C44 · show file list C16 · file position C17 · find C42 · collapse C16 · expand C18 · side by side C19 · wrap C19 · whitespace C19 · more settings C16 · stage all C16 · unstage all C16 · session history C20 · reload C16 | - |
| file menu rows (11) | attach C38 · side conversation C38 · copy C39 · viewed C27 · open file C39 · open in C39 · file manager C39 · stage C39 · unstage C39 · discard C39 · diff tab C39 | - |
| capability inventory (14) | session list C20 · reload C16 · worktree and repository C21 · branch C14 · commit and generate C29 · staged and unstaged C15 · stage all C16 · folder tree C16 · file actions C39 · history C26 · graph C35 · branch upstream C14 · preview features C23 · polling guards C28 | - |
| screenshots (14) | 1 C13 · 2 C17 · 3 C25 · 4 C15 · 5 C15 · 6 C40 · 7 C22 · 8 C16 · 9 C13 · 10 C34 · 11 C29 · 12 C40 · 13 C37 · 14 C23 | - |
| regression consumers (3) | gen-ui diff block C48 · footer branch selector C36 · diff tab C48 | - |

## Swept

- validation: C2, C4, C8
- failure modes: C4, C31, C32
- idempotency: C33
- authorization: C6
- concurrency: C28, C33
- data lifecycle: C8, C27
- dependency failure: C5, C32
- state transitions: C15, C20, C31
- observability: existing - services log through `logCtx` without paths, messages or diffs (`plugins/git/AGENTS.md`)

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** none; the owner walks the screens at the end (plan, Owner walkthrough)
