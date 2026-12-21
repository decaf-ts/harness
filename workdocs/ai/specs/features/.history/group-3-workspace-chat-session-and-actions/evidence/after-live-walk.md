# AFTER — live walk (implementer, 2026-12-21)

Worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`. API `http://127.0.0.1:3987`,
web `http://127.0.0.1:4210`, isolated `HARNESS__HOME` and `PERSISTENCE__ROOT` under
`/home/demerson/.claude/jobs/e055733e/tmp/group3-walk`, workspace root under the same scratch
(`Group3 Walk`, `workspace-1fb1d4b3-4f53-445e-a69f-15d6c3d68b2e`). Real `custom` provider/model
`pdm` loaded from `/home/demerson/development/pdm/harness/.env.local` through temporary symlink
`.env.genui-walk` (key never printed or written). `PLUGINS__ENABLED__0=@decaf-ts/harness-terminal`
and later `PLUGINS__ENABLED__1=@decaf-ts/harness-rewind` (rewind plugin built alone with
`npm --prefix plugins/rewind run build`). `HARNESS__GUARD=ask`. `src/frontend/node_modules ->
../../node_modules` symlink created for `ng serve` and removed after; `environment.ts` restored
from `HEAD`; servers stopped by PID.

## C1 — POST /sessions carries workspaceId

Fresh workspace page, prompt `Reply with exactly: OK`. Browser `POST /sessions` request body:

```json
{"sessionId":"agent-chat-1797843526260-1","title":"Reply with exactly: OK","workspaceId":"workspace-1fb1d4b3-4f53-445e-a69f-15d6c3d68b2e"}
```

Response `201`:

```json
{"sessionId":"agent-chat-1797843526260-1","title":"Reply with exactly: OK","createdAt":"2026-12-21T08:59:04.881Z","updatedAt":"2026-12-21T08:59:04.881Z","model":"pdm","provider":"custom","workspaceId":"workspace-1fb1d4b3-4f53-445e-a69f-15d6c3d68b2e","status":"active"}
```

`GET /sessions` row (`evidence/c1-sessions.json`): `workspaceId` is the workspace id, `model: pdm`,
`provider: custom`. `GET /workspaces` (`evidence/c1-workspaces.json`): the workspace's `sessionIds`
is `["agent-chat-1797843526260-1"]`.

## C2 — sidebar lists the new session without refresh

After the C1 turn settled the workspace sessions region read:

```
Group3 Walk
Pinned

No pinned sessions yet

Sessions
Reply with exactly: OK
now
```

`No Historic Yet` is gone with no refresh click. `git diff --name-only` contains no change to
`harness-workspace-sessions-list.component.ts` (its public inputs/outputs/`refresh()` contract is
unchanged); only the wrapper `harness-workspace-sidebar.component.ts` added the `effect`.

## C3 — New session mirrors ?sessionId= and reload reopens it

Clicking sidebar `New session` produced
`http://127.0.0.1:4210/workspace/workspace-1fb1d4b3-4f53-445e-a69f-15d6c3d68b2e?sessionId=6a26eb68-d0a8-434e-af30-b531b3e3ea97`.
Prompt `Reply with exactly: C3` rendered `C3`; after reload the URL stayed `?sessionId=6a26eb68-...`
and the transcript still rendered `Reply with exactly: C3`, `Completed in 1s`, `C3`.

## C4 — direct first send adopts chat.sessionId; bare workspace route does not auto-open

Bare `.../workspace/workspace-1fb1d4b3-...` reload: `location.search` empty, greeting
`What do you want to work on?` present, user/assistant message count `0`. Sending
`Reply with exactly: C4` changed the URL to `?sessionId=agent-chat-1797843590461-1`; after reload
the URL kept that query and rendered `Reply with exactly: C4` and `C4`.

## C5 — existing ?sessionId= opens via openSessionInternal/loadTranscript

Navigating to `.../workspace/workspace-1fb1d4b3-...?sessionId=agent-chat-1797843526260-1` rendered
the transcript (`user: Reply with exactly: OK`, `assistant: OK`) and the network list showed
`GET http://127.0.0.1:3987/sessions/agent-chat-1797843526260-1/events => [200] OK`.

## C6 — GET /ai/providers custom descriptor and active marker

With the real env (`HARNESS__LLM__PROVIDER=custom`, `HARNESS__LLM__MODEL=pdm`;
`evidence/c6-providers-pdm.raw.json`):

