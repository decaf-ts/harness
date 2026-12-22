---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# 77 src/ui tests fail once their specs join the default frontend run

## Context

Found while working on TICKET-20-12-2026-04, which needs these green before the general globs can land.
The specs never ran in this repository. Full list with line numbers:
`workdocs/ai/tasks/TICKET-20-12-2026-04-src-ui-specs-not-compiled-by-frontend-te/evidence/remaining-failures.txt`.

## Symptom

| Area | Failures | What is seen |
| --- | --- | --- |
| `src/ui/agent/components` (30 files) | 41 | Mostly expect the old palette classes (`bg-white`, `text-teal-700`, `border-primary-500`) while the themes now use `--dcf-harness-*` tokens, or look for those token classes in the library `core.css`, which does not hold them |
| `src/ui/gen-ui` (4 files) | 6 | `genui-block`, `genui-echart`, `genui-visual-wiring`, `genui-plot` |
| `src/ui/harness/projects` (5 files) | 16 | Scoped credentials (7) and integrations (4): save and validation do nothing or show no message; settings (2): `aria-disabled` is missing after a cancel; projects page (1) and picker (2) |
| `src/ui/harness/studio` | 4 | `harness-agent-hierarchy.page`: create and save do not call the API |
| `src/ui/harness/{chat,integrations,providers}` | 4 | decisions, rewind confirm, integrations, provider manager (an `aria-describedby` points to a missing id) |
| `src/ui/harness/workspaces` | 3 | file preview (2, extra spaces in the heading text), workspaces page (1; its stubs were not repaired) |
| `src/ui/agent/services/GraphRunAgentChatTransport.spec.ts` | 3 | `onBackendAvailable` not called, a timeout, no event source |

## Cause

Only the palette group was read closely enough to call the specs outdated. The others were not triaged:
each can be an outdated spec or a real defect. Start with scoped credentials, integrations and the
agent hierarchy, where a user could lose a save.

## Reproduce

Apply `evidence/landing.patch` of the ticket folder, make `axe-core` resolvable, then run `npm run test:frontend`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
