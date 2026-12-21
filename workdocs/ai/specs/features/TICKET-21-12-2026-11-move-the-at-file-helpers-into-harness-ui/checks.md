# At-file UI into harness UI checks

Build: `cd src/frontend && npx ng build --configuration development --output-path /tmp/at-file-ui-check`; `npx eslint src/ui/files src/ui/harness/workspaces/harness-workspace-chat tests/unit/frontend/harness-ui/at-file-utils.test.ts`
Run unit: `npx jest tests/unit/frontend/harness-ui/at-file-utils.test.ts --verbose`
Plan: `workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/plan.md`

8 checks in 3 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - the entry lives in this repository

**C1** - All 33 library files exist at the same relative paths under `src/ui/files`, and nothing else is there (AC 1)
Proof: `node workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/evidence/moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files`

**C2** - Every moved file equals its library source except module-specifier lines, doc-comment lines, README prose and the five gate-driven spec lines of AC 2; same line counts (AC 2)
Proof: `node workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/evidence/moved-vs-library.mjs /home/demerson/development/pdm/decaf/for-angular/src/files src/ui/files`

**C3** - The moved `utils.spec.ts` runs under Jest and its 23 cases pass (AC 3; regression guard of the picker ranking, query, row naming and paste markers)
Proof: run unit | ✓ ranks exact matches ahead of prefix, substring and subsequence matches
Proof: run unit | ✓ ignores pasted/protected tokens
Proof: run unit | Tests: 23 passed, 23 total

### S2 - the app consumes it from here

**C4** - Both tsconfigs that map `@harness/ui` map `@harness/files` to `../ui/files/public-api.ts` (AC 4)
Proof: `test "$(grep -l '"@harness/files": \["../ui/files/public-api.ts"\]' src/frontend/tsconfig.json src/frontend/src/app/plugins/tsconfig.browser-app.json | wc -l)" = 2`

**C5** - No file of this repository resolves `@decaf-ts/for-angular/files` (AC 5)
Proof: `! grep -rn "for-angular/files" src plugins tests --include=*.ts --include=*.json --include=*.md`

**C6** - The client build exits 0 and its sourcemaps list `src/ui/files` sources and no library `src/files` source (AC 6)
Proof: `bash -c 'cd src/frontend && npx ng build --configuration development --output-path /tmp/at-file-ui-check >/dev/null && cd ../.. && node workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/evidence/bundle-sources.mjs /tmp/at-file-ui-check/browser'`

**C7** - The workspace chat `@` picker shows the same rows, order and names and inserts the same `@path` as at base (AC 7)
Proof: walk - open a workspace session chat, type `@`, then `ind`, then `src/`, ArrowRight on a folder row, pick a file; compare with the same steps at base

### S3 - the docs say where it lives

**C8** - The seven docs name `src/ui/files` / `@harness/files`, never `@decaf-ts/for-angular/files` (AC 8)
Proof: `! grep -n "for-angular/files" PARITY.md README.md AGENTS.md plugins/files/README.md plugins/files/AGENTS.md plugins/files/workdocs/4-Description.md plugins/files/src/ui/index.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| library files (33) | C2, table-driven over all 33 | - |
| consumed helpers (5) | `MAX_CANDIDATES` C3 · `activeAtQuery` C3 · `candidateRows` C3 · `rankEntries` C3 · `protectPastedMentions` C3, plus C7 on the real surface | - |
| tsconfigs mapping `@harness/ui` (2) | `src/frontend/tsconfig.json` C4 · `tsconfig.browser-app.json` C4 | - |
| picker gestures (5) | `@` C7 · partial name C7 · `dir/` C7 · ArrowRight C7 · pick C7 | - |
| docs naming the library entry (7) | `PARITY.md` C8 · `README.md` C8 · `AGENTS.md` C8 · `plugins/files/README.md` C8 · `plugins/files/AGENTS.md` C8 · `plugins/files/workdocs/4-Description.md` C8 · `plugins/files/src/ui/index.ts` C8 | - |

## Swept

- validation: n/a - no input boundary changes; code is copied verbatim (C2)
- failure modes: C6
- idempotency: n/a - no request or write path changes
- authorization: n/a - client-side UI code only
- concurrency: n/a - no shared state added
- data lifecycle: n/a - nothing stored
- dependency failure: C5
- state transitions: C3
- observability: n/a - no logging in the moved code

## Handoff

- **Settled mid-build:** owner, 2026-12-21: "traz a pasta toda de for angular, vou deletar de lá depois, já ajusta os imports"
- **Dispatched:** none
- **Boundary:** none yet
- **Settled mid-build (planner, review round 1):** F1/F2 resolved by allowing the five spec-line edits of plan AC 2; `moved-vs-library.mjs` accepts exactly those two rewrites in `.spec.ts` files
- **Abandoned:** ticket-route plan to move only the five consumed helpers (superseded by the owner's scope above)
- **Walked:** workspace chat `@` picker at `/workspace/workspace-ec5cfad7-ffa1-4da7-a717-a7a31160f066` (isolated data, ports 3582/4211): `@`, `@ind`, `@src/`, ArrowRight on `ui - src`, pick `index.ts - src/ui/agent` -> `@src/ui/agent/index.ts `; identical rows, order, names and insertion on the base build (`git archive 643417f`)
