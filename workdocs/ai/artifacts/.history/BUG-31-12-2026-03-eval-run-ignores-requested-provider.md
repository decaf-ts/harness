---
author: claude/sonnet-5.6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2026-12-31
---

# Eval run ignores the requested provider

## Found while

Comparing prompt IDE features against the harness (2026-12-31), see `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md`. Found by reading code, not by running it.

## Symptom and evidence

`RunEvalSuiteRequest.provider` is stored on the run (`src/backend/core/eval/EvalService.ts:831`), but `invoke` (`EvalService.ts:1077`) passes only `request.model` to `invokePrompt`, so the requested provider never reaches the selector, while the run record names it. Which provider the selector then picks was not checked.

## Suggested fix

Pass the provider through `invokePrompt` to the LLM selector.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
