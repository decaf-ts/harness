# REPRO — workspace chat session scope + custom provider catalogue (BUG-21-12-2026-03 + BUG-21-12-2026-04)

Planner run, 2026-12-21, worktree `.claude/worktrees/genui` at base `cf7d325`. Real model through
the `custom` provider env (`HARNESS__LLM__PROVIDER=custom`, `HARNESS__LLM__MODEL=pdm`), `.env.local`
loaded into the API process only (`node --env-file`); no value of that file is printed or written.
No screenshots are committed (owner rule): every observation below is a measured value, a snapshot
line or a request/response body.

## Steps

1. Build the harness (outputs are git-ignored): from the worktree root, `npx build-scripts --dev`
   (skips `prebuild`/`patch-env`, so the tracked `environment.ts` is not rewritten).
2. Start the API on a free port with isolated data and the env file loaded into this process only
   (variables set on the command line win over `--env-file`):
   `HARNESS__PORT=<api> HARNESS__HOME=<scratch>/home PERSISTENCE__ROOT=<scratch>/data HARNESS__LLM__PROVIDER=custom HARNESS__LLM__MODEL=pdm HARNESS__CORS__ORIGINS="http://127.0.0.1:<web>,http://localhost:<web>" node --env-file=/home/demerson/development/pdm/harness/.env.local bin/harness.cjs web`
   (planner used api `3811`, web `4281`).
3. Start the web client from a `git archive HEAD` copy in the scratch directory, so the tracked
   `src/frontend/src/environments/environment.ts` of the worktree is never edited: extract HEAD to
   `<scratch>/head`, symlink `<scratch>/head/node_modules` to the worktree `node_modules`, set
   `api.host` in the copy's `src/frontend/src/environments/environment.ts` to `127.0.0.1:<api>`,
   then `cd <scratch>/head/src/frontend && npx ng serve --port <web> --host 127.0.0.1`.
   For a verification after a fix, extract `HEAD` after the fix commit is made.
4. Create an isolated workspace:
   `curl -X POST -H 'content-type: application/json' -d '{"path":"<scratch>/ws","title":"lane3-repro"}' http://127.0.0.1:<api>/workspaces`
   and keep its `workspaceId`.
5. With `playwright-cli`, open `http://127.0.0.1:<web>/workspace/<workspaceId>`.
6. Run the chat flow: read the sidebar (`No Historic Yet`), the model selector trigger and the
   provider menu; type `Reply with exactly: OK` in the `Message` textbox and click `Send`; wait for
   the turn to finish; list requests and read the bodies of `POST /sessions` and
   `POST /sessions/:id/messages`; snapshot the sidebar; `reload`; snapshot the transcript and the
   sidebar again.
7. Reopen cross-check: navigate to
   `http://127.0.0.1:<web>/workspace/<workspaceId>?sessionId=<the created session id>` and snapshot
   the transcript and the requests.
8. API catalogue cross-check: `GET http://127.0.0.1:<api>/ai/providers` and print the `custom`
   descriptor; then restart the API with `HARNESS__LLM__MODEL=` (empty) on another free port with a
   fresh scratch home/data, `POST /sessions { "sessionId": "repro-model-default" }` and read the
   returned `provider`/`model` and the `custom` descriptor.
9. Stop the browser, web server and API by PID; leave the worktree `environment.ts` untouched.

## Correct state (after the fix)

- `GET /ai/providers` with provider `custom` and configured model `pdm` returns
  `custom` `models: ["pdm"]`, `defaultModel: "pdm"`, `active: true`; with an empty configured model
  `custom` returns `models: []` and no `defaultModel` (no `deepseek-flash` / `deepseek-v4-pro`).
- The model selector trigger shows `pdm`; opening the menu lists a Custom group containing `pdm`;
  `POST /sessions/:id/messages` carries `"provider":"Custom","model":"pdm"`.
- After `Send`, `POST /sessions` carries `"workspaceId":"<workspaceId>"`, the response and
  `GET /sessions` carry that `workspaceId`, and `GET /workspaces` lists the session id in
  `sessionIds`.
