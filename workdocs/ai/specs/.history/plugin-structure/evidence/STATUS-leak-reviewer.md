# Leak review: 0c9f0ac9

- Diff: one spec, 4 lines added, 1 changed. No assertion changed, no filter, no product code. Code-reviewer scripts skipped (1 file).
- Full command at head, run 3 times: NG0205 = 0 each. Runs 1 and 3: 162 files, 1435 tests pass, 3 known `No Component registered under span`.
- Run 2: 1434 pass, 1 failed: files `buffers.spec.ts:33` (`beforeunload` removal not called), 3 known errors. Note, not refusing.
- Cause: old spec (`fbbf0513` version) put back, full command: 1435 pass, 3 NG0205 back (6 errors). Restored by `git checkout`; status as before.
- Structure test: 2 suites, 111/111. ESLint on the spec: clean. Server on 4211/3481 not touched.
- Note: `buffers.spec.ts` flake is already in BUG-23-12-2026-21 and in the "fail in some full runs" bug; `plugins/files` untouched here.
- Note: Vitest attributes the old NG0205 to the providers `accordion.component.spec.ts` (file running at the time, not the source).
- Tokens (reviewer): not available. Documented symbols: none.

VERDICT: APPROVED
STATUS: DONE
