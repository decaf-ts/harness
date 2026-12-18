# dev-entry — implementation report

**Task**: port safety in `bin/ng-serve.mjs`, Chrome opening, hermetic specs for
both dev scripts, the `bin/init-env.mjs` overwrite fix, and the matching docs.
**Branch**: `refactoring`, work in place, no push, no AI attribution.

## What changed

### 1. Port resolution in `bin/ng-serve.mjs`

Before patching or spawning anything, the script resolves one usable port per
service and logs every decision:

- API port: `HARNESS__PORT` from the process environment or the selected env
  file, default `3080`.
- Web port: the first `serve` target port in `frontend/angular.json`, default
  `4210`.

Order per port: free → use and log `harness: port <p> is free`; held by a
process started from this repository → SIGTERM, wait up to 5 s, SIGKILL, log
`harness: port <p> was held by this repository's process <pid>; restarted on
it` and reuse the port; foreign holder → first free port in `<p>+1 … <p>+20`,
logging `harness: port <p> is busy (pid <pid>, <command>); using <free>`; none
free → exit `3`. Ownership is decided from `/proc/<pid>/cmdline` plus
`/proc/<pid>/cwd`; `lsof`/`ss` only identify the PID, the free/busy decision is
a `node:net` bind probe. Missing identification tools make the holder foreign
and the log says the owner could not be identified. Non-Linux skips PID
identification (free/foreign only).

The resolved API port is always passed to `bin/patch-env.mjs` as an override
(`HARNESS__PORT`), so the generated frontend environment follows a moved port
while keeping the loaded `HARNESS__HOST`; the API child command carries the same
`HARNESS__PORT`. A moved web port adds `--port <resolved>` to `ng serve`, and
the dev CORS default follows the resolved web port. `--env` resolution with
`.env.local` fallback, `--no-patch`, the `concurrently -k -n api,web` command,
signal forwarding and exit-code propagation are unchanged.

`bin/patch-env.mjs` now exports `parseEnvFile` (reused by `ng-serve.mjs` to read
`HARNESS__PORT` and `HARNESS__OPEN_BROWSER`) and accepts a second `overrides`
argument that wins over the template and env file. The existing spec still
passes.

### 2. Chrome opening

Three seconds after the child is spawned, a `setTimeout` (unref'ed, so it never
delays or blocks the servers) opens `http://127.0.0.1:<webPort>` in the first of
`google-chrome`, `google-chrome-stable`, `google-chrome-beta`, `chromium`,
`chromium-browser` found on `PATH`, logging
`harness: opened <url> in <binary>`; with no binary it logs
`harness: chrome not found; open <url> manually`. `HARNESS__OPEN_BROWSER`
(process environment wins over the env file) disables it for `false`/`0`
(default `true`).

### 3. `bin/init-env.mjs` overwrite fix

An existing `.env.local` is overwritten only with an explicit `--force` or a
confirmed TTY answer. Otherwise the script prints
`<file> already exists and was left untouched; pass --force to overwrite it.`
on stderr and exits `2` without touching the file. A missing target is created
on a non-TTY as before; secrets are still generated and only the
`# --- Required` block prompts on a TTY.

### 4. Specs

- `bin/init-env.spec.ts`: copies the real script and template into a temp
  repository root and runs it with a piped (non-TTY) stdin. Covers: every
  template key with comments preserved, no `${...}`, mode `600`; `--defaults`
  asking nothing with three 64-hex secrets and `HARNESS__LLM__API_KEY` keeping
  its given value; plain non-TTY writing defaults; existing target + non-TTY
  refusing with exit `2` and a byte-identical file; `--force` overwriting;
  missing target + non-TTY creating it.
- `bin/ng-serve.spec.ts`: temp repository root with stub `concurrently` and
  `lsof` (plus optional Chrome stubs) on a stub-only `PATH`, a temp
  `angular.json` and real listener processes as port holders; the real servers
  never start. Covers: default `.env.local`; missing `--env` fallback line;
  invalid `--env` exit `2`; composed command (`-k`, `-n api,web`, CORS
  expression, env file, `cd frontend && ng serve`); exit-code propagation; free
  port; repository-held port killed and reused; foreign-held port moved to the
  next free port; moved API port reaching both `environment.ts` and the API
  child; moved web port adding `--port`; Chrome present/absent/disabled.

