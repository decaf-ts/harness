# Review round 1 — workspace-files-tab-parity

**Head reviewed:** `db5896c6` (fix round 1) + `43bd473d` (fix evidence/docs) + reviewer doc-only `7a0f6646`.
Scratch copy: `/tmp/claude-1000/s/495706334736/scratchpad/files-review-r1.UZXEiN` (`git archive` of HEAD, isolated `node_modules` with local plugin links, built root lib + files + open-with). Own servers on 46511/46512, own `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM, fixture open-with desktop apps (`/bin/true`), temporary workspace.

## Suites at the head

| Suite | Result |
| --- | --- |
| `tests/unit/plugins/{files,open-with}` | 18 suites / 82 tests pass |
| 9 files integration suites | 9 suites / 21 tests pass |
| `Run fe` files + right-panel + root-shell | 7 files / 71 tests pass (files 43, right-panel + root-shell 28) |
| `tsc -p plugins/files/tsconfig.json --noEmit`, `tsc -p plugins/open-with/tsconfig.json --noEmit`, `eslint` on `open.ts` and `OpenWithService.ts` (reviewer doc commit) | exit 0 |

## Probes rerun at the head

### 1. Download race (8 s each, 12 concurrent GETs, separate toggler, 46511)

- **Final-component swap** (`race.txt` alternate regular file / symlink to `outside/secret.txt`: file-swap, 24,247 attempts): **0 escaped**, 116 safe, 10,797 denied, 13,334 missing, 0 other. Fixed.
- **Parent-directory swap** (`pdir` alternate real directory containing `target.txt` / symlink to `outside` containing `target.txt`; request `pdir/target.txt`, 23,730 attempts): **986 escaped** (status 200, `prefix: "OUTSIDE-PARENT-SECRET\n"`, `len: 22`, `disposition: attachment; filename="target.txt"; filename*=UTF-8''pdir%2Ftarget.txt`), 1,534 safe, 12,417 denied, 8,793 missing, 0 other. Reproduced twice (814/23,239 first run, 986/23,730 second).

**Refusing — Blocker: download confinement still escapes through a swapped parent directory.**
`plugins/files/src/backend/services/FileOpenService.ts:342` opens the lexical path with `O_NOFOLLOW`, which protects only the final component; a parent component that is a symlink outside the workspace is followed. The post-open proof at `:376-390` re-walks the mutable path: `realpath(lexical)` can run while the parent is the real directory (so `canonical` is the inside path and `insideRoot` passes), then `stat(canonical)` at `:390` can run after the parent is swapped back to the outside symlink, so the fresh `dev`/`ino` matches the handle that was opened through the symlink. To prove confinement, the opened descriptor itself must be checked (e.g. canonical path of `/proc/self/fd/<fd>`, or a directory-fd `openat` walk with `O_DIRECTORY | O_NOFOLLOW` on each segment), not a path that can be re-resolved after the check. Expected: escaped 0 for both swaps; no bytes of the outside file.

### 2. Ctrl+P / Meta+P (live, 1440 px, right 320)

- Terminal focused: capture listener saw `defaultPrevented: true` at TEXTAREA, bubble empty; active tab `Files`, one Files tab, search input focused. Fixed.
- Open modal: production modal markup (`[role="presentation"] > [role="dialog"][aria-modal="true"]`, focus inside) — event reached capture and bubble with `defaultPrevented: false`; active tab and focus unchanged, no request. Native `<dialog open>` dispatched event also `defaultPrevented: false`. Hidden (`[hidden]`) modal did not block: `defaultPrevented: true`, search focused. Correct.
- After destroy: clicked Home (`aria-label="Home"`, SPA route to `/home`); right panel absent, `Control+P` event recorded `defaultPrevented: false`, no Files tabs. Correct.

### 3. Escape in search settings (live)

Search open with query, settings open, focus on "Close search settings", Escape → settings closed, focus on the settings toggle (`activeTag: BUTTON`, `activeTestid: workspace-files-search-settings-toggle`, `activeIsToggle: true`, `inFiles: true`, `onBody: false`). Close button click also leaves focus on the toggle; search-text Escape keeps focus in the input. Fixed.

### 4. Object URLs after Download and Save-as (live, Chromium)

- Download `README.md`: 1 URL created and revoked (`allRevoked: true`), suggested filename `README.md`, downloaded content `# readme\n`.
- Save-as fallback (removed `showSaveFilePicker` since it exists in this headless Chromium): 1 more created and revoked (`allRevoked: true`), filename `README.md`, content `# readme\n`. Fixed. (Only Chromium verified; next-turn revoke in other browsers not checked.)

## Other round-1 changes

- `readSseStream` error text now `Stream rejected with status <n>`; status still attached. Matches the note.
- Fill-width overlay close control `workspace-files-tree-close` + `closeTree` in en/pt; component spec covers it.
- O_NOFOLLOW refuses a final symlink even one pointing inside the workspace — flagged decision, sound (rows for symlinks are non-openable; direct API call answers 403).
- Open/launch-path re-check before spawn and documented residual check-to-open window in the external opener — sound and documented.
- `workspace-files-tree-close` / `closeTree` keys — sound.

## Documentation fixes (reviewer commit `7a0f6646`)

- DOC FIXED: `plugins/files/src/backend/open.ts:29-39` - added JSDoc for the newly exported `insideRoot` helper.
- DOC FIXED: `plugins/open-with/src/backend/services/OpenWithService.ts:425-433` - `launchPath` JSDoc now documents the post-discovery re-check and the 403 on a changed target.

## Token report

- reviewer token counts: not available

CHANGES REQUESTED
STATUS: DONE
