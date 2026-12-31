# Prompt Studio 7 of 7: code evaluator and sandbox

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

A rule that text, length, number, regex, keys or a judge cannot express, such as "the total in the
JSON equals the sum of its lines", cannot be checked. Running a person's or an imported code inside the
server process would give it the server's keys and files.

After this spec a person writes a small JavaScript function as an evaluator, and it runs where it can
reach nothing else.

## Shape

This reuses the evaluator list, versions and results of spec 5. Only the runner is new, behind one
contract, so that the sandbox choice changes no caller. The limits are tested from `tests/`.

1. Code evaluator save -> `PromptStudioController` (exists) - `code` config.
2. A completion reaches `done` -> `PromptRunService` (exists) - hands input and code to the runner.
3. `CodeEvaluatorRunner` (door 1) - runs in the sandbox or refuses.
4. out: `passed`, `failed` or `error` on the completion.

```mermaid
flowchart LR
    C[1. PromptStudioController] --> R[2. PromptRunService]
    R --> X[3. CodeEvaluatorRunner]
    X --> O[4. result]
    X -- sandbox fails --> E[4. error]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | evaluator kind `code` appears |
| stored data | nothing to migrate |
| readers | import of spec 6 may bring code: it arrives turned off |

```mermaid
erDiagram
    PromptStudioEvaluator ||--o{ PromptStudioVersion : "owns code"
```

New: nothing - a new kind in an existing table.

Uses, built earlier: evaluator list and form (spec 5). The code field is `ngx-decaf-harness-text-editor`.

## Surface

None - the evaluator routes of spec 5 take `kind: "code"`; their statuses do not change.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Runner contract | `code` is the body of `function evaluate({ output, variables, sent })` returning `boolean` or `{ passed, score?, reason? }`; `CodeEvaluatorRunner.run(code, input): Promise<{ status: "passed"\|"failed"\|"error"; score?; reason? }>`; limits 2 s wall time, 64 MB, 1 MB input, 4 kB reason; no network, no file, no environment, no module loading; if the sandbox fails to start the answer is `error`, never a run outside it | the in-process `node:vm` or `new Function`: not a security boundary; several languages: one is enough for parity with a feature the reference does not ship |

- The sandbox itself is chosen by the spike of S1 and recorded in `STATE.md`.

## Criteria

### S1: the sandbox is chosen by proof (P1)

A spike decides before any feature code. The evaluator must work on every platform we ship: the server on Node 22 and 24, and the desktop `deb`, the only Tauri target (`desktop/src-tauri/tauri.conf.json:26`), with Node 24.24.0 (`desktop/runtime.json:3`).

Order of trial: `isolated-vm` first, `bwrap` only if it fails.

- `IsolatedVmCodeSandboxEvaluator` is exported by the root of `@decaf-ts/as-graph` (`lib/cjs/engine/index.cjs:59`). That root fails to load today with "Cannot find module 'isolated-vm'"; the harness imports only `./shared`. The evaluator also requires `acorn`, `acorn-walk` and `typescript` (`lib/cjs/engine/execution/IsolatedVmCodeSandboxEvaluator.cjs:89-91`), which `as-graph` lists only in `devDependencies`, and the root loads every node. The spike must prove that the root loads in the packed desktop, else `as-graph` needs a subpath export or a dependency change.
- `isolated-vm` 6.2.0 declares Node 22 or later and ships binaries for Node 22 and 24 in its package, loaded by `node-gyp-build` at require time, so `--ignore-scripts` should not matter. It must be a normal dependency in the desktop lock, because the desktop omits optional ones.
- Proposed: run the evaluator in a child process started with `execArgv: ["--no-node-snapshot"]`. No server launcher changes, and a timeout kills the process.

Risks the spike settles:

- no `isolated-vm` binary for macOS x64 or Windows arm64 in 6.2.0; a build from source would need the install script.
- `bwrap` is Linux only, so it can only be a Linux fallback and cannot serve the planned `desktop-windows` spec.
- the desktop server lock has no `acorn` and no `typescript` entry, so both must become dependencies.
- any change in `as-graph` waits for a release of another repository.

**Acceptance Criteria**

1. WHEN a candidate is tried THEN the spike SHALL record, with the command and its output, whether it denies network, file read, environment and module loading, and stops an endless loop and a memory fill at the limits of door 1
2. The spike SHALL try `isolated-vm` through `@decaf-ts/as-graph` and the harness `bwrap` runner, in the development server and in the packed desktop app
3. The spike SHALL record for `isolated-vm` whether it loads with the desktop install (`--omit=optional --ignore-scripts`, `desktop/runtime.json:10`), on Node 22 and 24, and whether `--no-node-snapshot` is needed
4. The chosen sandbox SHALL run a code evaluator on every platform we ship: the server on Node 22 and 24 and the desktop `deb`

### S2: writing and running code checks (P1)

A person writes a check and sees its result.

**Acceptance Criteria**

5. WHEN a person picks the type "Code" THEN the system SHALL show a code editor with a starting example of the function
6. IF the code is over 20000 characters or does not parse THEN the system SHALL answer `400`
7. WHEN a completion reaches `done` THEN the system SHALL run each enabled code evaluator alone, with `output`, the frozen `variables` and `sent`
8. WHEN the function returns `true` or `passed: true` THEN the result SHALL be `passed`; `false` or `passed: false` SHALL be `failed`
9. IF the function throws, returns another shape, passes a limit or the sandbox fails to start THEN the result SHALL be `error` with a reason of at most 4 kB
10. The system SHALL give the code no key, no token, no environment variable and no path of the harness
11. WHEN a project file with a code evaluator is imported THEN the system SHALL import it turned off and say so
12. WHEN a person turns on an imported code evaluator THEN the system SHALL show its code and ask confirmation
13. IF a request comes from a limited remote device THEN the system SHALL answer `403`

## Out of scope

| Excluded | Why |
| --- | --- |
| Python or other languages | not asked |
| installing packages inside the sandbox | no network and no module loading |
| code as a prompt block or tool | not in the reference |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| language | JavaScript | the harness runtime | n |
| limits | 2 s, 64 MB | enough for a check over one answer | n |

**Open questions:**
- open: which mechanism: `isolated-vm` or `bwrap`? S1 answers it by proof. `isolated-vm` is not installed here and is native; the `bwrap` runner is a Linux plugin, off by default, and the analysis says ordinary profiles do not isolate the network.

## Differences from the source

None - the reference ships no code evaluator; adding it is an owner decision.

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | new runner service |
| `security-check` | untrusted code execution |
| `harness-ui-components` | code editor in the dialog |
| `decaf-angular-testing` | component specs |
| `typescript` | runner contract |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - decision 4 and "To prove in the code evaluator spec"
- `src/backend/core/tools/SandboxPolicy.ts:604-605` and `plugins/sandbox-bwrap` - candidate runner
- `isolated-vm` 6.2.0 package from npm (`package.json`, `isolated-vm.js`, `prebuilds/`, `README.md`) and `node_modules/@decaf-ts/as-graph/lib/cjs` - candidate evaluator
