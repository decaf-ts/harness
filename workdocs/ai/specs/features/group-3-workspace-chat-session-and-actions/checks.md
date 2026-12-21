# Group 3 - Workspace chat session scope and actions checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/shared/llm src/core/llm src/server/controllers/sessions.controller.ts src/server/services/SessionsApiService.ts src/ui/harness/workspaces/workspace-queue-state.ts --no-warn-ignored`
Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/llm/selector.test.ts tests/unit/frontend/harness-ui/workspace-queue-state.test.ts --verbose`
Run server: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/server/session-fork.test.ts --verbose`
Plan: `workdocs/ai/specs/features/group-3-workspace-chat-session-and-actions/plan.md`

The frontend `*.spec.ts` runner is red at base (`BUG-17-12-2026-05`, `TICKET-20-12-2026-04`) and
`src/frontend` lint crashes on the missing `angular-eslint` (`BUG-20-12-2026-02`); the frontend
proofs are browser walks against the booted worktree app plus Jest tests under `tests/`. The
server fork suite boots from `lib/`, so run `npm run build` before `Run server`. The full
integration suite is not a gate here (`BUG-21-12-2026-10`).

25 checks in 6 slices · 3 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Workspace-scoped session, live sidebar and route reload

**C1** - `POST /sessions` carries the active `workspaceId`; response and `GET /sessions` carry it and `GET /workspaces` `sessionIds` includes the session (AC 1)
Proof: walk - on a fresh workspace page with the real model (`custom`/`pdm`), send `Reply with exactly: OK`, read the `POST /sessions` request body (`workspaceId`), response body, the `GET /sessions` row and `GET /workspaces` `sessionIds`; record them
**Walked:** walk: `POST /sessions` body carried `workspaceId: workspace-1fb1d4b3-...`; `201` response, `GET /sessions` row and `GET /workspaces` `sessionIds` all carried it (`evidence/after-live-walk.md` C1).

**C2** - The workspace sidebar lists the new session row after the turn without pressing refresh, without changing the sessions-list public contract (AC 2)
Proof: walk - after the C1 turn settles read the workspace sidebar rows (session title present, not `No Historic Yet`) and confirm the list component received no new input/output; record both
**Walked:** walk: sidebar showed Sessions > `Reply with exactly: OK` without refresh; `harness-workspace-sessions-list.component.ts` untouched (contract unchanged).

**C3** - `WorkspaceService.newSession()` puts `?sessionId=<id>` in the route and reload reopens that session (AC 3)
Proof: walk - click the sidebar `New session`, read `location.search` (`?sessionId=`), send a prompt, reload the page and read the rendered user/assistant messages; record the URL and message count
**Walked:** walk: `New session` -> `?sessionId=6a26eb68-...`; C3 turn replied; reload kept `?sessionId=` and reopened the transcript.

**C4** - A direct first `sendMessage` adopts `chat.sessionId`, mirrors `?sessionId=` before send, reload reopens it; a bare `/workspace/<id>` does not auto-open the last session (AC 4)
Proof: walk - reload a bare `/workspace/<id>` URL and read the greeting/no session opened; then send a message, read `location.search` (`?sessionId=`), reload and read the reopened transcript; record the URL changes and messages
**Walked:** walk: bare `/workspace/<id>` showed the greeting with 0 messages; first send set `?sessionId=agent-chat-1797843590461-1`; reload reopened it.

**C5** - An existing `?sessionId=` URL opens through `openSessionInternal`/`loadTranscript` and renders the durable transcript (AC 5)
Proof: walk - navigate to `/workspace/<id>?sessionId=<created id>`, read the transcript messages and the `GET /sessions/<id>/events` 200 response; record them
**Walked:** walk: `?sessionId=agent-chat-1797843526260-1` rendered the user/assistant transcript; `GET /sessions/:id/events` `200`.

### S2 - Custom provider catalogue and picker default

**C6** - `GET /ai/providers` custom descriptor is `models: ["pdm"]`, `defaultModel: "pdm"`, `active: true` with `HARNESS__LLM__MODEL=pdm`; empty model gives `models: []`, no `defaultModel`, no DeepSeek ids; other descriptors omit `active` (AC 6)
Proof: run unit | ✓ custom provider lists the configured model with active true and no catalogue models
Proof: walk - `curl -s http://127.0.0.1:<api>/ai/providers` with provider `custom` model `pdm` and again after restarting with `HARNESS__LLM__MODEL=` on a free port; record the custom descriptor and confirm no `active` on other descriptors
**Walked:** unit ✓ custom provider lists the configured model with active true and no catalogue models; walk: custom `models: ["pdm"], defaultModel: "pdm", active: true` with other descriptors omitting `active`; empty-model restart returned custom `models: []`, no `defaultModel`, `active: true` (`evidence/c6-providers-pdm.raw.json`, `c6-providers-empty.raw.json`).

