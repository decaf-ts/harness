# REVIEWER — head rerun, REPRO step 6 (Run 1, single gen-ui block)

Reviewer run, 2026-12-21, worktree `.claude/worktrees/genui`, head `7c433c6` (base `f14c39f`).
API on 127.0.0.1:3471, web on 127.0.0.1:4282; `HARNESS__HOME` and workspace in
`/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review`; `PLUGINS__ENABLED__0=@decaf-ts/harness-genui`;
real model via `node --env-file=<main checkout>/.env.local bin/harness.cjs web` (API process only,
no value printed or written). Free ports verified before start; both processes stopped by PID and
`src/frontend/src/environments/environment.ts` restored from `HEAD` after the run.

Prompt: `Show me a choice UI with a gen-ui block: a short table with two rows (Alpha 1, Beta 2) and two buttons labelled "Pick A" and "Pick B". Render it as a dsh-ui fenced block. Do not ask questions.`

## Before the click (measured in the browser)

```
{"blocks":1,
 "roots":["bg-white border border-gray-200 dark:bg-white/[0.03] dark:border-gray-700 dark:text-white dcf-genui-block flex flex-col gap-3 p-[0.85rem] rounded-lg text-gray-900"],
 "dcfGenuiCount":6,
 "libBlockCount":0,
 "libButtonCount":0,
 "buttons":[
  {"text":"Pick A","cls":"bg-secondary-light-500 cursor-pointer dark:bg-secondary-light-400 dark:focus-visible:outline-primary-400 dark:text-gray-950 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 font-[inherit] px-3 py-[0.4rem] rounded-lg text-white","bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":67.671875,"h":34.90625},
  {"text":"Pick B","cls":"bg-secondary-light-500 cursor-pointer dark:bg-secondary-light-400 dark:focus-visible:outline-primary-400 dark:text-gray-950 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 font-[inherit] px-3 py-[0.4rem] rounded-lg text-white","bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":68.1875,"h":34.90625}],
 "blockIds":[{"block":"text:5","spec":"text:5:inline"}]}
```

Root class starts with `dcf-genui-block`; 0 library `genui-block` / `genui-button` elements.

## After clicking "Pick A"

Request (playwright-cli `request 185`):

```
#185 [POST] http://127.0.0.1:3471/genui/actions
  status: [201] Created
  mimeType: application/json
```

Request body:

```
{"sessionId":"agent-chat-1797817668943-1","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:5:inline","blockId":"text:5"}
```

Response body:

```
{"accepted":true,"sessionId":"agent-chat-1797817668943-1","name":"pick-a","queuedAt":1797817719797}
```

Provenance box measured on the block:

```
[{"index":0,"provCount":1,"dataStatus":"sent","text":"Action:pick-aSent to the modelPayload{ \"label\": \"Pick A\" }{\"label\":\"Pick A\"}","statusNodes":["sent","Sent to the model"]}]
```

`GET http://127.0.0.1:3471/sessions` lists `agent-chat-1797817668943-1`: the posted sessionId is the
real chat session.

## Session event log after the action (`GET /sessions/agent-chat-1797817668943-1/events`)

```
turn/start {"turnId":"9085ff00-...","sessionId":"agent-chat-1797817668943-1","model":{"provider":"custom","model":"pdm"},"inputId":"user-1797817678556-mto3o0oj"}
user/message {"id":"user-1797817678556-mto3o0oj","role":"user","content":"Show me a choice UI with a gen-ui block: ..."}
assistant/message {"message":{"id":"assistant-1797817683701-5bz4aqhv","role":"assistant","content":[{"type":"text","text":"```dsh-ui\n{\"title\":\"Choice\",\"items\":[{\"type\":\"table\",\"columns\":[\"Name\",\"Value\"],\"rows\":[[\"Alpha\",\"1\"],[\"Beta\",\"2\"]]},{\"type\":\"row\",\"items\":[{\"type\":\"button\",..."}]}}
turn/end {"turnId":"9085ff00-...","status":"done","steps":3,"finishReason":"stop"}
genui/action {"sessionId":"agent-chat-1797817668943-1","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:5:inline","blockId":"text:5","source":"plugin:@decaf-ts/harness-genui"}
turn/start {"turnId":"31b335d0-...","sessionId":"agent-chat-1797817668943-1","model":{"provider":"custom","model":"pdm"},"inputId":"user-1797817719798-78awy7nn"}
step/start {"turnId":"31b335d0-...","step":0,"model":{"provider":"custom","model":"pdm"}}
user/message {"id":"user-1797817719798-78awy7nn","role":"user","content":"[genui-action] pick-a\n{\n  \"label\": \"Pick A\"\n}"}
assistant/message {"message":{"id":"assistant-1797817726993-l19v34db","role":"assistant","content":[{"type":"reasoning","text":"User picked A. Reply with callout/state update. Terse. ..."}]}}
turn/end {"turnId":"31b335d0-...","status":"done","steps":1,"finishReason":"stop"}
```

The real model turn continued (`provider: custom`, `model: pdm`) and the follow-up reply is durable
in the event log (live rendering of that reply is BUG-21-12-2026-08, filed out of scope).

Screenshot (scratch, not committed): `/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review/screens/review-head-run1-light-wide.png` (1280x900).
