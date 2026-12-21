---
author: claude/opus-5.5
session: skt-planner (subagent of 2f58d598-8f5d-43b1-a4b3-463d809b5934)
date: 2026-12-20
---

# BUG: e2e suites still drive `ngx-decaf-at-file-composer`, which the app no longer renders

## Found while

Planning `TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui` on 2026-12-20, branch
`task/genui-2f58d598`, base `643417f`.

## Symptom and evidence

No template or component under `src/` renders `ngx-decaf-at-file-composer` or a `.at-file-composer`
element: the workspace chat uses `ngx-decaf-chat-composer` plus `ngx-decaf-harness-at-file-picker`
(`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:124`).
These Playwright specs still wait for the old composer and cannot pass against the current client:

- `tests/e2e/at-file-composer.e2e.ts` (whole file, `.at-file-composer`, `.at-file-picker__row`,
  `.at-file-dock`)
- `tests/e2e/p9v-ui-live-chat.e2e.ts:247,266,292,318`
- `tests/e2e/phase2-plugin-matrix.e2e.ts:1212,1224`
- `tests/e2e/saa-4622-first-open-flow.e2e.ts:432,863,1256`

Reproduce: `grep -rn "at-file-composer" src` returns nothing; run
`npx playwright test -c tests/e2e/playwright.i18n.config.ts tests/e2e/at-file-composer.e2e.ts`
and the first wait for `.at-file-composer ... textarea` is expected to time out (not run while
filing this; the absence of the selector in `src/` is the evidence).

## Suggested fix

Point the specs at the current surface (`[data-testid='chat-composer-input']` inside the workspace
chat, `[data-testid='harness-at-file-picker']` and its rows), or delete the cases that covered the
old dock, which has no current equivalent.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
