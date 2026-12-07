### Description

Composable, layered memory for the decaf harness: working, project and cross-session layers, a provider registry, View/Route/Action receipts, prompt assembly and memory-backed skills

Composable, layered memory for the decaf harness, ported from upstream
`dsh-mnemon` 0.5.48 (SAA-2049, verdict CLEAN; capability-surface port only).

- **Layers:** working memory is in-process per session; project and
  cross-session memory persist through the decaf `ModelService` stack
  (`harness_memory_entries`).
- **Providers:** `MemoryProviderRegistryService` holds reversible provider and
  source registrations. `mnemon-native` is the only shipped provider; it
  contributes the three layered sources.
- **Views:** `MemoryViewService` composes a digested, session-pinned View per
  turn using the `default-three-tier` strategy. Views offer exact route ids
  (`search`, `recall`, `related`, `inspect`) and action ids (`mutate`), bound to
  host-side read grants and bounded by the View budget.
- **Tools:** `mnemon_view_route` (read) and `mnemon_view_action` (write,
  approval-required) execute only ids offered by the current View.
- **Prompt assembly:** `agent/pre-step` adds `mnemon:strategy`,
  `mnemon:runtime-memory` and `mnemon:view` sections. Memory text is always
  inside a labeled quoted envelope; the snapshot and View are composed once per
  turn.
- **Skills:** `MemorySkillProvider` catalogues project and cross-session skill
  entries through `SkillRegistryService`; `save()` writes them back to memory.

Configuration is `Environment.accumulate` under the `memory` group. Loading is
allowlist-gated by `PluginLoaderService`; see `AGENTS.md` for the binding
security invariants.
