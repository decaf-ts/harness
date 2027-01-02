# Prompt Studio 7: sandbox spike record (S1)

Date: 2027-01-02 (isolated-vm round and review round 2027-01-02). Environment: Linux x86_64
(Ubuntu, kernel 7.0.0-44-generic), Node `v24.18.1` (server Node 24), Node `v22.23.2` (server
Node 22) and `/usr/bin/bwrap` 0.9.0. The desktop pins Node `24.24.0` (`desktop/runtime.json`).

## Decision (owner, 2027-01-02; AD-214)

The sandbox is **`isolated-vm` 6.2.0**, run directly by a small child script
(`plugins/prompt-studio/src/backend/services/CodeEvaluatorChild.ts`) started by
`CodeEvaluatorRunner`; the isolate handling follows
`node_modules/@decaf-ts/as-graph/lib/esm/engine/execution/IsolatedVmCodeSandboxEvaluator.js` but
the `IsolatedVmCodeSandboxEvaluator` class is not used. `isolated-vm@6.2.0` and its only
dependency `node-gyp-build@4.8.4` are pinned npm tarballs checked by SHA-512 in
`plugins/prompt-studio/src/backend/install/plans.ts` (`prompt-studio.code-sandbox`, folder
`prompt-studio/code-sandbox` in `externals`) and installed by the host installer (`ctx.installer`)
when the Prompt Studio plugin is turned on; nothing is installed while the plugin is off. The
install is only attempted where the pinned tarball carries a prebuilt binary (`linux-x64`,
`linux-arm64`, `darwin-arm64`, `win32-x64`); a failed install is not retried by a run, only on the
plugin turning on again (`activate()`). While the install is not ready or after it failed, the
evaluator answers `error` with a clear reason and never falls back to `node:vm` or the server
process.

Review round (owner decision 2027-01-02): **Bubblewrap stays together with isolated-vm**. On Linux
when the Bubblewrap program is available the child process runs inside Bubblewrap, as the first
runner did for filesystem and process confinement, with `prlimit` and WITHOUT `node:vm`; the
network namespace cut (`--unshare-net`) is attempted first, and when a host cannot create it (the
packaged deb AppArmor rule needs `capability net_admin,` in the `decaf-harness-bwrap` program
profile for the loopback set-up; the stacked child profile stays without it) the runner runs
Bubblewrap without the network namespace and reports `networkIsolated: false`, which the screen
shows (English and Portuguese). Where Bubblewrap is not available or cannot start (other
platforms, or a failed start) the child runs as isolated-vm alone, still with the memory cap.
`PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` (falling back to `SANDBOX_BWRAP__PROGRAM`, then `bwrap`) is
restored to pick the Bubblewrap executable.

## What each path protects

| Path | Filesystem / process | Network | User code | Memory |
| --- | --- | --- | --- | --- |
| Linux + Bubblewrap + network cut (normal) | Bubblewrap user/pid/ipc/uts/cgroup namespaces; read-only mounts of Node, its libraries and the real sandbox folder; child source runs inline (`--input-type=module -e`, types stripped in the parent from `.ts` source via `stripTypeScriptTypes`); root remounted read-only; no `/proc` or `/dev` mounted; empty environment; Node `--permission --allow-addons --allow-fs-read=<sandbox folder>` | own network namespace (`--unshare-net`), no host loopback or sockets visible | `isolated-vm` isolate per run (no host objects, `process`, `require`, `import`, `fetch`, module loader or file system); only JSON strings cross | isolate `memoryLimit` 60 MB + `--jitless` (no WebAssembly) + `prlimit --data=120 MB --nofile=64` + parent resident-memory watchdog (baseline + 64 MB); 2 s wall time |
| Linux + Bubblewrap without network cut (the cut failed) | same Bubblewrap mounts/namespaces and `prlimit` as above | **not isolated**: the child shares the host network namespace (the isolate still exposes no network API to user code) | same isolate | same |
| Other platform, or Bubblewrap cannot start | no Bubblewrap; child runs directly with empty environment and Node `--permission --allow-addons --allow-fs-read=<sandbox folder>`; `prlimit` on Linux when present | **not isolated**: no separate network namespace (the isolate still exposes no network API) | same isolate | isolate limit + `--jitless` + parent watchdog (+ `prlimit` on Linux) |