- Without pressing refresh, the workspace sidebar lists the session row instead of
  `No Historic Yet` once the turn settles.
- The URL carries `?sessionId=<created session id>`; `reload` reopens the conversation (user and
  assistant messages visible); clicking the sidebar `New session` also puts `?sessionId=<id>` in
  the URL and the same reload behaviour holds.

## Broken state (measured at base `cf7d325`)

- `GET /ai/providers`:
  `custom {"models":["deepseek-flash","deepseek-v4-pro"],"defaultModel":"deepseek-flash","order":2,"baseUrlHost":"(none)","label":"Custom"}`
  even though `HARNESS__LLM__MODEL=pdm` is configured. With an empty configured model,
  `POST /sessions` persists `{"sessionId":"repro-model-default","provider":"custom","model":"deepseek-flash"}`
  — the model the local proxy answers with 404.
- Model selector trigger: `button "deepseek-flash"`; opening the menu lists provider radios
  `DeepSeek`, `Mock`, `OpenAI` only (no `Custom`: `WorkspaceService.modelsOf` drops the duplicate
  ids); `POST /sessions/:id/messages` body
  `{"content":"Reply with exactly: OK","provider":"DeepSeek","model":"deepseek-flash"}`. (The
  server currently ignores the per-message selection; that gap is already filed as
  `TICKET-20-12-2026-01`.)
- `POST /sessions` body `{"sessionId":"agent-chat-...","title":"Reply with exactly: OK"}` — no
  `workspaceId`; response `{"sessionId":"agent-chat-...","title":"Reply with exactly: OK",...,"model":"pdm","provider":"custom","status":"active"}`
  — no `workspaceId`.
- `GET /sessions` row: `{"sessionId":"agent-chat-...","provider":"custom","model":"pdm","workspaceId":null}`;
  `GET /workspaces`: `{"workspaceId":"workspace-...","sessionIds":[]}`.
- Sidebar after the turn completes: `status: No Historic Yet` (the reply `OK` is in the transcript).
- After `reload`: transcript is the greeting `What do you want to work on?`; sidebar still
  `No Historic Yet`.

## Runs

### Run 1 — BUG-03 + picker (api 3811, web 4281, start 03:39:08)

Pre-send snapshot: sidebar `status: No Historic Yet`; picker `button "deepseek-flash"`; provider
menu radios `DeepSeek [checked]`, `Mock`, `OpenAI` (no Custom).

Requests after `Send`:

```
180. [GET] http://127.0.0.1:3811/sessions/agent-chat-1797835242890-1 => [404] Not Found
182. [POST] http://127.0.0.1:3811/sessions => [201] Created
183. [GET] http://127.0.0.1:3811/events/stream?sessionId=agent-chat-1797835242890-1 => [200] OK
184. [POST] http://127.0.0.1:3811/sessions/agent-chat-1797835242890-1/messages => [201] Created
186. [GET] http://127.0.0.1:3811/sessions => [200] OK
```

```
request 182 body:  {"sessionId":"agent-chat-1797835242890-1","title":"Reply with exactly: OK"}
response 182 body: {"sessionId":"agent-chat-1797835242890-1","title":"Reply with exactly: OK","createdAt":"2026-12-21T06:40:50.141Z","updatedAt":"2026-12-21T06:40:50.141Z","model":"pdm","provider":"custom","status":"active"}
request 184 body:  {"content":"Reply with exactly: OK","provider":"DeepSeek","model":"deepseek-flash"}
```

After the turn: transcript shows `Reply with exactly: OK` and `OK`; sidebar still `No Historic Yet`.
`GET /sessions` row: `{"sessionId":"agent-chat-1797835242890-1","title":"Reply with exactly: OK","provider":"custom","model":"pdm","workspaceId":null}`.
`GET /workspaces`: `{"workspaceId":"workspace-38e40d3e-6347-44b9-9754-5eb4490aa7ec","sessionIds":[]}`.
After `reload`: transcript shows `note "What do you want to work on?"`; sidebar `No Historic Yet`.

### Run 2 — repeat after reload (api 3811, web 4281, start 03:52:41)

Same path from a fresh page load:

