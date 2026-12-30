# AGENTS.md — `@decaf-ts/harness-workflow`

## Purpose

Harness-internal plugin package (`harness/plugins/workflow`) porting the
audit-required capability surface of upstream `dsh-pstack` 0.6.0-rc.2 (audited
at `0d26fc4c`; refreshed 2026-12-02 to `dbf27e87` by SAA-2194). It is loaded
through `PluginLoaderService` from its v2 `decaf.plugin` manifest, and
only when the package name is in the plugin allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — decorated decaf models (the persisted
  `WorkflowRoleConfiguration` and `WorkflowPreferences`, plus the read-only
  `@panel`-decorated `WorkflowSettings`), pure role/route contracts, the
  `WorkflowEnvironment` config, the workflow context helper, and the error
  hierarchy. Imported by both the backend and the client.
- `src/backend/` — the skill provider, role/catalogue/preferences/readonly/
  poteto/subagent services, the `pstack_*` tools, the `/workflow` controller,
  and `workflowBundle` for the imperative seams. Node-only.
- `src/ui/` — the client-facing entry; re-exports the shared decorated models
  so the client contribution plane can resolve `workflow.settings` by manifest
  id without importing backend services.
- Root-level `bundle.ts`, `config.ts`, `contracts.ts`, `context.ts`,
  `errors.ts`, `models/`, `roles/`, `services/`, `skills/`, `tools/`, and
  `http/` are thin re-export shims kept for existing deep-import consumers; new
  code imports the `shared/`/`backend/` roots directly.

## Manifest and contributions

- v2 manifest: `apiVersion: 2`, `id: "workflow"`, `entry: "./lib/esm/index.js"`,
  capabilities `panels`, `models`, `tools`, `services`, `controllers`,
  `skills`, `events`.
- The `@panel({ id: "workflow.settings", slot: "sidebar", … })` decorator on
  `WorkflowSettings` is the plugin's client contribution; the loader v2 entry
  scan publishes it to the server catalog and the client plane renders it from
  the shared model decoration. The settings model mirrors
  `WorkflowEnvironment.workflow` read-only.
- The Settings > Workflow page is another model, the stored
  `WorkflowPreferences` (`@panel` `workflow.preferences`, repeated in
  `decaf.plugin.settings`), given as `settings` by `WorkflowPlugin`
  (`src/ui/plugin.ts`) over `GET`/`PUT /workflow/settings`, which answer while
  the plugin is off.
- The imperative registrations (persisted models, three skill providers, tools,
  read-only guard, poteto prompt section, controller, SSE) stay in the
  `workflowBundle` escape hatch because they are not model metadata; each is
  pushed through `ctx.effect` so disable unwinds it.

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
- All failures are `BaseError` subclasses from `src/shared/errors.ts`.
- Persisted models use `@pk()` alone for the primary key and `@prop()` unless
  validation is stacked. The role and preference models are registered through
  `ctx.registerModel` by the bundle.
- Read-only enforcement is a real guard, not prompt text: the plugin installs a
  `tools/pre-execute` bail handler and narrows the child tool schema.
- `WorkflowPotetoService.setEnabled` refuses an unknown conversation (`404`
  through `sessions.getSession`) before writing the override or row; the bundle
  removes the durable `WorkflowPotetoMode` row (and the live checkpoint/read-only
  entries) on `workspace/session-deleted`.
- The provider must name the active harness provider; the harness LLM seam
  selects one provider at boot.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.

## Panel/slot model and SDK location

- A panel targets a host slot through `PanelContribution.slot`; there is no
  `@slot` decorator. The validated panel→slot and slot-control model (add /
  replace / remove / order / width / weight, contribution keys, precedence and
  known gaps) is `PARITY.md` §4.3 and `src/backend/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
