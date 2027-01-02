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
30 checks in 3 slices · 1 one-way door · 1 open, of which 1 blocks S2 until the spike answers it.

## Checks

### S1 - the sandbox is chosen by proof

**C1** - The spike record holds one entry each for network, file read, environment and module loading denial and for the endless loop stopped at 2 s and the memory fill stopped at 64 MB, each with the command and its output (AC 1, door 1)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in network "file read" environment "module loading" "2 s" "64 MB"; do grep -qi "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C2** - The spike record holds one entry each for `IsolatedVmCodeSandboxEvaluator` of `@decaf-ts/as-graph` and the harness `bwrap` runner, tried in the development server and in the packed desktop app, each with command and output (AC 2)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in IsolatedVmCodeSandboxEvaluator bwrap "development server" "packed desktop"; do grep -qi "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C3** - For `isolated-vm` the record states whether it loads under the desktop install (`--omit=optional --ignore-scripts`), on Node 22 and Node 24, and whether `--no-node-snapshot` is needed, with the command and output on each Node version (AC 3)
Proof: `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in "--omit=optional" "--ignore-scripts" "Node 22" "Node 24" "--no-node-snapshot"; do grep -qi -- "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

**C4** - The chosen sandbox is recorded as a decision in `workdocs/ai/specs/STATE.md`, and `CodeEvaluatorRunner` runs a code evaluator on the running Node version; the record holds a passing result on the server Node 22, the server Node 24 and the packed desktop `deb` (AC 4)
Proof: run ps-code-sandbox | ✓ [C4]
Proof: `test -s workdocs/ai/specs/STATE.md && grep -qi "code evaluator" workdocs/ai/specs/STATE.md && grep -Eqi "isolated-vm|bwrap" workdocs/ai/specs/STATE.md && for k in "Node 22" "Node 24" "deb"; do grep -qi -- "$k" workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md || exit 1; done`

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

**C18** - When the sandbox fails to start the result is `error` with a reason and the code is never run in the server process (AC 9, door 1)
Proof: run ps-code-sandbox | ✓ [C18]

**C19** - The code receives no API key, no token, no environment variable and no path of the harness: a sentinel secret and a sentinel variable set on the server cannot be read, and neither appears in the result or its reason (AC 10)
Proof: run ps-code | ✓ [C19]

**C20** - Code cannot reach the network: a fetch to a local HTTP listener receives zero requests and the result is `error` (door 1)
Proof: run ps-code | ✓ [C20]

**C21** - Code cannot read a file: an fs read of a fixture file fails and the result is `error` (door 1)
Proof: run ps-code | ✓ [C21]

**C22** - Code cannot load a module: `require` and dynamic `import` fail and the result is `error` (door 1)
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
| spike decisions (4) | denials and limits record C1 · candidate matrix C2 · desktop install Node 22 and 24 and snapshot C3 · platform results C4 | - |
| code entry (2) | Code type C5 · starting example C5 | - |
| concurrent completions (1) | own inputs C24 | - |
| limited device (1) | 403 C27 | - |
| also part of done (3) | en and pt texts C28 · structure test C29 · docs and PARITY C30 | - |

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
