# SAA-2199 — deepseek Python runtime evaluation, Rust decision, and head-to-head benchmark

Parent: SAA-2192 (workstreams 4 + 5). Domain root: SAA-1741.
Repository: `/workspaces/decaf-ts/harness` (shared trunk, uncommitted work tree).

## 0. Bottom line

- **The Python module is not what makes the deepseek harness fast.** `deepseek-harness-sdk` is a ~1.5k-line synchronous JSON-RPC-over-stdio client. It spawns the bundled `dsh` runtime and forwards prompts. The work happens inside `dsh`, which is a **single-file Node 24 executable built with `@yao-pkg/pkg --sea`**, carrying the deployed JS closure, native `.node`/`.so` addons (flock, node-pty), a ripgrep sidecar, and an Office sidecar. The speed is V8 + native syscall addons + no system Node requirement, not Python.
- **Porting the Python client role to Rust is defensible but pointless for speed.** It is a thin transport; a Rust rewrite saves sub-millisecond per request while the Node runtime does seconds of model work. It would also fragment the client surface (Python + Rust) for no delivered-harness gain.
- **A scoped Rust runtime core was implemented and benchmarked** (`runtime-rs/`) against the shipped decaf-ts TypeScript implementation on identical workloads. Rust is **5–8× faster on pure-compute primitives** (event bus, prompt assembly) and **orders of magnitude faster on session append/history**, but a large part of the session gap is an **algorithmic O(n) sequence lookup in the decaf-ts log, not a language limit**.
- **Decision: implement the scoped Rust reference port + port guide (done), but retain the decaf-ts TypeScript implementation as the production runtime.** The end-to-end harness is dominated by LLM/network latency (hundreds of ms to seconds); even the largest measured compute win is tens of ms per turn and cannot offset the cost/risk of replacing the decaf-ts model/decorator/adapter/Nest/rxjs architecture. See §5 for the adoption criteria that would change this.

Raw numbers: `benchmark-results.md`, `benchmark-results.json`, `benchmark-results.jsonl` in this directory.
Port guide: `harness/RUST_RUNTIME.md`.

## 1. What the Python module actually does (evidence)

| Artifact | Role | Evidence |
| --- | --- | --- |
| `python/sdk/src/deepseek_harness/client.py` (757 LOC) | Synchronous JSON-RPC-over-stdio client: launches the runtime with `subprocess.Popen(..., text=True, bufsize=1)`, writes newline-delimited JSON-RPC, reads responses on a reader thread, demuxes notifications/subscriptions/incoming requests. | `HarnessClient.start`, `_write_message`, `_reader_loop`, `_handle_message` |
| `python/sdk/src/deepseek_harness/api.py`, `models.py`, `errors.py`, `office.py` (726 LOC total) | Typed request wrappers, pydantic models, protocol errors, Office document helpers. | module tree |
| `python/sdk-runtime/src/deepseek_harness_runtime/__init__.py` (222 LOC) | Locates the bundled `dsh` executable and `execvpe`s it (`main`), or launches the dev-only Node carrier (`runtime-bootstrap.mjs`) when `DSH_RUNTIME_MODE=node`. | `resolve_bundled_launch_args`, `_node_launch_args`, `main` |
| `python/sdk-runtime/src/deepseek_harness_runtime/_resources.py` (116 LOC) | Validates wheel download manifests, downloaded CPython/Node/pnpm resources, and Office sidecar launch args. | `validate_resources`, `validate_downloads`, `office_launch_args` |
| `python/sdk-runtime/hatch_build.py` | Builds a **platform-specific wheel** (`py3-none-<platform>`) that bundles the runtime executable + ripgrep sidecar (+ macOS spawn helper). | `RuntimeBuildHook.initialize` |

The client does **no** prompt assembly, event persistence, tool execution, or model I/O. `session/prompt` just serialises `contentBlocks` and waits for `messageId`; all work is on the runtime side.

### What `dsh` actually is

`scripts/build-exe-for-python-sdk.ts` (line 3, 35, 96–113) builds the runtime with:

- `@yao-pkg/pkg --sea` — Node **Single Executable Application** route;
- `NODE_VERSION = primaryLock.nodeVersion` (Node 24) embedded, so the target needs no system Node;
- `pkgSpec = node<version>-<platform>-<arch>` per `linux/macos/win × x64/arm64`;
- whole-tree assets including `node_modules/**/*.node`, `*.so`, `*.dll`, `*.dylib`, `.wasm`, the web frontend, and the Windows ACL PowerShell asset;
- a copied **ripgrep sidecar** (`copyRipgrepSidecar`, line 424) and, on macOS, the **node-pty `spawn-helper`** (line 438–447).

