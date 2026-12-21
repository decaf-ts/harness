# Review head live walk (group 3)

Reviewer run, 2026-12-21, worktree `.claude/worktrees/genui`, head `a67816a`.
API `http://127.0.0.1:3987`, web `http://127.0.0.1:4210` (Angular dev server), isolated
`HARNESS__HOME`/`PERSISTENCE__ROOT`/`HARNESS__TOOLS__WORKSPACE_ROOT` under
`/home/demerson/.claude/jobs/5258da63/tmp/review-head-walk`, workspace `Review Head Walk`
(`workspace-5320fa3e-66c5-4b1c-ab9c-183e1742e0ae`). API started with
`node --env-file=/home/demerson/development/pdm/harness/.env.local` (`custom`, model `pdm`;
key never printed), `PLUGINS__ENABLED__0=@decaf-ts/harness-terminal`,
`PLUGINS__ENABLED__1=@decaf-ts/harness-rewind`, `HARNESS__GUARD=ask`, CORS for `:4210`.
The web page received `HARNESS_API_BASE_URL=http://127.0.0.1:3987` through a Playwright
init script so `environment.ts` was not edited. Servers stopped by PID, browser closed,
`src/frontend/node_modules` symlink removed.

## C1-C5 — workspace session scope, sidebar, route (PASS)

- **C1.** `POST /sessions` request body:
  `{"sessionId":"agent-chat-1797845082478-1","title":"Reply with exactly: OK","workspaceId":"workspace-5320fa3e-66c5-4b1c-ab9c-183e1742e0ae"}`
  -> `201` response carried the same `workspaceId`, `model: "pdm"`, `provider: "custom"`;
  `GET /sessions` row and `GET /workspaces` `sessionIds` both carried
  `agent-chat-1797845082478-1`.
- **C2.** Sidebar region listed `Sessions > Reply with exactly: OK` without refresh;
  `harness-workspace-sessions-list.component.ts` is not in the task diff (public contract
  unchanged).
- **C3.** Sidebar `New session` navigated to `?sessionId=50c7230c-f5da-4f61-8a20-17679b4c00a4`;
  prompt `Reply with exactly: C3` replied `C3` and reload kept `?sessionId=` and the transcript
  (`hasC3: true`, `hasCompleted: true`).
- **C4.** Bare `/workspace/<id>` reload: `location.search` empty, greeting
  `What do you want to work on?`, 0 messages. First send changed URL to
  `?sessionId=agent-chat-1797845082478-1`; reload rendered `Reply with exactly: OK` / `OK`.
- **C5.** Reload of `?sessionId=agent-chat-1797845082478-1` rendered the durable transcript;
  `GET /sessions/<id>/events` `200`.

## C6, C9 — custom provider catalogue and picker (PASS)

- **C6.** `GET /ai/providers` with `custom`/`pdm`:
  `deepseek ["deepseek-flash","deepseek-v4-pro"] defaultModel "deepseek-flash"` (no `active`),
  `mock ["mock-model"]` (no `active`), `custom models: ["pdm"], defaultModel: "pdm", active: true`,
  `openai ["gpt-5-mini","gpt-5"]` (no `active`).
  After restarting the API with `HARNESS__LLM__MODEL=`: `custom models: [], active: true`,
  `defaultModel` absent, no DeepSeek ids; server booted permissively.
- **C9.** Picker trigger `pdm`; menu provider radios `Custom` checked, `DeepSeek`/`Mock`/`OpenAI`
  false; model item `pdm / Default` checked; `POST /sessions/agent-chat-1797845082478-1/messages`
  body `{"content":"Reply with exactly: OK","provider":"Custom","model":"pdm"}`.

## C11-C13 — GenUI action live reply (C12/C13 PASS; C11 provenance FAIL, refusing finding)

Session `29e4bccb-b3df-45fe-809e-3fcd29def533`, two `decaf-ui` fences rendered with blocks
`text:4`/`text:4` and specs `text:4:inline:0`/`text:4:inline:1`, buttons `Pick A`/`Pick B`.

