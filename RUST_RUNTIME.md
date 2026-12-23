# Rust runtime reference (`runtime-rs/`)

Status: **reference core + benchmark + port guide**. Not wired into the shipped
harness. The retained production runtime is the decaf-ts TypeScript
implementation. See `workdocs/benchmarks/SAA-2199/python-runtime-evaluation.md` for
the evidence and decision.

This guide exists so a future change can continue the port deliberately, keep it
in parity as the upstream deepseek harness evolves, and re-run the same
benchmark before adopting it.

## 1. Why this crate exists

The user premise was that the deepseek Python module is what gives the harness
its speed. It is not: the Python SDK is a thin JSON-RPC client over a bundled
Node single-file executable. The real hot path lives in the Node/TypeScript
runtime. So the defensible Rust question is not "port the Python client" but
"can a Rust core implement the harness-owned hot path faster enough to matter?"

`runtime-rs/` answers that with a scoped, runnable implementation:

| Module | Responsibility | decaf-ts counterpart |
| --- | --- | --- |
| `src/session.rs` | Append-only memory/JSONL session log, O(1) per-session sequence assignment, restart recovery, transcript fold | `src/backend/core/session/SessionLogService.ts`, `src/backend/core/session/models.ts` (`deriveMessageFromEvent`) |
| `src/eventbus.rs` | Five dispatch modes (`emit`, `parallel`, `serial`, `waterfall`, `bail`), observers, reversible registration | `src/backend/core/events/EventBus.ts` |
| `src/prompt.rs` | Ordered sections/contexts/variables/tool-schema assembly + `{{variable}}` interpolation | `src/backend/core/prompt/SystemPromptService.ts` |
| `src/turn.rs` | Deterministic single-step agent turn: 7 durable appends + live dispatch + transcript fold | `src/backend/core/agent/AgentLoopService.ts` (`runTurn`, no-tool path) |
| `src/main.rs` | `bench` workloads and a minimal JSON-RPC-over-stdio `serve` mode | Python SDK client contract (`initialize`, `session/prompt`, `shutdown`) |

## 2. Architecture

```text
            +--------------------------------------------------+
  bench --->| main.rs: argument parsing, workload dispatch     |
            +----------------------+---------------------------+
                                   |
        +--------------------------+---------------------------+
        |                          |                           |
  session.rs                 eventbus.rs                  prompt.rs
  append/history/derive      register/dispatch/observe     assemble/interpolate
        |                          |                           |
        |                    turn.rs: run_turn  <-------------+
        |                          |
        +----------> main.rs `serve`: JSON-RPC stdio loop
```

Key design choices, and why they differ from the TypeScript implementation:

- **Synchronous core.** The benchmark isolates compute; async scheduling would
  measure the executor, not the hot path. Handler contracts for `emit`,
  `parallel`, `serial`, and `bail` are identical to decaf-ts. `waterfall` is a
  synchronous around-fold valid for handlers that call `next()` at most once
  (which the decaf-ts bus already enforces).
- **O(1) sequence assignment.** `SessionLog` caches the last `seq` per session
  and recovers it from the store on first use. Since SAA-2204, the decaf-ts `SessionLogService`
  keeps the same shape: a per-session `lastSeq` cache, advanced only after a
  successful `events.create` and cleared on `releasePersistence`, so a cold
  start still runs the tail query (`ORDER BY seq DESC LIMIT 1`) and warm
  appends are O(1). The SAA-2204 follow-up benchmark measured the fixed
  TypeScript code about 22x on RAM append, 6x on fs append and 76x on the
  long-run RAM workload versus the pre-fix code, so the append hot-path gap
  against the Rust core narrowed. The production runtime keeps the decaf-ts
  TypeScript; the Rust core stays a reference port.
- **No DI/decorators/logging.** Service lookup, context injection, and logging
  are part of the decaf-ts harness but not of the portable hot path. They are
  deliberately excluded so the benchmark compares the algorithm, not the
  framework.
- **Event shape is byte-compatible.** `SessionEvent` fields are
  `{ id, sessionId, seq, type, payload, ts }`, `id = "<sessionId>:<seq>"`,
  `seq` starts at 0.

## 3. Build

Rust is available at `~/.cargo/bin` (rustc/cargo 1.100 in this environment but
not on `PATH`). The container has `clang-18` but no `cc` symlink, so pass the
linker explicitly:

```bash
export PATH="$HOME/.cargo/bin:$PATH"
export CC=clang-18 CXX=clang++-18
export CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER=clang-18
cd runtime-rs
cargo build --release
```

The binary is `runtime-rs/target/release/harness-runtime-rs`. `target/` is
git-ignored. The crate is **not** referenced by `npm run build` or
`build:plugins`, so it cannot break the Node build or CI; it is opt-in.

## 4. Run

### Benchmarks

```bash
# one workload
runtime-rs/target/release/harness-runtime-rs bench append --iters 1000 --warmup 100 --store memory

# full head-to-head matrix (builds Rust, runs both runtimes, writes reports)
node bench/run-benchmarks.mjs
# fast smoke
node bench/run-benchmarks.mjs --quick
```

