# Prompt Studio code evaluator verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 47304b11d (only docs after it)
**Round**: second attack at 17871977f; verdict of the first round was FAIL
**Verifier**: independent sub-agent (author != verifier)

Abbreviations: `code` = `tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts`,
`sandbox` = `.../prompt-studio-code-sandbox.test.ts`, `unit` = `plugins/prompt-studio/tests/unit/code-evaluator.test.ts`.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | grep proof on `spike.md` | yes - word grep only |
| C2 | grep proof on `spike.md` | yes - word grep only; isolated-vm gap already with the owner |
| C3 | grep proof on `spike.md` | yes - word grep only; isolated-vm gap already with the owner |
| C4 | `sandbox` `[C4]` and grep on `STATE.md` | yes - packed deb already with the owner |
| C5 | `evaluator-form.component.spec.ts` `[C5]` | yes |
| C6 | `code` `[C6]` | yes |
| C7 | `code` `[C7]` | yes |
| C8 | `code` `[C8]` | yes |
| C9 | `code` `[C9]` | yes |
| C10 | `code` `[C10]` | yes |
| C11 | `code` `[C11]` | yes |
| C12 | `code` `[C12]` | yes |
| C13 | `code` `[C13]` | yes |
| C14 | `unit` `[C14]` | yes |
| C15 | `unit` `[C15]` | yes - fails with a plain `node` sandbox |
| C16 | `unit` `[C16]` | yes |
| C17 | `unit` `[C17]` | yes |
| C18 | `unit` `[C18]` | yes |
| C19 | `code` `[C19]` | yes - fails with a plain `node` sandbox |
| C20 | `code` `[C20]` | yes - fails with a plain `node` sandbox |
| C21 | `code` `[C21]` | yes - fails with a plain `node` sandbox |
| C22 | `code` `[C22]` | yes - fails with a plain `node` sandbox |
| C23 | `unit` `[C23]` | yes |
| C24 | `sandbox` `[C24]` | yes |
| C25 | `code` `[C25]` | yes |
| C26 | `evaluator-list.component.spec.ts` `[C26]` | yes |
| C27 | `code` `[C27]` | yes |
| C28 | `tests/unit/structure/own-texts.test.ts` | yes |
| C29 | structure tests | yes |
| C30 | grep proof | yes |
| C31 | `unit` `[C31]` | yes |
| C32 | `unit` `[C32]` | yes |
| C33 | `unit` `[C33]` | yes |
| C34 | `unit` `[C34]` and grep | yes |
| C35 | `unit` `[C35]` | yes |
| C36 | `code` and `evaluator-list` `[C36]` | yes |
| C37 | `sandbox` `[C37]` | yes |
| C38 | grep proof on the runner | yes - word grep only |
| C39 | `unit` `[C39]` reads the live limit of the child; effect measured by the Verifier (UDP 160 MB, TCP 45 MB) | yes - judged with that measurement |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| HIGH: memory limit of door 1 is not enforced; code can exhaust the host RAM. No vm escape needed | `CodeEvaluatorRunner.ts` args (only `--max-old-space-size=64`). `const a=[];for(let i=0;i<10;i++){const u=new Uint8Array(100*1024*1024);u.fill(1);a.push(u)}return true` answers `passed` through the real app (1000 MB held); runner probe held 2000 MB in 0.9 s. Up to 4 at once, no cgroup or rlimit | bound the whole sandbox with a cgroup (`memory.max`); rlimits are per process (children multiply them, tmpfs writes are not counted, `--as` is likely to break Node); test with ArrayBuffer | 0b073d630 prlimit --data=120 MB inside bwrap around a --jitless child (50 MB baseline plus 64 MB for the check) with a 32 MB V8 heap; 64 MB typed arrays fail, 40 MB fits, four parallel fills error; proven on Node 22 and 24; C31 |
| HIGH: after the vm escape below, code writes RAM-backed tmpfs with no size bound and may spawn without a pid limit | `--dev /dev` and the bwrap root are writable tmpfs (`statfs` 67 GB); probe wrote 2048 MB to `/dev/shm` in under 1.2 s; 50 detached `/node` processes started (all died with the sandbox) | `--size` + `--tmpfs`/`--remount-ro /` and `--remount-ro /dev` (or minimal dev binds); pid limit (cgroup `pids.max`) | 0b073d630 no /dev, /proc or /tmp mount; --remount-ro /; --chdir /; child runs with Node --permission (no fs read or write, no child process, no worker, no addon); C32 and C33 |
| HIGH: isolation tests do not hold the sandbox | With `PROMPT_STUDIO__CODE_SANDBOX_PROGRAM` set to a script that runs `node` directly on the host (no sandbox), all 31 tests of `code`, `sandbox` and `unit` pass. Removing `--unshare-all` or binding `/` would go unseen. `unit` "constructor escapes stay inside the sandbox" uses context-realm objects and asserts only `not passed` | add tests that first escape the context (`import('x').catch(e => e.constructor.constructor('return process')())`) and then assert no network, no host file, no env, no write | 1f0452f81 C19-C22 escape the vm first (and C32/C33/C34 in 0b073d630); against a plain-node program the integration run fails C19-C22 and the unit run fails 7 tests; C34 proves the attack in plain node and its containment in the sandbox |
| MEDIUM: `node:vm` context is escapable; the module doc says it keeps `process`, `require` and `import` from the code | `import('x').catch(e=>e.constructor.constructor('return process')())` returns the child's host `process`; from it `fs`, `child_process`. Contained by bwrap: env only `PWD`, network only `lo` (loopback to the server `ECONNREFUSED`), no `/home`, `/usr` read-only, `/proc` only sandbox processes | correct the doc (`CodeEvaluatorRunner.ts` header): bwrap is the only boundary; harden it per rows above | 0b073d630 header states the context is NOT a security boundary and Bubblewrap, the read-only mounts and the Node permission model are; C38 |
| LOW: host path leaks to the code after the escape (AC 10, "no path of the harness") | `/proc/self/mountinfo` shows the Node bind source, here `/home/<user>/.nvm/versions/node/.../bin/node` (user name; in the desktop app the install path) | copy or bind from a neutral path, or hide `/proc` (drop `--proc`) | 0b073d630 /proc dropped, cwd set to /, node and prlimit bound at fixed paths, empty environment, homedir ENOENT; C32 |
| LOW: `stop()` then `activate()` exceeds the concurrency bound | `stop()` sets `running = 0` while killed runs still unwind and later release slots; a 12-run burst after it had 8 real sandboxes (bound 4) | do not reset the counter; let each run release its own slot | 0b073d630 slot counter is not reset and each run releases its own slot; a 12-run burst after stop and activate keeps the bound; C35 |
| LOW: the enable confirmation can approve stale code, and is UI only | `applyToggle` sends only `{ enabled: true }` (no `baseUpdatedAt`), so code changed in another tab after the list loaded is enabled unseen; `PATCH { enabled: true }` needs no confirmation on the server | send `baseUpdatedAt` with the enable | 1f0452f81 PATCH enabling a code evaluator requires confirmCode true and baseUpdatedAt (400 without them, 409 stale and stays off); UI sends both and reloads the row after 409; C36 |
| MEDIUM: the memory bound does not count kernel socket buffers | after the vm escape, `--permission` on Node 22/24 does not restrict sockets and the sandbox has its own loopback: UDP sockets with unread datagrams held about 5.4 GB of host RAM (`/proc/net/sockstat` 1.27M pages) and TCP about 3 GB, per run, freed at the 2 s kill; capped by the kernel `udp_mem`/`tcp_mem` limits; server stayed healthy. 4-way not run | `prlimit --nofile` small (for example 64), or a cgroup `memory.max` | f59578329 `prlimit --nofile=64` (C39); re-run peak UDP 160 MB, TCP 45 MB per run; 4 in parallel UDP 638 MB, TCP 220 MB |
| LOW (open): the 64 MB a check may allocate is about 30 MB for JS objects | `--max-old-space-size=32`: 500k small objects answer `exceeded the 64 MB memory limit`; on Node 22 a 750 KB input of 250k empty arrays failed 16 of 20 runs (Node 24 passed 20 of 20). Realistic 1 MB text and JSON inputs passed 100% with 4 in parallel on both | state the real heap budget, or raise heap and `--data` | f59578329 documented as a ceiling in REPORT.md; not changed |

## Probed and held

Round 2, Node 22.17, 22.23 and 24.18: `Uint8Array`, `SharedArrayBuffer`, resizable buffers,
`Buffer.alloc`/`allocUnsafeSlow` and strings all stop at the limit; `WebAssembly` is absent. After
the escape: every write and read, spawn, worker, `process.binding`, `dlopen`, `execve`, inspector and
report are refused; `ppid` is the sandbox's own init; environment is `PWD=/`. Dropping only
`--unshare-all` fails C20. Without the sandbox program 30 of 41 tests fail; with plain `node` 12
fail; real sandbox 41 pass. Real app: a bare enable answers `400`; code changed while the
confirmation is open answers `409`, stays off, and the next confirmation shows the new code (the
`409` text is technical, minor). Round 1: unix socket, stdout flood, orphans, timeouts,
concurrency, duplicate, unsaved code kept, dark, 390 px.

## Not checked

4-way memory fill through the app, real fork bomb, missing `prlimit` (code read only:
answers `error`, never runs), live import, reload keeping typed code, live limited device, packed
`deb`.
