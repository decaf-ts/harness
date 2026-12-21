---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: chat renders gen-ui from the stale library copy instead of src/ui/gen-ui

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom

Gen-ui blocks in the chat use the old BEM/`dsw-` styling: buttons ("Send choice", "Try again")
render as plain text about 93x22 px with no fill, border or radius; table rows have no hover
*(live)*. The served chunk's sourcemap points to `angular-lib/fesm2022/decaf-ts-for-angular-gen-ui.mjs`
*(live)*.

## Evidence

- `src/ui/agent/components/chat-message/chat-message.component.ts:25-32` imports
  `GenuiBlockComponent`, `GenuiFenceComponent`, `isGenuiSpec`, `splitGenuiFences` and the types from
  `@decaf-ts/for-angular/gen-ui`.
- `src/frontend/tsconfig.json:39` maps `@harness/gen-ui` to `../ui/gen-ui/public-api.ts`, but
  `grep -rn "@harness/gen-ui" src --include=*.ts` finds no importer: `src/ui/gen-ui` is dead code in
  the app.
- `node_modules/@decaf-ts/for-angular` links to the git-ignored `angular-lib` build; its
  `fesm2022/decaf-ts-for-angular-gen-ui.mjs` has 44 `dsw-` matches. Our
  `src/ui/gen-ui/components/genui-node/theme.ts` is the Tailwind class map (35271 bytes).
- `AGENTS.md` ("Harness, gen-ui, slots and agent components live in `src/ui`") forbids importing
  `@decaf-ts/for-angular/gen-ui`.
- The only other `@decaf-ts/for-angular/agent` matches are doc text:
  `src/ui/agent/public-api.ts:2` (file JSDoc) and
  `src/ui/agent/components/chat-reference-text/reference-tokens.ts:78` (`@example`). Update both
  texts to `@harness/agent` in the same change.

## Suggested fix

Frontend. Import from `@harness/gen-ui` in `chat-message.component.ts`, check the public API exports
the same names, fix the two doc texts, then verify in the browser with measured values that buttons
have fill/border/radius and table rows hover, in both palettes. `src/ui` specs do not run at base
(`TICKET-20-12-2026-04`), so the proof is the browser run plus the frontend typecheck.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