The AppArmor rule change (`capability net_admin,` on `decaf-harness-bwrap`) is a deduction from
the packaged deb error `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`; it was not
tested against an installed deb, and applying the rule change was blocked by auto mode in this
session (reported to the owner). Until the rule carries it, the deb takes the Bubblewrap-without-
network path and shows the "network is not isolated" notice.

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

Child run under Bubblewrap with the network cut (`--unshare-net`; the fallback drops only that
flag) through `prlimit`:

```
bwrap --unshare-net --unshare-user --unshare-pid --unshare-ipc --unshare-uts --unshare-cgroup \
  --die-with-parent --new-session --clearenv --chdir / \
  --ro-bind <node> /node --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /usr/lib /usr/lib \
  --ro-bind <real sandbox folder> <real sandbox folder> \
  --ro-bind /usr/bin/prlimit /usr/bin/prlimit --remount-ro / \
  /usr/bin/prlimit --data=125829120 --nofile=64 -- \
  /node --no-warnings --no-node-snapshot --jitless --permission --allow-addons \
    --allow-fs-read=<real sandbox folder> --allow-fs-read=/etc/alpine-release \
    --input-type=module -e "<CodeEvaluatorChild source stripped of types>" -- child <real sandbox folder>
```

Direct child where Bubblewrap is unavailable (no `bwrap`/mounts; `prlimit` on Linux when present):

```
prlimit --data=125829120 --nofile=64 -- node --no-warnings --no-node-snapshot --jitless \
  --permission --allow-addons --allow-fs-read=<real sandbox folder> \
  --allow-fs-read=/etc/alpine-release \
  --input-type=module -e "<CodeEvaluatorChild source stripped of types>" -- child <real sandbox folder>
```

