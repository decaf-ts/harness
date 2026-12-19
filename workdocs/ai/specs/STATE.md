# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | A provider advertises the models with a faster tier through `LlmProviderDescriptor.fastModels?: string[]`; the UI shows a Fast mode row only for a listed model | additive to the `models: string[]` contract every `@llmProvider` plugin declares; spec `harness-chat-pixel-parity` door 1 | active | 2026-12-19 |
| AD-002 | Workspace approval modes are `'agent' \| 'edits' \| 'auto' \| 'full'` in that display order, default `'edits'` | four modes of the owner's permission print; spec `harness-chat-pixel-parity` door 2 | active | 2026-12-19 |
| AD-003 | Shared `src/ui/agent` components expose `theme = input<Partial<I<X>Theme>>()` merged with the library `mergeTheme`; a caller restyles through it, never by descendant selectors | the library component contract, so consumers customise from outside; spec `harness-chat-pixel-parity` door 4 | active | 2026-12-19 |
| AD-004 | Auto-compact is a per-session setting `settings.autoCompact: 'auto' \| '200k' \| '1m'` that `CompactionService` honours (`200k`/`1m` -> `min(N, contextWindow)`, `auto` -> the global rule) | owner answer Q2, 2026-12-19; spec `harness-chat-pixel-parity` door 6 | active | 2026-12-19 |
| AD-005 | Fast-tier capability comes from the provider's catalogue entry (`service_tiers` id `priority` / name `fast`, or `additional_speed_tiers` `fast`) or a declared `fastModels`, never from the vendor name; a custom provider stores it as `fastModels` on its row | owner answer Q1, 2026-12-19; rule read in the reference app and the subscription providers; spec `harness-chat-pixel-parity` door 7 | active | 2026-12-19 |
| AD-006 | The chat composer card's background is an input (`ElementColor \| 'none'`, default `'none'` = transparent); a host picks its surface | owner answer Q6, 2026-12-19 | active | 2026-12-19 |
