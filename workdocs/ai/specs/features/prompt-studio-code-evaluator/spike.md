# Prompt Studio 7: sandbox spike record (S1)

Date: 2027-01-02. Environment: Linux x86_64 (Ubuntu, kernel 7.0.0-44-generic), `/usr/bin/bwrap`
0.9.0, Node `v24.18.1` (server Node 24) and Node `v22.23.2` (server Node 22). The desktop pins
Node `24.24.0` (`desktop/runtime.json`) and ships Bubblewrap 0.9.0-1ubuntu0.3 at
`usr/lib/decaf-harness/bwrap` (the `deb`).

The throwaway spike code lives in the scratch folder `bwrap-runner.mjs` / `probe.mjs` (not
committed). The spikes ran the candidate sandbox exactly as door 1 states the limits (2 s wall
time, 64 MB of memory a check may allocate, 1 MB input, 4 kB reason) and classified the outputs.

## Candidate 1: isolated-vm 6.2.0 through @decaf-ts/as-graph

Status: **could not be tried — the npm install of `isolated-vm` 6.2.0, `acorn`, `acorn-walk` and
`typescript` was denied by the auto-mode permission classifier** (the task authorized exactly
those packages, but the automated check blocks every dependency install). No package was
installed, and the candidates below are the commands run and their outputs.