### 5. Docs

`README.md` (onboarding `--force`, port rules, Chrome opening), `frontend/AGENTS.md`
(env bullet), `PARITY.md` (environment row), and `.env.template`
(`HARNESS__OPEN_BROWSER=true` in the optional block) updated in English.

## Deviations from the plan

- `bin/patch-env.mjs` was changed (exported `parseEnvFile`, optional
  `overrides`) so `bin/ng-serve.mjs` can pass the resolved port without
  duplicating the env parser; this file was not named in the task.
- The CORS default expression follows the resolved web port
  (`http://127.0.0.1:<webPort>,http://localhost:<webPort>`). The task did not
  say to move it, but a moved web port would otherwise be blocked by the API.
- `HARNESS__PORT` resolution reads the process environment before the env file,
  matching Node's `--env-file-if-exists` precedence (the file never overrides a
  real environment variable); the resolved value is then passed to both the
  patch and the API child so all three agree.
- `<binary>` in the Chrome log line is the absolute stub/install path returned
  by the PATH scan, not the bare candidate name.

## Difficulties

- The flow folder `workdocs/ai/specs/features/dev-entry/` did not exist; this
  report creates it. No planner sections were present to preserve.
- In the spec, a repository-owned holder is a child of the Jest process, so the
  script's process-liveness poll sees the zombie until Jest reaps it and waits
  the full 5 s before SIGKILL; the port is free immediately after SIGTERM, so
  the test still passes (6.1 s for that case). In production the killed process
  is not the script's child, so the wait ends as soon as it exits.
- The machine has real Chrome and `lsof`, so the absent/foreign cases use a
  stub-only `PATH`; stub shell scripts use `/bin/sleep` and the `read` builtin
  because `sleep`/`cat` are not on that PATH.

## Flagged decisions

DECISION FLAGGED FOR REVIEW: the template key count is now 34, not the task's
33 — the task requires adding `HARNESS__OPEN_BROWSER=true` to `.env.template`,
so the spec asserts the real template key set (34) instead of a stale literal.
The alternative (keep 33 and satisfy it by not adding the key) contradicts the
docs requirement and the Chrome flag.

DECISION FLAGGED FOR REVIEW: dev CORS default follows the resolved web port vs
keeping `4210` fixed — a foreign-held web port would otherwise move `ng serve`
while the API rejects its origin. `HARNESS__CORS__ORIGINS` still overrides the
default unchanged.

DECISION FLAGGED FOR REVIEW: API env precedence is process environment >
selected env file > `3080` vs env file only, as written in the task — Node's
`--env-file-if-exists` does not override a real environment variable, so
reading only the file would start the servers on a port different from the one
the generated client uses. The resolved value is passed everywhere, so the
observable result is consistent either way.

## Changed files

- `bin/ng-serve.mjs` (modified: port resolution, patch override, Chrome timer, docs)
- `bin/patch-env.mjs` (modified: exported `parseEnvFile`, `overrides` parameter)
- `bin/init-env.mjs` (modified: `--force`, refusal with exit `2`)
- `bin/init-env.spec.ts` (new)
- `bin/ng-serve.spec.ts` (new)
- `.env.template` (modified: `HARNESS__OPEN_BROWSER=true`)
- `README.md` (modified)
- `frontend/AGENTS.md` (modified)
- `PARITY.md` (modified)
- `workdocs/ai/specs/features/dev-entry/REPORT.md` (this report)

## Proof results

No real server was booted in any proof; the suites use stubs and temp roots.

`NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="/bin/" --passWithNoTests --runInBand`:

```
PASS bin/init-env.spec.ts
  init-env.mjs
    ✓ writes every template key with its comments, no placeholders, and mode 600 (31 ms)
    ✓ asks nothing on a non-TTY stdin and generates the three secret keys (32 ms)
    ✓ writes the defaults without --defaults when stdin is not a TTY (26 ms)
    ✓ refuses to overwrite an existing target on a non-TTY and leaves it byte-identical (27 ms)
    ✓ overwrites an existing target with --force (28 ms)
    ✓ creates a missing target on a non-TTY stdin (30 ms)

PASS bin/ng-serve.spec.ts (18.707 s)
  ng-serve.mjs
    ✓ uses .env.local by default and composes the concurrently command (39 ms)
    ✓ falls back to .env.local when --env names a missing file (34 ms)
    ✓ rejects an invalid --env name with exit 2 (25 ms)
    ✓ propagates the concurrently exit code (31 ms)
    ✓ uses a free port as is (34 ms)
    ✓ kills a repository process holding the port and restarts on it (6100 ms)
    ✓ moves to the next free port when a foreign process holds it (93 ms)
    ✓ feeds a moved API port to the frontend patch (89 ms)
    ✓ passes --port to ng serve when the web port moves (88 ms)
    ✓ opens the frontend in Chrome when a binary is available (4037 ms)
    ✓ logs the manual URL when Chrome is not installed (4036 ms)
    ✓ skips Chrome when HARNESS__OPEN_BROWSER is false (4037 ms)

PASS bin/patch-env.spec.ts
  patch-env.mjs
    ✓ expands the template defaults into the generated environment (27 ms)
    ✓ lets .env.local override the template defaults (26 ms)
    ✓ mirrors the server auth token when HARNESS_API_TOKEN is empty (26 ms)
    ✓ keeps an explicit HARNESS_API_TOKEN over the server auth token (25 ms)
    ✓ reports an unresolved placeholder and leaves the generated file untouched (26 ms)
    ✓ falls back to the template defaults when .env.local is missing (24 ms)

Test Suites: 3 passed, 3 total
Tests:       24 passed, 24 total
Snapshots:   0 total
Time:        19.317 s
Ran all test suites matching /bin/.
```

`node --check bin/ng-serve.mjs && node --check bin/init-env.mjs && node --check bin/patch-env.mjs`:

```
SYNTAX-OK
```

`npx tsc -p tsconfig.json --noEmit`:

```
TSC_EXIT=0
```

`npm run lint`:

```
> @decaf-ts/harness@0.5.0 lint
> eslint .

LINT_EXIT=0
```

The same `jest --testPathPatterns="/bin/"` command was re-run at the final head
(`9ab0516`): `Test Suites: 3 passed, 3 total`; `Tests: 24 passed, 24 total`;
`JEST_EXIT=0`. No real server was started by any run.

## Documented symbols

- `bin/ng-serve.mjs`: file header steps 1–5; `delay`, `isPortFree`,
  `findListenerPid`, `processCommand`, `describeOwner`, `isRepositoryProcess`,
  `isAlive`, `terminate`, `waitForFree`, `resolvePort`, `portValue`,
  `angularServePort`, `findOnPath`, `browserEnabled`, `openBrowser`, `main`.
- `bin/patch-env.mjs`: `parseEnvFile` (now exported, docs unchanged) and
  `main` (new `overrides` parameter documented).
- `bin/init-env.mjs`: file header (overwrite rule) and `optionsFromArgs`,
  `generateFile` (new `force` option and exit-2 refusal documented).
- New specs carry file-level JSDoc describing the hermetic setup.

## Tokens

- planner: not available (no planner run in this flow)
- implementer: not available (the harness exposes no token counters to this delegate)
- implementer (fix round): not available (same reason)

## Fix round (review findings)

Applied on `refactoring` after `9ab0516`; code head `99a452f` (two commits,
below). This report file stays uncommitted: `.git/info/exclude` ignores
`workdocs/ai/specs/`. Every section above is kept as written; the spec paths in
it refer to the pre-move locations.

### Findings fixed

1. **[Blocking] Port ownership boundary** — `isRepositoryProcess` in
   `bin/ng-serve.mjs` now tokenizes `/proc/<pid>/cmdline` and accepts a token
   only when `token === root` or `token.startsWith(root + sep)`; a sibling
   `<root>-suffix` path is foreign. The cwd branch requires the working
   directory inside the checkout and resolves each argument against it,
   accepting only this checkout's `bin/harness.cjs` or an `ng`/`ng.js`
   executable followed by `serve`. New case
   `treats a holder under a sibling <root>-suffix path as foreign`: the holder
   survives and the script takes the busy → next free port branch. The existing
   foreign case now asserts the holder is still alive (`isAlive(pid)`).
