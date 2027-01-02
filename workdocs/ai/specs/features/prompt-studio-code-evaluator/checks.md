# Prompt Studio 7: code evaluator and sandbox checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-code: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts --reporter=verbose`
Run ps-code-sandbox: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts plugins/prompt-studio/tests/unit/code-evaluator.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-code-evaluator/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark, run with `--reporter=verbose`. The frontend runner takes only include globs, so those proofs
are judged by exit code. Backend tests boot the real server and speak HTTP to it. S1 is a spike:
its proofs read the record `workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md`
written with the command and output of each trial. The Promptmetheus captures are functional
reference only (AD-206); no check compares a screenshot.
38 checks in 3 slices · 1 one-way door · S1 answered by owner decision 2027-01-02 (AD-214).
Fix round after the Verifier (2027-01-02): checks C31-C38 were appended for the findings.
Review round (2027-01-02): the isolated-vm child is wrapped by Bubblewrap on Linux again
(filesystem, process and network namespaces when the host allows the cut), with prlimit and a
resident-memory watchdog; C2-C4, C31-C34 and C38 state what was actually verified and what stayed
unverified.

## Checks

### S1 - the sandbox is chosen by proof

**C1** - The spike record holds one entry each for network, file read, environment and module loading denial and for the endless loop stopped at 2 s and the memory fill stopped at 64 MB, each with the command and its output (AC 1, door 1)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in network "file read" environment "module loading" "2 s" "64 MB"; do grep -qi "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C2** - The spike record holds one entry each for the chosen `isolated-vm` direct-child runner (not the `@decaf-ts/as-graph` `IsolatedVmCodeSandboxEvaluator` class) and the `bwrap` runner it is wrapped by on Linux, with what ran in the development server and the packed desktop status marked unverified where it was not run (AC 2)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in IsolatedVmCodeSandboxEvaluator bwrap "development server" "packed desktop" unverified; do grep -qi "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C3** - For `isolated-vm` the record states its desktop install (`--omit=optional --ignore-scripts`) status (the packed desktop app was not run and is marked unverified), that the pinned packages load on Node 22 and Node 24, and that the child passes `--no-node-snapshot`, with commands and outputs on each Node version (AC 3)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in "--omit=optional" "--ignore-scripts" "Node 22" "Node 24" "--no-node-snapshot" "packed desktop" unverified; do grep -qi -- "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C4** - The chosen sandbox is recorded as a decision in `workdocs/ai/specs/STATE.md`, and `CodeEvaluatorRunner` runs a code evaluator on the running Node version; the record holds a passing result on the server Node 22 and the server Node 24, and states that the packed desktop `deb` was not run (unverified) (AC 4)
Proof: run ps-code-sandbox | ✓ [C4]
Proof: `test -s workdocs/ai/specs/STATE.md && grep -qi "code evaluator" workdocs/ai/specs/STATE.md && grep -q "isolated-vm" workdocs/ai/specs/STATE.md && for k in "Node 22" "Node 24" "deb" "not run" unverified; do grep -qi -- "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

### S2 - writing and running code checks

**C5** - The evaluator type list offers "Code"; choosing it shows a code editor (`ngx-decaf-harness-text-editor`) with a starting example of `function evaluate({ output, variables, sent })` (AC 5)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'`

**C6** - Saving a code evaluator with 20000 characters of code stores it; 20001 characters answers `400` and stores nothing (AC 6)
Proof: run ps-code | ✓ [C6]

**C7** - Saving code that does not parse as a JavaScript function answers `400` and stores nothing (AC 6)
Proof: run ps-code | ✓ [C7]

**C8** - `POST /prompt-studio/prompts/:id/evaluators` with `kind: "code"` and `config: { code }` answers `201` and the evaluator is listed with kind `code` (Surface)
Proof: run ps-code | ✓ [C8]