`--no-node-snapshot` is passed on Node 20+ (Node 22 and Node 24 here). `--allow-addons` is
needed for the native `isolated-vm` addon under `--permission`; `--allow-fs-read` uses the real
path of the sandbox folder (`realpathSync`), so a symlinked folder works, and is limited to it
(plus `/etc/alpine-release`, the probe of `node-gyp-build`'s `isAlpine()`). `--jitless` removes
WebAssembly from the isolate (`WebAssembly is not defined`) and keeps the Node baseline small
enough for `prlimit --data=120 MB`; resizable `ArrayBuffer` and growable `SharedArrayBuffer` fail
under that limit, and the parent's resident-memory watchdog bounds every path, including
platforms without `prlimit` (it captures the child RSS after the readiness handshake, before the
check starts, and kills the child beyond 64 MB). The child prints a readiness line, waits for a
go line, and the runner disposes of the isolate through process exit (calling `isolate.dispose()`
after an OOM fill crashed Node 22 with SIGSEGV). The child passes the payload into the isolate
only as a JSON string (`ExternalCopy.copyInto()` of that string), never an `ivm` Reference or
other host object, and receives the answer as a JSON string. The check body is compiled inside
the isolate as `(function evaluate({ output, variables, sent }) { ... })`, so reassigning the
destructured parameter names (`output = output.trim()`, `var output = ...`) keeps the old
bootstrap semantics.

Desktop install (`--omit=optional --ignore-scripts`): those are the `npm ci` flags of
`desktop/server`. `isolated-vm` and `node-gyp-build` are **not** in `package.json` or the
desktop lock: the installer downloads the pinned tarballs into `externals` at runtime when the
plugin is turned on, unpacks them itself and never runs an install script, and its load check
only requires Node to load the prebuilt binary. The desktop `deb` pack was not run in this round
and no packed desktop `deb` result exists from an earlier round either; the packed desktop app
is **not run (unverified)**. The pinned desktop Node 24.24.0 is the same Node major as the tested
server Node 24 and the linux-x64 prebuild covers it. `desktop/scripts/pack.mjs` needs no change
for the download: the child script is compiled TypeScript inside the plugin `dist/` it already
packs, and the packages go to the harness home's `externals` folder of the installed app, like
the voice models. The AppArmor `capability net_admin,` change is not applied to the packaged rule
by this change and is unverified against an installed deb.

## Trial of the chosen isolated-vm child runner

The real installer path was used in a temporary harness home: the plugin bundle registers the
plan and starts the install when the server boots with the Prompt Studio plugin on, and the
tests wait for `prompt-studio.code-sandbox` to reach `ready` (the two pinned tarballs are
downloaded and SHA-512 checked; the verify child loads `isolated-vm` on the running Node). The
unit suite runs under Bubblewrap with the network cut on this machine and also exercises the
Bubblewrap-without-network fallback, the direct fallback, the watchdog-only path (no `prlimit`,
no Bubblewrap), the symlinked sandbox folder, the install retry rules and the Node 22/Node 24
launch.

Node 24 (server Node 24):

```
$ node -v
v24.18.1
$ npx vitest run plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose
 ✓ [C23] run answers passed, failed or error with score and reason of door 1 1120ms
 ✓ gives the check its output, frozen variables and sent messages and sees no host capability 97ms
 ✓ [C14] stops an endless loop at 2 s wall time and answers error 2007ms
 ✓ [C15] stops code that allocates past 64 MB and answers error 1105ms
 ✓ [C16] refuses an input whose JSON text is over 1 MB without running the code 6ms
 ✓ [C17] cuts the reason to at most 4096 bytes 110ms
 ✓ [C18] answers error and never runs the code in the server process when the sandbox is unavailable 2ms
 ✓ hostile code: constructor escapes stay inside the isolate, prototype pollution does not leak between runs and never-resolving promises answer error 804ms
 ✓ hostile code: a non-finite score and a huge score answer error or a finite result 355ms
 ✓ a memory-exhausted isolate leaves the runner working 363ms
 ✓ bounds the sandbox processes and stops them on stop() 890ms
 ✓ parses code as the body of the evaluate function 0ms
 ✓ [C31] bounds the isolate memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits 413ms
 ✓ [C31] four parallel memory fills each fail and leave the runner working 192ms
 ✓ [C32] the isolate exposes no host process, environment, file or harness path 166ms
 ✓ [C33] the isolate cannot start processes or workers 414ms
 ✓ [C34] a failed or missing sandbox install never falls back to the server process 1ms
 ✓ [C35] keeps the concurrency bound across stop() and activate() 1716ms
 ✓ keeps the evaluate parameter bindings mutable and scoped like the function signature 201ms
 ✓ [C31] stops WebAssembly.Memory, resizable and growable SharedArrayBuffer allocations past 64 MB 263ms
 ✓ the resident-memory watchdog bounds a child without prlimit or Bubblewrap 325ms
 ✓ uses Bubblewrap on Linux when available and falls back to isolated-vm alone when it cannot start 189ms
 ✓ retries Bubblewrap without the network namespace when the network cut fails and reports it 69ms
 ✓ runs the child with the real sandbox folder path when the configured folder is a symlink 67ms
 ✓ does not retry a failed install on every run 21ms
 ✓ never starts or retries an install on a platform without a prebuilt binary 0ms
 Test Files  1 passed (1)
      Tests  26 passed (26)
```

Node 22 (server Node 22):

```
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node -v
v22.23.2
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node node_modules/vitest/vitest.mjs run plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose
 ✓ [C23] run answers passed, failed or error with score and reason of door 1 737ms
 ✓ gives the check its output, frozen variables and sent messages and sees no host capability 63ms
 ✓ [C14] stops an endless loop at 2 s wall time and answers error 2004ms
 ✓ [C15] stops code that allocates past 64 MB and answers error 296ms
 ✓ [C16] refuses an input whose JSON text is over 1 MB without running the code 6ms
 ✓ [C17] cuts the reason to at most 4096 bytes 66ms
 ✓ [C18] answers error and never runs the code in the server process when the sandbox is unavailable 1ms
 ✓ hostile code: constructor escapes stay inside the isolate, prototype pollution does not leak between runs and never-resolving promises answer error 667ms
 ✓ hostile code: a non-finite score and a huge score answer error or a finite result 335ms
 ✓ a memory-exhausted isolate leaves the runner working 545ms
 ✓ bounds the sandbox processes and stops them on stop() 821ms
 ✓ parses code as the body of the evaluate function 0ms
 ✓ [C31] bounds the isolate memory, not only the V8 heap: typed arrays past 64 MB fail and a 40 MB one fits 282ms
 ✓ [C31] four parallel memory fills each fail and leave the runner working 142ms
 ✓ [C32] the isolate exposes no host process, environment, file or harness path 146ms
 ✓ [C33] the isolate cannot start processes or workers 429ms
 ✓ [C34] a failed or missing sandbox install never falls back to the server process 1ms
 ✓ [C35] keeps the concurrency bound across stop() and activate() 1707ms
 ✓ keeps the evaluate parameter bindings mutable and scoped like the function signature 243ms
 ✓ [C31] stops WebAssembly.Memory, resizable and growable SharedArrayBuffer allocations past 64 MB 313ms
 ✓ the resident-memory watchdog bounds a child without prlimit or Bubblewrap 388ms
 ✓ uses Bubblewrap on Linux when available and falls back to isolated-vm alone when it cannot start 250ms
 ✓ retries Bubblewrap without the network namespace when the network cut fails and reports it 118ms
 ✓ runs the child with the real sandbox folder path when the configured folder is a symlink 92ms
 ✓ does not retry a failed install on every run 22ms
 ✓ never starts or retries an install on a platform without a prebuilt binary 1ms
 Test Files  1 passed (1)
      Tests  26 passed (26)
```

Development server (HTTP server booted from `lib/` with the built plugin, temporary home), same
command style as the previous round:

```
$ npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts \
    tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts --reporter=verbose
 ✓ [C4] CodeEvaluatorRunner runs a code evaluator on the running Node version
 ✓ reports how the code sandbox confines a check
 ✓ [C19] code reads no secret, token, environment variable or harness path
 ✓ [C20] code cannot reach a local HTTP listener: zero requests and result error
 ✓ [C21] code cannot read a fixture file: the read fails and the result is error
 ✓ [C22] code cannot load a module: require and dynamic import fail and the result is error
 ✓ crashing the sandbox child leaves the server up and healthy
 ✓ [C37] cancelling a completion while its code evaluation runs answers 409 and the evaluation finishes
 Test Files  2 passed (2)
      Tests  22 passed (22)
```

Packed desktop: **not run (unverified)**. No packed desktop `deb` run was made this round, and no
packed desktop result exists from an earlier round either (the earlier Bubblewrap trial recorded
only a pack failure at the registry check and a deb probe refused for the missing
`capability net_admin`). The download needs no pack change as described above; the packed app was
not verified with isolated-vm and the AppArmor rule change was not applied/tested.

## What the trial covers, with command and output

- **network denial**: integration `[C20] code cannot reach a local HTTP listener: zero requests
  and result error` (a local HTTP listener received 0 requests; `fetch` is not defined in the
  isolate, and a constructor escape to `fetch` also throws; result `error`); on Linux the
  Bubblewrap path additionally puts the child in its own network namespace (`--unshare-net`);
- **file read denial**: integration `[C21] code cannot read a fixture file: the read fails and
  the result is error` (`require` is not defined; constructor escape to
  `process.getBuiltinModule("fs")` throws because `process` is not defined; the fixture's secret
  appears in no result);
- **environment denial**: integration `[C19] code reads no secret, token, environment variable or
  harness path` (sentinel secret and variable on the server; result reason
  `process=undefined secret=denied`; no secret, token, env root or server path in the stored
  answer); unit `[C32]` (`"processType":"undefined"`, `"env":"denied"`, `"fs":"denied"`, and the
  `import('x').catch(...)` escape exposes no host process, no stdout marker and no host marker);
- **module loading denial**: integration `[C22] code cannot load a module: require and dynamic
  import fail and the result is error` (`require` is not defined; dynamic `import()` returns a
  promise, which is the wrong shape and answers `error`; escaped `createRequire` throws because
  `process` is not defined; the evil module marker is never written);
- **endless loop stopped at 2 s wall time**: unit `[C14] stops an endless loop at 2 s wall time
  and answers error` on Node 24 (`2007 ms`) and Node 22 (`2004 ms`), result
  `error` `Code execution timed out after 2000 ms` (the parent kills the child at 2 s; the isolate
  script timeout is also 2000 ms);
- **memory fill stopped at 64 MB**: unit `[C15] stops code that allocates past 64 MB and answers
  error` (object fill, reason `Code execution exceeded the 64 MB memory limit`); unit `[C31]`
  (`new Uint8Array(40 MB)` passes; `64 MB`, `80 MB` and a loop of `100 MB` typed arrays answer
  `error` quickly; four parallel fills answer `error`); unit `[C31]` WebAssembly.Memory (present
  in the isolate? no: `--jitless` removes WebAssembly, result `error`), resizable `ArrayBuffer`
  (`resize(200 MB)` + fill answers `error`), growable `SharedArrayBuffer` (`grow(200 MB)` + fill
  answers `error`); unit "the resident-memory watchdog bounds a child without prlimit or
  Bubblewrap" (40 MB passes; resizable and growable 200 MB fills are killed with `64 MB` by the
  parent watchdog); the runner still passes a following check;
