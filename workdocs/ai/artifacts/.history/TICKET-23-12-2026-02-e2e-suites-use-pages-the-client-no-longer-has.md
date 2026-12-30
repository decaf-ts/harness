---
author: claude-code/claude-opus-5-6
date: 2026-12-23
resolved_by: "claude/claude-opus-5-6"
resolved_session: "cb063c12-582b-4d62-ae5f-020f42692857"
resolved_at: "2026-12-24"
resolution: "fixed"
---

# E2E suites use pages the client no longer has

Found while the dummy plugin became a reference. Not caused by that change, and not fixed.

`src/frontend/src/app/AppRoutes.ts` has only `/login`, `/home`, `/workspace` and `/settings`. These files still open
`/plugin-demo` (and some `/plugins`, `/extensions` or `/creator`), so they cannot pass:

- `tests/e2e/p9v-ui-live-shell.e2e.ts`
- `tests/e2e/p9v-plugin-contributions.real-client.e2e.ts`
- `tests/e2e/phase2-plugin-matrix.e2e.ts`
- `tests/e2e/plugin-demo-contributions.e2e.ts`
- `tests/e2e/p9m-plugin-states.e2e.ts`

`workdocs/user-guide/run-guide.mts`, `guide-seed.mts` and the guide itself describe the same old pages, with the dummy as sample.

## Done when

Each suite is rewritten for the current pages, or removed with its Playwright config when what it proves is gone.