**C9** - When a completion reaches `done` each enabled code evaluator runs once and alone with input `{ output, variables, sent }` holding the completion's output, its frozen variables and its frozen sent messages; a disabled code evaluator is not run (AC 7)
Proof: run ps-code | ✓ [C9]

**C10** - A code evaluator returning `true` or `{ passed: true }` stores result `passed`, and returning `false` or `{ passed: false }` stores result `failed` (AC 8)
Proof: run ps-code | ✓ [C10]

**C11** - A code evaluator returning `{ passed: true, score: 0.75, reason: "ok" }` stores result `passed` with `score` 0.75 and `reason` `"ok"` (door 1)
Proof: run ps-code | ✓ [C11]

**C12** - A function that throws yields result `error` with the thrown message as its reason (AC 9)
Proof: run ps-code | ✓ [C12]

**C13** - A function returning another shape (`undefined`, `null`, a number, a string, or an object without a boolean `passed`) yields result `error` (AC 9)
Proof: run ps-code | ✓ [C13]

**C14** - Code that never returns (endless loop) is stopped at 2 s wall time and yields result `error` (AC 9, door 1)
Proof: run ps-code-sandbox | ✓ [C14]

**C15** - Code that allocates past 64 MB is stopped and yields result `error` (AC 9, door 1)
Proof: run ps-code-sandbox | ✓ [C15]

**C16** - An input whose JSON text is over 1 MB yields result `error` without running the code (door 1)
Proof: run ps-code-sandbox | ✓ [C16]

**C17** - A result reason longer than 4 kB is stored cut to at most 4096 bytes (AC 9, door 1)
Proof: run ps-code-sandbox | ✓ [C17]

**C18** - When the sandbox is unavailable (no installer attached or a failed sandbox install) the result is `error` with a reason and the code is never run in the server process or in `node:vm` (AC 9, door 1)
Proof: run ps-code-sandbox | ✓ [C18]

**C19** - The code receives no API key, no token, no environment variable and no path of the harness: a sentinel secret and a sentinel variable set on the server cannot be read in the isolate, and neither appears in the result or its reason (AC 10)
Proof: run ps-code | ✓ [C19]

**C20** - Code cannot reach the network: a fetch to a local HTTP listener receives zero requests and the result is `error` (isolate has no `fetch`; a constructor escape throws) (door 1)
Proof: run ps-code | ✓ [C20]

**C21** - Code cannot read a file: an fs read of a fixture file fails and the result is `error` (isolate has no `require` or `process`) (door 1)
Proof: run ps-code | ✓ [C21]

**C22** - Code cannot load a module: `require` and dynamic `import` fail and the result is `error` (isolate has no module loader) (door 1)
Proof: run ps-code | ✓ [C22]

**C23** - `CodeEvaluatorRunner.run(code, input)` answers `{ status, score?, reason? }` with `status` one of `passed`, `failed` or `error`, and a code configuring `{ passed: false, reason: "nope" }` yields `failed` with reason `"nope"` (door 1)
Proof: run ps-code-sandbox | ✓ [C23]

**C24** - Two completions of the same prompt reaching `done` at the same time each run their own code evaluators with their own `output`, `variables` and `sent`, and no stored result carries the other completion's input (concurrency)
Proof: run ps-code-sandbox | ✓ [C24]

**C25** - Importing a project file with a code evaluator stores it with `enabled: false` and the import answer says the code evaluator was imported turned off (AC 11)
Proof: run ps-code | ✓ [C25]

**C26** - Turning on an imported code evaluator in the evaluator list first shows a confirmation holding its code; cancelling leaves it off and confirming sends `enabled: true` (AC 12)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'`

**C27** - The evaluator routes of spec 5 taking `kind: "code"` answer `403` to an admitted `limited` remote device (AC 13)
Proof: run ps-code | ✓ [C27]

### S3 - also part of done

**C28** - Every new Prompt Studio text key exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

**C29** - Every new component, panel, layout and tag keeps the plugin structure contract: component READMEs, en and pt texts, `theme.ts`, and no new entry in the pending table (Also part of done)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

