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
3. `CodeEvaluatorRunner` (door 1) - runs the code in an `isolated-vm` isolate in a child process or refuses.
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

- The sandbox carrier is `isolated-vm` 6.2.0 (owner decision 2027-01-02, AD-214): `CodeEvaluatorRunner` starts a small child script that calls `isolated-vm` directly, passes only JSON strings into the isolate, starts it with `--no-node-snapshot` and an empty environment, and keeps the 2 s / 64 MB / 1 MB / 4 kB limits of door 1. The `isolated-vm` and `node-gyp-build` tarballs are pinned by SHA-512 and installed through the harness installer (`ctx.installer`) when the plugin is turned on; nothing is installed while it is off, and while not ready or after a failed install the evaluator answers `error` with a reason and never falls back to `node:vm` or the server process. The old Bubblewrap/`prlimit`/`node:vm` runner is removed.

- The sandbox itself is chosen by the spike of S1 and recorded in `STATE.md`.

## Criteria

### S1: the sandbox is chosen by proof (P1)

A spike decides before any feature code. The evaluator must work on every platform we ship: the server on Node 22 and 24, and the desktop `deb`, the only Tauri target (`desktop/src-tauri/tauri.conf.json:26`), with Node 24.24.0 (`desktop/runtime.json:3`).

Owner decision 2027-01-02 (AD-214): the carrier is **`isolated-vm` 6.2.0**, run directly by a small child script (not the `@decaf-ts/as-graph` class). The pinned `isolated-vm@6.2.0` and `node-gyp-build@4.8.4` tarballs are checked by SHA-512 and installed into `externals` through the harness installer when the plugin is turned on, modelled on `plugins/voice/src/backend/install/plans.ts`. The earlier Bubblewrap/`prlimit`/`node:vm` candidate is removed; `bwrap` stays only the fallback recorded here so the decision has its comparison.

What was settled by trial (`spike.md`):

- the package is `isolated-vm` 6.2.0 with prebuilt binaries for Node 22 and 24 (`linux-x64`, `linux-arm64`, `darwin-arm64`, `win32-x64`); no install script runs because the tarballs are unpacked by the installer, and the desktop server lock is unchanged (the packages live in `externals`, not in `package.json`);
- `--no-node-snapshot` is passed to the child; Node `--permission` works when paired with `--allow-addons` and `--allow-fs-read` for the sandbox folder (plus `/etc/alpine-release` for `node-gyp-build`), and is kept;
- the isolate denies network, file access, environment and module loading; the child has an empty environment; the isolate memory limit (set so user allocations stop at 64 MB, typed arrays/`ArrayBuffer`s included) stops a memory fill and the 2 s wall timer stops an endless loop;
- the old `as-graph` root and its `acorn`/`typescript` dev dependencies are not used, so no other repository release waits.

Risks left as platform limits: `isolated-vm` 6.2.0 ships no `darwin-x64` or `win32-arm64` prebuild, and a build from source would need an install script the installer never runs (such a platform fails the install `verify` and answers `error`). The desktop `deb` pack run was not re-executed in this round; the pinned Node 24.24.0 target is the same Node major as the tested server Node 24 and the prebuild is in the package.

**Acceptance Criteria**

1. WHEN a candidate is tried THEN the spike SHALL record, with the command and its output, whether it denies network, file read, environment and module loading, and stops an endless loop and a memory fill at the limits of door 1
2. The spike SHALL record the chosen `isolated-vm` direct-child runner and the removed `bwrap` runner, what ran in the development server and the status of the packed desktop app
3. The spike SHALL record for `isolated-vm` whether it loads on Node 22 and Node 24, its desktop install (`--omit=optional --ignore-scripts`) status, and whether `--no-node-snapshot` is needed, with commands and outputs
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
- closed (owner, 2027-01-02, AD-214): the mechanism is `isolated-vm` 6.2.0 installed through the harness installer when the plugin is turned on; the `bwrap`/`prlimit`/`node:vm` runner is removed.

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
- `isolated-vm` 6.2.0 package from npm (`package.json`, `isolated-vm.js`, `prebuilds/`, `README.md`) and `node_modules/@decaf-ts/as-graph/lib/esm/engine/execution/IsolatedVmCodeSandboxEvaluator.js` - isolate handling reference only, not used as a class
