# REPRO — gen-ui in the workspace chat (BUG-21-12-2026-02 + BUG-21-12-2026-01)

Planner run, 2026-12-21, worktree `.claude/worktrees/genui` at base `f14c39f`. Real model through the
`custom` provider env (model `pdm`), env loaded into the API process only; no value printed or written.
No screenshots are committed (owner rule): every observation below is a measured value or a request line.

## Steps

1. Build what the API and the web client need (outputs are git-ignored):
   `npm --prefix harness-plugin-sdk run build`, `npm --prefix plugins/gen-ui run build`,
   `npx build-scripts --dev` (root, skips the `prebuild` env patch), and for the web client
   `npm --prefix plugins/<p> run build` for `files memory modlens terminal workflow`.
2. Start the API on a free port with isolated data and the gen-ui plugin enabled, env file loaded
   into this process only (`node --env-file` does not override variables already set):
   `HARNESS__PORT=<api> HARNESS__HOME=<scratch>/home HARNESS__CORS__ORIGINS="http://127.0.0.1:<web>,http://localhost:<web>" PLUGINS__ENABLED__0=@decaf-ts/harness-genui node --env-file=<main checkout>/.env.local bin/harness.cjs web`
   (planner used api 3681, web 4281).
3. Point the web client at that API: temporarily set `api.host` in
   `src/frontend/src/environments/environment.ts` to `127.0.0.1:<api>`; restore it from `HEAD`
   when done (`git show HEAD:<path> > <path>`). Start `npx ng serve --port <web> --host 127.0.0.1`
   in `src/frontend`.
4. Create an isolated workspace: `curl -X POST -H 'content-type: application/json' -d '{"path":"<scratch>/ws","title":"genui-repro"}' http://127.0.0.1:<api>/workspaces`.
5. With `playwright-cli`, open `http://127.0.0.1:<web>/workspace/<workspaceId>` (the `/login`
   page has no submit flow yet; go straight to the workspace route).
6. Run 1: send `Show me a choice UI with a gen-ui block: a short table with two rows (Alpha 1, Beta 2) and two buttons labelled "Pick A" and "Pick B". Render it as a dsh-ui fenced block. Do not ask questions.`
   Wait for the block. Measure the block root class and the button classes. Click "Pick A".
   List the requests (`playwright-cli requests`) and read the request and response bodies.
7. Reset: click "New session". Run 2: send `Reply with exactly two separate dsh-ui fenced blocks, one after the other. Block 1: a table with rows Alpha 1 and Beta 2 plus a button "Pick A". Block 2: a table with rows Gamma 3 and Delta 4 plus a button "Pick B". Do not ask questions.`
   Click "Pick A" only. Count the `ngx-decaf-genui-action-provenance [role=status]` boxes and
   their `data-status`.
8. Stop the browser, the web server and the API by PID; restore `environment.ts`.

## Correct state

- Every `ngx-decaf-genui-block` renders from `src/ui/gen-ui`: root class starts with
  `dcf-genui-block` (Tailwind class map `src/ui/gen-ui/components/genui-block/theme.ts:45`), no
  `genui-*` BEM class from the library build.
- Clicking a gen-ui button sends `POST <API base>/genui/actions` (the API origin, not the web
  origin) with the real `sessionId`; the API answers 2xx and the turn continues.
- The provenance box appears only under the block whose button was clicked.

## Broken state

- Block root class is `genui-block`, the button class is `genui-button`, and the page has 0
  elements with a `dcf-genui` class: the library copy (`@decaf-ts/for-angular/gen-ui`) renders.
- `POST http://127.0.0.1:<web>/genui/actions => 404` (web origin), body
  `{"sessionId":"", ...}`: the sessionId is empty.
- One click shows `Action could not be sent` under every gen-ui block of the message.

## Runs

### Run 1 (session `agent-chat-1797815214216-1`)

Measured on "Pick A":

```
{"btnClass":"genui-button","w":68,"h":35,"bg":"rgb(37, 99, 235)","border":"0px none","radius":"8px","blockRootClass":"genui-block","dswCount":0,"dcfGenuiCount":0}
```

After the click:

```
170. [POST] http://127.0.0.1:4281/genui/actions => [404] Not Found
request body: {"sessionId":"","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:5:inline","blockId":"text:5"}
response body: <!DOCTYPE html> ... <title>Error</title> (Angular dev server, web origin)
status box: "Action:pick-a Action could not be sent ..."
```

### Run 2 (new session `8d1d0f74-ecf1-4101-acbd-4a94f56bf1fa`, two fences in one reply)

```
{"blocks":2,"buttons":["Pick A","Pick B"],"rootClasses":["genui-block","genui-block"]}
after clicking only "Pick A": {"provenanceBoxes":["failed","failed"],"blocks":2}
184. [POST] http://127.0.0.1:4281/genui/actions => [404] Not Found
request body: {"sessionId":"","name":"pick-a","payload":{"label":"Pick A"},"specId":"text:6:inline","blockId":"text:6"}
block identities: [["text:6","text:6:inline"],["text:6","text:6:inline"]]
```

Same broken state in both runs, after a reset.

## Cross-check

- The API itself serves the route: `POST http://127.0.0.1:3681/genui/actions` with the run-1 body
  answers `400 [GenuiValidationError] A genui action requires a sessionId`
  (`plugins/gen-ui/src/backend/services/GenuiActionService.ts:168`). So fixing the origin alone
  still fails: the empty `sessionId` must be fixed too.
- `GET http://127.0.0.1:3681/sessions` lists both real session ids above, so the chat does have a
  session id to send.
- `node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular-gen-ui.mjs` contains the
  `genui-button` / `genui-block` classes (5 matches); `src/ui/gen-ui` uses `dcf-genui-*` + Tailwind.

## Attempts

Reproduced on the first attempt (2 runs). No further attempts needed.
