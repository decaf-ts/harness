---
author: claude/fable-5
session: dmc-codebase-analysis-generate
date: 2026-12-18
---

# BUG-18-12-2026-01 — AGENTS.md module map drifts from the actual tree

## Context

Found on 2026-12-18 during `/dmc-codebase-analysis generate` (system map + seven codebase docs),
while tracing the runtime slice via codegraph for the architecture map.

## Symptom and evidence

The project `AGENTS.md` module map and plugin table drift from the working tree:

1. Module map omits `src/ui/` — the harness-owned UI component areas (`harness/`, `gen-ui/`,
   `slots/`, `agent/`) exist under `src/` (see `ls src/`; the AGENTS.md "Frontend" section itself
   documents `src/ui`, so the module map tree is the stale part).
2. Plugin table lists 8 plugin packages; `ls plugins/` shows 26 npm-workspace packages
   (audit, board, board-github, board-jira, cost, creator, dummy, evals, extensions-marketplace,
   files, gen-ui, inbox, memory, modlens, office, projects, providers, rewind, runners,
   sandbox-bwrap, session-auto-resume, studio-agents, studio-workflows, terminal, workflow,
   workspaces).
3. LLM provider set described differently across docs: AGENTS.md decision #2 names
   deepseek/custom(mock)/OpenAiCompatible; README.md:47 names DeepSeek/OpenAi/Mock;
   `.env.template` advertises deepseek/custom/mock; code has four service classes
   (DeepSeekLlmService.ts:69, OpenAiCompatibleLlmService.ts:27, OpenAiLlmService.ts:52,
   MockLlmService.ts:27).

Per AGENTS.md binding decision 11 ("AGENTS.md files record the current architecture only — no
changelog"), the map must reflect the current tree.

## Suggested fix

Update the AGENTS.md module map to include `src/ui/` and the full plugin list; align the provider
set description across AGENTS.md, README and `.env.template` (or document why `OpenAiLlmService`
is code-only). Re-run `ls src/ plugins/` and the codegraph blast radius as the source of truth.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
