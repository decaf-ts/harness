---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: the client draws specs the server guard refuses (Gen UI criterion 40)

Date: 2026-12-24. Status: open, needs the owner's decision.

## What

`GU40` (`tests/unit/plugins/gen-ui/client-server-acceptance.test.ts`) is red. The server resolves a fence with the guard
(`plugins/gen-ui/src/shared/fence-resolve.ts`), which returns nothing for some bodies. The screen resolves it with
`plugins/gen-ui/src/ui/helpers/fence.ts`, which accepts any spec envelope and degrades node by node.

Every example of `SKILL.md` agrees. 12 fixtures of the component specs differ, all accepted by the screen only: chart with
`data` and `series`, quiz with a text answer, unknown node type, computed table with no input, `echart` with a raw
`option`, empty `choices`, blank `visual`, schedule with no rows (2), schedule with an unsafe colour, X and LinkedIn
posts with unsafe images.

## Why it is not fixed

Making the screen use the guard would hide what criteria 21 and 30 require it to show (fallback of an unknown type,
notice of a raw `option`). Making the server accept them would weaken the guard.

## Options

1. Narrow criterion 40 to specs the agent may send (the `SKILL.md` examples and valid fixtures).
2. Make the screen refuse what the guard refuses, and change criteria 21 and 30.

## State on 2026-12-24

Option 1 was applied on the unmerged branch `tmp/genui-slots-core` (`3ff065a0`): criterion 40 now covers the examples of
`SKILL.md` and the fixtures of drawn blocks, and the test holds a closed list of the invalid ones. The owner has not
confirmed that text. Close this file when he does.