- **C11 (FAIL on provenance persistence).** `POST /genui/actions` for Pick B body
  `{"sessionId":"29e4bccb-...","name":"pick_b","payload":{"label":"Pick B"},"specId":"text:4:inline:1","blockId":"text:4"}`
  -> `201` `{"accepted":true,"sessionId":"29e4bccb-...","name":"pick_b","queuedAt":1797845512438}`.
  `GenuiActionEvents` was set and the block provenance appeared briefly (`data-status="sent"`,
  `Action: pick_b Sent to the model`). When the action turn ended, the new transcript reload
  replaced the block components (part ids drifted `text:4` -> `text:1`) and the block-scoped
  provenance disappeared. A fresh-session timeline probe (click Pick B then sample every 50 ms)
  at head:

  ```json
  [{"t":0,"blocks":["text:4:inline:0","text:4:inline:1"],"statuses":[]},
   {"t":50,"blocks":["text:4:inline:0","text:4:inline:1"],"statuses":["sent"]},
   {"t":2550,"blocks":["text:1:inline:0","text:1:inline:1"],"statuses":[]}]
  ```

  After the turn the clicked block (`Pick B`, `text:4:inline:1`) has no provenance box; only a
  later action on the already-replayed blocks kept its box (`pick_a` in block `text:1`).
- **C12 (PASS).** After Pick B, `GET /events/stream?sessionId=29e4bccb-...` opened (`200`);
  without reload the transcript appended `[genui-action] pick_b {"label":"Pick B"}` and the
  assistant reply `Picked B. Next?`; a second action Pick A appended `[genui-action] pick_a` and
  `Picked A. Next?`. The stream opened per accepted action.
- **C13 (PASS).** `POST /genui/actions` intercepted with `500` and Pick B clicked: Pick B block
  provenance `data-status="failed"` (`Action could not be sent`), no new `/events/stream` request
  after the `500`, no application console error from the action (only the browser network line
  for the intercepted `500`).

## C14-C16 — approval dock (PASS)

- **C14.** Dock `[data-testid="workspace-approval-dock"]` above the composer: dock rect
  `top 237, bottom 541, width 688`, computed `max-width: 744px`,
  `background: oklab(0.955 0 0 / 0.85)`, `backdrop-filter: blur(8px)`; composer top `549`
  (`aboveCard: true`). Text `Approval required`, tool `shell`, `Awaiting approval`, request id,
  `Suspended payload` with the tool payload/reason, buttons `Allow once`/`Deny` (aria labels
  same). pt reload: title `Aprovação necessária`, buttons `Permitir uma vez`/`Negar`.
- **C15.** Allow once: `POST /terminal/interactions/71a595e2-8c6a-4a9d-a38e-56c2445f8d92/answer`
  body `{"answer":{"approved":true}}` -> `201` `status: "approved"`; dock removed
  (`dockCount: 0`); `document.activeElement` was the composer `TEXTAREA` inside
  `ngx-decaf-chat-composer`; polling `GET /terminal/interactions?sessionId=...` refreshed.
  Deny: `POST /terminal/interactions/6d456fd0-0cc0-419a-9a14-0149959e97e4/answer` body
  `{"answer":{"approved":false}}` -> `201` `status: "rejected"`; dock removed; focus returned
  to the composer textarea.
- **C16.** `/terminal/interactions*` intercepted `500` and, separately, API restarted with the
  terminal plugin absent: `dockCount: 0` in both runs; no application console error (only browser
  network lines for the intercepted `500`/plugin `404` and the pre-existing `/providers/default`
  `404`).

## C17-C18, C20, C22 — rollback and fork (PASS)

- **C17.** Two-turn session `50c7230c-...`: en first assistant `Roll back to here` enabled,
  `Fork` enabled; last assistant `Roll back to here` disabled, `Fork` enabled; aria-label/title
  match. pt: `Voltar até aqui`/`Bifurcar`, same disabled states/aria.
