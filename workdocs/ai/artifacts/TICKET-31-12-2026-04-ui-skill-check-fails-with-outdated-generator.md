---
author: claude/sonnet-5.6
date: 2026-12-31
---

# TICKET-31-12-2026-04: the harness-ui structure test fails with an outdated generator checkout

Found while building `model-price`. Not caused by it.

## Symptom

`npx vitest run tests/unit/structure/ui-skill.test.ts` fails one test with rule `generator-outdated`:
`../decaf/decaf-ts/for-angular/bin/build-ui-skill.mjs` exports no `loadConfig`.
`node workdocs/ai/skills/harness-ui/scripts/check.mjs` fails the same way.

## Done looks like

The sibling `@decaf-ts/for-angular` checkout (or installed package) is updated, `npm run ui-skill` runs, and the test passes.
