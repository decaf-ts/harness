# BUG: the generated-CRUD exposure suite does not run

- Severity: medium (a security default has no running proof)
- Found by: implementer of the skills lane, 2026-12-22. Comes from the change that keeps the right panel state per session.

## What happens

`tests/unit/server/controller-exposure.test.ts` fails to load:
`TypeError: (0 , for_nest_1.expose) is not a function`, at `src/server/models/SessionPanel.ts`.
Its `jest.mock("@decaf-ts/for-nest", ...)` has no `expose` export, and `src/server/module.ts`
now imports models decorated with `@expose("never")` (`SessionPanel`, `SkillImport`).

## Suggested fix

Add an `expose` decorator stub to that mock and run the suite.

## Resolution

2026-12-22: `expose` stub added to the mock, `SkillImport` added to the denied list. The suite passes.
