---
author: claude-code/claude-sonnet-5-6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2027-01-01
---

# BUG: tests and lint already failing on master before the dialog swap

## Seen

Baseline run at `49f4ff8e5`, before `ec748e1c7`, reported by the build delegate (not re-run by the author of this file).

- `npm run test:frontend`: 2 failures. Expectations of `projectId: null` in `harness-workspaces-list.component.spec.ts` and `harness-workspaces-page.component.spec.ts`. Likely left by `3d63f922f` (Default project); not confirmed.
- `npm run test:unit`: 16 failures in 6 files: desktop pack and account, account RAM boot, ui-skill (see `TICKET-31-12-2026-04`), work folder, tags held (passed on the later run).
- `npm run lint`: runs out of memory with the default heap, and lints `.claude/` of the checkout.

## Expected

The three commands pass on a clean `master`.

## Next step

Run each suite on `master`, find the cause of each failure, fix test or code.
