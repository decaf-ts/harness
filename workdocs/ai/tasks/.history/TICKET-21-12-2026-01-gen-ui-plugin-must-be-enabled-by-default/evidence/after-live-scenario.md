# After: live API scenario (implementer, 2026-12-21)

Built tree head: `b492b7c` (code in `54ced56`, after `npm run build`). API launched with
`node --env-file=<scratch copy of .env.template> --env-file=/home/demerson/development/pdm/harness/.env.local bin/server.cjs`
from the worktree, ram persistence, isolated `HARNESS__HOME`, free loopback port per case,
`HARNESS__GUARD=auto`. No secret value was printed or written. Key names observed in
`/home/demerson/development/pdm/harness/.env.local` (names only, via `grep -oE '^[A-Z0-9_]+'`):
`DECAF_FOR_ANGULAR_DIR` (1 key; no custom provider keys present there, so the provider env came
from the scratch `.env.template` copy: `HARNESS__LLM__PROVIDER=custom`). Every process was
stopped by PID after its check; ports freed.

## Results (`GET /plugins`, name/enabled only)

| Case | Env | Booted | genui | files | Pass |
| --- | --- | --- | --- | --- | --- |
| 1 default | template copy (empty `PLUGINS__ENABLED__0=`) | yes | enabled=true | false | pass |
| 2 enabled files | `PLUGINS__ENABLED__0=@decaf-ts/harness-files` | yes | enabled=true | enabled=true | pass |
| 3 disabled genui | `PLUGINS__DISABLED__0=@decaf-ts/harness-genui` | yes | enabled=false | false | pass |
| 4 planner form: empty plugin root | `PLUGINS__ROOTS__0=<empty scratch dir>`, worktree cwd | yes | enabled=true | false | **deviation** |
| 4b isolated cwd (genui not discoverable) | worktree `bin/server.cjs` with scratch cwd | yes | absent (0 plugins, no error) | n/a | pass (predicate intent) |

Case 4 deviation: `PLUGINS__ROOTS__0=<dir>` does not hide the workspace `plugins/` or
`node_modules/` copy from the API boot. `src/server/bootstrap.ts` builds `roots` as
`unique(env.plugins.roots + process.cwd()/node_modules + harnessHome/plugins)` and always adds
the compiled `plugins/*` dirs for `auto`/`source` mode, so genui stays discoverable. The pass
predicate's intent ("a missing genui build is not discovered and the boot still succeeds with no
error") is proven by case 4b: boot OK, `GET /plugins` returns an empty list, genui absent.

Prompt sections (`genui:fence`, `genui:reference`) and tools (`render_ui`, `validate_dsh_ui`)
are proven by `tests/integration/server/genui-plugin-default.test.ts` (2/2 pass).
