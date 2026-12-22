# Workspace files tab parity — fix round 2 report

**Head at fix:** `f33b8839` (`DECAF-895 fix(files): prove opened handle for download confinement`). Branch `spec/terminal-plugin-owned-ui`, in place; nothing pushed. The refusing finding is in `evidence/REVIEW-ROUND-1.md` (committed with this report).

## Finding fixed

**Parent directory swapped during download still escaped.** The previous post-open check resolved the lexical path again (`realpath` then `stat`), so a parent directory replaced by a symlink between those resolutions could pass the check while the already-open handle pointed at the outside file.

### Failing tests first (deterministic, seam-based)

Added `downloadSeams` to `FileOpenServiceOptions` (`afterOpen`, `afterResolution`, `openedPath`) so tests swap the parent between the proof steps without timing:

- `C25 download proof refuses a parent swapped around the handle proof` failed on the old code with HTTP 200 and `OUT-PARENT` in the body; after the fix it answers 403 with neither `OUT-PARENT` nor `IN-PARENT`.
- `C25 download fallback without /proc refuses a parent swapped between resolutions` (same fixture with `openedPath` returning `null`) failed on the old code with HTTP 200 and `OUT-PARENT`; after the fix it answers 403 with no file bytes.
- `C25 download proof refuses a file deleted after the open` guards the live-handle requirement (403, no bytes).

### Fix

- `FileOpenService.download` (`plugins/files/src/backend/services/FileOpenService.ts`) still validates the relative/lexical path, opens the lexical target **first** with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, rejects non-regular files and `nlink === 0` (deleted), and never reopens the path to read bytes.
- On Linux it proves the opened handle itself: reads `/proc/self/fd/<fd>` after the open via `readlink`; refuses empty/non-absolute paths and the ` (deleted)` suffix; requires the canonical opened path inside the fresh canonical workspace root; requires a fresh `stat` of that path to be a regular file whose `dev`/`ino` match the handle's `stat`; then serves `handle.createReadStream({ autoClose: true })`. Refusals answer 403 with no bytes; a missing procfs entry (`ENOENT`/`ENOTDIR`) selects the fallback.
- Without `/proc` (non-Linux or Linux without procfs), it keeps the previous check and runs the identical canonical resolution (`realpath` root and target, `insideRoot`, fresh `stat` with `dev`/`ino` match) twice; any difference in root, target, `dev` or `ino` refuses with 403. The weaker fallback window is documented in `plugins/files/README.md` ("Download confinement") and `plugins/files/AGENTS.md` (security invariants); `FileOpenService.download` JSDoc documents the proof.
- `tsc -p plugins/files/tsconfig.json --noEmit` and `eslint` passed on the changed files; `tests/integration/server/files-workspace-download.test.ts` passes all 5 tests (including the existing real-time race test).

## Live race (reviewer's swaps, 8 s each)

Scratch copy from committed HEAD `f33b8839` (`git archive`), isolated `HARNESS__HOME`/data, mock LLM, its own port, `node_modules`/`angular-lib` linked with `ln -sfn`, files plugin built in the scratch copy and enabled. Server stopped by PID; scratch removed with `node_modules/.bin/rimraf`.

- **Final file swap:** 12 concurrent GETs for 8 s on `/workspaces/<id>/files/download?path=race.txt` with a separate toggler alternating regular file and symlink outside: **22,664 attempts, 0 escaped, 0 leaked on error** (2,609 denied, 20,055 missing); `evidence/round2-race-file.json`.
- **Parent folder swap:** 12 concurrent GETs for 8 s on `/workspaces/<id>/files/download?path=pdir/target.txt` with the parent directory alternating between a real inside directory and a symlink to an outside directory: **20,567 attempts, 0 escaped, 0 leaked on error** (2,851 safe inside, 4,031 denied, 13,685 missing); `evidence/round2-race-parent.json`.
- Runner: `evidence/round2-race.cjs`.

## Other reader check

- **Routes added by this spec:** `GET /workspaces/:id/files/search` and the `@` picker index walk directory metadata (`opendir`/`Dirent`, `realpath`/`stat` for symlink entries; no file-content open); `GET /workspaces/:id/files/changes` watches directories; `POST /files/open` and `POST /open-with/launch-path` re-check the canonical target before the external launch (the remaining check-to-open window belongs to the external program, as documented in round 1). Only the download route serves file bytes and is fixed above.
- **Base routes (out of scope):** `WorkspaceFiles` delegates to `FileSystemService` (`src/core/tools/FileSystemService.ts`), whose `resolveExisting` (`realpath` + `isPathInside`) is followed by `stat`/`open`/`readdir` on the path again in `read`, `readBytes`/`raw`, `meta`, `list` and `edit`. A live parent-swap race on base `GET /workspaces/:id/files/read?path=pdir/target.txt` escaped: **50 escaped in 21,388 attempts** (HTTP 200 with outside content, 0 leaked on error); `evidence/round2-base-read-race.json`. Filed `workdocs/ai/artifacts/BUG-22-12-2026-32-base-workspace-file-readers-escape-works.md`; not fixed here.

## Proofs

`PATH="$PWD/node_modules/.bin:$PATH" python3 /home/demerson/development/saaskit/utils/ai/skills/spec-lean/scripts/check_proofs.py workspace-files-tab-parity` at `f33b8839`:

```text
**HEAD**: f33b8839
**Tree**: dirty - neighbour-lane uncommitted files (hooks/webhook and others)
**Shell**: /bin/sh
**Result**: 51 pass, 0 fail
```

Counts in that run: `Run unit` 18 suites / 82 tests; `Run integration` 9 suites / 24 tests; `Run fe` 5 files / 43 tests; `Run host` 6 files / 63 tests; `Run standards` 8 suites / 47 tests; `Run structure` `STRUCTURE OK`; all five Build `tsc` commands and `eslint` pass (`PATH` prefix uses local TypeScript 6.0.3, not global 5.8.3). `check_proofs.py` returned 1 only because the shared tree has neighbour-lane uncommitted files; every proof passed. `proofs.md` is refreshed at this HEAD.

## Live cleanup and evidence

Scratch server and togglers stopped (port closed), symlinks unlinked, scratch copy deleted with `node_modules/.bin/rimraf`. New evidence: `round2-race.cjs`, `round2-race-file.json`, `round2-race-parent.json`, `round2-base-read-race.json`. `REVIEW-ROUND-1.md` is committed with this report; `review-head-results.json` and `review-head-watcher.txt` remain untracked because they carry scratch absolute paths/local ports/blob URLs.

## Commits

| Commit | Subject |
| --- | --- |
| `f33b8839` | `DECAF-895 fix(files): prove opened handle for download confinement` |
| this report commit | `DECAF-895 docs(files): record fix round 2 review evidence and report` |

(Fix, test seams/tests, README/AGENTS docs and JSDoc are in `f33b8839`; this report, `REVIEW-ROUND-1.md`, round-2 evidence, the base-route bug artifact and refreshed `proofs.md` are in this report commit.)

## Flagged decisions

- Linux `/proc/self/fd/<fd>` is the strong proof; the no-`/proc` fallback is weaker by construction and documented in the README.
- `downloadSeams` are test/embedder seams on `FileOpenServiceOptions`; production uses the real `/proc` read or the dual-resolution fallback.
- Base `FileSystemService` readers were left untouched as out of scope and recorded in `BUG-22-12-2026-32`.

## Tokens

- implementer (fix round 2): not available (no token estimate; usage unavailable in this environment)

STATUS: DONE
