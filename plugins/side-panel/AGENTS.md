# AGENTS.md - side-panel

`@decaf-ts/harness-side-panel` (id `side-panel`): the side panel of the harness. Layout and rules: skills
`harness-plugin` and `harness-ui-components`.

## Import rules

| Who | May import |
| --- | --- |
| `src/ui/` | `@harness/ui` (preferences, API address and token, resize handle, lazy loading, active plugins), `@decaf-ts/harness-core/ui`, and the library. Never `WorkspaceService`, another plugin or `src/frontend` |
| `src/ui/registry.ts` | nothing at run time but `@angular/core`; from `@harness/ui` types only, so that `src/ui` can import it in the switch without a circle |
| `src/ui/shell.ts` | the plugin class, the registry and the state service: no component, so the panel stays out of the first load |

## Tests

Angular specs beside `src/ui` run with `npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`.
Structure tests: `cd plugins/side-panel && npm run typecheck && npm run lint`; from the repository root,
`npx vitest run tests/unit/structure/plugin-structure.test.ts`.
