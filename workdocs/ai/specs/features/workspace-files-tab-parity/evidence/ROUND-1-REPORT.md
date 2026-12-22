# Workspace files tab parity — fix round 1 report

**Head at fix:** `db5896c6` (`DECAF-895 fix(files): harden download, Mod+P, settings focus and download URLs`). Branch `spec/terminal-plugin-owned-ui`, in place; nothing pushed. The previous baseline review is `evidence/REVIEW.md`.

## Refusing findings fixed

Each finding got a failing regression test first, observed red on the old code, then the fix and a green rerun.

### 1. Download confinement race (`FileOpenService.download`; open/launch-path re-check)

- **Red first:** `tests/integration/server/files-workspace-download.test.ts` race test failed on the old build with `escaped: 34` in 1.8 s (old code used `realpath` then plain `open`). The open-with launch-path re-check test then failed on the old code (the promise resolved with `{ opened: true }` after a discovery-time swap).
- **Fix:** `FileOpenService.download` validates the relative path/lexical escape, then opens the target with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` before reading anything. It requires a regular file, freshly re-resolves the canonical workspace root and target, checks the canonical target is inside the canonical root, and compares the opened handle's `dev` and `ino` with a fresh `stat` of that canonical path. Only after that proof does it read the size (`files.download.maxBytes`, 413), create the stream and return bytes. `ELOOP`/`EMLINK`/`EACCES`/`EPERM`, a missing/swapped post-open canonical path, an outside canonical path, a non-regular file and a dev/ino mismatch all refuse with 403 (or 400 for a directory/non-regular path) and no bytes; missing before open remains 404.
- **Open and launch-path:** `FileOpenService.open` re-resolves the canonical target right before the launch and refuses a changed path/kind with 403. `OpenWithService.launchPath` re-resolves `realpath(workspace.path)` and `realpath(resolve(root, path))` after discovery, re-checks the root confinement and regular file/directory type, and compares root, canonical path and kind with the first resolution right before `buildLaunchSpec`/spawn; a change answers 403. The canonical path confirmed by that check is passed to the launch spec.
- **Window left:** another program opens the path after spawn. The final check-to-open window (a process swapping a link after our last `realpath`/`stat` but before/while the external application opens the passed path) remains because `xdg-open`/`open`/desktop applications take a path string, not an open descriptor. Closing it would need handing the opener an open descriptor path (for example `/proc/self/fd/N`) or opening the file in a helper, which is not portable; the external program owns the final open.
- **Live race (8 s):** reviewer's pattern rerun on a scratch copy of fixed HEAD: 12 concurrent GETs over 8 s, separate toggler child alternating `race.txt` regular/symlink to the outside secret: **23,593 attempts, 0 escaped, 0 leaked on error**, 7,686 denied (403), 15,907 missing (404); `evidence/round1-race-download.json` and `round1-race-download.cjs`.

### 2. Ctrl+P/Meta+P with the terminal focused

- **Red first:** three right-panel spec cases failed on old code: a focused child stopping propagation (`defaultPrevented` false and no request), and open modal cases where the old listener still stole/prevented the key.
- **Fix:** `HarnessRightPanelComponent` registers a document `keydown` listener in the **capture** phase (removed in `DestroyRef.onDestroy`) instead of a bubble `@HostListener`. `handleModP` runs before xterm or any descendant can stop propagation, ignores Shift/Alt, ignores while a visible modal dialog is open (`[role="dialog"][aria-modal="true"]`, `dialog[open]`, hidden/closed popovers skipped, `checkVisibility`/`:popover-open` respected), then prevents the browser print dialog and requests `files.panel` with a new `focusRequest`. Existing Shift/Alt and one-tab behavior is preserved.
- **Live:** with Terminal tab active and the xterm helper textarea focused, `Control+P` had capture `defaultPrevented: true`, no bubble event, active tab returned to Files (one Files tab), and the search input received focus; `evidence/round1-ctrlp-terminal.png`.

### 3. Escape from the search settings panel focused `<body>`

- **Red first:** the new component spec expected focus on the settings toggle or search field and failed with `BODY` on old code.
- **Fix:** `handleCloseSearchSettings` now calls `focusAfterSearchSettingsClose()`, which focuses the settings toggle button (or the search field when the toggle is absent) when the panel closes, including Escape and the close control. No focus falls to the document body.
- **Live:** Escape from the focused close button closed the panel and focused `workspace-files-search-settings-toggle` inside the component; `evidence/round1-settings-escape-focus.png`.

### 4. Download and Save-as fallback object URLs never revoked

- **Red first:** the new C22 assertions expected `revokedUrls` to contain the Download blob URL and the Save-as fallback URL and failed with no revocation.
- **Fix:** `triggerDownload` schedules `revokeObjectUrl(url)` on the next turn after `anchor.click()`/removal. `saveFileAs` uses that same fallback when `showSaveFilePicker` is unavailable, so both paths revoke their URL; image URLs remain revoked on replace/close/switch/destroy.
- **Live:** Download `README.md` created and revoked one blob URL; Save-as fallback created and revoked a second blob URL; `evidence/round1-live-results.json`.

### Notes

- `readSseStream` now reports `Stream rejected with status <n>` instead of the workflow-specific text; status remains attached.
- Fill-width (320 px) tree overlay now has a visible close control in the tree toolbar (`workspace-files-tree-close`, icon `x`, `harness.workspaces.files.closeTree` in en/pt), shown only while a file is open at fill layout; it hides the overlay without opening another row. Live: one visible control, tree pane hidden and file view still visible after click; `evidence/round1-overlay-close-320.png`.

## Proofs

`PATH="$PWD/node_modules/.bin:$PATH" python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` at `db5896c6`:

```text
**HEAD**: db5896c6
**Tree**: dirty - neighbour-lane uncommitted files (api.pid, harness/, hooks-parity evidence and others)
**Shell**: /bin/sh
**Result**: 51 pass, 0 fail
```

Counts in that run: `Run unit` 18 suites / 82 tests; `Run integration` 9 suites / 21 tests; `Run fe` 5 files / 43 tests; `Run host` 6 files / 63 tests; `Run standards` 8 suites / 47 tests; `Run structure` `STRUCTURE OK`; all five Build `tsc` commands and `eslint` pass (`PATH` prefix uses local TypeScript 6.0.3 instead of the global 5.8.3). `proofs.md` is refreshed at this HEAD.

## Live run cleanup and evidence

Scratch copy built from fixed HEAD (`git archive HEAD`, `node_modules` and `src/frontend/node_modules` linked with `ln -sfn`, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, own ports, mock LLM, files + open-with plugins); servers stopped by PID and the copy deleted with `node_modules/.bin/rimraf`. New evidence: `round1-race-download.cjs`, `round1-race-download.json`, `round1-live-fix.cjs`, `round1-live-results.json`, `round1-ctrlp-terminal.png`, `round1-settings-escape-focus.png`, `round1-overlay-close-320.png`. `REVIEW.md` and its review-head screenshots plus `review-head-race-download.json` (no machine paths/ports) are committed; `review-head-results.json` and `review-head-watcher.txt` were left untracked because they carry scratch absolute paths/local ports/blob URLs.

## Commits

| Commit | Subject |
| --- | --- |
| `db5896c6` | `DECAF-895 fix(files): harden download, Mod+P, settings focus and download URLs` |
| follow-up docs commit | `DECAF-895 docs(files): record fix round 1 review evidence and report` |

(Failing tests, fixes, docs and i18n are in `db5896c6`; this report, `REVIEW.md`, safe review-head files, round-1 evidence and refreshed `proofs.md` are in the docs commit.)

## Flagged decisions

- Download opens the lexical path with `O_NOFOLLOW`, so a final symlink (even one pointing inside the workspace) is refused with 403; tree rows for symlinks are already non-openable, and the post-open dev/ino proof is the security boundary.
- Open/launch-path pass the freshly confirmed canonical path and re-check immediately before spawn; the residual check-to-open window in the external program is documented above.
- `workspace-files-tree-close` and `closeTree` are added under `harness.workspaces.files.*` in both catalogues.

## Documented symbols

- `plugins/files/src/backend/open.ts`: `insideRoot` exported for the post-open proof.
- `FileOpenService.open` / `.download`: re-check and `O_NOFOLLOW | O_NONBLOCK` + dev/ino verification behavior in JSDoc.
- `OpenWithService.launchPath`: post-discovery canonical re-check before launch.
- `HarnessRightPanelComponent`: capture-phase `onDocumentKeydown`, `handleModP` modal guard, listener cleanup.
- Component: `workspace-files-tree-close`, `harness.workspaces.files.closeTree`; `focusAfterSearchSettingsClose`; next-turn object-URL revocation.

## Tokens

- implementer (fix round 1): not available (no token estimate; usage unavailable in this environment)

STATUS: DONE