2. **Chrome spawn error** — `openBrowser` attaches an `error` listener that
   logs `harness: chrome not found; open <url> manually` and does not exit, and
   a `spawn` listener that logs `harness: opened <url> in <binary>` only on the
   success path; the synchronous catch stays as a fallback. New case
   `logs the manual URL and keeps the exit code when the browser cannot start`
   uses an exec-bit stub whose shebang is a nonexistent interpreter and asserts
   the wrapper exits with `concurrently`'s code (`7`), not `1`.
3. **`browserEnabled` doc** — the JSDoc (and the file-header step) now say
   `false`, `0`, `no` and `off`, compared case-insensitively.
4. **README CORS** — the dev-entry section now says the dev CORS allowlist
   follows the resolved web port; the adjacent Chrome sentence also lists
   `no`/`off`.
5. **Spec gaps** — `init-env` now compares every key's comment block against the
   template (per-key, not two strings). The Chrome case preloads a temp
   `setTimeout` probe with `--require` and asserts `unref:3000` and a
   `fired:3000:<elapsed>` with elapsed ≥ 2900 ms. A bounded-scan case binds 21
   consecutive ports in one foreign holder and asserts exit `3`, the
   `no free port found in <p+1>-<p+20>` message and no `concurrently` start. A
   process-environment `HARNESS__PORT` precedence case asserts the environment
   value wins over `.env.local`.
6. **Specs moved out of `bin/`** — `bin/{init-env,patch-env,ng-serve}.spec.ts`
   moved (git renames, `REPO_ROOT` adjusted, hermetic setup unchanged) to
   `tests/unit/bin/{init-env,patch-env,ng-serve}.test.ts`. `jest.config.cjs`
   is back to `/(tests/.*\.(test|spec)|frontend/src/.*\.spec)\.(ts|tsx)$`.
   `package.json` `test:unit` was left unchanged and confirmed to match the
   moved files.

### Changed files (fix round)

- `bin/ng-serve.mjs` (ownership boundary, Chrome error handling, docs)
- `README.md` (CORS sentence, Chrome flag values)
- `tests/unit/bin/init-env.test.ts` (moved + per-key comments assertion)
- `tests/unit/bin/patch-env.test.ts` (moved)
- `tests/unit/bin/ng-serve.test.ts` (moved + new/expanded cases)
- `bin/init-env.spec.ts`, `bin/patch-env.spec.ts`, `bin/ng-serve.spec.ts`
  (removed by the move)
- `jest.config.cjs` (bin spec pattern dropped)
- this report

### Negative proof (new cases against the pre-fix script)

`git show 9ab0516:bin/ng-serve.mjs > bin/ng-serve.mjs` then
`NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/bin/ng-serve.test.ts --runInBand -t "sibling <root>-suffix|browser cannot start"`
(the fixed file was restored afterwards; `git diff --stat bin/ng-serve.mjs`
empty):

```
    ✕ treats a holder under a sibling <root>-suffix path as foreign (6113 ms)
    ✕ logs the manual URL and keeps the exit code when the browser cannot start (4032 ms)

  ● ng-serve.mjs › treats a holder under a sibling <root>-suffix path as foreign

    Expected substring: "harness: port 33451 is busy (pid 1913310, "
    Received string:    "harness: using env file .env.local
    harness: port 33451 was held by this repository's process 1913310; restarted on it
    harness: port 39945 is free
    "

  ● ng-serve.mjs › logs the manual URL and keeps the exit code when the browser cannot start

    Expected: 7
    Received: 1

Test Suites: 1 failed, 1 total
Tests:       2 failed, 14 skipped, 16 total
```

### Final gates at the code head (`99a452f`)

`NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="/tests/unit/bin/" --runInBand`:

