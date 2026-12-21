# FIX1 — C11 provenance survival live walk (2026-12-21)

Worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`. API `http://127.0.0.1:3987`,
web `http://127.0.0.1:4210`, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`/`HARNESS__WORKSPACES__ROOTS`
under `/home/demerson/.claude/jobs/e055733e/tmp/fix1-walk`, workspace `Fix1 Walk`
(`workspace-a28c5133-3298-4833-8db2-b1a6eefe326d`). Real `custom` provider/model `pdm` loaded from
`/home/demerson/development/pdm/harness/.env.local` into the API process only (key never printed).
The page received `HARNESS_API_BASE_URL=http://127.0.0.1:3987` through a Playwright init script,
so `environment.ts` was not edited. `src/frontend/node_modules` symlink removed; servers stopped
by PID; browser closed.

Fresh workspace page prompt (no prior session) requesting two `decaf-ui` fences with buttons
`Pick A`/`Pick B`. Rendered blocks before the click: `data-genui-block="text:4"` for both,
`data-genui-spec="text:4:inline:0"` / `"text:4:inline:1"`, session
`agent-chat-1797846883326-1`.

Clicked `Pick B`; `POST /genui/actions` accepted; sampled every 50 ms across the action turn end
(6 s):

```json
{"before":{"blocks":[{"b":"text:4","s":"text:4:inline:0","p":{"status":null,"name":null,"text":""}},{"b":"text:4","s":"text:4:inline:1","p":{"status":null,"name":null,"text":""}}],"hasReply":false},"timeline":[{"t":0,"blocks":[{"b":"text:4","s":"text:4:inline:0","p":{"status":null,"name":null,"text":""}},{"b":"text:4","s":"text:4:inline:1","p":{"status":null,"name":null,"text":""}}],"hasReply":false},{"t":50,"blocks":[{"b":"text:4","s":"text:4:inline:0","p":{"status":null,"name":null,"text":""}},{"b":"text:4","s":"text:4:inline:1","p":{"status":"sent","name":"pick_b","text":"Action:\npick_b\nSent to the model\nPayload\n{\"label\":\"Pick B\"}"}}],"hasReply":false},{"t":2200,"blocks":[{"b":"text:4","s":"text:4:inline:0","p":{"status":null,"name":null,"text":""}},{"b":"text:4","s":"text:4:inline:1","p":{"status":"sent","name":"pick_b","text":"Action:\npick_b\nSent to the model\nPayload\n{\"label\":\"Pick B\"}"}}],"hasReply":true}]}
```

After the action turn end (`hasReply: true`, `[genui-action] pick_b` and the assistant reply
appended live): the clicked block still has `data-genui-block="text:4"` /
`data-genui-spec="text:4:inline:1"` (no drift to `text:1`), and its provenance box remains
`data-status="sent"`, name `pick_b`, `Sent to the model`; the sibling block `text:4:inline:0`
keeps no provenance. No application console error (only browser network log lines for the
terminal plugin's absent `/terminal/interactions` 404, expected because the terminal plugin was
not allowlisted in this run).
