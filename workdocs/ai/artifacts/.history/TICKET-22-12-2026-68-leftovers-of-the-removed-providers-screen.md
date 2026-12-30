---
resolved_by: "claude/claude-sonnet-5-6"
resolved_at: "2026-12-22"
resolution: "fixed"
---

# TICKET-22-12-2026-68: leftovers of the removed providers screen

**Status:** open. **Found in:** `1d7494c3` (removal of `src/ui/harness/providers/`).

## Missing

- These e2e suites still expect `[data-testid="providers-list"]`, which only the removed screen had:
  `tests/e2e/p9v-ui-live-studio.e2e.ts`, `phase2-p6-screens.e2e.ts`, `phase2-screens-set2.e2e.ts`,
  `saa-4622-first-open-flow.e2e.ts`. `workdocs/user-guide/run-log.json` names it too. They test other
  screens as well, so they were not edited. None was run.
- `src/ui/harness/styles/INVENTORY.md` still lists `harness-providers.page.ts` as a token reader, and the
  `--dcf-alias-*` tokens it lists only for that file may have no reader left in `tokens.css`.
- The providers plugin no longer contributes anything from its root bundle, but its manifest still
  declares the `panels` capability (pinned by `plugins/providers/tests/unit/bundle.test.ts`).

## Done when

The e2e suites drive the providers settings layout or drop the providers steps, and the inventory and
tokens match the source.
