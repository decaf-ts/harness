# FIX2 — C11 action → normal turn → action live walk (2026-12-21)

Worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`. API `http://127.0.0.1:3987`,
web `http://127.0.0.1:4210` (Angular dev server), isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`/
`HARNESS__WORKSPACES__ROOTS` under `/home/demerson/.claude/jobs/e055733e/tmp/fix2-walk`,
workspace `Fix2 Walk` (`workspace-9672704e-86f8-4321-a8e2-bb19ef2a5caf`), session
`agent-chat-1797848333591-1`. Real `custom`/`pdm` env loaded from
`/home/demerson/development/pdm/harness/.env.local` into the API process only (key never printed).
Page received `HARNESS_API_BASE_URL` through a Playwright init script; `environment.ts` not edited.

Sequence: fresh workspace prompt asking for two `decaf-ui` fences (`Pick A`/`Pick B`), click `Pick B`
(action turn ends seq 29), send normal live turn `Reply with exactly: MID`, then click `Pick A` on the
same block (action turn ends seq 50). DOM read after each step (`evidence/fix2-live-walk.json`):

- after first click: blocks `text:4:inline:0` / `text:4:inline:1`, second block provenance
  `data-status="sent"` (`Action: pick_b`, `Sent to the model`).
- after normal `MID` turn: `midUser: 1`, `midReply: 1`, `messages: 6`; provenance still
  `data-status="sent"` on `text:4:inline:1`.
- after second click (`Pick A`, following the intervening normal turn): `midUser: 1`,
  `midReply: 1`, `pickA: 1`, `pickB: 1`, `messages: 8` (roles user/assistant ×4), no duplicate
  normal turn. Blocks stayed `text:4` / `text:4:inline:0` / `text:4:inline:1`; first block provenance
  `data-status="sent"` (`pick_a`), second block provenance `data-status="sent"` (`pick_b`).
  Application console errors: none (only browser network-log 404s from absent terminal plugin and
  the expected `GET /sessions/<new>` probe were filtered).