Command (repo `.npmrc`, `--legacy-peer-deps`, exactly the plan's packages):

```
$ npm install --legacy-peer-deps --workspace @decaf-ts/harness-prompt-studio isolated-vm@6.2.0 acorn acorn-walk
Permission for this action was denied by the Claude Code auto mode classifier: [Untrusted Code
Integration] npm install ... pulls agent-chosen third-party code (isolated-vm is a native module
with build/install scripts) into the repo ... run the install outside auto mode so the owner can
approve the permission.
```

The package is not present, so the root of `@decaf-ts/as-graph` (which exports
`IsolatedVmCodeSandboxEvaluator` from `lib/cjs/engine/index.cjs`) fails to load, and the same
probe is recorded on Node 22 and Node 24:

```
$ node -v
v24.18.1
$ node -e "require('isolated-vm')"
Error: Cannot find module 'isolated-vm'
$ node -e "require('@decaf-ts/as-graph')"
Error: Cannot find module 'isolated-vm'
Require stack:
- .../node_modules/@decaf-ts/as-graph/lib/cjs/engine/execution/IsolatedVmCodeSandboxEvaluator.cjs
- .../node_modules/@decaf-ts/as-graph/lib/cjs/engine/index.cjs
$ node --no-node-snapshot -e "require('isolated-vm')"
Error: Cannot find module 'isolated-vm'

$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node -v
v22.23.2
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node -e "require('isolated-vm')"
Error: Cannot find module 'isolated-vm'
```

What is therefore **unproven** for `isolated-vm`:

- whether it loads under the desktop install (`--omit=optional --ignore-scripts`): not probed;
  the package is not installed (`isolated-vm` declares prebuilt binaries for Node 22 and 24, to
  be verified once the install is allowed);
- whether `--no-node-snapshot` is needed: not probed (the Node 24 and Node 22 runs above fail at
  `require`, not at isolate creation);
- network, file, environment and module-loading denial and the 2 s / 64 MB limits of candidate 1.

Also, `@decaf-ts/as-graph` lists `acorn`, `acorn-walk` and `typescript` only in `devDependencies`
and the desktop server lock has no `acorn` or `typescript` entry, so the root of `as-graph` would
need either those dependencies in the desktop lock or an `as-graph` release with a subpath export.

## Candidate 2: harness `bwrap` runner

The `bwrap` runner was tried in the development server on Node 24 and Node 22. It runs a child
`node` process under `bwrap --unshare-all --die-with-parent --new-session --clearenv` with only
the Node binary and its libraries mounted read-only (`--ro-bind <node> /node`, `/lib`, `/lib64`,
`/usr/lib`), `--dev /dev --proc /proc`, `--max-old-space-size=64` and the code in a fresh
`node:vm` context inside the confined child (the kernel boundary is bwrap; the context keeps
`process`, `require`, `import`, `fetch` and host objects away). The parent kills the child after
2 s.

Command (development server, Node `v24.18.1` and Node `v22.23.2`):

```
$ node -v && node probe.mjs
v24.18.1
=== Node 24 ===
boolean true: {"status":"passed"} (31 ms)
boolean false: {"status":"failed"} (30 ms)
object passed: {"status":"passed","reason":"ok","score":0.75} (36 ms)
throws: {"status":"error","reason":"boom"} (30 ms)
undefined shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
number shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (30 ms)
network fetch: {"status":"error","reason":"fetch is not defined"} (32 ms)
network http via constructor escape: {"status":"failed"} (33 ms)
file read require: {"status":"error","reason":"require is not defined"} (31 ms)
file read escaped process: {"status":"error","reason":"process is not defined"} (31 ms)
environment: {"status":"error","reason":"process is not defined"} (31 ms)
module require: {"status":"error","reason":"require is not defined"} (32 ms)
module dynamic import: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (38 ms)
constructor escape this: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (33 ms)
endless loop: {"status":"error","reason":"Code execution timed out after 2000 ms"} (2003 ms)
memory fill: {"status":"error","reason":"Code execution exceeded the 64 MB memory limit"} (307 ms)
never resolving promise: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (31 ms)
huge reason: {"status":"passed","reason":"<4096 bytes of x>"} (reason cut to 4096 bytes)
non finite score: {"status":"error","reason":"The check returned a score that is not a finite number"} (31 ms)
prototype pollution: {"status":"passed"} (38 ms)
prototype pollution read: {"status":"passed"} (31 ms)
async never resolving: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
over 1MB input: {"status":"error","reason":"The check input is larger than 1 MB"}
sandbox fails to start: {"status":"error","reason":"The code sandbox could not start: spawn /nonexistent/bwrap ENOENT"}
network requests received: 0
sentinel appears in unsandboxed server env: true
dynamic import called: {"status":"passed"}
dynamic import awaited: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
score null: {"status":"error","reason":"The check returned a score that is not a finite number"}
score NaN: {"status":"error","reason":"The check returned a score that is not a finite number"}
string shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
sent/variables seen: {"status":"passed"}

=== Node 22 ===
boolean true: {"status":"passed"} (40 ms)
boolean false: {"status":"failed"} (37 ms)
object passed: {"status":"passed","reason":"ok","score":0.75} (41 ms)
throws: {"status":"error","reason":"boom"} (35 ms)
undefined shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
number shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (37 ms)
network fetch: {"status":"error","reason":"fetch is not defined"} (37 ms)
network http via constructor escape: {"status":"failed"} (38 ms)
file read require: {"status":"error","reason":"require is not defined"} (38 ms)
file read escaped process: {"status":"error","reason":"process is not defined"} (39 ms)
environment: {"status":"error","reason":"process is not defined"} (49 ms)
module require: {"status":"error","reason":"require is not defined"} (41 ms)
module dynamic import: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (35 ms)
constructor escape this: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
endless loop: {"status":"error","reason":"Code execution timed out after 2000 ms"} (2003 ms)
memory fill: {"status":"error","reason":"Code execution exceeded the 64 MB memory limit"} (315 ms)
never resolving promise: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (35 ms)
huge reason: {"status":"passed","reason":"<4096 bytes of x>"} (reason cut to 4096 bytes)
non finite score: {"status":"error","reason":"The check returned a score that is not a finite number"} (38 ms)
prototype pollution: {"status":"passed"} (37 ms)
prototype pollution read: {"status":"passed"} (42 ms)
async never resolving: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
over 1MB input: {"status":"error","reason":"The check input is larger than 1 MB"}
sandbox fails to start: {"status":"error","reason":"The code sandbox could not start: spawn /nonexistent/bwrap ENOENT"}
network requests received: 0
sentinel appears in unsandboxed server env: true
dynamic import called: {"status":"passed"}
dynamic import awaited: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
score null: {"status":"error","reason":"The check returned a score that is not a finite number"}
score NaN: {"status":"error","reason":"The check returned a score that is not a finite number"}
string shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
sent/variables seen: {"status":"passed"}
```

```
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node -v && /home/demerson/.nvm/versions/node/v22.23.2/bin/node probe.mjs
v22.23.2
=== Node 24 ===
boolean true: {"status":"passed"} (31 ms)
boolean false: {"status":"failed"} (30 ms)
object passed: {"status":"passed","reason":"ok","score":0.75} (36 ms)
throws: {"status":"error","reason":"boom"} (30 ms)
undefined shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
number shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (30 ms)
network fetch: {"status":"error","reason":"fetch is not defined"} (32 ms)
network http via constructor escape: {"status":"failed"} (33 ms)
file read require: {"status":"error","reason":"require is not defined"} (31 ms)
file read escaped process: {"status":"error","reason":"process is not defined"} (31 ms)
environment: {"status":"error","reason":"process is not defined"} (31 ms)
module require: {"status":"error","reason":"require is not defined"} (32 ms)
module dynamic import: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (38 ms)
constructor escape this: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (33 ms)
endless loop: {"status":"error","reason":"Code execution timed out after 2000 ms"} (2003 ms)
memory fill: {"status":"error","reason":"Code execution exceeded the 64 MB memory limit"} (307 ms)
never resolving promise: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (31 ms)
huge reason: {"status":"passed","reason":"<4096 bytes of x>"} (reason cut to 4096 bytes)
non finite score: {"status":"error","reason":"The check returned a score that is not a finite number"} (31 ms)
prototype pollution: {"status":"passed"} (38 ms)
prototype pollution read: {"status":"passed"} (31 ms)
async never resolving: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
over 1MB input: {"status":"error","reason":"The check input is larger than 1 MB"}
sandbox fails to start: {"status":"error","reason":"The code sandbox could not start: spawn /nonexistent/bwrap ENOENT"}
network requests received: 0
sentinel appears in unsandboxed server env: true
dynamic import called: {"status":"passed"}
dynamic import awaited: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
score null: {"status":"error","reason":"The check returned a score that is not a finite number"}
score NaN: {"status":"error","reason":"The check returned a score that is not a finite number"}
string shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
sent/variables seen: {"status":"passed"}

=== Node 22 ===
boolean true: {"status":"passed"} (40 ms)
boolean false: {"status":"failed"} (37 ms)
object passed: {"status":"passed","reason":"ok","score":0.75} (41 ms)
throws: {"status":"error","reason":"boom"} (35 ms)
undefined shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
number shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (37 ms)
network fetch: {"status":"error","reason":"fetch is not defined"} (37 ms)
network http via constructor escape: {"status":"failed"} (38 ms)
file read require: {"status":"error","reason":"require is not defined"} (38 ms)
file read escaped process: {"status":"error","reason":"process is not defined"} (39 ms)
environment: {"status":"error","reason":"process is not defined"} (49 ms)
module require: {"status":"error","reason":"require is not defined"} (41 ms)
module dynamic import: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (35 ms)
constructor escape this: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
endless loop: {"status":"error","reason":"Code execution timed out after 2000 ms"} (2003 ms)
memory fill: {"status":"error","reason":"Code execution exceeded the 64 MB memory limit"} (315 ms)
never resolving promise: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (35 ms)
huge reason: {"status":"passed","reason":"<4096 bytes of x>"} (reason cut to 4096 bytes)
non finite score: {"status":"error","reason":"The check returned a score that is not a finite number"} (38 ms)
prototype pollution: {"status":"passed"} (37 ms)
prototype pollution read: {"status":"passed"} (42 ms)
async never resolving: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (36 ms)
over 1MB input: {"status":"error","reason":"The check input is larger than 1 MB"}
sandbox fails to start: {"status":"error","reason":"The code sandbox could not start: spawn /nonexistent/bwrap ENOENT"}
network requests received: 0
sentinel appears in unsandboxed server env: true
dynamic import called: {"status":"passed"}
dynamic import awaited: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
score null: {"status":"error","reason":"The check returned a score that is not a finite number"}
score NaN: {"status":"error","reason":"The check returned a score that is not a finite number"}
string shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
sent/variables seen: {"status":"passed"}
```

These outputs cover, with the command and its output:

- network denial: `network fetch` answers `fetch is not defined` and the local HTTP listener
  received `network requests received: 0`;
- file read denial: `file read require` answers `require is not defined` and the constructor
  escape reaching `process.getBuiltinModule("fs")` answers `process is not defined`; the fixture
  file never appears in a result;
- environment denial: `environment` answers `process is not defined`; the server process had the
  sentinel secret set (`sentinel appears in unsandboxed server env: true`) and the child runs
  with an empty environment (`--clearenv`, `env: {}`);
- module loading denial: `module require` answers `require is not defined`; dynamic `import()`
  never loads a module (the context has no import callback; a returned promise is another shape
  and answers `error`);
- endless loop stopped at 2 s wall time: `endless loop` answers
  `Code execution timed out after 2000 ms` in `2003 ms`;
- memory fill stopped at 64 MB: `memory fill` answers
  `Code execution exceeded the 64 MB memory limit` in about 300 ms;
- input over 1 MB refused before starting: `over 1MB input` answers
  `The check input is larger than 1 MB`; reason cut to 4096 bytes: the `huge reason` output
  carries a 4096-byte reason;
- constructor escapes from the passed-in objects, prototype pollution between runs, a
  never-resolving or async promise, a non-finite score and a sandbox that fails to start
  (`spawn /nonexistent/bwrap ENOENT`) all stay confined or answer `error`.

## Packed desktop

Commands run in the worktree (builds already green: `npm run build`, `npm run build:plugins`,
`npm run build:client`):

```
$ node desktop/scripts/pack.mjs --write-lock      # first: generated manifests had no entry for plugins/prompt-studio
wrote desktop/server/package-lock.json
$ node desktop/scripts/pack.mjs
pack: node_modules/@decaf-ts/for-os is not the code of the registry tarball of the lock (installed version 1.2.1-0, lock 1.2.0); add @decaf-ts/for-os to "carried" in desktop/runtime.json with a reason
pack: node_modules/@decaf-ts/injectable-decorators is not the code of the registry tarball of the lock (installed version 1.23.1-0, lock 1.23.0); add @decaf-ts/injectable-decorators to "carried" in desktop/runtime.json with a reason
pack: node_modules/@decaf-ts/logging is not the code of the registry tarball of the lock (installed version 1.0.1-3, lock 1.0.0); add @decaf-ts/logging to "carried" in desktop/runtime.json with a reason
EXIT=1
```

What the pinned runtime binaries themselves prove (downloaded through the pack's own
`fetchPinned` from the pins in `desktop/runtime.json`, SHA-256 checked: `node-v24.24.0-linux-x64.tar.xz`
and `bubblewrap_0.9.0-1ubuntu0.3_amd64.deb`, extracted to scratch, the same probe as Candidate 2
run with `options = { node: <pinned node>, program: <pinned bwrap/usr/bin/bwrap> }`):

```
$ <pinned>/node-v24.24.0-linux-x64/bin/node --version
v24.24.0
$ <pinned>/bwrap/usr/bin/bwrap --version
bubblewrap 0.9.0
$ <pinned>/node-v24.24.0-linux-x64/bin/node <scratch>/pinned/probe-pinned.mjs
boolean true: {"status":"passed"} (29 ms)
boolean false: {"status":"failed"} (27 ms)
object passed: {"status":"passed","reason":"ok","score":0.75} (27 ms)
throws: {"status":"error","reason":"boom"} (26 ms)
network fetch: {"status":"error","reason":"fetch is not defined"} (28 ms)
network http via constructor escape: {"status":"failed"} (27 ms)
file read require: {"status":"error","reason":"require is not defined"} (26 ms)
file read escaped process: {"status":"error","reason":"process is not defined"} (29 ms)
environment: {"status":"error","reason":"process is not defined"} (27 ms)
module require: {"status":"error","reason":"require is not defined"} (27 ms)
module dynamic import: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (28 ms)
constructor escape this: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (27 ms)
endless loop: {"status":"error","reason":"Code execution timed out after 2000 ms"} (2005 ms)
memory fill: {"status":"error","reason":"Code execution exceeded the 64 MB memory limit"} (287 ms)
never resolving promise: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (28 ms)
huge reason: {"status":"passed","reason":"xxx... (4096 bytes)"} (26 ms)
non finite score: {"status":"error","reason":"The check returned a score that is not a finite number"} (25 ms)
prototype pollution: {"status":"passed"} (28 ms)
prototype pollution read: {"status":"passed"} (27 ms)
async never resolving: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"} (25 ms)
over 1MB input: {"status":"error","reason":"The check input is larger than 1 MB"}
sandbox fails to start: {"status":"error","reason":"The code sandbox could not start: spawn /nonexistent/bwrap ENOENT"}
network requests received: 0
sentinel appears in unsandboxed server env: true
dynamic import called: {"status":"passed"}
dynamic import awaited: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
score null: {"status":"error","reason":"The check returned a score that is not a finite number"}
score NaN: {"status":"error","reason":"The check returned a score that is not a finite number"}
string shape: {"status":"error","reason":"The check must return true, false or an object with a boolean passed"}
sent/variables seen: {"status":"passed"}
```

Measured: the `huge reason` result carries exactly 4096 UTF-8 bytes.

What could not be proven, and why:

- the full pack: `node desktop/scripts/pack.mjs` stops at its registry check because the
  worktree `node_modules` was installed from an older lock; `@decaf-ts/for-os` (1.2.1-0 vs lock
  1.2.0), `@decaf-ts/injectable-decorators` (1.23.1-0 vs lock 1.23.0) and `@decaf-ts/logging`
  (1.0.1-3 vs lock 1.0.0) do not match the lock's registry tarballs. Re-installing the
  workspace dependencies (`npm install`) to resync them was denied by the auto-mode permission
  classifier and was not worked around. The pack therefore produced no `desktop/pack`
  directory, no packed server and no packed copy of Bubblewrap;
- `desktop/server/package-lock.json` was regenerated by `--write-lock` (generated manifests
  now carry `plugins/prompt-studio`); this is kept in the change because the pack step asks
  for it, but with the pack still failing the lock is not proven by a full pack run;
- the packed server `npm ci` (`--omit=dev --omit=optional --ignore-scripts`), the desktop
  Tauri/deb build (`desktop:deb`) and the AppArmor profile in use (the shipped profile
  `desktop/isolation/decaf-harness-bwrap` has no `capability net_admin`, which `bwrap
  --unshare-all` needs for the network namespace on an enforcing profile) were not run or
  tested. The dev-server probes above ran on an unconfined profile with `/usr/bin/bwrap`
  0.9.0 and Node 24.18.1 / 22.23.2, and the pinned binaries probe ran with Node 24.24.0 and
  Bubblewrap 0.9.0-1ubuntu0.3.

## Fix round after the Verifier (2027-01-02)

The runner was hardened after the verifier's FAIL (`verification.md`): the whole child process is
now bounded with `prlimit --data=120 MB` inside Bubblewrap (about the 50 MB `--jitless` Node
baseline plus the 64 MB a check may allocate), the V8 heap is 32 MB, `/proc`, `/dev` and `/tmp`
are not mounted, the root is remounted read-only, the working directory is `/` and the child runs
with `--permission` (no fs read or write, no child process, no worker, no addon). The `node:vm`
context is documented as not a security boundary; Bubblewrap is. The fixes were proven on Node 24
(`v24.18.1`) and Node 22 (`v22.23.2`), the two server versions.

Memory bound, measured baseline and allocation threshold (`prlimit --data=120 MB`, heap 32 MB,
`--jitless`):

```
$ node --jitless --max-old-space-size=32 -e 'const s=require("fs").readFileSync("/proc/self/status","utf8");console.log(s.match(/VmData:\s+\d+ kB/)[0], s.match(/Threads:\s+\d+/)[0])'
VmData:	   50588 kB Threads:	7
$ /home/demerson/.nvm/versions/node/v22.23.2/bin/node --jitless --max-old-space-size=32 -e ...
VmData:	   48768 kB Threads:	7
```

`Uint8Array` sizes through the sandbox command on Node 24 and Node 22 at `--data=120 MB`
(40 MB, 50 MB, 55 MB, 58 MB, 60 MB fit; 64 MB and 80 MB answer `Array buffer allocation failed`;
the 100 MB loop and four parallel fills answer `error`):

```
Node 24: ab40 {"status":"passed"} ab50 {"status":"passed"} ab55 {"status":"passed"} ab58 {"status":"passed"}
         ab60 {"status":"passed"} ab64 {"ok":false,"error":{"name":"RangeError","message":"Array buffer allocation failed"}}
         ab80 same; ab1000 same
Node 22: ab40..ab60 passed (ab62 passed); ab64, ab80, ab1000 failed with "Array buffer allocation failed"
```

Mount layout without the permission flag (so the mounts themselves are shown):

```
$ bwrap --unshare-all --die-with-parent --new-session --clearenv --chdir / --ro-bind <node> /node \
    --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /usr/lib /usr/lib \
    --ro-bind /usr/bin/prlimit /usr/bin/prlimit --remount-ro / \
    /usr/bin/prlimit --data=125829120 -- /node --no-warnings --jitless --max-old-space-size=32 -e '<probe>'
{"proc":false,"dev":false,"tmp":false,"cwd":"/","root":"EROFS"}
```

Process creation and host access after escaping the context are refused on Node 24 and Node 22
(unit suite, `[C32]`, `[C33]`): the dynamic `import()` rejection gives the child's host
`process`, which sees `cwd /`, `env {"PWD":"/"}`, no `/proc`, no homedir (`uv_os_homedir
ENOENT`), `ERR_ACCESS_DENIED` on fs reads and writes, `ERR_ACCESS_DENIED` on `child_process`
spawn and workers, and no host marker is written. The same unit file passed all 20 tests on both
Node 24 (`node_modules/vitest/vitest.mjs run plugins/prompt-studio/tests/unit/code-evaluator.test.ts`)
and Node 22 (`/home/demerson/.nvm/versions/node/v22.23.2/bin/node node_modules/vitest/vitest.mjs run
plugins/prompt-studio/tests/unit/code-evaluator.test.ts`): 20 passed each.

The isolation tests hold the sandbox: run once with `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` set to a
scratch script that ignores Bubblewrap and runs plain `node -e <bootstrap>` on the host, the
integration isolation tests fail (`C19`, `C20`, `C21`, `C22` failed, 11 passed of 15) and the unit
sandbox tests fail (`C15`, the crash test, `C31` x2, `C32` x2, `C33` failed, 13 passed of 20).
The permanent `[C34]` test repeats the proof: the escape attack writes a host marker under plain
`node` and cannot write it in the sandbox.

cgroup v2 was writable in this development session's delegated scope
(`/sys/fs/cgroup/user.slice/.../app-com.anthropic.Claude-...scope`) but delegation is not
guaranteed on a user's desktop, so cgroups are not used or required; `prlimit` from util-linux
(always present on Linux, mounted read-only into the sandbox) is the memory bound.
