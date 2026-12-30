---
author: claude/opus-5.5
date: 2026-12-17
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-26"
resolution: "wontfix"
---

# TICKET: frontend specs deferred (technical debt)

Owner decision 2026-12-17: while `src/frontend` is being rebuilt, new work ships WITHOUT
`*.spec.ts`. Writing them is deferred technical debt, tracked here.

## Scope of the debt

- Every component, page model and handler added to `src/frontend` from 2026-12-17 on, starting
  with the Home page (`src/frontend/src/app/pages/home/HomePageModel.ts`).
- Existing `src/frontend/src/components/root-shell/**/*.spec.ts` were written but never run; they
  must be run and fixed once the test environment works.

## Blockers to clear first

- BUG-17-12-2026-04 (vitest cannot resolve `echarts`).
- BUG-17-12-2026-05 (`TestBed` NG0203 on every component).

## Done when

The test environment runs, every frontend component/page/handler has its spec per the
`decaf-angular-testing` skill, and the suite passes.
