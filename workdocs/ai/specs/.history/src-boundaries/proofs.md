# src-boundaries proofs

**HEAD**: 4bc16a3
**Tree**: clean
**Shell**: /bin/sh
**Result**: 32 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run structure / ✓ C1` | pass |
| C2 | `run structure / ✓ C2` | pass |
| C3 | `run boundaries / ✓ C3` | pass |
| C4 | `npm run build && node -e "const m = require('@decaf-ts/harness/shared'); if (typeof m.HarnessError !== 'functi` | pass |
| C5 | `run boundaries / ✓ C5` | pass |
| C6 | `run boundaries / ✓ C6` | pass |
| C7 | `run boundaries / ✓ C7` | pass |
| C8 | `run boundaries / ✓ C8` | pass |
| C9 | `run boundaries / ✓ C9` | pass |
| C10 | `run boundaries / ✓ C10` | pass |
| C11 | `run boundaries / ✓ C11` | pass |
| C12 | `npm run lint` | pass |
| C13 | `run structure / ✓ C13` | pass |
| C14 | `run structure / ✓ C14` | pass |
| C15 | `cd frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |
| C16 | `cd frontend && (timeout -k 10 180 npx ng build > /tmp/src-boundaries-ng.log 2>&1; grep -q "Application bundle ` | pass |
| C17 | `run structure / ✓ C17` | pass |
| C18 | `run structure / ✓ C18` | pass |
| C19 | `run structure / ✓ C19` | pass |
| C20 | `run structure / ✓ C20` | pass |
| C21 | `npm run build && node bin/harness.cjs --help` | pass |
| C22 | `run structure / ✓ C22` | pass |
| C23 | `run structure / ✓ C23` | pass |
| C24 | `npm run test:unit` | pass |
| C25 | `run structure / ✓ C25` | pass |
| C26 | `run structure / ✓ C26` | pass |
| C27 | `run structure / ✓ C27` | pass |
| C28 | `run structure / ✓ C28` | pass |
| C29 | `run structure / ✓ C29` | pass |
| C30 | `run structure / ✓ C30` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm run lint` | pass |

## Output

`Run structure` - exit 0

```
  src-boundaries import rules
    ✓ C3 src/shared rejects node, Nest, Angular and paths leaving the folder (427 ms)
    ✓ C5 src/core rejects sibling folders and harness packages (59 ms)
    ✓ C6 src/plugins rejects server, sdk, acp and cli (22 ms)
    ✓ C7 src/server rejects sdk, acp and cli (33 ms)
    ✓ C8 src/sdk rejects acp and cli (16 ms)
    ✓ C9 src/acp rejects core, server and plugins (19 ms)
    ✓ C10 src/cli rejects plugins and core (20 ms)
    ✓ C11 frontend rejects runtime folders and plugin backends (33 ms)

Test Suites: 2 passed, 2 total
Tests:       24 passed, 24 total
Snapshots:   0 total
Time:        1.181 s
Ran all test suites matching /tests/unit/structure/.
```

`Run boundaries` - exit 0

```
  src-boundaries import rules
    ✓ C3 src/shared rejects node, Nest, Angular and paths leaving the folder (409 ms)
    ✓ C5 src/core rejects sibling folders and harness packages (61 ms)
    ✓ C6 src/plugins rejects server, sdk, acp and cli (22 ms)
    ✓ C7 src/server rejects sdk, acp and cli (31 ms)
    ✓ C8 src/sdk rejects acp and cli (16 ms)
    ✓ C9 src/acp rejects core, server and plugins (18 ms)
    ✓ C10 src/cli rejects plugins and core (20 ms)
    ✓ C11 frontend rejects runtime folders and plugin backends (30 ms)

Test Suites: 1 passed, 1 total
Tests:       8 passed, 8 total
Snapshots:   0 total
Time:        1.175 s
Ran all test suites matching /tests/unit/structure/import-boundaries.
```

`npm run build && node -e "const m = require('@decaf-ts/harness/shared'); if (typeof m.HarnessError !== 'functi` - exit 0

```
> @decaf-ts/harness@0.5.0 build
> build-scripts --dev

INFO [2026-12-16T11:32:03.615Z] BuildScripts.buildTs - Building harness 0.5.0 module (es2022) in dev mode...
INFO [2026-12-16T11:32:06.730Z] BuildScripts.buildTs - Building harness 0.5.0 module (commonjs) in dev mode...
INFO [2026-12-16T11:32:09.045Z] BuildScripts.buildCjsFromEsm - Building harness 0.5.0 module (commonjs) from ESM output in dev mode...
INFO [2026-12-16T11:32:10.310Z] BuildScripts.buildTypes - Building harness 0.5.0 declaration files...
INFO [2026-12-16T11:32:12.871Z] BuildScripts.patchFiles - Patching @decaf-ts/harness 0.5.0 module in lib...
INFO [2026-12-16T11:32:23.190Z] BuildScripts.patchFiles - Patching @decaf-ts/harness 0.5.0 module in dist...
INFO [2026-12-16T11:32:23.195Z] Command - Scripts built successfully.
```

`npm run lint` - exit 0

```
> @decaf-ts/harness@0.5.0 lint
> eslint .
```

`cd frontend && npx tsc -p tsconfig.app.json --noEmit` - exit 0

```
(no output)
```

`cd frontend && (timeout -k 10 180 npx ng build > /tmp/src-boundaries-ng.log 2>&1; grep -q "Application bundle ` - exit 0

```
(no output)
```

`npm run build && node bin/harness.cjs --help` - exit 0

```

Commands:
  serve [options]            boot the harness backend server (headless API, no
                             web surface)
  web [options]              boot the harness web server (backend API + SSE web
                             surface)
  run [options] [prompt...]  run one headless agent turn and exit (one-shot; no
                             server or port)
  session                    inspect and resume durable harness sessions
  model                      inspect the configured LLM providers and models
  skills                     inspect the merged skill catalog
  plugin                     inspect installed harness plugins
  config                     inspect the resolved harness configuration (secrets
                             redacted)
  help [command]             display help for command
```

`npm run test:unit` - exit 0

```
    ✓ only advertises active plugins (disabled plugins are filtered out)
    ✓ routes rail activations through the router (1 ms)
  app shell responsive stylesheet contract
    ✓ lays the rail out as a vertical icon column by default
    ✓ uses the 768px breakpoint to flip the rail to a horizontal bar and hide the command label
    ✓ gives every rail action a focus-visible treatment (1 ms)
    ✓ honours reduced-motion preferences
  command palette category contrast token
    ✓ uses the stronger secondary text token for the category

Test Suites: 1 skipped, 343 passed, 343 of 344 total
Tests:       11 skipped, 3252 passed, 3263 total
Snapshots:   0 total
Time:        181.302 s
Ran all test suites matching (/tests/unit|/frontend/src/).
```