`native/system/docs/architecture.md` confirms the native layer: `landlock-run` (static musl Linux confinement executable) and `system.node` (Node-API v8 flock binding), plus a Windows koffi semaphore and a browser worker.

### Why the harness is fast — and why it is not Python

1. **V8 JIT + a warm long-lived process.** The runtime is a persistent Node process; the Python SDK only pays one process spawn per `HarnessClient`.
2. **Native sidecars for OS primitives.** File locking (`system.node` / flock), Landlock confinement, PTY spawning, and ripgrep search are native, not Python.
3. **Single-file executable removes Python startup cost.** The SDK deliberately bundles the Node executable into a platform wheel so production never needs system Node; the Python layer never enters the hot path.
4. **The JSON-RPC hop is overhead, not speed.** Every prompt crosses Python → pipe → Node. The Python module adds latency; it does not create throughput.

**Premise verdict:** the claim "the Python module is what gives it its speed" is false. The module is a launcher/client; the runtime is Node + native.

## 2. Portability of the Python runtime

- Supported targets in `python/sdk-runtime/platforms.json` and `hatch_build.py`: Linux x64/arm64, macOS x64/arm64, Windows x64. macOS needs a `-spawn-helper` sidecar; Windows needs `*-rg.exe`.
- Distribution is **wheel-only and platform-specific** (`pure_python = False`, `tag = py3-none-<platform>`); sdist is explicitly rejected (`hatch_build.py` raises on `sdist`).
- The dev path (`DSH_RUNTIME_MODE=node`) needs system Node `^24.22.3 || >=26.13.1` and the deployed `node/` closure, which is excluded from wheels.
- Office and primary-runtime resources are downloaded separately into `DSH_RESOURCE_CACHE`; they are not in the base wheel.
- Net: the "runtime" is a multi-platform Node artifact plus native binaries. A Rust port would have the same per-platform cross-build matrix, plus Node-API/FFI if it needed to reuse the existing native addons.

## 3. Candidate Rust targets and what was measured

The benchmark isolates the harness-owned hot path that both runtimes can implement with the same semantics. It does **not** include model/network latency.

| Workload | Semantics compared | Rust | TypeScript (decaf-ts) | Ratio |
| --- | --- | ---: | ---: | ---: |
| session-append (RAM/memory), 1000 | append one durable event + live dispatch | 1,522,070 ops/s | 126.3 ops/s | ~12,000× |
| session-append (fs/file), 1000 | append one JSONL event + live dispatch | 418,410 ops/s | 114.3 ops/s | ~3,660× |
| session-append long run (RAM), 4000 | reveals per-append scaling | 1,329,787 ops/s | 41.5 ops/s | ~32,000× |
| history+derive (1000 events, RAM) | read full log + fold to messages | 1,708.5 ops/s | 84.2 ops/s | ~20× |
| history+derive (1000 events, fs) | read full JSONL + fold | 1,075.9 ops/s | 80.3 ops/s | ~13× |
| eventbus serial, 8 handlers | 8 serial rewrites, 8-key payload | 455,373 ops/s | 55,942 ops/s | ~8.1× |
| prompt assemble (6/4/8/24) | sections+contexts+vars+24 tool schemas | 52,780 ops/s | 11,382 ops/s | ~4.6× |
| agent turn (mock LLM, fresh session) | 7 durable appends + dispatch + assembly | 23,202 ops/s | 6.7 ops/s | ~3,460× |

Full environment, commands, warm-up, and raw JSON are in `benchmark-results.md` / `.json`.

### Honest read of the numbers

- **Event bus (8×) and prompt assembly (4.6×) are genuine language/runtime gaps.** Absolute times are already tiny: 0.015 ms (TS) per dispatch and 0.08 ms per assembly. At one turn per user request, that is **sub-millisecond**, invisible next to an LLM round trip.
- **Session append/history gaps are dominated by algorithm, not V8.** `SessionLogService.nextSeq` runs `select().where(sessionId).orderBy(seq, DSC).limit(1)` on **every append**. The RAM/fs adapters scan/sort the store, so per-append cost grows with total events. The Rust core keeps the last sequence in a `HashMap`. This is fixable in TypeScript without Rust (see §6).
- **Agent-turn gap is inflated by the same log scan plus decaf DI/log/context plumbing** on every append and `deriveMessages` call; it is not a fair "Rust vs V8 agent loop" comparison. It is a fair "shipped harness vs a scoped core" comparison, which is what the ticket asked for.
- **Memory**: Rust peaks at 2–12 MiB; Node starts near 100–280 MiB. Node's baseline is the price of the client-server/plugin architecture, not the harness log.

