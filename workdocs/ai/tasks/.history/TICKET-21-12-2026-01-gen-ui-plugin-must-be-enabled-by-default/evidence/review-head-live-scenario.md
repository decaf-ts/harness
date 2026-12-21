# Review: live API scenario at head (reviewer, 2026-12-21)

- Head: `5617341` (branch `task/genui-2f58d598`); code commit `54ced56`; base
  `dcfa109ab7d41a4acef46ecdee16a2b263bd00c8`.
- Build: `npm run build` at the head succeeded (`Scripts built successfully`). No plugin
  source changed; `plugins/gen-ui/lib` was already built at the head.
- Boot: `node --env-file=<scratch copy of .env.template>
  --env-file=/home/demerson/development/pdm/harness/.env.local bin/server.cjs` from the
  worktree, `PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME` and scratch template
  outside the repository, free loopback port per case, `HARNESS__GUARD=auto`.
- Main `.env.local` key names observed only (`cut -d= -f1`, values never printed or
  written): `DECAF_FOR_ANGULAR_DIR`, `HARNESS__CORS__ORIGINS`, `HARNESS__LLM__API_KEY`,
  `HARNESS__LLM__BASE_URL`, `HARNESS__LLM__MODEL`, `HARNESS__LLM__PROVIDER`,
  `HARNESS__LLM__TIMEOUT_MS`, `HARNESS__PORT`.
- Every server was stopped by PID after its check; ports freed.

## Results (`GET /plugins`, name/enabled only)

| Case | Env | Booted | genui | files | Result |
| --- | --- | --- | --- | --- | --- |
| 1 default | template copy (empty `PLUGINS__ENABLED__0=`) | yes (200) | enabled=true | enabled=false | pass |
| 2 enabled files | `PLUGINS__ENABLED__0=@decaf-ts/harness-files` | yes (200) | enabled=true | enabled=true | pass |
| 3 disabled genui | `PLUGINS__DISABLED__0=@decaf-ts/harness-genui` | yes (200) | enabled=false | enabled=false | pass |
| 4 rewrite predicate: empty plugin root | `PLUGINS__ROOTS__0=<empty scratch dir>`, worktree cwd | yes (200) | enabled=true | enabled=false | **deviation** |
| 4b isolated cwd (genui not discoverable) | scratch cwd + worktree `bin/server.cjs`, `PLUGINS__ROOTS__0=<empty scratch dir>` | yes (200) | absent (`plugins=[]`) | n/a | pass (predicate intent) |
| 5 real-model turn | default template env (real `custom` provider) | yes (200) | enabled=true | enabled=false | pass |

Case 4 deviation: `PLUGINS__ROOTS__0=<empty dir>` does not hide the workspace copy from
the API boot. `src/server/bootstrap.ts` builds `roots` with
`process.cwd()/node_modules` and `harnessHomePath("plugins")` plus the compiled
`plugins/*` dirs for `auto`/`source` mode, so genui stays discoverable. This is
pre-existing discovery behavior, not introduced by `54ced56`; the predicate intent
("not discoverable -> absent, boot OK, no error") is proven by case 4b: boot OK,
`GET /plugins` 200, `plugins=[]`.

## Case 5: real-model turn (optional)

- `POST /sessions` `{ "title": "reviewer-genui-default", "model": "pdm" }` -> 201,
  session `f59aea76-3221-441a-a2de-0ebf7082296e`, `model=pdm`, `provider=custom`.
- `POST /sessions/f59aea76-3221-441a-a2de-0ebf7082296e/messages`
  `{ "content": "Create a small table with 3 rows comparing apples and oranges and render it as a UI component." }`
  -> 201.
- Event types: `turn/start`, `step/start`, `session/checkpoint`, `user/message`,
  `system/message`, `context/latest-reminder`, `assistant/message`, `tool/call`,
  `sandbox/policy`, `tool/result`, `step/end`, `assistant/message`, `step/end`,
  `turn/end` (with checkpoints interleaved).
- Reply contains a `dsh-ui` fenced block (254 chars). Pass. No key or URL printed or
  written.

## Extra probe: CLI `harness serve --enable-plugin` (note, non-refusing)

Command (template env, free port, ram, isolated home):

`node --env-file=<scratch template> --env-file=/home/demerson/development/pdm/harness/.env.local bin/harness.cjs serve --port <free> --persistence ram --no-patch --enable-plugin @decaf-ts/harness-files`

Result: boot OK, `GET /plugins` 200,
`[{"name":"@decaf-ts/harness-files","enabled":true},{"name":"@decaf-ts/harness-genui","enabled":false}]`.
The CLI command maps `--enable-plugin` to the explicit `enabledPlugins` boot option,
which the Decision defines as replacing the whole allowlist; therefore defaults are
replaced on that surface, unlike `PLUGINS__ENABLED__N` which adds. Recorded as a note
in `REPORT.md`, not a refusal.

Control: `harness config get plugins.enabled` with the template env (no CLI flag)
prints `["@decaf-ts/harness-genui"]`.
