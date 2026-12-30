---
author: claude/claude-sonnet-5-6
date: 2026-12-24
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "Duplicate of TICKET-24-12-2026-06: same decaf-ui-bad donut chart with series spec that the server guard refuses and the screen accepts."
---

# The screen draws a fence that `SKILL.md` says is downgraded to a code block

## Symptom

`plugins/gen-ui/skills/genui/SKILL.md`, the `decaf-ui-bad` counter-example (a donut `chart` with `series`), says the fence
"silently downgrades to a code block". The server validator refuses it; the screen draws it.

## Cause

`resolveFenceSpec` of `plugins/gen-ui/src/ui/helpers/fence.ts` only parses the body and checks the envelope. It does not
run the guard of `plugins/gen-ui/src/shared/genui/guard.ts`.

## Decision needed

The owner picks: the screen applies the guard, or the skill states what the screen really does.

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