| id | active key present | active | models | defaultModel |
| --- | --- | --- | --- | --- |
| deepseek | false | — | `["deepseek-flash","deepseek-v4-pro"]` | `deepseek-flash` |
| mock | false | — | `["mock-model"]` | `mock-model` |
| custom | true | true | `["pdm"]` | `pdm` |
| openai | false | — | `["gpt-5-mini","gpt-5"]` | `gpt-5-mini` |

After restarting the API with `HARNESS__LLM__MODEL=` (empty) on the same free port
(`evidence/c6-providers-empty.raw.json`): `custom` = `models: []`, no `defaultModel`, `active: true`,
no DeepSeek catalogue ids; the other descriptors omit `active`. Boot stayed permissive.

## C9 — picker trigger, Custom group with pdm, message body

Model selector trigger showed `pdm`. Opening the menu exposed the provider tray radios
`data-provider="Custom"` (active), `DeepSeek`, `Mock`, `OpenAI` and the active-provider model list
`menuitemradio "pdm Default" [checked]`. The first `POST /sessions/agent-chat-1797843526260-1/messages`
body was:

```json
{"content":"Reply with exactly: OK","provider":"Custom","model":"pdm"}
```

## C11/C12 — accepted GenUI action sets the root signal and renders live

Session `f8f14cae-2fd6-4d2d-ae64-f6391498e05c`, prompt asking for two `decaf-ui` fences with
buttons `Pick A` (`pick_a`) and `Pick B` (`pick_b`). Rendered DOM before action:

```
[data-genui-block] = ["text:4", "text:4"]
[data-genui-spec]  = ["text:4:inline:0", "text:4:inline:1"]
buttons             = ["Pick A", "Pick B"]
```

