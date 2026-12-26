# Proofs, as run after fix round 1

`check_proofs.py` of `spec-lean` was not used: it only reads `.specs/features/<feature>/`, and this spec is under `workdocs/ai/specs/`.
Run by hand on 2026-12-26 at the code committed as `34cc2a72`; other people's uncommitted work (chat, resize handle, design) was in the tree.
No build was run: `updates.test.ts` takes the server from `src` and the plugins already built; `model-settings.test.ts` (C22) takes the
server from `lib`, built before this round. Commands: `checks.md`, "Run unit", "Run server", "Run screen"
("Run unit" also ran the three exposure suites).

| Check | Proof | Result |
| --- | --- | --- |
| C1 | server: updates.test.ts sse C01 | passed (1 line(s)) |
| C1 | server: updates.test.ts websocket C01 | passed (1 line(s)) |
| C2 | server: updates.test.ts sse C02 | passed (1 line(s)) |
| C2 | server: updates.test.ts websocket C02 | passed (1 line(s)) |
| C3 | server: updates.test.ts C03 | passed (1 line(s)) |
| C4 | server: updates.test.ts sse C04 | passed (1 line(s)) |
| C4 | server: updates.test.ts websocket C04 | passed (1 line(s)) |
| C5 | server: updates.test.ts sse C05 | passed (1 line(s)) |
| C5 | server: updates.test.ts websocket C05 | passed (2 line(s)) |
| C6 | server: updates.test.ts C06 | passed (1 line(s)) |
| C7 | server: updates.test.ts sse C07 | passed (1 line(s)) |
| C7 | server: updates.test.ts websocket C07 | passed (1 line(s)) |
| C8 | unit: update-source-service.test.ts C08 | passed (1 line(s)) |
| C9 | server: updates.test.ts C09 | passed (1 line(s)) |
| C10 | unit: updates.test.ts C10 | passed (1 line(s)) |
| C11 | unit: update-source-service.test.ts C11 | passed (1 line(s)) |
| C12 | server: updates.test.ts sse C12 | passed (1 line(s)) |
| C12 | server: updates.test.ts websocket C12 | passed (1 line(s)) |
| C13 | server: updates.test.ts C13 | passed (1 line(s)) |
| C14 | server: updates.test.ts C14 | passed (1 line(s)) |
| C15 | server: updates.test.ts C15 | passed (1 line(s)) |
| C16 | unit: update-source-service.test.ts C16 | passed (1 line(s)) |
| C17 | unit: file-watch-service.test.ts C17 | passed (1 line(s)) |
| C18 | server: updates.test.ts sse C18 | passed (1 line(s)) |
| C18 | server: updates.test.ts websocket C18 | passed (1 line(s)) |
| C19 | server: updates.test.ts sse C19 | passed (2 line(s)) |
| C19 | server: updates.test.ts websocket C19 | passed (2 line(s)) |
| C20 | unit: connection.test.ts C20 | passed (1 line(s)) |
| C21 | unit: connection.test.ts C21 | passed (1 line(s)) |
| C22 | server: model-settings.test.ts C22 | passed (1 line(s)) |
| C23 | unit: general-settings.test.ts C23 | passed (1 line(s)) |
| C24 | walk | not run in this round (no browser) |
| C25 | screen: tab.component.spec.ts C25 | passed (5 line(s)) |
| C26 | walk | not run in this round (no browser) |
| C27 | unit: plugin-structure.test.ts | passed (129 line(s)) |
| C27 | unit: persistent-connections.test.ts | passed (14 line(s)) |
| C27 | unit: import-boundaries.test.ts | passed (10 line(s)) |
| C27 | server: live-phase2.test.ts | passed (20 line(s)) |
| C27 | server: live-door.test.ts | passed (22 line(s)) |
| C27 | server: updates.test.ts C27 | passed (1 line(s)) |

Totals: unit 41 files, 469 tests; server 4 files, 83 passed, 1 skipped (the refused-token case, WebSocket only); screen 19 files, 116 tests.

## Red before the fix

`updates.test.ts` and `update-source-service.test.ts` with the new cases and the code of `7ff8f453`:

```
× tries an item that failed to open again when the page sends it again 2017ms
× C19 after a drop the server did not see, each item is told again; the old connection ends alone 10038ms   (sse; websocket passed)
× C05 a refused token is tried again after a wait that grows 4502ms   (expected 5 to be less than or equal to 3)
Tests  3 failed | 29 passed | 1 skipped (33)
```
