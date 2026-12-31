# Template literals i18n — implementer report

Commit: `b8d654aed` (`DECAF-895 translate hardcoded template texts`).

## Changes

- `plugins/evals/src/ui/components/harness-evals/harness-eval-run.page.html`: translated
  the `INPUT`, `MODEL` and `GRADERS` tags through the existing `translate` pipe using
  `harness.evals.inputTag`, `harness.evals.modelTag` and `harness.evals.gradersTag`.
- `plugins/evals/src/ui/components/harness-evals/harness-evals.page.html`: translated the
  `{{ suite.graders.length }} graders` tile subtitle through
  `harness.evals.gradersCount` with `{ count }` interpolation.
- `src/frontend/src/assets/i18n/en.json` and `pt.json`: added `inputTag`, `modelTag`,
  `gradersTag` and `gradersCount` under `harness.evals` in both languages
  (`INPUT`/`ENTRADA`, `MODEL`/`MODELO`, `GRADERS`/`AVALIADORES`, `{count} graders`/`{count} avaliadores`).
- `plugins/gen-ui/src/ui/components/node/node.component.html`: replaced the literal
  `aria-label="breadcrumb"` with `[attr.aria-label]="t('breadcrumb.label')"`.
- `plugins/gen-ui/src/ui/services/genui-i18n.ts`: added `breadcrumb.label` to both
  renderer dictionaries (`Breadcrumb` / `Navegação estrutural`); this plugin uses its own
  `GenuiI18nService` dictionaries rather than the translate pipe.
- `plugins/hooks/src/ui/components/harness-hooks-advanced/harness-hooks-advanced.component.html`:
  replaced `aria-label="Hook sources"` with the existing
  `settings.hooks.sourcesTitle` key through the translate pipe (already present in both
  hooks `en.json` and `pt.json` as `Hook sources` / `Fontes de hooks`).
- Left unchanged as instructed: `"Ctrl+⏎"`, `"DECAF HARNESS"`, `"secretRef:OPENAI_API_KEY"`,
  `"Bash|Read"`.
- No other translatable user-visible literals were found in the four templates.

## Gates

- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`: passed
  (`TypeScript: No errors found`).
- `npm run test:frontend -- ../../../plugins/evals/src/ui/components/*/*.spec.ts ../../../plugins/gen-ui/src/ui/components/node/*.spec.ts ../../../plugins/hooks/src/ui/components/harness-hooks-advanced/harness-hooks-advanced.component.spec.ts`:
  passed, 13 files / 181 tests.
- `npx eslint plugins/gen-ui/src/ui/services/genui-i18n.ts`: passed
  (`ESLint: No issues found`).
- `npx vitest run tests/unit/structure`: 609 passed, 1 known failure
  (`tests/unit/structure/ui-skill.test.ts`, "generator is too old").
- `graphify update .` run before committing: no tracked changes under `graphify-out/`.

Tokens: not available.

STATUS: DONE