**C30** - The evaluator form README and `harness-ui-components` name the code type, and `PARITY.md` records the code evaluator runner (Also part of done)
Proof: `test -s plugins/prompt-studio/src/ui/components/evaluator-form/README.md && grep -qi "code" workdocs/ai/skills/harness-ui-components/SKILL.md && grep -qi "code evaluator" PARITY.md`

**C31** - Code that allocates typed arrays (ArrayBuffers), WebAssembly.Memory, resizable `ArrayBuffer` or growable `SharedArrayBuffer` past 64 MB is stopped with result `error` — the isolate memory limit (60 MB) covers the JavaScript heap and typed-array allocations so user allocations stop at 64 MB, `--jitless` removes WebAssembly, resizable/growable backing stores are not counted by the isolate limit and the 64 MB budget is on memory actually used (resident), enforced by the host: after printing its answer the child waits for standard input to end, on Linux the parent reads its high-water resident memory (`VmHWM` in `/proc/<pid>/status`) before letting it exit and rejects growth past 64 MB over its pre-run `VmRSS` baseline (where the host cannot read `VmHWM` the child's own `process.resourceUsage().maxRSS` readings before and after the check are compared the same way), plus the parent's resident-memory watchdog kills past baseline + 64 MB (`prlimit --data=120 MB` stays on Linux; a failed probe answers `error` instead of running without the bound); reserved untouched pages cost no RAM and are not counted, and there is no in-isolate constructor guard: 64 MB, 80 MB and a loop of 100 MB typed arrays answer `error` quickly, a 40 MB one answers `passed`, four parallel fills each answer `error`, the three allocation kinds and the report's guard-bypass shapes (resize, grow, transfer/`transferToFixedLength`, `prototype.constructor`, accessor and Proxy options) filled at 100 MB and 65 MB answer `error` on both the Bubblewrap+prlimit path and the watchdog-only path with the watchdog blind (independent of sampling timing), probe failure answers `error`, and the runner keeps working (door 1, AC 9)
Proof: run ps-code-sandbox | ✓ [C31]

**C32** - The isolate exposes no host process, environment, file system or harness path: constructor escapes to `process.env` or `process.getBuiltinModule("fs")` throw inside the isolate, `typeof process` is `undefined`, its result and reason carry no path of the harness or `/proc`, and the `import('x').catch(...)` escape exposes no host process (this fails under `node:vm`) (AC 10, door 1)
Proof: run ps-code-sandbox | ✓ [C32]

**C33** - The isolate cannot start processes or workers: `require`, `process.getBuiltinModule` and worker attempts throw, a fork-bomb loop spawns nothing, the `import('x').catch(...)` escape exposes no host process (this fails under `node:vm`) and the runner keeps working (AC 10, door 1)
Proof: run ps-code-sandbox | ✓ [C33]

**C34** - A failed or missing sandbox install never falls back to `node:vm` or the server process: the runner registers the pinned plan through the host installer, uses no `node:vm`, never retries a failed install on every run, never starts an install on a platform without a prebuilt binary, and a failed install answers `error` with the reason while an escape attack writes no host marker; the isolate itself (C15, C19-C22, C31-C33) is the security boundary (door 1)
Proof: run ps-code-sandbox | ✓ [C34]
Proof: `! grep -q 'from "node:vm"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--no-node-snapshot"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--permission"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--allow-addons"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q 'isolated-vm' plugins/prompt-studio/src/backend/services/CodeEvaluatorChild.ts`

**C35** - The concurrency bound holds across `stop()` and `activate()`: a 12-run burst after stop and activate never has more than the configured number of live sandbox processes (door 1)
Proof: run ps-code-sandbox | ✓ [C35]

**C36** - Enabling a code evaluator requires explicit confirmation: `PATCH { enabled: true }` of a code evaluator answers `400` without `confirmCode: true` and without `baseUpdatedAt`, answers `409` when the code changed after the confirmed row and stays off, turns on `200` with both matching, disabling needs no confirmation, and the evaluator list sends both and reloads the row after `409` (AC 12)
Proof: run ps-code | ✓ [C36]
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'`

**C37** - Cancelling a completion while its code evaluation runs answers `409` (`done`), the evaluation finishes and stores its result, and the server stays up (AC 7)
Proof: run ps-code-sandbox | ✓ [C37]

**C38** - The runner module header states the `isolated-vm` isolate is the security boundary and never says it is not one; the child gets `--no-node-snapshot`, `--jitless`, `--permission`, `--allow-addons` and an empty environment with the real sandbox folder path; on Linux it runs inside Bubblewrap (network namespace first, retried without it when that cut fails and tried again after `activate()`, while `isolation()` reports only what a run proved and answers `{ bwrap: false, networkIsolated: false }` before the first run) with read-only mounts of Node, its libraries and the sandbox folder (the child source runs inline through `--input-type=module -e`, stripped of types in the parent when only `.ts` source is present) and `prlimit --data=120 MB --nofile=64`, with a resident-memory watchdog in every path that fails closed when its probe fails (no go line sent; mid-run failure kills the child and answers `error`) and the host reads the child's peak resident memory after the check (parent `VmHWM` from `/proc` on Linux while the child waits for standard input to end, else the child's own `process.resourceUsage().maxRSS` readings before and after the check) and rejects growth past 64 MB (the 64 MB budget is on memory actually used); the child passes only a JSON string into the isolate and runs `isolated-vm` directly (AC 10, door 1)
Proof: `grep -q "isolate is the security boundary" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && ! grep -qi "NOT a security boundary" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--no-node-snapshot"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--jitless"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--permission"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--allow-addons"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--unshare-net"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q '"--remount-ro"' plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q "prlimit" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q "WATCHDOG_INTERVAL_MS" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q "env: {}" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -q "ExternalCopy" plugins/prompt-studio/src/backend/services/CodeEvaluatorChild.ts && grep -q 'isolated-vm' plugins/prompt-studio/src/backend/services/CodeEvaluatorChild.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| door 1, runner contract (13) | evaluate signature C9 · boolean return C10 · object return C11 · run result shape C23 · 2 s wall C14 · 64 MB C15 · 1 MB input C16 · 4 kB reason C17 · no network C20 · no file C21 · no environment C19 · no module loading C22 · sandbox start failure C18 | - |
| boolean results (4) | `true` C10 · `{ passed: true }` C10 · `false` C10 · `{ passed: false }` C10 | - |
| result fields (2) | score C11 · reason C11 | - |
| error causes (4) | throws C12 · other shape C13 · limit passed C14 · sandbox fails to start C18 | - |
| limits (4) | wall 2 s C14 · memory 64 MB C15 · input 1 MB C16 · reason 4 kB C17 | - |
| isolation (4) | network C20 · file C21 · environment C19 · module loading C22 | - |
| secrets denied (4) | key C19 · token C19 · environment variable C19 · harness path C19 | - |
| evaluator kind code (3) | create and list C8 · length 400 C6 · parse 400 C7 | - |
| imported code evaluator (2) | arrives off C25 · answer says so C25 | - |
| imported enable confirmation (2) | shows code C26 · asks before on C26 | - |
| spike decisions (4) | denials and limits record C1 · chosen isolated-vm and removed bwrap record C2 · desktop install status and Node 22/24 snapshot C3 · platform results C4 | - |
| code entry (2) | Code type C5 · starting example C5 | - |
| concurrent completions (1) | own inputs C24 | - |
| limited device (1) | 403 C27 | - |
| also part of done (3) | en and pt texts C28 · structure test C29 · docs and PARITY C30 | - |
| hardened sandbox (8) | isolate memory incl. typed arrays C31 · no host process/environment/file C32 · no process or worker C33 · failed/missing install never falls back C34 · bound across stop/activate C35 · enable confirmation C36 · cancel during evaluation C37 · header and flags C38 | - |

## Swept

- validation: C6, C7, C16, C17, C27
- failure modes: C12, C13, C14, C15, C18
- idempotency: n/a - each completion runs each enabled code evaluator once, as spec 5 runs the other evaluators; there is no retry key or dedup
- authorization: C27
- concurrency: C24
- data lifecycle: existing - the evaluator config is a version owned by spec 5 and an executed version never changes (Prompt Studio 1 checks)
- dependency failure: C18
- state transitions: C10, C12, C13, C25, C26
- observability: n/a - no logging or metric is required; the result status and reason stored on the completion are proven by C23

## Handoff

- **Settled mid-build:** none
- **Dispatched:** claudep implementer ps-s7-build (S1 and Build); independent Verifier (with real-app walk)
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** 2027-01-02 on the built client served by `desktop/server/start.mjs` with temporary `HARNESS__HOME`/`PERSISTENCE__ROOT` and `HARNESS__LLM__PROVIDER=mock` (local page port 17480, server stopped by its process group only): created `Prompt 1`, opened Evaluators, Add New -> Type listed 13 kinds with Code -> the code field showed the editable example; typed `return String(output).includes("yes")`, saved -> row `Walks check`, `Version (v1)`, `Code`, `JavaScript check`; typed `Say yes please`, picked `mock-model`, Generate -> completion `Mock response: Say yes please` showed evaluation `Code: Walks check · JavaScript check · PASSED` (`data-status="passed"`); Cancel with unsaved code opened `Discard changes?`, Keep Editing kept `return false;`, and browser Back was cancelled by the same question keeping the typed code; edited code to `return false;` (v2), saved, Generates showed `FAILED` next to the first `PASSED`; reloaded the page, opened Edit and saw `return false;`, `Version (v2)`, `EXECUTED`; edited to `throw new Error("walk boom");` (v3), Generate showed `ERROR · walk boom` next to `FAILED` and `PASSED`; toggling a code evaluator on showed `Turn on code evaluator` holding its code, Cancel left it off and Turn On kept it on; importing a project file with an enabled code evaluator reported `Code evaluators imported turned off ...: Imported code check` and the imported prompt's evaluator arrived unchecked, whose toggle showed its code before turning on; dark palette (`dcf-palette-dark`) rendered light text and One Dark tokens on the dark editor, and at 390 px no horizontal overflow (`scrollWidth 390`, dialog 358 wide, code field 316 wide, overflow false). Console errors were the pre-existing `/api/voice/settings` 404 and favicon 404 only (voice plugin off in this boot). No screenshot kept (AD-206); the 390 px dark screenshot was opened and deleted.
- **Walked (fix round after the Verifier, 2027-01-02):** the HIGH findings walked in the real built server (`node bin/harness.cjs web` from the built `lib/` and rebuilt plugin dist, temporary `HARNESS__HOME`/`PERSISTENCE__ROOT`, `HARNESS__LLM__PROVIDER=mock`, `HARNESS__AUTH__TOKEN`, port 3098; the user's desktop app and port 17480 were not touched; own server stopped by its pid). Created project `Walk fix1`, prompt `Walk prompt`, configured mock/mock-model, five code evaluators, one completion `done`: `Memory fill` answered `error` `Array buffer allocation failed` (the 100 MB typed-array loop held nothing), `Escape write` `passed` with host marker `exists false`, `Escape spawn` `passed` with no `SPAWNED` output (child process refused), `Escape network` `passed` with listener requests `0`, `Escape read` `passed` with no `READ` output; prompt read `200` after and all five evaluators stayed enabled. Confirmation flow walked on the same server: disabling `200`, enabling a code evaluator without `confirmCode` `400`, another tab changing its code `200`, enabling with the stale `baseUpdatedAt` `409`, enabling with `confirmCode: true` and the fresh `baseUpdatedAt` `200` with `enabled true` and the new code. The UI confirmation and stale reload are proven by the evaluator-list specs (C26, C36).