```
PASS tests/unit/bin/init-env.test.ts
  init-env.mjs
    ✓ writes every template key with its comments, no placeholders, and mode 600 (35 ms)
    ✓ asks nothing on a non-TTY stdin and generates the three secret keys (37 ms)
    ✓ writes the defaults without --defaults when stdin is not a TTY (31 ms)
    ✓ refuses to overwrite an existing target on a non-TTY and leaves it byte-identical (27 ms)
    ✓ overwrites an existing target with --force (30 ms)
    ✓ creates a missing target on a non-TTY stdin (33 ms)

PASS tests/unit/bin/ng-serve.test.ts (22.945 s)
  ng-serve.mjs
    ✓ uses .env.local by default and composes the concurrently command (40 ms)
    ✓ falls back to .env.local when --env names a missing file (34 ms)
    ✓ rejects an invalid --env name with exit 2 (27 ms)
    ✓ propagates the concurrently exit code (33 ms)
    ✓ uses a free port as is (33 ms)
    ✓ prefers HARNESS__PORT from the process environment over the env file (33 ms)
    ✓ kills a repository process holding the port and restarts on it (6101 ms)
    ✓ moves to the next free port when a foreign process holds it (93 ms)
    ✓ treats a holder under a sibling <root>-suffix path as foreign (97 ms)
    ✓ exits 3 when the next 20 ports are also unavailable (88 ms)
    ✓ feeds a moved API port to the frontend patch (91 ms)
    ✓ passes --port to ng serve when the web port moves (91 ms)
    ✓ opens the frontend in Chrome after the delay with an unref'ed timer (4035 ms)
    ✓ logs the manual URL when Chrome is not installed (4039 ms)
    ✓ logs the manual URL and keeps the exit code when the browser cannot start (4038 ms)
    ✓ skips Chrome when HARNESS__OPEN_BROWSER is false (4038 ms)

PASS tests/unit/bin/patch-env.test.ts
  patch-env.mjs
    ✓ expands the template defaults into the generated environment (26 ms)
    ✓ lets .env.local override the template defaults (24 ms)
    ✓ mirrors the server auth token when HARNESS_API_TOKEN is empty (26 ms)
    ✓ keeps an explicit HARNESS_API_TOKEN over the server auth token (25 ms)
    ✓ reports an unresolved placeholder and leaves the generated file untouched (25 ms)
    ✓ falls back to the template defaults when .env.local is missing (25 ms)

Test Suites: 3 passed, 3 total
Tests:       28 passed, 28 total
Snapshots:   0 total
Time:        23.527 s
Ran all test suites matching /tests/unit/bin/.
JEST_EXIT=0
```

`npm run lint`:

```
> @decaf-ts/harness@0.5.0 lint
> eslint .

LINT_EXIT=0
```

`npx tsc -p tsconfig.json --noEmit`:

```
TSC_EXIT=0
```

`node --check bin/ng-serve.mjs && node --check bin/init-env.mjs && node --check bin/patch-env.mjs`:

```
SYNTAX-OK
CHECK_EXIT=0
```

`npm run test:unit -- --listTests | grep /tests/unit/bin/` (restricted confirmation;
the full suite was not run):

```
/home/demerson/development/pdm/decaf/harness/tests/unit/bin/init-env.test.ts
/home/demerson/development/pdm/decaf/harness/tests/unit/bin/ng-serve.test.ts
/home/demerson/development/pdm/decaf/harness/tests/unit/bin/patch-env.test.ts
LIST_EXIT=0
```

No real server was booted; the only port holders are disposable listeners
inside the specs.

### Flagged decisions (fix round)

DECISION FLAGGED FOR REVIEW: `package.json` `test:unit`/`test:all` keep the
`/bin/` path filter this work added, versus reverting them to
`(/tests/unit|/frontend/src/)`. The task named only `jest.config.cjs` and
requires `test:unit` to keep working; the filter is harmless now (no bin specs
exist) and the moved tests match `/tests/unit` anyway. Revert if the leftover
filter should go.

Note: the owner rule quoted for finding 6 (`AGENTS.md` "Only Angular code gets
a spec beside it…") is present in the working tree but was an uncommitted
change at `9ab0516` (`git diff AGENTS.md`); this round did not stage or commit
`AGENTS.md`.

### Documented symbols (fix round)

- `bin/ng-serve.mjs`: file header step 5, `isRepositoryProcess` (rewritten
  contract: token boundary, executable resolution), `browserEnabled` (accepted
  values), `openBrowser` (error/spawn listeners).
- `tests/unit/bin/init-env.test.ts`: `commentBlocks`.
- `tests/unit/bin/ng-serve.test.ts`: `isAlive`, `findFreeBlock`, `waitForBlock`,
  `startBlockHolder`, `TIMER_PROBE`, `BLOCK_HOLDER`, `Block`.

