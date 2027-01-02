# Prompt Studio code evaluator verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 1d6ea5c4b (only docs after it)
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
| C15 | `unit` `[C15]` | no - allocates only V8 heap objects; ArrayBuffer past 64 MB passes |
| C16 | `unit` `[C16]` | yes |
| C17 | `unit` `[C17]` | yes |
| C18 | `unit` `[C18]` | yes |
| C19 | `code` `[C19]` | no - passes with no OS sandbox; probes only the vm context's own `Function` |
| C20 | `code` `[C20]` | no - passes with no OS sandbox (`fetch is not defined`) |
| C21 | `code` `[C21]` | no - passes with no OS sandbox (`require is not defined`) |
| C22 | `code` `[C22]` | no - passes with no OS sandbox; a successful `import()` would also give `error` (a promise) |
| C23 | `unit` `[C23]` | yes |
| C24 | `sandbox` `[C24]` | yes |
| C25 | `code` `[C25]` | yes |
| C26 | `evaluator-list.component.spec.ts` `[C26]` | yes |
| C27 | `code` `[C27]` | yes |
| C28 | `tests/unit/structure/own-texts.test.ts` | yes |
| C29 | structure tests | yes |
| C30 | grep proof | yes |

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

## Probed and held

No network (loopback to the server refused), no host files beyond `/lib`, `/lib64`, `/usr/lib` and
the Node binary, empty environment, no orphan processes after timeout, detached spawn or `kill -9`
of the parent, endless microtask and getter loops cut at 2 s. A 50 MB stdout flood answers "too
large" with flat parent memory; a host unix socket is `ENOENT` and no abstract socket is visible;
12 parallel runs had 4 real sandboxes; duplicating a prompt keeps `enabled` as it was. Code can
forge its own result (`toJSON`), which gives its author nothing new. Real app (port 3097, mock provider,
temporary home): create a code evaluator, unsaved code asks before Cancel and browser Back and is
kept, save, turn off/on asks with the code shown, Generate shows `passed`, dark and 390 px with no
horizontal overflow.

## Not checked

Cancel of a completion during an evaluation (delete only, by the existing test), real fork bomb (not run on the owner's machine), concurrent 4-way memory fill, import through the
real app (covered by `[C25]`), reload keeping typed code, limited device on the live app, Node 22,
packed `deb`.
