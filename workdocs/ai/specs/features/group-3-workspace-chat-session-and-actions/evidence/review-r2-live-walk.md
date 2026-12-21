# Review round 2 live walk (group 3)

Re-reviewer run, 2026-12-21, worktree `.claude/worktrees/genui`, head `1b4a602`, base
`d95890f`. API `http://127.0.0.1:3987`, web `http://127.0.0.1:4210` (Angular dev server),
isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`/`HARNESS__TOOLS__WORKSPACE_ROOT` under
`/home/demerson/.claude/jobs/5258da63/tmp/verify-r2`, workspace `Review Fix2 Walk`
(`workspace-28bee1ca-552b-4f37-aabc-dafa84094232`). Real `custom`/`pdm` env loaded into API
via `node --env-file=/home/demerson/development/pdm/harness/.env.local` (key never printed);
page received `HARNESS_API_BASE_URL=http://127.0.0.1:3987` via Playwright init script.
Servers stopped by PID, browser closed, `src/frontend/node_modules` symlink removed.

Session `agent-chat-1797848545270-1`; prompt for two `decaf-ui` fences with `Pick A`/`Pick B`
rendered blocks `text:4`/`text:4` and specs `text:4:inline:0`/`text:4:inline:1`.

1. Clicked `Pick B`: reply `Picked B.` appended live; block 1 provenance
   `data-status="sent"` name `pick_b`; sibling block no provenance.
2. Sent normal live turn `Reply with exactly: MID`: `midUser: 1`, `midReply: 2` (one user line
   plus one assistant reply; single copy).
3. Clicked `Pick A` on the same block (latest action after the intervening normal turn):
   `midUser: 1`, `midReply: 2`, `pickA: 1`, `pickB: 1`; no duplicate MID user/assistant pair.
   Blocks stayed `text:4` / `text:4:inline:0` / `text:4:inline:1`; provenance still
   `data-status="sent"` `pick_a` on block 0 and `pick_b` on block 1. DOM tail showed one
   `Reply with exactly: MID` / `MID` turn between `[genui-action] pick_b` and
   `[genui-action] pick_a` (raw `evidence/review-r2-live-walk.txt`).

Round-1 refusing finding is fixed end-to-end at head; no new issue found in the round-2 diff.