Click `Pick B`: `POST /genui/actions` request body had
`{"name":"pick_b","specId":"text:4:inline:1","blockId":"text:4",...}`, response
`{"accepted":true,"sessionId":"f8f14cae-...","name":"pick_b","queuedAt":1797843792826}`.
A new `GET /events/stream?sessionId=f8f14cae-... => [200] OK` opened after the action response
(request #419) and the live transcript (no reload) rendered:

```
[genui-action] pick_b
{
  "label": "Pick B"
}
...
Completed in 1s
GENUI-ACK
```

Click `Pick A`: request had `specId":"text:1:inline:0","blockId":"text:1"`, response `accepted:true`;
provenance box read `data-status="sent"`, label `Action:`, name `pick_a`, status
`Sent to the model`, summary `{"label":"Pick A"}` (distinct specId/blockId from the first block);
another `GET /events/stream?sessionId=f8f14cae-...` opened and the live transcript appended
`[genui-action] pick_a` and `GENUI-ACK` without reload. Stream timings in the browser resource log
showed each action stream closing after its turn: durations `2812 ms` (initial transport stream),
`1029 ms` (pick_b action stream), `1148 ms` (pick_a action stream).

Session switch while an action stream was open: clicked `Pick B`, waited for the new
`GET /events/stream?sessionId=f8f14cae-...` request, then clicked the C4 session row
(`?sessionId=agent-chat-1797843590461-1`). The resource log then showed the new event stream entry
with `duration: 52 ms` (aborted on switch) and the page URL moved to the C4 session.

## C13 — failed GenUI action

With `POST /genui/actions` intercepted (playwright route status 500) and clicking `Pick B`:
provenance boxes read `{"status":"sent","name":"pick_a","statusText":"Sent to the model"}` and
`{"status":"failed","name":"pick_b","statusText":"Action could not be sent"}`; the request list
showed `POST /genui/actions => [500] Internal Server Error` and no new `/events/stream` request
after it (last stream #444); the application logged no console error. The browser's own network
log recorded `Failed to load resource: the server responded with a status of 500` for the
intercepted request (the existing app-load 404 for `/providers/default` is pre-existing).

## C14/C15 — approval dock

Prompt `Use the shell tool to run exactly: echo approval-dock-test. Then reply with the command
output.` under `HARNESS__GUARD=ask` + terminal plugin enabled. Dock
`data-testid="workspace-approval-dock"` rendered above `ngx-decaf-chat-composer`:

- rect `top:237, bottom:541, height:304`; composer card top `549` (`aboveCard: true`);
- computed `max-width: 744px`, width `688` in the chat column, `background: oklab(0.955 0 0 / 0.85)`,
  `backdrop-filter: blur(8px)`;
- text contains title `Approval required`, tool `shell`, `Suspended payload` and the request
  payload (toolName/toolDescription/arguments/reason), buttons `Allow once` and `Deny` (en).
- pt locale: title `Aprovação necessária`, buttons `Permitir uma vez` / `Negar`.

Allow once: `POST /terminal/interactions/0691b75d-ccca-49fc-9451-0b8f9997d964/answer`
body `{"answer":{"approved":true}}` `201`; response snapshot `status: "approved"`; dock absent
after the click; `document.activeElement` was `TEXTAREA` inside `ngx-decaf-chat-composer` with
placeholder `Type your prompt here...`; the polling `GET /terminal/interactions?sessionId=...`
continued at 1.5 s cadence (refresh).

Deny: fresh approval `29e24d90-8c69-40e6-9d74-e37ec03bc43b`,
`POST /terminal/interactions/29e24d90-.../answer` body `{"answer":{"approved":false}}` `201`;
dock absent and focus returned to the composer textarea.

## C16 — terminal plugin disabled + failing interactions request

API restarted without the terminal plugin (`terminal` status `enabled: false`) and
`/terminal/interactions*` intercepted with status 500: workspace chat rendered `dockCount: 0`;
the app logged no console error (only the browser network log lines for the pre-existing
`/providers/default` 404 and the intercepted 500 responses; no application error entry).

## C17 — Roll back to here / Fork labels and disabled state

Two-turn session `cbede457-5b75-49e6-ba6c-7e894f9e69ac` (`ONE`, then `TWO`).

- en: first assistant row `Roll back to here` (`aria-label` same, enabled), `Fork` (`aria-label`
  same, enabled); last assistant row `Roll back to here` `disabled: true`, `Fork` `disabled: false`.
- pt (`dcf-lang=pt`, same session after reload): first assistant `Voltar até aqui` enabled,
  `Bifurcar` enabled; last assistant `Voltar até aqui` disabled, `Bifurcar` enabled.

## C18 — Roll back to here calls rewind and opens the child

Clicking `Voltar até aqui` on the first assistant message:
`POST /sessions/cbede457-5b75-49e6-ba6c-7e894f9e69ac/rewind => [200] OK` with request body
`{"retractedUserMessageId":"user-1797843652138-0lzian4g"}` and response
`{"newSessionId":"rewind-d8e36408dc63566412b3fa3e530d9f30","sourceArchived":true}`.
The URL changed to
`.../workspace/workspace-1fb1d4b3-4f53-445e-a69f-15d6c3d68b2e?sessionId=rewind-d8e36408dc63566412b3fa3e530d9f30`;
the reopened child listed one Turn (`ONE`). Sidebar rows after refresh: `Reply with exactly: C4`,
`Reply with exactly: C3`, `Reply with exactly: OK` (the archived source left the list; `GET /sessions`
showed the rewind child `active` and the source `archived`).

## C20 — Fork calls the fork route and opens the child

On `agent-chat-1797843526260-1` clicking `Bifurcar`:
`POST /sessions/agent-chat-1797843526260-1/fork => [200] OK` with request body
`{"messageId":"agent-chat-1797843526260-1:7"}` (the durable assistant message event id) and response
`{"sessionId":"d0140be2-15d8-44d4-9735-013a74d2f2ed","sourceSessionId":"agent-chat-1797843526260-1","boundarySeq":9}`.
The URL became `...?sessionId=d0140be2-15d8-44d4-9735-013a74d2f2ed`; the child transcript rendered the
copied prefix (`Reply with exactly: OK` / `OK`); sidebar rows after refresh: `Reply with exactly: C4`,
`Reply with exactly: C3`, `Reply with exactly: OK`.

## C23/C24 — queued message persistence and restore

Session `3a1a44b0-8c1e-433f-899c-656da2b4c7c1`. Started an approval-waiting shell turn, then
while the turn ran sent `Reply with exactly: QUEUED-ONE`:

- `[data-testid="workspace-queued-message"]` text `Reply with exactly: QUEUED-ONE`;
- `localStorage["dcf-harness-workspace-queue:3a1a44b0-8c1e-433f-899c-656da2b4c7c1"]` =
  `[{"id":"queued:1","text":"Reply with exactly: QUEUED-ONE","attachments":[]}]`.

Reload while the approval was still pending: immediately after reload the restored bubble was
present (`bubbleCount: 1`, same text) and the storage key still held the array; the approval dock
was present. Opening session `agent-chat-1797843526260-1` in a second tab read `bubbleCount: 0`
(no leak across sessions). After the 400 ms restored-queue flush, the current session's key was
`null` and its bubble count `0`, and the network list showed exactly one additional
`POST /sessions/3a1a44b0-8c1e-433f-899c-656da2b4c7c1/messages` (`201`). Denying the pending approval
let the turn settle and the queued prompt rendered once in the transcript.
