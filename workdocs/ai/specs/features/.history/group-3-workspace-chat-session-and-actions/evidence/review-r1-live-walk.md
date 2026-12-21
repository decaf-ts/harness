# Review round 1 live walk (group 3)

Re-reviewer run, 2026-12-21, worktree `.claude/worktrees/genui`, head `6e7c430`, base
`f5f6a9e`. API `http://127.0.0.1:3987`, web `http://127.0.0.1:4210` (Angular dev server),
isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`/`HARNESS__TOOLS__WORKSPACE_ROOT` under
`/home/demerson/.claude/jobs/5258da63/tmp/verify-r1`, workspace `Review Fix1 Walk`
(`workspace-d0257cf3-9f2f-40b9-bee1-7db6c41b9465`). Real `custom`/`pdm` env loaded into API
via `node --env-file=/home/demerson/development/pdm/harness/.env.local` (key never printed);
page received `HARNESS_API_BASE_URL=http://127.0.0.1:3987` via Playwright init script.
Servers stopped by PID, browser closed, `src/frontend/node_modules` symlink removed.

## Refusing finding 1 re-check — RESOLVED

Fresh workspace session `agent-chat-1797847580751-1`; prompt for two `decaf-ui` fences with
`Pick A`/`Pick B` rendered blocks `text:4`/`text:4` with specs `text:4:inline:0`/
`text:4:inline:1`. Clicked `Pick B` and sampled every 50 ms (raw
`evidence/fix1-provenance-timeline.txt`):

```json
[{"t":0,"blocks":[{"b":"text:4","s":"text:4:inline:0","status":null,"text":""},{"b":"text:4","s":"text:4:inline:1","status":null,"text":""}],"hasAction":false,"hasReply":false},
 {"t":50,"blocks":[{"b":"text:4","s":"text:4:inline:0","status":null,"text":""},{"b":"text:4","s":"text:4:inline:1","status":"sent","text":"Action:\npick_b\nSent to the model\nPayload\n{\"label\":\"Pick B\"}"}],"hasAction":false,"hasReply":false},
 {"t":1250,"blocks":[{"b":"text:4","s":"text:4:inline:0","status":null,"text":""},{"b":"text:4","s":"text:4:inline:1","status":"sent","text":"Action:\npick_b\nSent to the model\nPayload\n{\"label\":\"Pick B\"}"}],"hasAction":true,"hasReply":true}]
```

After the action `turn/end` (`[genui-action] pick_b` and `Picked B.` appended live), the clicked
block kept `data-genui-block="text:4"` / `data-genui-spec="text:4:inline:1"` and its provenance
box `data-status="sent"` (`pick_b`); the sibling block kept no provenance. No drift to
`text:1`. Finding 1 is fixed.

## New regression — duplicate transcript messages on a later GenUI action

In the same session, after the first action reply, sent a normal live turn
`Reply with exactly: MID` (reply `MID`, one copy; raw `evidence/fix1-duplicate-after-click.txt`).
Then clicked `Pick A` on the original block (second accepted `POST /genui/actions`). After the
second action reply `Picked A.` rendered, the transcript contained:

```json
{"url":"...?sessionId=agent-chat-1797847580751-1","midUserCount":2,"midReplyCount":4,"pickAUserCount":1,"pickBUserCount":1}
```

`midUserCount: 2` = `Reply with exactly: MID` rendered twice; `midReplyCount: 4` = two user
lines containing `MID` plus two assistant `MID` replies. DOM order showed a duplicate
`Reply with exactly: MID` / `MID` pair (no `Completed` card) alongside the original live pair.
Root cause: `mergeActionTranscript` (`harness-session-transcript.ts:146`) slices from the FIRST
`genui/action` event, so `sessionTranscript` re-projects the intervening normal turn's durable
messages; their durable ids (`user-...`, `session:seq`) differ from the live SDK ids
(`sdk-...`, `harness:...:assistant`), so the id-set dedupe does not filter them and they are
appended again. The probe `evidence/review-r1-probe.ts` reproduces the same duplicate append:
`countBefore: 6`, `countAfter: 10` with `"user-3","s:11"` added after the live
`"sdk-user-2","harness:s:run-2:assistant"` pair.