```
180. [GET] http://127.0.0.1:3811/sessions/agent-chat-1797836000091-1 => [404] Not Found
182. [POST] http://127.0.0.1:3811/sessions => [201] Created
184. [POST] http://127.0.0.1:3811/sessions/agent-chat-1797836000091-1/messages => [201] Created
```

```
request 182 body:  {"sessionId":"agent-chat-1797836000091-1","title":"Reply with exactly: OK"}
response 182 body: {"sessionId":"agent-chat-1797836000091-1","title":"Reply with exactly: OK","createdAt":"2026-12-21T06:53:24.232Z","updatedAt":"2026-12-21T06:53:24.232Z","model":"pdm","provider":"custom","status":"active"}
request 184 body:  {"content":"Reply with exactly: OK","provider":"DeepSeek","model":"deepseek-flash"}
```

Sidebar after the turn: `status: No Historic Yet`. After `reload`: snapshot line 30
`status: No Historic Yet`, line 54-55 `note "What do you want to work on?"` /
`heading "What do you want to work on?"`, picker line 71 `button "deepseek-flash"`.

### Run 3 — `/ai/providers` and empty configured model (api 3811, api 3812, 03:39 / 03:48)

```
$ curl -s http://127.0.0.1:3811/ai/providers (provider= custom, model=pdm)
deepseek {"models":["deepseek-flash","deepseek-v4-pro"],"defaultModel":"deepseek-flash","order":0,"baseUrlHost":"api.deepseek.com","label":"DeepSeek"}
mock {"models":["mock-model"],"defaultModel":"mock-model","order":1,"baseUrlHost":"llm","label":"Mock"}
custom {"models":["deepseek-flash","deepseek-v4-pro"],"defaultModel":"deepseek-flash","order":2,"baseUrlHost":"(none)","label":"Custom"}
openai {"models":["gpt-5-mini","gpt-5"],"defaultModel":"gpt-5-mini","order":100,"baseUrlHost":"api.openai.com","label":"OpenAI"}
```

With `HARNESS__LLM__MODEL=` (empty), provider `custom`:

```
POST /sessions {"sessionId":"repro-model-default","title":"repro"} =>
  {"sessionId":"repro-model-default","provider":"custom","model":"deepseek-flash"}
custom {"models":["deepseek-flash","deepseek-v4-pro"],"defaultModel":"deepseek-flash"}
```

## Cross-check

- The reopen path works when the URL has the session id:
  `http://127.0.0.1:4281/workspace/workspace-38e40d3e-6347-44b9-9754-5eb4490aa7ec?sessionId=agent-chat-1797835242890-1`
  triggers `GET /sessions/agent-chat-1797835242890-1/events => [200] OK` and the transcript shows
  `Reply with exactly: OK`, `Completed in 1s`, `Completed`, `OK`. What is missing is that the URL
  never carries the session id after a send.
- The server already scopes sessions when given `workspaceId`: `SessionsApiService.create`
  (`src/server/services/SessionsApiService.ts:213-259`) calls `resolveContext`
  (`:160-198`), persists the scope, and best-effort attaches the session to the workspace
  (`workspace.sessionIds`). `HarnessApiClient.createSession` already accepts `workspaceId`
  (`src/frontend/src/app/services/harness-api.client.ts:861-870`).
- `WorkspaceService.applyRouteSelection` (`src/ui/harness/workspaces/workspace.service.ts:593-623`)
  already opens `?sessionId=` through `openSessionInternal` + `loadTranscript`, which renders the
  durable transcript on reload (verified above).
- Base gates measured in the same archive copy (`git archive HEAD`): see `REPORT.md`
  `## Baseline gates`.

## Attempts

- BUG-21-12-2026-03: reproduced on the first attempt; run twice with the same result (Run 1 and
  Run 2, reset by reload between runs).
- BUG-21-12-2026-04: reproduced on the first attempt (Run 3: `/ai/providers` custom descriptor and
  the empty-model session default); the picker side was measured in Runs 1 and 2.
- Stopped: browser closed; API processes (ports 3811/3812) and `ng serve` (port 4281) stopped by
  PID; ports free afterwards.
