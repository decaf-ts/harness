# Status: implementer memory

Changed: `digestJson` and `newMemoryId` moved from `plugins/memory/src/shared/defaults.ts` to `src/backend/helpers/identity.ts`; `memory` left `PENDING`.
Commits: `a6768b14`, `1333e091`, plus the report commit.
Proofs: memory 62/62 (C3, C4, C5); struct 111/111 (C2); `tests/unit/structure/` 284/285, only the known `usage > C48`.
Build: root, plugin and frontend `tsc` exit 0; `eslint` of the slice sources and tests exit 0.
Note: the full `eslint` line of `checks.md` exits 1 on build folders only (`lib`, `dist`); no source file has errors.
Flagged decisions: none new.
Bugs filed: none.
STATUS: DONE
