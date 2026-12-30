# creator - implementer

Changed (`08078af7`): console models moved to `plugins/creator/src/backend/models/` (one per file, `@expose("never")`); for-nest optional peer (package.json, lock); four suites simulate `expose`; `creator` left `PENDING`. Report: `e3ade884`.

Proofs: C25 exit 0, struct 111/111; C26 to C28 green, creator 131 passed, 8 skipped (as baseline); `tsc` and `eslint` 0.
Known reds only: usage `C48`, 3 of `creator-scaffold`.

Flagged decisions: none beyond the planner's. Bugs filed: none.

STATUS: DONE
