# AGENTS.md — `@decaf-ts/harness-workflow`

## Purpose

Harness-internal plugin package (`harness/plugins/workflow`) porting the
audit-required capability surface of upstream `dsh-pstack` 0.5.0. It is loaded
through `PluginLoaderService` from the `decaf.harness.plugin` manifest, and only
when the package name is in the plugin allowlist.

## Boundaries

- This package owns the workflow plugin's services, tools, models, controller,
  config, and bundled static skills. It does not own the harness core seams it
  consumes (`BundleContext`, `ToolRegistry`, `SkillRegistryService`,
  `AgentLoopService`, `SessionLogService`, `SystemPromptService`).
- `skills/` is copied static content from the audited upstream commit
  `0d26fc4c`. Do not add code that imports from `harness/upstream/**`; upstream
  stays byte-untouched. Keep `skills/skills-lock.json` and
  `skills/UPSTREAM-LICENSE` with the content.
- Never port `make-bot-ui/` (audit F-1). Do not reintroduce the playground or a
  runtime-fetched `agent-browser` skill (audit F-2).
- Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when
  this package changes.

## Conventions

- Every service is a core `@service("harness-workflow-…")` class extending
  `Service`; every public method takes trailing contextual args and resolves
  `logCtx(...)`. No `console.*`.
- All failures are `BaseError` subclasses from `src/errors.ts`.
- Persisted models use `@pk()` alone for the primary key and `@prop()` unless
  validation is stacked. The role and preference models are registered through
  `ctx.registerModel` by the bundle.
- Read-only enforcement is a real guard, not prompt text: the plugin installs a
  `tools/pre-execute` bail handler and narrows the child tool schema.
- The provider must name the active harness provider; the harness LLM seam
  selects one provider at boot.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.
