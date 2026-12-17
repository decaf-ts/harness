# REPRO — `HARNESS__CORS__ORIGINS` from the env file ignored by the dev launcher

## Steps

1. From the repository root at base `079985d2e90ba6a6603175379918ef97ede2c12d`, run the
   narrowest unit suite for `bin/ng-serve.mjs` (the fixture runs the real script in a
   temp repo with `concurrently` stubbed and records the spawned env):

   ```
   NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"
   ```

2. The tests added with the fix write `HARNESS__CORS__ORIGINS` into the temp `.env.local`
   (for example `http://127.0.0.1:4220`) and assert the merged value reaches the
   `concurrently` child environment along with the resolved loopback web origins.

## Broken state

Before the fix, 6 tests fail (5 CORS tests plus the pre-existing `feeds a moved API port to
the frontend patch`, filed as `BUG-17-12-2026-02`):

```
  ● ng-serve.mjs › merges CORS origins from the env file with the resolved web origins and drops duplicates

    Expected substring: "ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:4220,http://127.0.0.1:44025,http://localhost:44025
    "
    Received string:    "ARG:-k
    ARG:-n
    ARG:api,web
    ARG:HARNESS__PORT=37823 HARNESS__CORS__ORIGINS=http://127.0.0.1:44025,http://localhost:44025 node --env-file-if-exists=.env.local bin/harness.cjs web
    ARG:cd src/frontend && ng serve
    ENV_HARNESS__PORT:
    ENV_HARNESS__CORS__ORIGINS:
    "

Test Suites: 1 failed, 1 total
Tests:       6 failed, 13 passed, 19 total
Time:        23.554 s
```

The env file's `http://127.0.0.1:4220` never reaches the API: the command line carries only
the resolved-port default (`44025`) and overrides the env file via `--env-file-if-exists`.
Full log: `before-jest.log`.

## Correct state

After the fix in `bin/ng-serve.mjs`, the value is merged and passed through the child
environment (no longer in the command line):

```
    ✓ uses .env.local by default and composes the concurrently command (36 ms)
    ✓ merges CORS origins from the env file with the resolved web origins and drops duplicates (31 ms)
    ✓ prefers HARNESS__CORS__ORIGINS from the process environment over the env file (29 ms)
    ✓ passes a CORS origin with a single quote through the environment without breaking the command (27 ms)
    ✓ passes --port to ng serve when the web port moves (86 ms)
...
    ✕ feeds a moved API port to the frontend patch (87 ms)

Test Suites: 1 failed, 1 total
Tests:       1 failed, 18 passed, 19 total
Time:        24.266 s
```

The only remaining failure is the pre-existing `feeds a moved API port to the frontend
patch` fixture gap recorded at the base commit and filed as `BUG-17-12-2026-02`. Full log:
`after-jest.log`.
