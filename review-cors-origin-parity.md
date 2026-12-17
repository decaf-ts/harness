# Review request: CORS origin parity for the harness dev launcher

## Repo context
TypeScript monorepo `@decaf-ts/harness` (NestJS API + Angular dev client).
Dev entry: `bin/ng-serve.mjs` (wrapped by `npm start`). It resolves two ports,
patches the generated Angular environment, then spawns both processes through
`concurrently`:

```js
// bin/ng-serve.mjs (current, abridged)
const apiPort = await resolvePort(process.env.HARNESS__PORT ?? fileValues.HARNESS__PORT, DEFAULT_API_PORT);
const configuredWebPort = angularServePort();          // reads src/frontend/angular.json (4210)
const webPort = await resolvePort(configuredWebPort);  // 4210, or 4211..4230 if a foreign process holds it

if (!skipPatch) {
  patchEnv(envFile, { HARNESS__PORT: String(apiPort) });
}

const corsDefault = `http://127.0.0.1:${webPort},http://localhost:${webPort}`;
const apiCommand = `HARNESS__PORT=${apiPort} HARNESS__CORS__ORIGINS=\${HARNESS__CORS__ORIGINS:-${corsDefault}} node --env-file-if-exists=${envFile} bin/harness.cjs web`;
const webCommand = `cd src/frontend && ng serve${webPort === configuredWebPort ? "" : ` --port ${webPort}`}`;
const command = `concurrently -k -n api,web "${apiCommand}" "${webCommand}"`;
const child = spawn(command, { shell: true, stdio: "inherit", env: process.env });
```

`fileValues` is the parsed env file (`.env.local` or `--env <name>`), already
loaded with a local `parseEnvFile` (same parser also strips an optional
`export ` prefix and surrounding quotes).

## The problem
The API enforces a CORS allowlist (`HARNESS__CORS__ORIGINS`, comma-separated
origins) in two places at boot:
- express `cors` middleware (`app.enableCors({ origin: corsOrigins })`), and
- a Host/CSRF guard where a request carrying an `Origin` header must match
  the allowlist OR the request `Host` (`src/server/bootstrap.ts`,
  `originAllowed()`); otherwise writes get `403 Forbidden Origin header`.

Today the allowlist is decided statically in `.env.template` / `.env.local`:
`HARNESS__CORS__ORIGINS=http://127.0.0.1:4210,http://localhost:4210`.

Because the API child runs with `--env-file-if-exists=${envFile}`, the value
from the env file is always present, so the `${HARNESS__CORS__ORIGINS:-...}`
shell default computed from the *resolved* `webPort` never applies. Symptoms:
1. If `resolvePort` moves the web port to 4211+, the browser origin is not in
   the allowlist and the client is blocked.
2. `npm run start2` (`npm run patch-env && cd src/frontend2 && ng serve --port 4220`)
   serves a second Angular app on 4220; its origin is not in the allowlist
   either.

## Proposed change (only `bin/ng-serve.mjs`)
Do not touch `.env.template` / `.env.local`. Between port resolution and
`spawn`, merge instead of defaulting, and pass the merged value explicitly to
the API child:

```js
const fileOrigins = fileValues.HARNESS__CORS__ORIGINS ?? "";
const mergedOrigins = [...new Set([
  ...fileOrigins.split(",").map(o => o.trim()).filter(Boolean),
  `http://127.0.0.1:${webPort}`,
  `http://localhost:${webPort}`,
])].join(",");
const apiCommand = `HARNESS__PORT=${apiPort} HARNESS__CORS__ORIGINS='${mergedOrigins}' node --env-file-if-exists=${envFile} bin/harness.cjs web`;
```

Verified in this environment: with Node, an env var set on the shell command
line takes precedence over the same key in `--env-file`
(`FOO=fromshell node --env-file=t.env -e 'console.log(process.env.FOO)'`
prints `fromshell`), so the explicit assignment overrides the env-file value
for the API child. `Environment.accumulate` in the server reads the env once at
boot, before any request.

## Questions for the reviewer
1. Is merging the resolved web origins into a shell-assigned
   `HARNESS__CORS__ORIGINS` the right layer, or should the guard/API itself
   derive loopback dev origins (e.g. trust any loopback origin on loopback
   bind)? Consider the security model (DNS-rebinding + CSRF guard) and tests
   that currently expect a foreign-origin write to be rejected with 403.
2. Any shell-quoting / injection hazard with `mergedOrigins` inside the
   double-quoted `concurrently` command? Is single-quoting enough given the
   parser strips quotes from env-file values, and origins could theoretically
   contain `'`?
3. `merge` preserves user-supplied origins and always adds both
   `127.0.0.1:<port>` and `localhost:<port>`: any downside (e.g. an operator
   deliberately excluding localhost)?
4. `resolvePort` probes the port before `ng serve` binds it — any realistic
   race that would make the merged origin wrong, and is it acceptable for dev?
5. Should `start2` (`ng serve --port 4220`) be routed through the same launcher
   (parameterized app/port), or is passing the env var only inside
   `ng-serve.mjs` acceptable while 4220 is added manually to the env file?
6. Is a unit test for this merge (tests/unit/bin/ng-serve.test.ts already
   exercises `ng-serve.mjs` via a spawned fixture) the right coverage, and what
   exact assertion would prove parity?

Constraints: minimal diff, no new dependencies, no change to the production
security model; keep English code/comments per repo rules.