- **parameter semantics**: unit "keeps the evaluate parameter bindings mutable and scoped like the
  function signature" (`output = output.trim()`, `var output = String(output).trim()`,
  `variables = []`, `sent = []`);
- **input and reason limits**: unit `[C16]` (input over 1 MB refused before the sandbox starts,
  `The check input is larger than 1 MB`) and `[C17]` (reason cut to at most 4096 bytes);
- **no fallback**: unit `[C18]` (no installer attached: `error`, code never ran in the server
  process), `[C34]` (failed install `network`: `error` `The code sandbox install failed (network)`,
  escape attack writes no host marker), unit "does not retry a failed install on every run"
  (start called once on attach, never by a run, once on `activate()`), unit "never starts or
  retries an install on a platform without a prebuilt binary" (start count 0, platform error
  reason), `[C35]` (bound of 2 live children across `stop()` and `activate()`);
- **Bubblewrap paths**: unit "uses Bubblewrap on Linux when available and falls back to
  isolated-vm alone when it cannot start" (`isolation().bwrap` true on this Linux machine; a
  nonexistent program falls back to direct isolated-vm, `isolation()` false/false, process still
  undefined); unit "retries Bubblewrap without the network namespace when the network cut fails
  and reports it" (a wrapper refusing `--unshare-net` with
  `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted` falls back to Bubblewrap without
  it and reports `{ bwrap: true, networkIsolated: false }`); unit "runs the child with the real
  sandbox folder path when the configured folder is a symlink" (passes);
