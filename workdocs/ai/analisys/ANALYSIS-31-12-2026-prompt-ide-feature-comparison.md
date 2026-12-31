# Prompt IDE: feature comparison (2026-12-31)

> Research record. Current decisions and components: [Prompt Studio](ANALYSIS-31-12-2026-prompt-studio.md).

Goal: build our own prompt IDE as a harness plugin, using Promptmetheus as the reference.

Values: **yes**, **partial**, **planned**, **?** (not confirmed in the pages read, which is not the same as "no"), **no** (checked in code).

Plan column: **reuse**, **extend**, **build**, **skip** (proposal, not decided).

## Matrix

| Feature | Promptmetheus | Agenta | Langfuse | ChainForge | promptfoo | Harness today | Our plugin |
|:--|:--|:--|:--|:--|:--|:--|:--|
| Prompt as reorderable blocks with variants | yes (Text, Data; mute, drag) | ? | ? | partial (chained templates) | ? | no | build |
| Variables | yes (project, prompt) | ? | yes | yes | yes | partial (`$ARGUMENTS`, `$1` in custom commands only) | build |
| Datasets | yes (5-10 items advised) | partial | yes | yes | yes | partial (frozen cases, backend) | extend |
| Datasets feeding blocks | yes | ? | ? | partial (feeds variables, not blocks) | partial (feeds variables, not blocks) | no | build |
| Run over datasets | partial (one run per variant) | partial | yes | yes (cross product) | yes | partial (backend) | extend |
| Manual rating | yes (Great/Good/Neutral/Bad) | yes | yes | ? | ? | partial (chat message feedback only) | build |
| Rating propagates to every variant used | yes | ? | ? | ? | ? | no | build |
| Snapshot of variants and variables per completion | yes (Fragments) | ? | ? | ? | ? | no | build |
| Code evaluators | partial (length, text, number) | ? | yes | yes | yes | partial (exact, contains, regex, JSON required keys) | reuse (plus harness sandbox for code) |
| LLM judge | planned | yes | yes | yes | yes | no (declared, not implemented) | reuse (port `with-ai` judge) |
| Rating/score statistics | yes (by model and variant) | partial | yes | yes (plots) | yes | partial (pass rate, score) | build |
| Versioning | yes | yes (agents) | yes (labels) | ? | ? | partial (agent profiles only) | build |
| Version diff | ? | yes (compare runs/versions) | ? | ? | ? | partial (diff component exists, not wired to prompts) | reuse |
| Side-by-side model comparison | ? (variants, ratings by model) | partial | yes | yes | yes | partial (aggregate scores only) | extend |
| Model parameters | yes | partial | yes | yes | partial | partial (`LlmRequest` has them; eval sends none) | extend |
| Token and cost per completion | yes | yes | ? | ? | partial | partial (pricing and `CostService` exist; eval drops it) | reuse |
| Tools / function calling | ? | partial | yes | ? | yes (assertions) | partial (`LlmRequest.tools`; not in eval) | skip for v1 |
| Structured output | partial (JSON mode) | ? | yes | ? | yes (validation) | partial (schema grader) | skip for v1 |
| Export | yes (CSV, XLSX, JSON) | ? | ? | yes (XLSX) | partial | no (session export only) | build |
| Deploy prompt as API | planned (Endpoints) | ? | yes (SDK fetch) | ? | partial (CLI, library) | no | skip for v1 |
| Collaboration | yes (Team plan) | yes | yes | partial | partial | ? | skip |
| Tracing | partial (fingerprint, history) | yes | yes | ? | partial | partial (session event log, not for evals) | skip for v1 |
| Prompt chaining | ? | ? | ? | yes | ? | partial (workflow engine in `src/backend/core/workflow`; screen not checked) | skip for v1 |
| License | proprietary | MIT | MIT core | MIT | MIT | - | - |

## Correction

The first recommendation (Agenta as the closest open source match) is wrong or at least unconfirmed: the current README and docs describe an agent workspace, and no prompt playground page was found. Older v1.0 docs were not read. On confirmed features, **ChainForge** covers prompt x model x data comparison best, and **Langfuse** covers versioning, playground and evaluators best. Neither was confirmed to offer Promptmetheus-style blocks.

## What the harness has