Workloads: `append`, `history`, `eventbus`, `prompt`, `turn`.

| flag | workloads | meaning |
| --- | --- | --- |
| `--iters N` / `--warmup W` | all | measured / untimed operations |
| `--store memory\|file` | append, history, turn | in-process vs one JSONL file per session |
| `--dir PATH` | append, history, turn | file-store root |
| `--batch B` | append | events per measured operation |
| `--events M` | history | preloaded event count |
| `--handlers H` / `--mode M` / `--keys K` | eventbus | handler count, dispatch mode, payload keys |
| `--sections/--contexts/--variables/--tools/--tool-names` | prompt, turn | assembly shape |

The TypeScript side is `bench/ts-bench.mjs` (imports the compiled `lib/esm`
decaf-ts modules so decorator metadata matches the shipped runtime). It accepts
`--adapter ram|fs` instead of `--store`. Both emit the same JSON `Stats` shape.

### JSON-RPC stdio server

```bash
runtime-rs/target/release/harness-runtime-rs serve --store file --dir /tmp/harness-rs
```

It reads newline-delimited JSON-RPC 2.0 on stdin and writes responses on stdout.
Supported methods: `initialize`, `session/prompt`, `shutdown`. Unknown methods
return `-32601`. This is a reference driver for the Python SDK's client role, not
a drop-in for the full `dsh` protocol (tool calls, approvals, user questions,
Office, plugins are out of scope).

## 5. Parity contract

A change to the TypeScript core is a signal to update the Rust core only if it
touches the scoped surface. Check these invariants before claiming parity:

1. **Session event shape** — `src/backend/core/session/models.ts` field names and the
   `id`/`seq` contract.
2. **Sequence semantics** — monotonic per session, starts at 0, survives
   restart via recovery.
3. **Transcript fold** — `deriveMessageFromEvent`: message-producing event
   types only; non-user empty messages skipped.
4. **Event modes** — `src/backend/core/events/EventBus.ts` mode semantics and the
   `session/event` live channel.
5. **Prompt assembly** — section/context ordering, variable interpolation
   rules, tool admission and `toolOrder` (including the `<unlisted-tools>`
   rest marker), and the `system-prompt/assemble` waterfall hook.
6. **Turn sequence** — durable append order and live dispatch order in
   `AgentLoopService.runTurn` for the no-tool path. The order is
   `user/message` then `system/message`, and the `user/message` payload is the
   message object itself (not wrapped under `payload.message`).

Known scoped simplifications of this reference core (not part of the shipped
harness): contexts are appended to the rendered `system` string instead of
being exposed as a separate `renderContextSnapshot`; unresolved
`{{variable}}` references are left intact instead of throwing; and a
`tool_order` without `<unlisted-tools>` appends the rest instead of throwing.
These keep the benchmark fixtures small and are revisited only if the core is
promoted beyond a reference.

When upstream deepseek evolves (`upstream/deepseek/**`), treat it as
**reference-only**. Do not port its Python client or Node runtime internals into
this crate. Re-check only whether the durable event vocabulary
(`turn/*`, `step/*`, `*/message`, `tool/*`) or the JSON-RPC methods changed, and
update §2/§5 and the `serve` method set if so.

## 6. Tests and verification

Test authoring is owned by the Tester role; these files were added by the
SAA-2201 verification child and are folded into this change:

- `runtime-rs/tests/runtime_core.rs` — session sequence + restart recovery,
  memory/file store parity, transcript fold (including the `user/message`
  top-level payload shape), all five bus modes (including waterfall
  short-circuit), and prompt ordering/interpolation/tool filtering plus the
  `<unlisted-tools>` rest marker.
- `runtime-rs/tests/serve_roundtrip.rs` — `initialize` → `session/prompt` →
  `shutdown` JSON-RPC round trip and unknown-method handling.
- `bench/parity-session.mjs` — drives the Rust `serve` binary and replays the
  same events through `lib/esm` `SessionLogService`, asserting event shape and
  derived-transcript parity.

Rust tests run with the same toolchain as the build:

```bash
cd runtime-rs
cargo test
```

The crate is not part of the Node build graph, so the repository gates
(`npm run build`, `npm run build:plugins`, `npx tsc --noEmit`, `npm run lint`)
and the existing unit/integration suites stay runnable on machines without a
Rust toolchain.

## 7. Adoption criteria

Adopt (or promote to a native N-API `SessionLog`) only if:

- the turn becomes local-compute-bound rather than LLM-latency-bound;
- a single native binary distribution is required; or
- the Rust core still wins materially on the end-to-end turn path despite
  the O(1) `nextSeq` fix (SAA-2204).

Until then, retain the decaf-ts implementation. Re-run
`node bench/run-benchmarks.mjs` and compare against
`workdocs/benchmarks/SAA-2199/benchmark-results.json` before revisiting.