- **hostile code**: unit "constructor escapes stay inside the isolate…", `[C32]`, `[C33]`
  (process, worker and fork-bomb attempts throw; `import('x').catch(...)` writes no stdout/host
  marker; prototype pollution does not leak to the next run, which gets a fresh isolate;
  never-resolving promises answer `error`).

The isolate memory limit is `memoryLimit: 60` MB: isolated-vm adds V8's non-heap bookkeeping to
the limit, so 60 MB there makes a check's own allocations stop at the 64 MB door 1 allows (40 MB
typed array fits, 64 MB fails, verified above on Node 22 and Node 24). The isolate limit alone
did not bound WebAssembly memory, resizable `ArrayBuffer`s or growable `SharedArrayBuffer`s (the
review round reached 874 MB child RSS and a `passed` result); the review round adds `--jitless`,
`prlimit --data=120 MB --nofile=64` and the parent's resident-memory watchdog, all verified in
the unit suite above.

## History: the earlier Bubblewrap candidate (node:vm)

Round 1 of 2027-01-02 recorded the Bubblewrap/`prlimit`/`node:vm` candidate on Node 22 and Node
24 development server and the pinned Node 24.24.0 + Bubblewrap 0.9.0 binaries (probe output
`endless loop` 2003 ms, `memory fill` about 300 ms, `bwrap` spawn failure
`spawn /nonexistent/bwrap ENOENT`, and the desktop `deb` pack failing on its registry check).
The full packed desktop `deb` was never proven there either (the AppArmor profile lacked
`capability net_admin` for `bwrap --unshare-all`). The isolated-vm round removed the
`node:vm` runner and its `node:vm` security claim; the review round brought Bubblewrap back
around the isolated-vm child without `node:vm`, with `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` and
`SANDBOX_BWRAP__PROGRAM` used again. `node:vm` stays removed.

## Not verified

- the packed desktop `deb` build and run with isolated-vm (only the development server on Node
  22 and Node 24 was run); the AppArmor `capability net_admin,` grant is a deduction from the
  packaged deb error and was not applied/tested here;
- Node 24.24.0 itself (the pinned desktop runtime; server Node 24.18.1 was run);
- the resident-memory watchdog on macOS/Windows (`ps`/`powershell` probe paths were not run; the
  Linux `/proc` path was);
- platforms without prebuilt binaries (`darwin-x64`, `win32-arm64`): the install is never started
  and the evaluator answers `error` with the platform reason;
- tests without network: the install ends `failed` (`network`) and the code evaluator unit and
  integration suites fail before running with `the code sandbox install failed: network` (they do
  not skip or fake the sandbox).
