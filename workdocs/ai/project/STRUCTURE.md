# Codebase Structure

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Top-Level Map

| Path | Purpose | Evidence |
|------|---------|----------|
| `src/shared/` | Pure TS contracts: BaseError hierarchy, Session/SessionEvent models + event-type registry, token/stats projections, @llmProvider decoration; no node:*/Nest/Angular imports | README layer table; eslint.config.js boundaries |
| `src/backend/core/` | Framework-free runtime: EventBus, HarnessRegistry, SessionLogService + folds, LLM seam, tools/prompt/agent loop, skills, AI plane (ai/, cost/), studio/ + workflow/ engines, agentic, interaction, schedule, scoping | README layer table; codegraph paths |
| `src/backend/plugins/` | Plugin manifest types (v2), PluginLoaderService, built-in bundles + contribution catalog | README layer table; src/backend/plugins/PluginLoaderService.ts:354 |
| `src/backend/server/` | for-nest layer: bootstrap.ts, module.ts, controllers/, services/, events/sse.ts | README layer table; codegraph paths |
| `src/backend/sdk/` | SDK JSON-RPC server/client (stdio); bootHarnessSdkRuntime reuses bootstrapHarnessServer | src/backend/sdk/server.ts:228-240, 375, 721-778 |
| `src/backend/acp/` | ACP JSON-RPC client (child process) over the SDK runtime | AGENTS.md module map; src/backend/acp/client.ts:114 |
| `src/backend/cli/` | harness command line (bin.ts entry; runtime.ts, headless.ts) | AGENTS.md module map; bin/harness.cjs |
| `src/ui/` | What belongs to no plugin: frozen `agent/`, Storybook `stories/` and test support `testing/` (`@harness/agent`, `@harness/stories/*`, `@harness/testing/*`); screens live in `plugins/<id>/src/ui` and the shared core plugin; slots live in `plugins/core/src/ui/slots` (@decaf-ts/harness-core/ui/slots) | AGENTS.md Frontend section; tsconfig.json aliases |
| `src/frontend/` | Angular app: shell, pages, harness-api.client.ts, harness-agent-chat.transport.ts, runtime/connection/sse-stream.ts, i18n en/pt | codegraph paths; src/frontend/tsconfig.json |
| `harness-plugin-sdk/` | npm workspace: thin adapter of the integrations plugin SDK + skills BundledSkillProvider | README:42; package.json workspaces |
| `plugins/` | 27 npm-workspace plugin packages (list in STACK.md §2b) | ls plugins/; scripts.build:plugins |
| `bin/` | harness.cjs, mmpm.cjs, server.cjs, init-env.mjs, patch-env.mjs, ng-serve.mjs, vite-runner.mjs, check-decaf-packages.cjs, release-workspaces.cjs, lib-sync.sh | ls bin/; package.json scripts |
| `tests/` | unit/, integration/, e2e/, parity/, fixtures/ | ls tests/; test scripts |
| `workdocs/` | Human docs (architecture.md, plugin-development.md), parity evidence, AI project docs | README:58-63; PARITY.md 4.2 |
| `.harness/` | Default fs-adapter data root (PERSISTENCE__ROOT=./.harness/data); per-model dirs named after tables | .env.template:45; ls .harness/data/fs/ |
| `Dockerfile` | ghcr.io/decaf-ts/harness image | package.json scripts.docker:* |

### 2. Entry Points

- Main: bin/harness.cjs (CLI) / bin/server.cjs -> startHarnessServer (src/backend/server/bootstrap.ts:1881)
- Secondary: bin/mmpm.cjs; src/backend/cli/ (bin.ts); SDK stdio: src/backend/sdk/server.ts:721 serveSdkStdio
- Selected via package.json bin + npm scripts (start, cli)

### 3. Module Boundaries

| Boundary | What belongs here | What must not be here |
|----------|-------------------|------------------------|
| src/shared/ | pure contracts | node:*, @nestjs/*, @angular/*, relative imports leaving the folder |
| src/backend/core/ | shared + external packages | other src/ folders, @decaf-ts/harness-* |
| src/backend/plugins/ | src/backend/core + src/shared | @nestjs/* |
| src/backend/server/ | src/backend/plugins + src/backend/core + src/shared | — |
| src/backend/sdk/ | src/backend/server + src/backend/plugins + src/backend/core + src/shared | — |
| src/backend/acp/ | src/backend/sdk + src/shared | — |
| src/backend/cli/ | src/backend/server + src/backend/sdk + src/backend/acp + src/shared | — |
| src/frontend/src/ | @decaf-ts/harness/shared, <plugin>/shared, <plugin>/ui, @decaf-ts/harness-plugin-sdk | deep src/ imports |
| src/ui/ | agent (frozen), stories and testing only | screens, imports via stale node_modules library entries |

Boundaries enforced by eslint.config.js no-restricted-imports (one block per folder),
covered by tests/unit/structure/import-boundaries.test.ts (AGENTS.md Module boundaries).

### 4. Naming and Organization Rules

- Files: kebab-case under src/ui, src/frontend, plugins (harness-agent-chat.transport.ts); PascalCase class files under src/backend/core, src/backend/server (SessionLogService.ts, bootstrap.ts)
- Dirs kebab-case; plugin packages named @decaf-ts/harness-<name>
- Aliases: @harness/agent, @harness/stories/*, @harness/testing/* (tsconfig.json), plugin entries @decaf-ts/harness-<id>/ui; slots: @decaf-ts/harness-core/ui/slots
- Tests: .test.ts under tests/; *.spec.ts beside Angular sources only (AGENTS.md Conventions)
- Build output (lib/, dist/, .angular/, angular-lib/, .codegraph, graphify-out) is never source: never document conventions from it

### 5. Evidence

- ls src/, plugins/, bin/, tests/ (2026-12-18)
- package.json (workspaces, bin, scripts)
- AGENTS.md (module map + module boundaries)
- tsconfig.json (aliases, strictness)
- .env.template:45
