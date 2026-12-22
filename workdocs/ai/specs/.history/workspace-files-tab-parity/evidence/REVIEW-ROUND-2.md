# Review round 2 — workspace-files-tab-parity

**Head reviewed:** `f33b8839` (fix round 2) + `7480c3d0` (report/evidence) + reviewer doc-only `2c44493a`.
Scratch copy: `/tmp/claude-1000/s/495706334736/scratchpad/files-review-r2.P69hg9` (`git archive` of HEAD, isolated `node_modules` with local plugin links, built root lib + files + open-with). Own API server on 46611, own `HARNESS__HOME`/`PERSISTENCE__ROOT`, mock LLM, temporary workspaces (one registered through a symlinked workspace path).

## Suites at the head

| Suite | Result |
| --- | --- |
| `tests/unit/plugins/{files,open-with}` | 18 suites / 82 tests pass |
| 9 files integration suites (incl. `files-workspace-download.test.ts` 5 tests) | 9 suites / 24 tests pass |
| `Run fe` files specs | 5 files / 43 tests pass |
| `tsc -p plugins/files/tsconfig.json --noEmit`, `eslint plugins/files/src/backend/services/FileOpenService.ts` (reviewer doc commit) | exit 0 |

## Probes rerun at the head

### Race (8 s each, 12 concurrent GETs, separate toggler)

- **Final-component swap** (`race.txt` regular file ↔ symlink to `outside/secret.txt`): **24,041 attempts, 0 escaped**, 82 safe, 11,270 denied (403/400), 12,689 missing (404), 0 other.
- **Parent-directory swap** (`pdir` real dir ↔ symlink to `outside`; request `pdir/target.txt`): **23,811 attempts, 0 escaped**, 4,390 safe, 10,501 denied, 8,920 missing, 0 other. Safe downloads still work in both phases.

### Downloads

- Normal (`README.md`): 200, body `# readme\n`, `Content-Length: 9`, `application/octet-stream`, `attachment; filename="README.md"; filename*=UTF-8''README.md`, `nosniff`, sandbox CSP, `no-store`.
- Odd characters (`od"d nàme (1);&.txt`): 200, body `odd\n`, `filename="od_d_n_me__1___.txt"`, `filename*=UTF-8''od%22d%20n%C3%A0me%20%281%29%3B%26.txt`; newline name (`line\nbreak.txt`): 200, `filename="line_break.txt"`, `filename*=UTF-8''line%0Abreak.txt`. No header injection.
- Workspace registered through a symlinked path (`linkws -> realws`, server registered canonical `realws`): `inside.txt` 200 with correct bytes/headers; `../outside/target.txt` 403.
- Missing file 404, directory 400. No bytes on any refusal.

## Findings

No refusing findings. The round-1 collector escape is closed on Linux: the opened descriptor's own path (`/proc/self/fd/<fd>`) is verified inside the fresh canonical root with `dev`/`ino` match, and both live swaps now return 0 escapes with safe downloads intact (24k/24k attempts).

## Notes (non-refusing)

- A live regular file whose name literally ends in ` (deleted)` is refused 403 (`literal (deleted)` probe: 403 `The opened file is not a live path inside the workspace`), because the `/proc/self/fd` path ends with the kernel's deleted suffix. The `nlink === 0` check plus the fresh `stat`/`dev`/`ino` comparison already reject deleted files, so the suffix check is a heuristic that can false-positive on this rare name; worth a later cleanup, not blocking.
- The no-`/proc` fallback (non-Linux) remains weaker by construction (dual resolution); it is documented in `plugins/files/README.md` and `AGENTS.md` and covered by the deterministic parent-swap seam test. Only Linux procfs was exercised live.

## Flagged decisions (round 2)

- Linux `/proc/self/fd/<fd>` as the strong proof with the documented weaker no-`/proc` fallback — sound, documented.
- `downloadSeams` test/embedder hooks on `FileOpenServiceOptions` — sound (production unset; deterministic regression tests).
- Base `FileSystemService` readers left untouched and recorded in `BUG-22-12-2026-32` — out of scope for this spec, recorded as required.

## Documentation fixes (reviewer commit `2c44493a`)

- DOC FIXED: `plugins/files/src/backend/services/FileOpenService.ts:52` - added JSDoc for the newly exported `FileDownloadSeams` interface (description, hooks and the `null` fallback).

## Token report

- reviewer token counts: not available

APPROVED
STATUS: DONE
