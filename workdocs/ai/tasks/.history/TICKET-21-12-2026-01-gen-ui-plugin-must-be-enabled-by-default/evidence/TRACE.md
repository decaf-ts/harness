# Trace: where the boot plugin allowlist comes from (base dcfa109)

## Data shape

`plugins.enabled: string[]` (boot allowlist) and `plugins.disabled: string[]` (kill-switch, wins)
in `HarnessServerEnvironment` (`src/core/config.ts:152-159`, default `enabled: []`). Read through
`envStringArray(env.plugins.enabled)` by three consumers:

- `src/server/bootstrap.ts:1146-1155` `resolveHarnessBootConfig` -> `mergePluginNames(explicit, env, cli)`
  (`:1010`): an explicit `options.enabledPlugins` replaces everything; otherwise env + command line.
  This is the API path (`bin/server.cjs` -> `startHarnessServer`, `npm start`).
- `src/cli/runtime.ts:56-59` `resolveBootstrapOptions` (CLI): `options.enabledPlugins ?? env`.
- `src/cli/commands/config.ts:66-72` config snapshot (`harness config`): reports the env value.

`PluginLoaderService.activateAll` (`src/plugins/PluginLoaderService.ts:522-575`) iterates DISCOVERED
plugins only: a name in `enabled` that is not discovered (plugin not built / not installed) is never
looked at, so it cannot fail the boot. `disabled` is checked before `enabled`.

Onboarding `bin/init-env.mjs` copies every `.env.template` default into `.env.local` (no plugin step
of its own). `.env.template:58` ships `PLUGINS__ENABLED__0=` (empty).

`node_modules/@decaf-ts/harness-genui -> ../../plugins/gen-ui` (workspace link, `lib/` built), so the
default plugin root `process.cwd()/node_modules` discovers it.

## Env array override semantics (probe, `npx tsx`, `@decaf-ts/logging` `Environment.accumulate`)

Seeded default `enabled: ["@decaf-ts/harness-genui"]`, read with the `envStringArray` algorithm:

```
{} => ["@decaf-ts/harness-genui"]
{"PLUGINS2__ENABLED__0":""} => [""]
{"PLUGINS2__ENABLED__0":"foo"} => ["foo"]
{"PLUGINS2__ENABLED__1":"bar"} => ["@decaf-ts/harness-genui","bar"]
{"PLUGINS2__ENABLED":"a,b"} => ["a","b"]
```

(`PLUGINS2` is a probe-only group name so the probe did not touch the real config.)

Consequence: a default seeded into `plugins.enabled` is REPLACED by index 0. The shipped template line
`PLUGINS__ENABLED__0=` alone already drops it (`[""]`), and any operator who sets
`PLUGINS__ENABLED__0=<other plugin>` or the comma form silently loses gen-ui.

## Tests that pin the current behaviour

- `tests/unit/server/boot-config.test.ts:486-490` asserts `resolved.enabledPlugins` equals
  `["cli-plugin"]` on the env/command-line path (no explicit list).
- `tests/integration/server/env-indexed-plugin-boot.test.ts:88-97` asserts
  `envStringArray(env.plugins.enabled)` equals `[FIXTURE_PLUGIN]` with `PLUGINS__ENABLED__0` set.
- `tests/integration/server/genui-plugin-inactive.test.ts:43` boots with explicit `enabledPlugins: []`
  and asserts genui stays inactive (the explicit list wins in `mergePluginNames`).
- `tests/integration/server/genui-plugin-boot.test.ts` boots with genui explicitly allowlisted.

## Baseline live attempt

A direct API boot (`node bin/server.cjs`, ram persistence, isolated home, free port) to read
`GET /plugins` was denied by the permission system in the planner run; the baseline is the scoped
test gates in `REPORT.md` instead. The reviewer runs the live scenario in `REVIEWER-PROMPT.md`.
