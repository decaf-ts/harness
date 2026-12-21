---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: custom provider offers catalogue models the configured endpoint cannot serve

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom

The model selector offers `deepseek-flash` and `deepseek-v4-pro` for provider `custom`; both fail on
the local proxy with 404 "No active credentials for provider: openrouter" *(live)*. The configured
model `pdm` works *(live)*, but the picker keeps sending `deepseek-flash` *(live)*.

## Evidence

- `src/shared/llm/models.ts:34-41` - `LLM_MODEL_CATALOG` is `deepseek-flash`, `deepseek-v4-pro`;
  `:56-57` - default model for `deepseek` and `custom` is `deepseek-flash`.
- `src/core/llm/LlmSelector.ts:69-98` - `builtinProviders()` gives `custom` `models: catalogModels`
  (the DeepSeek catalogue); `models()` (`:427-433`) returns that list. The configured
  `HARNESS__LLM__MODEL` (`.env.template:74`) is used as the active model (`:586`) but is not added
  to the `custom` model list.

## Verdict

API (core provider catalogue), plus config. The `custom` provider is an arbitrary OpenAI-compatible
endpoint, so the DeepSeek catalogue is a wrong default list for it. The frontend only shows what
the API lists. Not verified: whether the picker sends `deepseek-flash` because it is the listed
default or because the UI hard-codes it (`grep deepseek-flash src/frontend/src src/ui` finds no UI
literal, so most likely the listed default).

## Suggested fix

For `custom`, list the configured model first (and only the configured/contributed models unless
the operator lists more), and make it the default. Proof: the provider list shows `pdm` for
`custom`, the picker sends `pdm`, a real turn succeeds. API change: the owner decides when (handoff
rule: API problems are filed, frontend problems are fixed).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
