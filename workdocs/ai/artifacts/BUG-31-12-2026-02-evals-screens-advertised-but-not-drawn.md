---
author: claude/sonnet-5.6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2026-12-31
---

# Evals screens are advertised but not drawn

## Found while

Comparing prompt IDE features against the harness (2026-12-31), see `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md`. Found by reading code, not by running it.

## Symptom and evidence

`plugins/evals/README.md` lists the pages `/evals`, `/evals/prompt` and `/evals/runs/:runId`. `plugins/evals/src/ui/plugin.ts` states that no route and no slot draws its screens. `comparePromptVariants` in `plugins/core/src/ui/api/harness-api.service.ts:1486` has no caller.

## Suggested fix

Wire the screens, or correct the README and the manifest.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
