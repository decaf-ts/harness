# REVIEWER — head rerun, REPRO step 7 (Run 2, two separate dsh-ui fences in one reply)

Reviewer run, 2026-12-21, head `7c433c62`; API 127.0.0.1:3471, web 127.0.0.1:4282; real model
`custom`/`pdm` via `node --env-file=<main checkout>/.env.local bin/harness.cjs web` (API process
only; no value printed or written). `HARNESS__HOME` and workspace under
`/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review`.

Reset: clicked the "New session" button (ref e152); the transcript cleared and the next message
opened session `02d26e44-53db-4c6c-ad74-03b9ab6a8531`.

Prompt: `Reply with exactly two separate dsh-ui fenced blocks, one after the other. Block 1: a table with rows Alpha 1 and Beta 2 plus a button "Pick A". Block 2: a table with rows Gamma 3 and Delta 4 plus a button "Pick B". Do not ask questions.`

## Before the click

```
{"blocks":2,
 "roots":["bg-white border border-gray-200 dark:bg-white/[0.03] dark:border-gray-700 dark:text-white dcf-genui-block flex flex-col gap-3 p-[0.85rem] rounded-lg text-gray-900",
          "bg-white border border-gray-200 dark:bg-white/[0.03] dark:border-gray-700 dark:text-white dcf-genui-block flex flex-col gap-3 p-[0.85rem] rounded-lg text-gray-900"],
 "dcfGenuiCount":7,
 "libBlockCount":0,
 "libButtonCount":0,
 "buttons":[
  {"text":"Pick A","bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":67.671875,"h":34.90625},
  {"text":"Pick B","bg":"rgb(37, 99, 235)","border":"0px solid rgb(255, 255, 255)","radius":"8px","w":68.1875,"h":34.90625}],
 "blockIds":[{"block":"text:6","spec":"text:6:inline"},{"block":"text:6","spec":"text:6:inline"}]}
```

Provenance before any click: both `<ngx-decaf-genui-action-provenance>` hosts render no status
box (`statusNodes: []` on both; `dataStatus: null`; text empty) — 0 visible provenance boxes.

Note: both blocks carry the same context identity (`text:6` / `text:6:inline`), the pre-existing
shared-fence-identity issue filed as `BUG-21-12-2026-07` (out of scope).

## After clicking only "Pick A" (first block)

Request (playwright-cli `request 208`):

```
#208 [POST] http://127.0.0.1:3471/genui/actions
  status: [201] Created
  mimeType: application/json
```

Request body:

```
{"sessionId":"02d26e44-53db-4c6c-ad74-03b9ab6a8531","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:6:inline","blockId":"text:6"}
```

Response body:

```
{"accepted":true,"sessionId":"02d26e44-53db-4c6c-ad74-03b9ab6a8531","name":"pick-a","queuedAt":1797817910554}
```

Provenance per block (DOM order: index 0 = block 1, index 1 = block 2):

```
[{"index":0,"provCount":1,"dataStatus":"sent","text":"Action:pick-aSent to the modelPayload{ \"label\": \"Pick A\" }{\"label\":\"Pick A\"}","statusNodes":["sent","Sent to the model"]},
 {"index":1,"provCount":1,"dataStatus":null,"text":"","statusNodes":[]}]
```

Only the clicked block instance shows a provenance box (`data-status="sent"`); the other block has
none; 0 failed boxes.

`GET /sessions` lists `02d26e44-53db-4c6c-ad74-03b9ab6a8531`: the posted sessionId is the real chat
session (new session, distinct from Run 1).

## Session event log after the action (`GET /sessions/02d26e44-53db-4c6c-ad74-03b9ab6a8531/events`)

```
turn/start {"turnId":"59c25f35-...","sessionId":"02d26e44-53db-4c6c-ad74-03b9ab6a8531","model":{"provider":"custom","model":"pdm"},"inputId":"user-1797817825923-n38pi8tn"}
user/message {"id":"user-1797817825923-n38pi8tn","role":"user","content":"Reply with exactly two separate dsh-ui fenced blocks, ..."}
assistant/message {"message":{"id":"assistant-1797817832263-xnjm6u4b","role":"assistant","content":[{"type":"text","text":"```dsh-ui\n{\"items\":[{\"type\":\"table\",\"columns\":[\"Name\",\"Value\"],\"rows\":[[\"Alpha\",\"1\"],[\"Beta\",\"2\"]]},{\"type\":\"button\",\"label\":..."}]}}
turn/end {"turnId":"59c25f35-...","status":"done","steps":3,"finishReason":"stop"}
genui/action {"sessionId":"02d26e44-53db-4c6c-ad74-03b9ab6a8531","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:6:inline","blockId":"text:6","source":"plugin:@decaf-ts/harness-genui"}
turn/start {"turnId":"a98db03a-...","sessionId":"02d26e44-53db-4c6c-ad74-03b9ab6a8531","model":{"provider":"custom","model":"pdm"},"inputId":"user-1797817910555-ybr3p2hh"}
step/start {"turnId":"a98db03a-...","step":0,"model":{"provider":"custom","model":"pdm"}}
user/message {"id":"user-1797817910555-ybr3p2hh","role":"user","content":"[genui-action] pick-a\n{\n  \"label\": \"Pick A\"\n}"}
assistant/message {"message":{"id":"assistant-1797817912861-vr5tkyej","role":"assistant","content":[{"type":"reasoning","text":"User clicked Pick A. ..."}]}}
turn/end {"turnId":"a98db03a-...","status":"done","steps":1,"finishReason":"stop"}
```

The real model turn continued (`provider: custom`, `model: pdm`); the follow-up reply is durable in
the event log (live rendering of that reply is BUG-21-12-2026-08, filed out of scope).

Screenshots (scratch, not committed):
- `/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review/screens/review-head-run2-light-wide.png` (before click, light, 1280x900)
- `/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review/screens/review-head-run2-after-light-wide.png` (after click, light, 1280x900)
- `/home/demerson/.claude/jobs/376ef6e6/tmp/genui-review/screens/review-head-run2-dark-wide.png` (dark, 1280x900)
