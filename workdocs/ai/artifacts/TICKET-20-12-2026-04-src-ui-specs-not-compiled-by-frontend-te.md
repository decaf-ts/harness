---
author: claude/opus-5.5
session: 30c6a1f2-0d59-4aa5-9161-999e444fcb82
date: 2026-12-20
---

# TICKET: most `src/ui/**/*.spec.ts` are not compiled or run by the frontend test runner

## Found while

Planning the chat regression-test round (`workdocs/ai/specs/features/chat-regression-tests`),
2026-12-20, at base `e8e0544`. That round makes only its own regression specs (and one existing
pure spec) runnable; widening to every `src/ui` spec is deferred here.

## What is missing

`src/frontend/tsconfig.spec.json` includes only `src/**/*.spec.ts` under `src/frontend`, and the
`ng test` target discovers specs only there, so the 152 specs under `src/ui/**` never run (they were
written for the library runner; 121 of them use Vitest globals without importing them).

Probe at base (scratch tsconfig and runner config, nothing committed): including
`src/ui/**/*.spec.ts` with `vitest/globals` types gives 400 compile errors, by file:

- 355 in `src/ui/gen-ui/components/genui-node/genui-node.component.html` (strict template errors
  once gen-ui specs pull the component into the test program);
- 3 in `src/ui/harness/testing/harness-ui-testing.ts` - `TS2307: Cannot find module 'axe-core'`
  (not installed) plus two implicit `any`; 27 specs import this helper;
- the rest in stale specs, for example `chat-composer.component.spec.ts` (`TS2339 'split'` on the
  theme union, `TS7006`), `harness-agent-hierarchy.page.spec.ts` (6), `i18n.spec.ts` files.

Existing component specs that do compile (for example `chat-model-selector.component.spec.ts`)
also predate the pixel-parity redesign and assert the old grouped panel.

## Blocked by its absence

No regression protection from the existing `src/ui` specs; every new `src/ui` spec has to be added
to the runner's include list one by one.

## Suggested start

After the regression round lands its runner changes: widen the include to one `src/ui` area at a
time, fix or delete stale specs per area, install `axe-core` (dependency decision for the owner),
and fix the `genui-node` template errors. Related: `TICKET-17-12-2026-11` (frontend spec debt).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