**C7** - `refreshCustomProvider` is the single source for every `LlmSelector` reader with configured-first, override, default-selection and environment order, deduped/trimmed, leaving a plugin-replaced custom entry untouched (AC 7)
Proof: run unit | ✓ refreshCustomProvider orders configured, override, default selection and environment models without duplicates
Proof: run unit | ✓ refreshCustomProvider leaves a plugin-replaced custom provider untouched
**Walked:** unit ✓ refreshCustomProvider orders configured, override, default selection and environment models without duplicates; unit ✓ refreshCustomProvider leaves a plugin-replaced custom provider untouched.

**C8** - Custom has no `DEFAULT_MODEL_FOR`/`DEFAULT_LLM_MODELS` fallback, `.env.template` documents the required model, unconfigured custom boots permissively with an empty model (AC 8)
Proof: run unit | ✓ custom provider has no catalogue default and keeps an empty model permissive
**Walked:** unit ✓ custom provider has no catalogue default and keeps an empty model permissive; `.env.template` documents the required model; empty-model restart booted.

**C9** - The picker trigger shows `pdm`, the provider menu has a Custom group with `pdm`, `modelsOf` orders active-provider models first, and `POST /sessions/:id/messages` body carries `"provider":"Custom","model":"pdm"` (AC 9)
Proof: walk - read the model selector trigger text, open the provider menu and read the Custom group rows, send a message and read the `POST /sessions/:id/messages` body; record all three
**Walked:** walk: trigger `pdm`; provider tray `Custom` active with model `pdm`; messages body `{"content":"Reply with exactly: OK","provider":"Custom","model":"pdm"}`.

**C10** - A stale custom default selection not in the refreshed list is rejected by `defaultSelectionProblem` and `resolveSelection` falls back to the configured custom model (AC 10)
Proof: run unit | ✓ defaultSelectionProblem rejects a stale custom model and resolves the configured one
**Walked:** unit ✓ defaultSelectionProblem rejects a stale custom model and resolves the configured one.

### S3 - GenUI action reply rendered live

**C11** - An accepted `POST /genui/actions` response sets the root `GenuiActionEvents` signal for the session while the block keeps its own provenance (AC 11)
Proof: run unit | ✓ preserves the clicked block identity and provenance across the GenUI action turn end
Proof: walk - in a real-model `decaf-ui` reply with two blocks, click an action in the second block: read the `POST /genui/actions` response (`accepted: true`), the block provenance box (`Sent to the model`) and its `blockId`/`specId` distinct from the first block; record them
**Walked:** unit ✓ preserves the clicked block identity and provenance across the GenUI action turn end and ✓ does not duplicate an intervening normal turn when a later GenUI action completes; walk (FIX1, `evidence/fix1-c11-provenance-survival.md`): Pick B `POST /genui/actions` `accepted: true`, provenance `Sent to the model` (`data-status="sent"`, `pick_b`) still present after the action `turn/end` (reply `[genui-action] pick_b` appended) with stable `data-genui-block="text:4"` / `data-genui-spec="text:4:inline:1"`; sibling block has no provenance; specIds `text:4:inline:1` vs `text:4:inline:0` distinct. Walk (FIX2, `evidence/fix2-live-walk.md`): after Pick B, a normal live turn `Reply with exactly: MID`, then Pick A on the same block: `midUser: 1`, `midReply: 1`, `pickA: 1`, `pickB: 1`, 8 messages, blocks stayed `text:4` with `data-status="sent"` `pick_a` on `text:4:inline:0` and `pick_b` on `text:4:inline:1`.

**C12** - The workspace transcript renders the `[genui-action]` user message and the model reply live without reload, folding durable frames and reloading on `turn/end`; the stream closes on session switch/end (AC 12)
Proof: walk - after the C11 action click wait for the assistant reply in the live transcript without reloading; read the opened `GET /events/stream?sessionId=<id>` request, the new user text (`[genui-action]`) and the assistant message; switch session and read the stream closed; record them
**Walked:** walk: after the action the transcript appended `[genui-action] pick_a`/`pick_b` and `GENUI-ACK` live without reload; new `GET /events/stream?sessionId=f8f14cae-...` opened; switching session aborted the open stream in `52 ms`.