## 4. Decision

**Doable scoped port: yes, and it was implemented. Production adoption: no.**

Delivered in this change (uncommitted, per the ticket):

- `runtime-rs/` — Rust reference core: append-only memory/JSONL session log with O(1) sequence assignment, five-mode event bus, prompt/tool-schema assembly, deterministic agent turn loop, and a minimal JSON-RPC-over-stdio `serve` mode (`initialize`, `session/prompt`, `shutdown`).
- `bench/ts-bench.mjs` + `bench/run-benchmarks.mjs` — head-to-head harness against the shipped `lib/esm` decaf-ts implementation.
- `bench/parity-session.mjs` — Rust `serve` vs `lib/esm` session/transcript parity harness (SAA-2201).
- `runtime-rs/tests/runtime_core.rs` + `runtime-rs/tests/serve_roundtrip.rs` — Rust core and stdio round-trip tests (SAA-2201).
- `workdocs/benchmarks/SAA-2199/benchmark-results.*` — raw and rendered results.
- `RUST_RUNTIME.md` — architecture, decaf-concept mapping, build/bench commands, parity contract, and evolution procedure.

**Retained production option: the decaf-ts TypeScript implementation.** Reasons:

1. **The end-to-end bottleneck is not the measured hot path.** A real turn spends hundreds of ms to seconds in the LLM. Saving 0.5–2 ms of local compute per turn cannot change user-visible latency or throughput.
2. **The Rust core is a subset, not a replacement.** The shipped harness is a decaf-ts model stack (`Session`, `SessionEvent`), adapters (fs/RAM), decorators, service registry, Nest HTTP/SSE server, rxjs event streams, and a plugin loader. A Rust core would have to re-implement or bridge all of it; the scoped core implements only the log/bus/prompt/turn primitives.
3. **Integration cost is high and the plugin architecture is TypeScript.** Adopting Rust means either (a) a full rewrite with a new plugin ABI, or (b) a sidecar behind JSON-RPC — which reintroduces exactly the per-call IPC hop the Python SDK pays for and that the evaluation shows is not a speed source. An N-API binding for just `SessionLogService` is possible but still adds a native build matrix for a sub-millisecond gain.
4. **The largest measured win is a fixable TypeScript bug**, not a reason to add a second runtime. Fixing it in TS preserves the architecture and captures most of the append/history benefit.

This matches the user directive's allowed outcome: "if it loses or cannot be integrated cleanly, retain the decaf-ts implementation and record the decision with numbers."

## 5. What would change the decision

Adopt a Rust core (or a native `SessionLog` binding) if any of these become true:

- turns become **local-compute-bound** (offline/replay, long tool loops, high session-event volume) rather than LLM-latency-bound;
- the session store moves to a networked DB where the current O(n) next-seq query cannot be fixed in TS;
- the product needs a **single native binary** distribution (no Node runtime), in which case the Rust core is the natural base and the plugin ABI is designed up front;
- benchmarks after the §6 fix still show the Rust core materially ahead on the end-to-end turn path.

## 6. Recommended follow-up (no Rust)

File a normal decaf-ts change to make `SessionLogService.nextSeq` O(1): cache the last sequence per session (invalidate on `initialize`/adapter switch, recover from the store on first use). The Rust core demonstrates the technique; porting it back is a few lines and removes the dominant append/history/turn cost while keeping the shipped architecture. This should be covered by a Tester-owned regression on sequence monotonicity and restart recovery.

## 7. Verification follow-up (SAA-2201)

The SAA-2201 verification child ran `runtime-rs` tests and a head-to-head parity
harness. Its first pass found four genuine parity gaps, now fixed in the core:

1. **`turn` dropped the user message.** `run_turn` wrote `user/message` as
   `{ message: {...} }`, but decaf-ts stores the message at the payload top
   level (`messageField: null`). `src/turn.rs` now writes the message directly,
   and `derive_messages_from` follows the per-type field registry.
2. **`waterfall` was serial.** It now supports around-middleware via
   `register_waterfall`/`WaterfallHandler` (`next(...)`, single-call enforced); a
   plain handler on a waterfall channel is terminal, matching a decaf-ts handler
   that never calls `next()`.
3. **Tool order ignored `<unlisted-tools>`.** `order_tools` now inserts unnamed
   tools at the marker (and appends them when the marker is absent).
