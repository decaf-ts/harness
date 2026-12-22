# Provider registration lives in the providers plugin

**Base commit:** 50c62e1d

## Playbook: feature

In place on `refactoring` (owner's order): no worktree, no branch, no push.

## Trace

- Boot: `src/server/bootstrap.ts:1742` (`Service.boot()` boots `LlmSelector`) runs before `loader.activateAll()` at `:2088`, so adapters owned by a plugin need the unbound state and `rebind()`.
- Listing: `LlmSelector.isConfigured`/`configuredProviders` -> `src/server/controllers/ai.controller.ts`, `SessionsApiService.usableSelection`.
- Keys: `resolveLlmConfig` and `LlmSelector.applyProviderOverride`; `DeepSeekLlmService` also reads `process.env` itself; `credentialEnvNames` scrubs child processes from the table that is being removed.
- Rows: `plugins/providers/src/services/ProvidersService.ts` (`register`, `create` has a `deepseek` exemption to drop).

## Data shape

Listed = enabled row | env-configured provider (`HARNESS__LLM__*` with base URL and model) | third-party contribution | chosen mock. Adapters are a `Map<id | "*", ctor>` in the selector, never listed.

## Owner decisions added after the first plan

Model renamed `CustomProvider`/`ProviderDefault` (same tables), `protocol` field, model records, form drawn from the model, fetch-models dialog, https only, screen split, cards moved and nothing removed. Names: `list/list.component.ts` `DcfHarnessProvidersListComponent`, `form/form.component.ts` `DcfHarnessProvidersFormComponent`, thin app page `DcfHarnessProvidersPage`. Out: quota, balance, usage, subscriptions, local CLIs, skill edits. One question stays open (`plan.md`): fate of `src/ui/harness/providers/`; it blocks only the last step of slice S5.

## Throughput

- blocking first steps: core seam (`./llm` export, `registerAdapter`, `rebind`, unbound service, key rules)
- independent workstreams: n/a - plugin adapters, listing route and screen each depend on the previous one; one implementer
- shared mutable state: `LlmSelector` provider maps
- smallest safe decomposition: one implementer, slices core seam -> move adapters -> model, listing and models route -> context window -> screen -> records

## Decision

Probe: a source mapping of `@decaf-ts/harness/llm` fails the plugin build with TS6059, so the plugin maps it to the built declaration and the root builds first.

P3 (`evidence/PROPOSALS.md`, written by the planner: it runs as a subagent entry). Doors in `plan.md` Landing.

DECISION FLAGGED FOR REVIEW: the plugin imports the new `@decaf-ts/harness/llm` with `import type` only and receives the module at runtime as `BundleContext.llmCore` vs a static value import - the value import does not resolve from the built plugin and risks two copies of core.

DECISION FLAGGED FOR REVIEW: headless keeps `HARNESS__LLM__*` but needs `HARNESS__LLM__BASE_URL` and `HARNESS__LLM__MODEL` vs the DeepSeek adapter keeping a default address and model - an environment key must never reach a vendor default.

DECISION FLAGGED FOR REVIEW: a user with only `DEEPSEEK_API_KEY` loses the listed provider, no migration, documented in `PARITY.md` and the empty state vs seeding a disabled DeepSeek row.

DECISION FLAGGED FOR REVIEW: saved `openai` default and sessions are left untouched; a turn that names no provider follows the existing fallback vs refusing it.

DECISION FLAGGED FOR REVIEW: the context window follows provider and model through the existing `request/context` event and `LlmSelector.contextWindow`, leaving `configureContextWindow` unused and untouched vs re-keying that global table - no global state, replay-correct.

DECISION FLAGGED FOR REVIEW: `maxTokens` and `name` are stored only vs applied to requests and labels - only `contextWindow` was asked to reach a calculation.

DECISION FLAGGED FOR REVIEW: moved cards are named `DcfHarnessProviders{Routing,Budget,Catalog,Settings}Component` in `routing/`, `budget/`, `catalog/`, `settings/`, and the app page file is `providers.page.ts` vs other names - only the naming rule was given for them.

DECISION FLAGGED FOR REVIEW: id-keyed metadata (`REASONING_EFFORTS`, pricing, context windows) stays in core/shared, and third-party `@llmProvider` plugins and `mock` keep their listing rule vs removing them.

## Baseline gates (at 50c62e1d, vendor key variables unset)

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src plugins/providers tests` | 0 errors, 1 warning |
| `npx eslint .` | RED before this task: 7803 errors outside those paths; not a gate here |
| scoped jest, `tests/unit/(core/llm, core/credentials, core/ai, plugins, structure, parity, server/boot-config, cli)` | 191 suites passed, 1 skipped; 1394 tests passed; 16 s |
| `npm run test:frontend` | 268 files passed |
| `plugins/providers` tests, root jest config | 2 failed, 86 passed (30 s timeouts) |
| `plugins/providers` tests, package jest config | 22 failed, 66 passed (5 s timeouts) |

The exact `checks.md` `Run unit` line at base (build, plugin build, `--preserve-symlinks`, integration consumers, `plugins/providers/tests`): exit 0, 390 suites passed, 1 skipped, 2819 tests passed, 4 skipped, 152 s in total. The providers timeouts in the two rows above come from the other two invocations and do not reproduce here: use the `Run unit` line. Their cause was not established (network dependence is a guess); new tests stay offline through `egress.resolveHost`/`fetchImpl`. Logs in `evidence/`.

## Complexity

10 - core seam with boot-order change, key-handling rules, a stored-shape change with read migration, context-window routing, a moved and redrawn screen, about 70 files with consumers outside the task.

## Regression test

required: `checks.md` C1-C35; above all C6 and C7 (key destination and child-process scrub), C8 (headless still works) and C23 (saved `openai` data), C26 (old rows still read) and C29 (window per provider) - shared code, a public contract and behaviour no test guards today.

## Findings outside the task

- `workdocs/ai/artifacts/BUG-22-12-2026-64-hook-event-types-never-registered.md`
- `TICKET-22-12-2026-07` is closed by this feature (move to `.history/` in the closing commit).

## Planner note

One planner command that also read `.env*` files was denied by the auto-mode classifier; it was not retried and no `.env*` file was read.

## Tokens

- planner: not available