**C13** - A failed or non-accepted action opens no stream, leaves block provenance `failed` and logs no console error (AC 13)
Proof: walk - intercept `POST /genui/actions` to answer 500 (or `{accepted:false}`), click a block action: read the provenance `data-status="failed"`, the network list (no new `/events/stream` request) and the console (0 errors); record them
**Walked:** walk: intercepted `POST /genui/actions` 500 -> provenance `data-status="failed"` (`Action could not be sent`), no new `/events/stream`, no application console error (browser network log records the intercepted 500).

### S4 - Approval dock above the composer

**C14** - A pending terminal approval renders a dock above the composer (max-width 744 px, translucent surface) with the tool/request text and translated Deny / Allow once labels (AC 14)
Proof: walk - boot with the terminal plugin allowlisted and the real model, prompt a tool call that needs approval under guard `ask`: read the dock rect width/background above the composer, the tool/request text and the two button labels in en and pt; record them
**Walked:** walk: dock max-width `744px`, width `688`, background `oklab(0.955 0 0 / 0.85)`, blur `8px`, bottom `541` above composer card top `549`; shell request text; en `Allow once`/`Deny`, pt `Permitir uma vez`/`Negar`.

**C15** - Allow once/Deny posts `/terminal/interactions/:id/answer`, removes the dock on success, refreshes pending approvals and returns focus to the composer textarea (AC 15)
Proof: walk - on the C14 dock click Allow once (then repeat with Deny on a fresh approval): read the `POST /terminal/interactions/<id>/answer` request/response, confirm the dock disappears, the interactions list refreshes and `document.activeElement` is the composer textarea; record them
**Walked:** walk: Allow once `POST /terminal/interactions/0691b75d-.../answer {"answer":{"approved":true}}` `201`; Deny `POST /terminal/interactions/29e24d90-.../answer {"answer":{"approved":false}}` `201`; dock removed, interactions list refreshed, `document.activeElement` composer textarea.

**C16** - With the terminal plugin disabled or the interactions request failing, no dock renders and the console has 0 errors (AC 16)
Proof: walk - boot without the terminal plugin and open a workspace chat (and intercept `/terminal/interactions` with a 500): confirm 0 dock elements and 0 console errors; record both
**Walked:** walk: terminal plugin disabled + `/terminal/interactions` intercepted 500 -> `dockCount: 0`, no application console error (only browser network log lines for the pre-existing `/providers/default` 404 and intercepted 500).

### S5 - Roll back to here and Fork

**C17** - The assistant action row renders Roll back to here and Fork with translated labels/accessible names in en and pt; Roll back is disabled when no later user message exists (AC 17)
Proof: walk - on an assistant message with a later user message read both button labels/aria/disabled state in en and pt, and on the last assistant message read Roll back `disabled` while Fork is enabled; record them
**Walked:** walk: en first assistant `Roll back to here`/`Fork` enabled, last assistant rollback disabled + fork enabled; pt `Voltar até aqui`/`Bifurcar` with the same states; aria labels match.

**C18** - Roll back to here posts `/sessions/:id/rewind` with the next user message id, opens the returned child session, updates the route and refreshes the sidebar (AC 18)
Proof: walk - click Roll back to here on an assistant message followed by a user message: read the `POST /sessions/<id>/rewind` request body (`retractedUserMessageId` equals the later user message id), the response child id, the new `location.search` `?sessionId=<child>` and the sidebar rows; record them
**Walked:** walk: `POST /sessions/cbede457-.../rewind {"retractedUserMessageId":"user-1797843652138-0lzian4g"}` `200` -> child `rewind-d8e36408...`; URL `?sessionId=rewind-d8e36408...`; sidebar refreshed.

**C19** - `POST /sessions/:id/fork` creates a child at the assistant turn boundary with origin `fork` and returns `{ sessionId, sourceSessionId, boundarySeq }` while the source stays active and listed (AC 19)
Proof: run server | ✓ POST /sessions/:id/fork creates a child at the assistant turn boundary without archiving the source
**Walked:** server ✓ POST /sessions/:id/fork creates a child at the assistant turn boundary without archiving the source.

