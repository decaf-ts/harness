# Part 3 — `@decaf-ts/for-angular/primitives` investigation

Read-only sources: `/home/demerson/development/pdm/decaf/for-angular` (git history, `src/primitives`;
the harness repo is read-only there) and `/home/demerson/development/pdm/harness` (`git log`,
`src/ui`, `tests`, `AGENTS.md`).

## 1. What it contains

`src/primitives/` is a secondary entry point (`src/primitives/ng-package.json`, entry
`public-api.ts`) of the library, published as `@decaf-ts/for-angular/primitives`. It ships five
standalone components plus shared helpers:

| Selector | Class | File |
| --- | --- | --- |
| `ngx-decaf-primitive-text` | `PrimitiveTextComponent` | `src/primitives/primitive-text/primitive-text.component.ts` |
| `ngx-decaf-primitive-badge` | `PrimitiveBadgeComponent` | `src/primitives/primitive-badge/primitive-badge.component.ts` |
| `ngx-decaf-primitive-stack` | `PrimitiveStackComponent` | `src/primitives/primitive-stack/primitive-stack.component.ts` |
| `ngx-decaf-primitive-surface` | `PrimitiveSurfaceComponent` | `src/primitives/primitive-surface/primitive-surface.component.ts` |
| `ngx-decaf-primitive-model` | `PrimitiveModelComponent` | `src/primitives/primitive-model/primitive-model.component.ts` |

Shared code: `field-projection.ts` (`projectDecoratedModel`, `resolveDecoratedModelHeading`),
`types.ts` (`PrimitiveTone`, `PrimitiveField`, `PrimitiveFieldKind`, `primitiveKindForTag`,
`primitiveTextOf`, `primitiveToneOf`), `README.md`, `public-api.ts`. Each component has its own
`theme.ts`, template, SCSS, README and vitest spec. Components import only the root
`@decaf-ts/for-angular` peers (`AngularEngineKeys`, `Dynamic`, `NgxMediaService`,
`generateRandomValue`, `IDecafComponent`); the entry adds no dependency. Every component is
`@Dynamic()` + `IDecafComponent` and renders a labelled value/text/badge/stack/surface or a
decorated model's visible fields.

## 2. Was it designed for the harness? (evidence)

- **Same origin as slots.** In for-angular, commit `703e52f4` (2026-12-07,
  `DECAF-895: for-angular 1.2.0 — slots/primitives as secondary entrypoints`) moved both
  `src/lib/slots` and `src/lib/primitives` (plus the decorated-model projection) into secondary
  entry points `src/slots/` and `src/primitives/`. DECAF-895 is the harness ticket (`DECAF-895:
  port approved DeepSeek harness features and plugins` is the harness's initial release commit
  `c383cfa`; `workdocs/ai/project/instructions.md` requires every harness commit under
  `DECAF-895`).
- **Later evolution.** `b3ed8641` (2026-12-17) moved each primitive into its own contract folder;
  for-angular's own README lists both entries side by side (lines 71-72, 400-401) and its
  Storybook has `src/stories/primitives/primitives.stories.ts`.
- **Slots precedent in the harness.** Harness commit `5ed3f60` (2026-12-18, `feat(ui): move
  harness, gen-ui and slots sources into src/ui`) added `src/ui/slots/**` (and `src/ui/gen-ui/**`,
  moved `src/ui/harness/**` from the old tree). Comparing the two copies today:
  `diff -rq for-angular/src/slots src/ui/slots` differs only in `public-api.ts` (doc module path)
  and `slot-outlet.component.spec.ts` — `src/ui/slots` is a copy of `for-angular/src/slots`, and
  the harness consumes it through the `@harness/slots` tsconfig alias. `AGENTS.md` says the same
  about `harness-ui`, `gen-ui`, `slots`, `agent`: "the sources under `src/ui/...` are the only
  copy of those components for this repository".
- **Harness already tracks primitives in tests.** `tests/fixtures/for-angular/primitives/`
  (`field-projection.ts`, `types.ts`) is a copy of the library primitives (formatting-only diff
  from the for-angular source, dated before the `2026-12-15` library format pass) and
  `tests/unit/frontend/primitives/field-projection.test.ts` tests it through the fixture because
  "the published `@decaf-ts/for-angular/primitives` bundle is ESM-only while ts-jest compiles this
  file to CommonJS" (test header).