- **C18.** Click `Voltar até aqui` on the first assistant:
  `POST /sessions/50c7230c-f5da-4f61-8a20-17679b4c00a4/rewind` body
  `{"retractedUserMessageId":"user-1797845189670-apgprk7l"}` -> `200`
  `{"newSessionId":"rewind-986c52bb40e6dc4b868a802bada283c6","sourceArchived":true}`; URL
  `?sessionId=rewind-986c52bb40e6dc4b868a802bada283c6`; child rendered one turn (`C3`); sidebar
  refreshed and the archived source left `GET /sessions` active list (`status: "archived"`).
  `GET /sessions` showed the child `active`, `origin: "rewind"`,
  `parentSessionId: "50c7230c-..."`.
- **C20.** On `agent-chat-1797845082478-1` click Fork:
  `POST /sessions/agent-chat-1797845082478-1/fork` body
  `{"messageId":"agent-chat-1797845082478-1:7"}` -> `200`
  `{"sessionId":"d314a056-92ae-4251-a88b-cd136354d9c9","sourceSessionId":"agent-chat-1797845082478-1","boundarySeq":9}`;
  URL `?sessionId=d314a056-...`; child rendered copied prefix (`Reply with exactly: OK` / `OK`);
  source stayed listed in the sidebar and `GET /sessions` (`status: "active"`, `workspaceId` set).
- **C22.** Child `d314a056-...` `GET /sessions` row has `parentSessionId:
  "agent-chat-1797845082478-1"`, `origin: "fork"`, `inheritedEventCount: 10`; reloading the child
  route rendered the copied user/assistant messages; source history unchanged and source listed.

## C23-C24 — queued composer messages (PASS)

- **C23.** Session `cfe09151-8ab4-4896-9740-458de1f571d3` with a running approval-pending turn:
  sending `Reply with exactly: QUEUED-ONE` rendered
  `[data-testid="workspace-queued-message"]` text `Reply with exactly: QUEUED-ONE` and stored
  `localStorage["dcf-harness-workspace-queue:cfe09151-8ab4-4896-9740-458de1f571d3"]` =
  `[{"id":"queued:1","text":"Reply with exactly: QUEUED-ONE","attachments":[]}]`.
- **C24.** Immediately after reload: restored bubble `["Reply with exactly: QUEUED-ONE"]`,
  storage key still held the array, approval dock present. One second later the restored queue
  flushed (`bubbles: []`, key `null`); network showed exactly one additional
  `POST /sessions/cfe09151-.../messages` body
  `{"content":"Reply with exactly: QUEUED-ONE","provider":"Custom","model":"pdm"}` -> `201`.
  Allowing the pending approval let the turn settle and `Reply with exactly: QUEUED-ONE` rendered
  once in the transcript. The unit suite's `restores queued messages per session` covers the
  per-session isolation (`session-a`/`session-b` restore independently, `session-c` empty).

## Static checks (PASS)

- Source artifacts `BUG-21-12-2026-03/04/08`, `TICKET-21-12-2026-06/07/08` remain in
  `workdocs/ai/artifacts/` and are unmodified (`git status --porcelain` empty for them).
- No screenshot, image, data directory, print, `.env*` other than `.env.template`, or
  `environment.ts` in any task commit; task commits carry only the listed paths and subjects
  `DECAF-895 <summary>` with no AI attribution.
- `LlmProviderDescriptor.active` is optional and additive; `LlmProviderOptions` omits
  `pluginId | active`; no DeepSeek default remains for `custom`; `refreshCustomProvider` is
  called by every `LlmSelector` reader; fork leaves the source unarchived; queue helper is pure
  and malformed-safe; approval requests use quiet options; i18n keys exist in `en` and `pt`;
  `PARITY.md`, `README.md`, `workdocs/5-HowToUse.md`, `workdocs/ai/specs/STATE.md`
  (AD-015/AD-016/AD-017), and the three component READMEs are updated.
