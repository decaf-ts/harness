# AGENTS.md - prompt-studio

`@decaf-ts/harness-prompt-studio`: prompts, versions, datasets, completions and evaluators of
Prompt Studio (v2 plugin, id `prompt-studio`).

## Boundaries

- `src/shared/` holds the decorated models, constants, contracts, parameter rules and errors.
- `src/backend/` holds `PromptStudioService` (`harness-prompt-studio`), `PromptRunService`
  (`harness-prompt-studio-runs`), the `prompt-studio` controller, the `PromptStudio` update
  source and the bundle. A backend never imports `@decaf-ts/harness` at runtime.
- `src/ui/` holds the components and the plugin class.
- Every model applies `expose("never")` from the bundle: no generated CRUD route reaches a row.
- A used version never changes: saving text for an owner whose head version has `usedAt` creates
  the next version instead of rewriting it.
