# Prompt Studio 7: sandbox spike record (S1)

Date: 2027-01-02 (isolated-vm round 2027-01-02). Environment: Linux x86_64 (Ubuntu, kernel
7.0.0-44-generic), Node `v24.18.1` (server Node 24) and Node `v22.23.2` (server Node 22). The
desktop pins Node `24.24.0` (`desktop/runtime.json`).

## Decision (owner, 2027-01-02; AD-214)

The sandbox is **`isolated-vm` 6.2.0**, run directly by a small child script
(`plugins/prompt-studio/src/backend/services/CodeEvaluatorChild.ts`) started by
`CodeEvaluatorRunner`; the isolate handling follows
`node_modules/@decaf-ts/as-graph/lib/esm/engine/execution/IsolatedVmCodeSandboxEvaluator.js` but
the `IsolatedVmCodeSandboxEvaluator` class is not used. `isolated-vm@6.2.0` and its only
dependency `node-gyp-build@4.8.4` are pinned npm tarballs checked by SHA-512 in
`plugins/prompt-studio/src/backend/install/plans.ts` (`prompt-studio.code-sandbox`, folder
`prompt-studio/code-sandbox` in `externals`) and installed by the host installer (`ctx.installer`)
when the Prompt Studio plugin is turned on; nothing is installed while the plugin is off. While
the install is not ready or after it failed, the evaluator answers `error` with a clear reason and
never falls back to `node:vm` or the server process.

The earlier Bubblewrap candidate (`bwrap`/`prlimit`/`node:vm` runner) was the provisionally
chosen fallback when the npm install of `isolated-vm` was denied by the auto-mode permission
classifier in the first round; it is removed by this decision, together with
`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` and `SANDBOX_BWRAP__PROGRAM`.

## Pinned packages and child launch

Tarballs (fetched from `https://registry.npmjs.org/isolated-vm/-/isolated-vm-6.2.0.tgz` and
`https://registry.npmjs.org/node-gyp-build/-/node-gyp-build-4.8.4.tgz`; SHA-512 hex in
`plans.ts`):

```
$ openssl dgst -sha512 isolated-vm-6.2.0.tgz
SHA2-512(isolated-vm-6.2.0.tgz)= 52e4a5c521d6b7642e2795af061ce5209c7655564dfdae384aa05b11914a35dbee4b284ebe19b20e8f1243e9e355b86787f9e3a0bfda5b46d44e2158969c1e19
$ openssl dgst -sha512 node-gyp-build-4.8.4.tgz
SHA2-512(node-gyp-build-4.8.4.tgz)= 2c0e198f096751b947560ab4a01177265ffa87f36fb397f304bc1d105e27bb19c576c7da8dd7b859fc6d26bdc26a21fe17a7b070807fab88d0e14ccfca277e09
```

`isolated-vm@6.2.0` ships prebuilt binaries (`prebuilds/linux-x64`, `linux-arm64`, `darwin-arm64`,
`win32-x64`; no `darwin-x64` and no `win32-arm64`, which would need a source build and a
node-gyp install script that the installer never runs). On both Node versions the tarballs load
through `node-gyp-build` without running an install script.

The child runs with an empty environment, `--no-warnings`, `--no-node-snapshot`, and, tried and
kept because it works, Node's permission model with addons allowed:

```
node --no-warnings --no-node-snapshot --permission --allow-addons \
  --allow-fs-read=<externals>/prompt-studio/code-sandbox \
  --allow-fs-read=/etc/alpine-release \
  <plugin>/dist/backend/services/CodeEvaluatorChild.js <externals>/prompt-studio/code-sandbox
```

