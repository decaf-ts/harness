# Part 3 — `@decaf-ts/for-angular/primitives` — closed by owner decision

Owner decision (verbatim, Portuguese): "vou portar para text em for angular, o resto dos
primities sao desnecessarios, ja temos em for angular, nao vamos usar nada de la."

## Decision

- **No move.** Nothing from `@decaf-ts/for-angular/primitives` is copied into `src/ui`; there is
  no `src/ui/primitives/` directory in this delivery and no `@harness/primitives` alias in
  `src/frontend/tsconfig.json` (or any vitest config).
- **No consumption change.** Zero production or test file in the harness imports
  `@decaf-ts/for-angular/primitives`; `tests/unit/frontend/primitives/field-projection.test.ts`
  and `tests/fixtures/for-angular/primitives/**` stay exactly as they are.
- **Owner action outside this repository.** The owner ports `primitive-text` into the for-angular
  text component himself; the remaining primitives are unnecessary because for-angular already
  provides the needed components in this harness.
- **Slice removed.** The former conditional slice S-PRIM (and its plan criteria, checks and
  implementer/reviewer scope) is removed from this spec; no conditional branch remains.

The original investigation is historical context only and is not an obligation of this delivery.