- `EvalService.comparePrompt` (`src/backend/core/eval/EvalService.ts:936`): variants x models x cases. Returns only pass rate, score, delta and regressions. Outputs, tokens, cost and latency are dropped. No route lists past comparisons.
- `invokePrompt` (`EvalService.ts:1092`): one user message `prompt\n\ninput`. No system role, variables, parameters or provider.
- Graders (`EvalService.ts:1157`): `exact`, `contains`, `regex`, `schema`. `llm-judge` and `custom` always score 0.
- Models (`src/backend/core/eval/models.ts`): suite, case, run, case result, prompt eval run.
- Screens (`plugins/evals/src/ui/components/harness-evals/`): presentational, not drawn by any route or slot (`plugins/evals/src/ui/plugin.ts`).
- Agent publish, versions, restore and test bench: agent profiles only (`src/backend/core/studio/AgentProfileService.ts`).
- Providers, models and pricing: `plugins/providers`, `src/backend/core/ai/pricing`, `src/backend/core/cost`.

## Starting point and reuse

No open source tool is worth copying whole. Start from our own screens and reuse:

| Source | Take | How |
|:--|:--|:--|
| ChainForge (MIT), `chainforge/react-server/src/backend/template.ts` | variables and combinations | port, keep the license notice (file not read yet) |
| `decaf/with-ai/evals/lib/judge.ts` | weighted rubric, judge prompt, tolerant JSON parser | copy, call through `harness-llm`; or publish it from `with-ai` and depend (`evals` is not in the package `files`) |
| Harness `SandboxPolicyService` (`src/backend/core/tools/SandboxPolicy.ts:601`) with `plugins/sandbox-bwrap` | code evaluators run as a confined subprocess | reuse; `sandbox-bwrap` is Linux only, off by default, and does not isolate the network in ordinary profiles. `as-graph` `IsolatedVmCodeSandboxEvaluator` is the alternative if in-process JavaScript with a memory limit is needed |
| Harness core | providers, pricing, datasets, `exact`/`contains`/`regex`/`schema` graders | reuse |

promptfoo: not a dependency for v1. What parity and the judge need is small.

Owner note (2026-12-31): the `AGENTS.md` rules, such as no `with-ai` dependency in core, may be revisited.

The sibling repo search was by grader and pricing names, not a full read.

## Scope of v1 (owner decisions, 2026-12-31)

v1 ships only with functional parity with Promptmetheus. It replaces the earlier reduced v1 list, and the "skip for v1" marks in the matrix hold only for features Promptmetheus does not ship.

Proposed plugin name (not confirmed): **Prompt Lab**, `plugins/prompt-lab`.

Added beyond parity: **LLM judge**. Port the prompt and parser of `decaf/with-ai/evals/lib/judge.ts` to core and call it through `harness-llm`. This also resolves `BUG-31-12-2026-01`.

Not parity, so not required: code evaluators and their sandbox (Promptmetheus has none shipped).

### To build

- Models: prompt, block, variant, completion, rating; project scoping of prompts, variables and datasets.
- Block editor (Text and Data blocks, reorder, mute, variants) from our components: `for-angular` `fieldset` reorder or kanban drag, `code-editor` or core `text-editor`, `code-block` preview. To prove: `code-editor` shows no input for extra CodeMirror extensions (variable highlight), and `fieldset` reorder is bound to a form.
- Local and project variables; datasets with prefix and suffix.
- Compiled preview with SHA-256 fingerprint.
- Completion list: display modes, search, rating filter, tokens, cost, time.
- Four-level rating that propagates to every variant used; variant highlight; fragments snapshot; version history.
- Model parameter panel; check each provider accepts seed, penalties, JSON mode and web search (`LlmRequest.extra`).
- Length and number evaluators (text ones exist).
- Statistics by model and variant; spend dashboard (`usage` plugin).
- Export TXT, CSV, XLSX, JSON (no XLSX library in the project yet).

The parity list comes from their docs and homepage; FAQ and detailed pricing were not read.

### Open

- Does parity include the Team plan (real-time shared workspace, user management)? The harness is single user.
- New plugin (recommended) or extend `plugins/evals`.

## Sources

- Promptmetheus: <https://promptmetheus.com/>, <https://docs.promptmetheus.com/> (prompts, variables, datasets, completions, evaluators, models, dashboard, projects)
- Agenta: <https://github.com/Agenta-AI/agenta>, <https://agenta.ai/docs/>, <https://agenta.ai/docs/guides/evaluate-an-agent>
- Langfuse: <https://langfuse.com/docs/prompt-management/overview>, <https://langfuse.com/docs/prompt-management/features/playground>, <https://langfuse.com/docs/evaluation/overview>
- ChainForge: <https://github.com/ianarawjo/ChainForge>, <https://chainforge.ai/docs/>
- promptfoo: <https://github.com/promptfoo/promptfoo>, <https://www.promptfoo.dev/docs/intro/>, <https://www.promptfoo.dev/docs/configuration/expected-outputs/>