`--no-node-snapshot` is passed on Node 20+ (Node 22 and Node 24 here). `--allow-addons` is
needed for the native `isolated-vm` addon under `--permission`; `--allow-fs-read` is limited to
the installed sandbox package folder (plus `/etc/alpine-release`, only the probe of
`node-gyp-build`'s `isAlpine()`). The permission model with `--allow-addons` also refuses `fs`
reads outside those paths and `child_process`; it only limits the child host process, while the
isolate itself is the boundary for user code. The child passes the payload into the isolate only
as a JSON string (`ExternalCopy.copyInto()` of that string), never an `ivm` Reference or other
host object, and receives the answer as a JSON string.

Desktop install (`--omit=optional --ignore-scripts`): those are the `npm ci` flags of
`desktop/server`. `isolated-vm` and `node-gyp-build` are **not** in `package.json` or the
desktop lock: the installer downloads the pinned tarballs into `externals` at runtime when the
plugin is turned on, unpacks them itself and never runs an install script, and its load check
only requires Node to load the prebuilt binary. The desktop `deb` pack was not re-run in this
round (the fully packed `deb` already had no fresh proof in the previous round); the pinned
desktop Node 24.24.0 is the same Node major as the tested server Node 24 and the linux-x64
prebuild covers it. `desktop/scripts/pack.mjs` needs no change for the download: the child script
is compiled TypeScript inside the plugin `dist/` it already packs, and the packages go to the
harness home's `externals` folder of the installed app, like the voice models.

## Trial of the chosen isolated-vm child runner

The real installer path was used in a temporary harness home: the plugin bundle registers the
plan and starts the install when the server boots with the Prompt Studio plugin on, and the
tests wait for `prompt-studio.code-sandbox` to reach `ready` (the two pinned tarballs are
downloaded and SHA-512 checked; the verify child loads `isolated-vm` on the running Node).

Node 24 (server Node 24):

```
$ node -v
v24.18.1
$ npx vitest run plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose
INFO ExternalInstallerService.report - The install ended {"id":"prompt-studio.code-sandbox","state":"ready"}
 ✓ [C23] run answers passed, failed or error with score and reason of door 1 1104ms
 ✓ gives the check its output, frozen variables and sent messages and sees no host capability 94ms
 ✓ [C14] stops an endless loop at 2 s wall time and answers error 2006ms
 ✓ [C15] stops code that allocates past 64 MB and answers error 405ms
 ✓ [C16] refuses an input whose JSON text is over 1 MB without running the code 4ms
 ✓ [C17] cuts the reason to at most 4096 bytes 93ms
 ✓ [C18] answers error and never runs the code in the server process when the sandbox is unavailable 98ms
 ✓ hostile code: constructor escapes stay inside the isolate, prototype pollution does not leak between runs and never-resolving promises answer error 741ms
 ✓ hostile code: a non-finite score and a huge score answer error or a finite result 456ms
 ✓ a memory-exhausted isolate leaves the runner working 527ms
 ✓ bounds the sandbox processes and stops them on stop() 917ms
 ✓ parses code as the body of the evaluate function 0ms
 ✓ [C31] bounds the isolate memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits 387ms
 ✓ [C31] four parallel memory fills each fail and leave the runner working 188ms
 ✓ [C32] the isolate exposes no host process, environment, file or harness path 89ms
 ✓ [C33] the isolate cannot start processes or workers 471ms
 ✓ [C34] a failed or missing sandbox install never falls back to the server process 1ms
 ✓ [C35] keeps the concurrency bound across stop() and activate() 1813ms
 Test Files  1 passed (1)
      Tests  18 passed (18)
```

Node 22 (server Node 22):

```
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node -v
v22.23.2
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node node_modules/vitest/vitest.mjs run plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose
INFO ExternalInstallerService.report - The install ended {"id":"prompt-studio.code-sandbox","state":"ready"}
 ✓ [C14] stops an endless loop at 2 s wall time and answers error 2013ms
 ✓ [C15] stops code that allocates past 64 MB and answers error 383ms
 ✓ [C31] bounds the isolate memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits 370ms
 ✓ [C32] the isolate exposes no host process, environment, file or harness path 89ms
 ✓ [C33] the isolate cannot start processes or workers 441ms
 ✓ [C18] answers error and never runs the code in the server process when the sandbox is unavailable 1ms
 ✓ [C34] a failed or missing sandbox install never falls back to the server process 1ms
 ✓ [C35] keeps the concurrency bound across stop() and activate() 1768ms
 Test Files  1 passed (1)
      Tests  18 passed (18)
```

Development server (HTTP server booted from `lib/` with the built plugin, temporary home):

```
$ npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts \
    tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts --reporter=verbose
 ✓ [C4] CodeEvaluatorRunner runs a code evaluator on the running Node version
 ✓ [C19] code reads no secret, token, environment variable or harness path
 ✓ [C20] code cannot reach a local HTTP listener: zero requests and result error
 ✓ [C21] code cannot read a fixture file: the read fails and the result is error
 ✓ [C22] code cannot load a module: require and dynamic import fail and the result is error
 ✓ crashing the sandbox child leaves the server up and healthy
 ✓ [C37] cancelling a completion while its code evaluation runs answers 409 and the evaluation finishes
 Test Files  2 passed (2)
      Tests  21 passed (21)
```

Packed desktop: not re-run this round; the packaged `deb` result of the previous round is kept
below as history only (it ran Bubblewrap, which is removed). The download needs no pack change as
described above; the packed app was not verified with isolated-vm.

## What the trial covers, with command and output

- **network denial**: integration `[C20] code cannot reach a local HTTP listener: zero requests
  and result error` (a local HTTP listener received 0 requests; `fetch` is not defined in the
  isolate, and a constructor escape to `fetch` also throws; result `error`);
- **file read denial**: integration `[C21] code cannot read a fixture file: the read fails and
  the result is error` (`require` is not defined; constructor escape to
  `process.getBuiltinModule("fs")` throws because `process` is not defined; the fixture's secret
  appears in no result);
- **environment denial**: integration `[C19] code reads no secret, token, environment variable or
  harness path` (sentinel secret and variable on the server; result reason
  `process=undefined secret=denied`; no secret, token, env root or server path in the stored
  answer); unit `[C32]` (`"processType":"undefined"`, `"env":"denied"`, `"fs":"denied"`);
- **module loading denial**: integration `[C22] code cannot load a module: require and dynamic
  import fail and the result is error` (`require` is not defined; dynamic `import()` returns a
  promise, which is the wrong shape and answers `error`; escaped `createRequire` throws because
  `process` is not defined; the evil module marker is never written);
- **endless loop stopped at 2 s wall time**: unit `[C14] stops an endless loop at 2 s wall time
  and answers error` on Node 24 (`2006 ms`) and Node 22 (`2013 ms`), result
  `error` `Code execution timed out after 2000 ms` (the parent kills the child at 2 s; the isolate
  script timeout is also 2000 ms);
- **memory fill stopped at 64 MB**: unit `[C15] stops code that allocates past 64 MB and answers
  error` (object fill, 405 ms Node 24 / 383 ms Node 22, reason
  `Code execution exceeded the 64 MB memory limit`); unit `[C31] bounds the isolate memory, not
  only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits` (`new Uint8Array(40 MB)`
  passes; `64 MB`, `80 MB` and a loop of `100 MB` typed arrays answer `error` quickly; four
  parallel fills answer `error` and the runner still passes a following check);
- **input and reason limits**: unit `[C16]` (input over 1 MB refused before the sandbox starts,
  `The check input is larger than 1 MB`) and `[C17]` (reason cut to at most 4096 bytes);
- **no fallback**: unit `[C18]` (no installer attached: `error`, code never ran in the server
  process), `[C34]` (failed install `network`: `error` `The code sandbox install failed (network)`,
  escape attack writes no host marker), `[C35]` (bound of 2 live children across `stop()` and
  `activate()`);
- **hostile code**: unit "constructor escapes stay inside the isolate…", `[C32]`, `[C33]`
  (process, worker and fork-bomb attempts throw; prototype pollution does not leak to the next
  run, which gets a fresh isolate; never-resolving promises answer `error`).

The isolate memory limit is `memoryLimit: 60` MB: isolated-vm adds V8's non-heap bookkeeping to
the limit, so 60 MB there makes a check's own allocations stop at the 64 MB door 1 allows (40 MB
typed array fits, 64 MB fails, verified above on Node 22 and Node 24).

## History: the removed Bubblewrap candidate

Round 1 of 2027-01-02 recorded the Bubblewrap/`prlimit`/`node:vm` candidate on Node 22 and Node
24 development server and the pinned Node 24.24.0 + Bubblewrap 0.9.0 binaries (probe output
`endless loop` 2003 ms, `memory fill` about 300 ms, `bwrap` spawn failure
`spawn /nonexistent/bwrap ENOENT`, and the desktop `deb` pack failing on its registry check).
The full packed desktop `deb` was never proven there either (the AppArmor profile lacked
`capability net_admin` for `bwrap --unshare-all`). That runner is removed by the owner decision
above; nothing in the plugin reads `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` or
`SANDBOX_BWRAP__PROGRAM` any more.

## Not verified

- the packed desktop `deb` build and run with isolated-vm (only the development server on Node
  22 and Node 24 was run);
- Node 24.24.0 itself (the pinned desktop runtime; server Node 24.18.1 was run);
- platforms without prebuilt binaries (`darwin-x64`, `win32-arm64`): the install `verify` fails
  and the evaluator answers `error`;
- tests without network: the install ends `failed` (`network`) and the code evaluator unit and
  integration suites fail before running with `the code sandbox install failed: network` (they do
  not skip or fake the sandbox).