**C20** - Clicking Fork calls `/sessions/:id/fork` with the assistant message id, opens the child session and routes `?sessionId=<child>` (AC 19)
Proof: walk - click Fork on an assistant message: read the `POST /sessions/<id>/fork` request body (`messageId` equals the message id), response `{ sessionId, sourceSessionId, boundarySeq }`, the new `location.search` and sidebar rows; record them
**Walked:** walk: `POST /sessions/agent-chat-1797843526260-1/fork {"messageId":"agent-chat-1797843526260-1:7"}` `200` -> child `d0140be2-...`; URL `?sessionId=d0140be2-...`; sidebar refreshed; child rendered the copied prefix.

**C21** - Fork returns `400` for an unknown/unbounded message and `404` for an unknown session, creating no child (AC 20)
Proof: run server | ✓ POST /sessions/:id/fork returns 400 for an unknown message and 404 for an unknown session
**Walked:** server ✓ POST /sessions/:id/fork returns 400 for an unknown message and 404 for an unknown session.

**C22** - A reopened forked child shows the copied prefix through the assistant turn and its `parentSessionId`; the source keeps its full history and stays listed (AC 21)
Proof: run server | ✓ forked child keeps the copied prefix and parentSessionId while the source keeps its history
**Walked:** server ✓ forked child keeps the copied prefix and parentSessionId while the source keeps its history.

### S6 - Queued composer messages persisted per session

**C23** - Sending while a turn runs persists the queued array under `dcf-harness-workspace-queue:<sessionId>` as JSON `[{ id, text, attachments }]` (AC 22)
Proof: run unit | ✓ queues messages under the session-scoped storage key
Proof: walk - while a real-model turn runs send a second message, read the localStorage key `dcf-harness-workspace-queue:<sessionId>` and the queued bubble; record both
**Walked:** unit ✓ queues messages under the session-scoped storage key; walk: `localStorage["dcf-harness-workspace-queue:3a1a44b0-..."]` held `[{"id":"queued:1","text":"Reply with exactly: QUEUED-ONE","attachments":[]}]` and the bubble rendered.

**C24** - Reloading/reopening a session restores its queued bubbles in order and flushes them one by one when idle, with no leak into another session (AC 23)
Proof: run unit | ✓ restores queued messages per session and ignores malformed storage
Proof: walk - reload the C23 page, read the restored queued bubble and the other session's bubble count (0); wait for idle and read the queued message sent once; record them
**Walked:** unit ✓ restores queued messages per session and ignores malformed storage; walk: reload restored the bubble (1), other session bubble count 0, restored flush posted the queued message once while idle.

**C25** - Flushing/clearing updates or removes the stored entry and malformed JSON is ignored without throwing (AC 24)
Proof: run unit | ✓ removes the stored queue when drained or cleared
**Walked:** unit ✓ removes the stored queue when drained or cleared.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| provider descriptors (3) | custom configured C6 · custom unconfigured C6 · other providers omit active C6 | - |
| custom model sources (4) | boot config C7 · provider override C7 · default selection C7 · environment resolveLlmConfig C7 | - |
| session scope proofs (4) | POST and GET workspaceId C1 · sidebar live C2 · newSession route C3 · direct send route C4 | - |
| genui action outcomes (2) | accepted C11, C12 · failed C13 | - |
| approval decisions (2) | allow once C14, C15 · deny C14, C15 | - |
| message action controls (2) | roll back C17, C18 · fork C17, C20 | - |
| `GET /ai/providers` statuses (1) | 200 C6 | - |
| fork route statuses (3) | 200 C19 · 400 C21 · 404 C21 | - |
| queued states (3) | persist C23 · restore per session C24 · clear and malformed C25 | - |
| one-way doors (3) | active descriptor C6, C7, C10 · queue storage C23, C24, C25 · fork route C19, C21, C22 | - |

## Swept

- validation: C10, C21, C25
- failure modes: C13, C16, C25
- idempotency: existing - rewind is idempotent per `(sessionId, retractedUserMessageId)` and `SessionLogService.forkSession` reuses a pre-assigned child id; queue writes overwrite one key
- authorization: existing - existing session/terminal/rewind guards and the host/auth guard apply; C16 quiet 404
- concurrency: C2, C12, C24
- data lifecycle: C2, C3, C4, C22, C23, C24, C25
- dependency failure: C13, C16
- state transitions: C14, C15, C24
- observability: existing - existing transport/rewind/store logger via `logCtx`, plus C13 provenance

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none yet
- **Abandoned:** none
- **Walked:** C1-C25 walked; browser evidence in `evidence/after-live-walk.md`, unit and server proofs in `evidence/proofs.txt` and `REPORT.md`.
