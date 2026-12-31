---
author: claude/sonnet-5.6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2026-12-31
---

# llm-judge grader fails every case

## Found while

Comparing prompt IDE features against the harness (2026-12-31), see `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md`. Found by reading code, not by running it.

## Symptom and evidence

`src/backend/core/eval/models.ts:42` says `llm-judge` is resolved against a plugin-contributed grader and skipped when none is registered. `scoreOne` (`src/backend/core/eval/EvalService.ts:1157`) has no case for it: the default branch returns score 0, passed false, and no grader registry exists. `llm-judge` and `custom` are accepted at suite creation (`EvalService.ts:336`), so any suite using them fails every case.

## Suggested fix

Implement the judge grader, or reject both kinds at suite creation.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
