# Codebase Structure

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Top-Level Map

| Path | Purpose | Evidence |
|------|---------|----------|
| `src/shared/` | Pure TS contracts: BaseError hierarchy, Session/SessionEvent models + event-type registry, token/stats projections, @llmProvider decoration; no node:*/Nest/Angular imports | README layer table; eslint.config.js boundaries |
| `src/core/` | Framework-free runtime: EventBus, HarnessRegistry, SessionLogService + folds, LLM seam, tools/prompt/agent loop, skills, AI plane (ai/, cost/), studio/ + workflow/ engines, agentic, interaction, schedule, scoping | README layer table; codegraph paths |
| `src/plugins/` | Plugin manifest types (v2), PluginLoaderService, built-in bundles + contribution catalog | README layer table; src/plugins/PluginLoaderService.ts:354 |
| `src/server/` | for-nest layer: bootstrap.ts, module.ts, controllers/, services/, events/sse.ts | README layer table; codegraph paths |
| `src/sdk/` | SDK JSON-RPC server/client (stdio); bootHarnessSdkRuntime reuses bootstrapHarnessServer | src/sdk/server.ts:228-240, 375, 721-778 |
| `src/acp/` | ACP JSON-RPC client (child process) over the SDK runtime | AGENTS.md module map; src/acp/client.ts:114 |
| `src/cli/` | harness command line (bin.ts entry; runtime.ts, headless.ts) | AGENTS.md module map; bin/harness.cjs |
| `src/ui/` | Harness-owned UI areas (harness/, gen-ui/, slots/, agent/) via aliases @harness/ui, @harness/gen-ui, @harness/slots | AGENTS.md Frontend section; tsconfig.json aliases |
| `src/frontend/` | Angular app: shell, pages, harness-api.client.ts, harness-agent-chat.transport.ts, runtime/connection/sse-stream.ts, i18n en/pt | codegraph paths; src/frontend/tsconfig.json |
| `harness-plugin-sdk/` | npm workspace: thin adapter of the integrations plugin SDK + skills BundledSkillProvider | README:42; package.json workspaces |
| `plugins/` | 26 npm-workspace plugin packages (list in STACK.md §2b) | ls plugins/; scripts.build:plugins |
| `bin/` | harness.cjs, mmpm.cjs, server.cjs, init-env.mjs, patch-env.mjs, ng-serve.mjs, vite-runner.mjs, check-decaf-packages.cjs, release-workspaces.cjs, lib-sync.sh | ls bin/; package.json scripts |
| `tests/` | unit/, integration/, e2e/, parity/, fixtures/ | ls tests/; test scripts |
| `workdocs/` | Human docs (architecture.md, plugin-development.md), parity evidence, AI project docs | README:58-63; PARITY.md 4.2 |
| `.harness/` | Default fs-adapter data root (PERSISTENCE__ROOT=./.harness/data); per-model dirs named after tables | .env.template:427; ls .harness/data/fs/ |
| `Dockerfile` | ghcr.io/decaf-ts/harness image | package.json scripts.docker:* |

### 2. Entry Points

- Main: bin/harness.cjs (CLI) / bin/server.cjs -> startHarnessServer (src/server/bootstrap.ts:1881)
- Secondary: bin/mmpm.cjs; src/cli/ (bin.ts); SDK stdio: src/sdk/server.ts:721 serveSdkStdio
- Selected via package.json bin + npm scripts (start, cli)

### 3. Module Boundaries

| Boundary | What belongs here | What must not be here |
|----------|-------------------|------------------------|
| src/shared/ | pure contracts | node:*, @nestjs/*, @angular/*, relative imports leaving the folder |
| src/core/ | shared + external packages | other src/ folders, @decaf-ts/harness-* |
| src/plugins/ | src/core + src/shared | @nestjs/* |
| src/server/ | src/plugins + src/core + src/shared | — |
| src/sdk/ | src/server + src/plugins + src/core + src/shared | — |
| src/acp/ | src/sdk + src/shared | — |
| src/cli/ | src/server + src/sdk + src/acp + src/shared | — |
| src/frontend/src/ | @decaf-ts/harness/shared, <plugin>/shared, <plugin>/ui, @decaf-ts/harness-plugin-sdk | deep src/ imports |
| src/ui/ | harness/gen-ui/slots component sources (owner copy) | imports via stale node_modules library entries |

Boundaries enforced by eslint.config.js no-restricted-imports (one block per folder),
covered by tests/unit/structure/import-boundaries.test.ts (AGENTS.md Module boundaries).

### 4. Naming and Organization Rules

- Files: kebab-case under src/ui, src/frontend, plugins (harness-agent-chat.transport.ts); PascalCase class files under src/core, src/server (SessionLogService.ts, bootstrap.ts)
- Dirs kebab-case; plugin packages named @decaf-ts/harness-<name>
- Aliases: @harness/ui, @harness/gen-ui, @harness/slots (tsconfig.json)
- Tests: .test.ts under tests/; *.spec.ts beside Angular sources only (AGENTS.md Conventions)
- Build output (lib/, dist/, .angular/, angular-lib/, .codegraph, graphify-out) is never source: never document conventions from it

### 5. Evidence

- ls src/, plugins/, bin/, tests/ (2026-12-18)
- package.json (workspaces, bin, scripts)
- AGENTS.md (module map + module boundaries)
- tsconfig.json (aliases, strictness)
- .env.template:427