- **No production consumption yet.** `grep -rn "@decaf-ts/for-angular/primitives"`
  over `src/`, `plugins/` and `src/frontend/src` returns no match; no `ngx-decaf-primitive-*`
  selector is used in `src/ui/**` or `src/frontend/src/**`.

## 3. Does `src/ui` duplicate it?

No full duplicate. There is no local copy of the five components or of `projectDecoratedModel` /
`resolveDecoratedModelHeading` anywhere under `src/ui` or `src/frontend/src`; `src/ui/harness/ai/types.ts`
and the gen-ui type files only mention primitives in prose. Some harness pages draw label/value
pairs and pill badges with local markup/Tailwind classes (e.g. `harness-usage.page.ts`,
`harness-cost-attribution.page.ts`, `harness-plan-table.component.html`, `harness-evals.page.ts`),
which are candidates to compose with `ngx-decaf-primitive-text`/`-badge` later, but nothing is
duplicated verbatim.

## 4. Recommendation (flagged decision)

**Recommendation: move a copy into `src/ui/primitives` with the `@harness/primitives` alias (like
the other four), as a separate conditional slice S-PRIM after the token and element slices.**

Reasoning:
1. Same-commit origin with `slots` in for-angular 1.2.0 and the harness's own `src/ui/slots`
   is already that same copy — primitives was designed for the same destination and was left
   behind by `5ed3f60`.
2. The harness already owns test fixtures for it and runs its projection tests; having the
   source in `src/ui/primitives` removes the fixture/ESM-vs-CJS workaround (the test can import
   the local source).
3. Keeping it in for-angular splits ownership of a harness-facing primitive set across two repos
   while all sibling entries (`ui`, `slots`, `gen-ui`, `agent`) live in `src/ui`.

Alternative (rejected by the recommendation, kept as the owner's choice): **leave it in
for-angular and keep consuming `@decaf-ts/for-angular/primitives`**. That avoids a copy and any
rebuild, and is valid while nothing in the harness consumes it; its cost is the split ownership
and the existing test fixture workaround.

The plan keeps both outcomes: S-PRIM is marked conditional and runs only if the owner accepts the
move. If the owner rejects it, S-PRIM is skipped and no import changes anywhere.

## 5. If moved — exact scope

- Copy `for-angular/src/primitives/**` (read-only source; never modify the library) to
  `src/ui/primitives/`: `field-projection.ts`, `types.ts`, `public-api.ts` (module header
  `@module primitives` -> `@module harness/primitives` if doc path changes; keep documented
  symbols), `ng-package.json` (mirror `src/ui/slots/ng-package.json`), `README.md`, and the five
  `<component>/` folders. Copy the component `*.spec.ts` too so the Angular test builder covers
  the moved components (they use `@angular/core/testing` + `NgxMediaService`, same as the
  harness's `src/ui/**` specs).
- Alias: add `"@harness/primitives": ["../ui/primitives/public-api.ts"]` to
  `src/frontend/tsconfig.json` `compilerOptions.paths` (beside `@harness/ui`, `@harness/slots`,
  `@harness/gen-ui`, `@harness/agent`), and add the same alias to
  `src/frontend/src/vitest.config.ts` `resolve.alias` if any vitest spec imports it.
- Import rewrite scope: **0 production imports** today (`@decaf-ts/for-angular/primitives` is not
  imported in `src/ui`, `src/frontend/src` or `plugins/browser/src/ui`). Only harness test files
  reference the primitives: `tests/unit/frontend/primitives/field-projection.test.ts` (change its
  import from `../../../fixtures/for-angular/primitives/field-projection` to the new
  `src/ui/primitives/field-projection`; the `tests/fixtures/for-angular/primitives/**` fixture can
  stay or be deleted in the same slice — recommend keeping the fixture untouched to keep the
  diff surgical and deleting it only if unused after the test change).
- `src/frontend` app builds and any new imports use `@harness/primitives`; for-angular stays
  untouched (library keeps its own entry and stories).
- Verification: `cd src/frontend && ../../node_modules/.bin/ng build --configuration development`
  exits 0; the moved component specs and `tests/unit/frontend/primitives/field-projection.test.ts`
  pass; `npx tsc -p tsconfig.json --noEmit` stays 0.

## 6. Open question for the owner

The owner asked "a lib ... chamada primitives, que eu acho que também foi projetada para estar
aqui". The evidence supports that. Confirm move (S-PRIM runs) or keep in the library (S-PRIM
skipped); the spec covers both without a new planning round.