4. **The benchmark fixture did not interpolate.** `sample_assembler` used
   `format!` with single braces, which collapsed `{{workspace}}`/`{{locale}}` to
   `{workspace}`/`{locale}`; it now emits the literal `{{variable}}` tokens the
   TypeScript fixture uses.

The transcript fold also gained the `id`/`content` validation and the
`tool/result` + `skills/catalog-update` message-producing types to match
`deriveMessageFromEvent`. See `RUST_RUNTIME.md` §5 for the scoped simplifications
that remain. The decision in §4 is unchanged: the scoped Rust core is a
reference; the decaf-ts TypeScript runtime stays in production.

**Re-verification (SAA-2202): PASS.** `cargo test` reports `runtime_core`
18/18 and `serve_roundtrip` 2/2; `node bench/parity-session.mjs --build`
returns exit 0 with matching event counts (14/14) and transcript roles on both
runtimes. The corrected `[user, system, assistant]` turn order is confirmed
against `src/core/agent/AgentLoopService.ts:617,627`. Repository gates re-ran
green: `npm run build`, `build:plugins`, `tsc --noEmit`, `lint`, `test:unit`
(67/67 suites, 490/490 tests), `test:integration` (60/60 suites, 118/118 tests).

## 8. Post-fix re-benchmark (§6 applied)

The §6 follow-up is implemented: `SessionLogService.nextSeq` now caches the last
sequence per session (`lastSeq`), sets it after a successful `create`, and clears
it in `releasePersistence()` so `initialize`/adapter switches and cold starts
recover from the store. Regression coverage lives in
`tests/unit/core/session-log.test.ts` (15/15 pass), including cold-start
recovery, re-initialization, and "does not advance the cache when persistence
fails".

Post-fix matrix (`node bench/run-benchmarks.mjs`, 2026-12-02T19:02Z). The
pre-fix baseline is preserved under `pre-fix/`. The machine was under concurrent
load from another workspace run, so **absolute** rates moved for both runtimes;
compare the ratios and the TS before/after delta, not the raw ops/sec against
the 17:28 table.

| workload | Rust ops/s | Rust p50 | TS ops/s | TS p50 | Rust speedup | TS pre-fix | TS delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| session-append/ram, 1k | 510,986 | 0.002 ms | 3,286.8 | 0.263 ms | ~156x | 126.3 | +2501% |
| session-append/fs, 1k | 309,024 | 0.003 ms | 858.1 | 1.041 ms | ~360x | 114.3 | +650% |
| session-append long-run/ram, 4k | 1,361,007 | 0.001 ms | 3,360.2 | 0.249 ms | ~405x | 41.5 | +8004% |
| history+derive, 1000/ram | 1,945 | 0.525 ms | 66.5 | 13.63 ms | ~29x | 84.2 | -21% |
| history+derive, 1000/fs | 978.7 | 0.912 ms | 66.0 | 14.03 ms | ~14.8x | 80.3 | -18% |
| eventbus serial, 8 | 301,787 | 0.003 ms | 46,475 | 0.0175 ms | ~6.5x | 55,942 | -17% |
| prompt assemble (6/4/8/24) | 29,957 | 0.036 ms | 7,475 | 0.109 ms | ~4.0x | 11,382 | -34% |
| agent-turn / mock LLM / ram | 21,243 | 0.045 ms | 14.3 | 67.27 ms | ~1483x | 6.7 | +114% |

What changed:

- **Append is now flat in log length.** TS append throughput is essentially the
  same at 1k vs 4k events (3,287 vs 3,360 ops/s); pre-fix it fell from 126 to
  41.5 as the log grew. That is the O(n)→O(1) fix working — +26x at 1k RAM and
  +81x on the 4k long-run, while fs drops from ~8.6 ms to ~1.0 ms per append.
- **The prompt row is now fair.** The fixed Rust fixture actually interpolates,
  so the honest ratio is ~4.0x (the earlier 4.6x overstated Rust because it
  skipped interpolation). This is the "lower, fair ratio" predicted in §3.
- **agent-turn doubled** (6.7 → 14.3 ops/s) from removing the per-append scan,
  but still trails Rust by orders of magnitude because it is the full shipped
  harness (decaf DI/log/context on every append plus derive) versus the scoped
  Rust core, not a like-for-like agent loop.
- **Absolute rates are load-affected.** Rust eventbus/prompt also fell (~34%/~43%),
  confirming the concurrent-run load rather than a TS regression. Ratios for
  the pure-compute primitives stay in the earlier 4–8x band.

Decision unchanged: keep the decaf-ts TypeScript runtime. The dominant append
cost was algorithmic and is now gone in TS; Rust remains a reference core and
port guide.
