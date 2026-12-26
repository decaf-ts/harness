# AGENTS.md — `@decaf-ts/harness-memory`

## Purpose

Harness-internal plugin package (`harness/plugins/memory`) porting the
audit-required capability surface of upstream `dsh-mnemon` 0.5.59 (SAA-2049
verdict: CLEAN, audited HEAD `341968ba`; refreshed 2026-12-02 to `acbd5b6b` by
SAA-2194). It provides composable, view-based context: layered working,
project and cross-session memory, a reversible memory-provider registry, the
View/Route/Action protocol with receipts, prompt assembly, and memory-backed
skills. It is loaded through `PluginLoaderService` from the v2
`decaf.plugin` manifest (`apiVersion: 2`, `id: "memory"`,
`entry: "./lib/esm/index.js"`) and only when the package name is in the plugin
allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — the pure contracts, defaults, errors and environment config,
  plus the decorated `MemoryEntry` (persisted) and `MemorySettings` (`@panel`)
  models. Imported by both the backend and the client.
- `src/backend/` — the digest and id helpers (`helpers/identity.ts`, Node only),
  the layered memory services, provider registry, local
  provider, default-three-tier strategy, snapshot/View rendering, the two model
  tools, the memory-backed skill provider, and the `memoryBundle` registration
  for the imperative seams.
- `src/ui/` — the client-facing entry; re-exports the shared decorated models
  so the client contribution plane can resolve `memory.settings` and the entry
  model by manifest id. `src/ui/plugin.ts` is the `HarnessPlugin` (settings form
  and texts) and `src/ui/panels.ts` gives the session info box one line in
  `workspace.info.environment` (`settingsKey: "memory"`, no component): the box
  says whether memory is on and links to its settings.
- Root-level `bundle.ts`, `config.ts`, `contracts.ts`, `defaults.ts`,
  `errors.ts`, `models/`, `providers/`, `services/`, `skill/`, `strategies/`,
  and `tools/` are thin re-export shims kept for existing deep-import
  consumers; new code imports the `shared/`/`backend/` roots directly.

## Boundaries

- Owns the memory plugin's services, persisted `MemoryEntry` model, provider
  registry, default-three-tier strategy, snapshot and View rendering, tools,
  memory-backed skill provider, config, and errors.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `SystemPromptService`, `ToolRegistry`, `SkillRegistryService`,
  `agent/pre-step`, the tool guard). The Angular surface is limited to the
  plugin shell (settings form, texts) and the session info line; it draws no
  memory screen of its own.
- `harness/upstream/plugins/memory/**` is reference-only. Never modify it,
  never import from it, and never reference `upstream/` from shipped code.
- Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when
  this package changes.

## Security invariants (binding, from SAA-2049)

- **R1 write approval:** `mnemon_view_action` is `requiresApproval: true`; the
  harness tool guard decides before any memory write.
- **R2 quoted memory:** memory, snapshot and evidence text reach the prompt and
  tool results only inside labeled quoted envelopes carrying the anti-injection
  rule verbatim. Strategy guidance is the only trusted memory-authored prompt
  text.
- **R3 no patch JS:** the plugin never evaluates expressions and adds no patch
  overlay; configuration is `Environment.accumulate` only.
- **R4 secrets:** provider secret fields accept only decaf secret references;
  values are never stored, logged, or projected. `describe()` strips secret
  fields from its output.
- **R5/R7:** no network calls in default config; project and cross-session
  memory persist through decaf `ModelService` over the configured adapter
  (fs by default).
- Exact-id enforcement: only routes and actions offered by the current View
  execute; read grants stay host-side and are never model-rendered.
- Receipts gate writes: an action is reported committed only with
  `completion: "committed"`, `status: "succeeded"`, and a parseable
  `committedAt`.

## Conventions

- Every service is a core `@service("harness-memory-…")` class extending
  `Service`; every public method takes trailing contextual args and resolves
  `logCtx(...)`. No `console.*`.
- All failures are `BaseError` subclasses from `src/shared/errors.ts`.
- `MemoryEntry` uses `@pk()` alone; every other field is `@prop()`, and the
  array-typed `branches` field also carries `@list([String])`.
- Settings: one `@table` model, `MemorySettings`, registered and saved by `harness-memory-settings`
  through `GET`/`PUT /memory/settings`, which answer also while the plugin is off (`registerAlways`).
  While no row is saved the `MEMORY__...` environment is in force; once saved, the row wins for the
  fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
  `decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. The skill version routes follow a restart, or the plugin off and on.
- Config is `Environment.accumulate` under the `memory` group
  (`MEMORY__VIEW__MAX_PROJECTION_CHARACTERS`, `MEMORY__SNAPSHOT__ENABLED`, …).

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
