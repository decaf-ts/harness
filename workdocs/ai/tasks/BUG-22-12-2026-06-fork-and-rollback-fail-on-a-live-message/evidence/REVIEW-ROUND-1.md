# Review round 1: BUG-22-12-2026-06

Scope: commits `866808d`, `baf5152`, `989137d`, `0c3c0a3`, `1febd87` only. Live runs at head with my own server:
scratch copy of `6ed0d3a` (last commit that compiles before `b9358be` moved the files tab; root and app `tsc` exit 0)
plus the task files from `1febd87`, own web dev server, API from the main checkout `lib` with isolated
`HARNESS__HOME`/`PERSISTENCE__ROOT`, OpenAI-compatible stub on loopback (mock replies, `slow` stream, `fail` 400, tool call).

## Live runs (own script, each case live and after a reload)

| Case | Result |
| --- | --- |
| (1) `f1`, `fail f`, Retry, `f3`, roll back on the `f1` reply | SAME live/reloaded: child `["f1","Reply: f1"]`; rewind 200 id seq 14 `user/message "fail f"` |
| (1) fork `f1` reply / last reply | SAME live/reloaded: children `["f1","Reply: f1"]` and the full screen |
| (2) two tabs A `a1`, B `b2`, A `a4`, A rolls back on the `a1` reply | SAME live/reloaded: child `["a1","Reply: a1"]`; rewind 200 id seq 14 `user/message "b2"` |
| (2) fork `a1` reply / last reply | SAME live/reloaded: `["a1","Reply: a1"]` and `["a1","Reply: a1","b2","Reply: b2","a4","Reply: a4"]` |
| (3) roll back on the last enabled reply (`one`,`two`,`three`) | SAME live/reloaded: child keeps `one`,`two`; retracts `three` seq 24; the last reply button is disabled |
| (3) roll back on a stopped reply | live: retracts the next stored user message (`s3` seq 23; other tab `o2` seq 23) -> `["s1","Reply: s1","slow s"]`; fork of it names the opener user message and gives `["s1","Reply: s1","slow s"]` |
| (3) twice in a row | `r4` retracted -> child `r1..r3`; immediately `r3` retracted -> child `r1,r2` |
| (4) fork in the same paths | covered above; stopped reply included |

Red/green: the changed specs in my scratch: at `866808d` 4 failed / 3 passed (component spec); at head 11 passed
(component + workspace service specs). Root and app `tsc` exit 0; ESLint on the changed files exit 0.

## Flagged decisions

- Roll back names the reply and reads the log at click time: sound; matches the required reload behaviour.
- Error and no-op when the log cannot place the next user message: sound (no screen guess). A normal user reaches it by:
  1. sending a message and pressing Stop before the agent loop commits `user/message`: the log has only
     `turn/start`, `step/start`, `session/checkpoint`, `step/end` cancelled, `turn/end` (no `user/message`), while the
     screen keeps the user row; Roll back on the earlier reply is enabled (probe `raceprobe.cjs`, stop after 5 ms;
     at 60 ms+ the message is stored and Roll back works).
  2. sending a message whose `POST /sessions/:id/messages` fails (500): the optimistic user row plus inline error stays;
     Roll back on the earlier reply sets the error but the top banner is hidden by `lastMessageIsError`
     (`harness-workspace-chat.component.html:3`), so the click is silent (probe `failsend.cjs`: GET events 200, no
     rewind POST, page unchanged).
  Notes only: the new message (`en.json:375`) says "This reply is not saved in the session yet" although the reply is
  stored (`assistant/message` seq 8 in the probe log) and only the following user message is not; after a reload the
  phantom row disappears and Roll back becomes disabled, so "try again" is not possible.
- Three agent specs added to the runner: not re-run (outside this round's scope); winning claim from round 0 unchanged.

## While the session events are read

- No busy state during `GET /sessions/:id/events`: the button stays enabled, no spinner/`aria-busy`.
- Double click: two GET events and two POST `rewind` with the same id, both 200 (server idempotent), final state one
  child, one tab, no error. Slow read (3 s delay) + second click: same, duplicates requests, same child.
- Failed read (500): top banner shows the `HarnessHttpError`; session unchanged; after the read is fixed the same click
  rewinds correctly.

## Other checks

- Diff of the five commits: no sensitive data. Doc comments current; README fix committed as `0cb80cb`.
- `code-reviewer` scripts over `866808d^..1febd87` are polluted by the other 47 commits in the range: every critical/high
  hit is in other tasks' files; none in these commits. Workspaces dir quality 89.7 (B) by heuristic only.
- Implementer token report: `not available` (stated). My tokens: not available.

DECISION FLAGGED FOR REVIEW: verdict written in this file vs only in the reviewer message, same as round 0.

APPROVED
STATUS: DONE
