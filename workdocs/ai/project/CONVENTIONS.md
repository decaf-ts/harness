# Coding Conventions

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

### 1. Naming Rules

| Item | Rule | Example | Evidence |
|------|------|---------|----------|
| Files | kebab-case under src/ui, src/frontend, plugins; PascalCase class files under src/backend/core, src/backend/server | harness-agent-chat.transport.ts / SessionLogService.ts | codegraph paths |
| Dirs | kebab-case | plugins/workspaces/src/ui/components/list/ | ls plugins/workspaces/src/ui/components/ |
| Functions/methods | camelCase | append, runTurn, streamWithFallback | src/backend/core/agent/AgentLoopService.ts:491, 699 |
| Types/interfaces | PascalCase; interfaces often prefixed I in plugin/UI model files | IHarnessSessionRow | plugins/workspaces/src/ui/components/list/harness-session-list.model.ts:32 |
| Constants/env vars | UPPER_SNAKE grouped as GROUP__KEY | HARNESS__PORT, PERSISTENCE__ADAPTER | .env.template |

### 2. Formatting and Linting

- Formatter: Prettier (.prettierrc)
- Linter: ESLint flat config (eslint.config.js); one no-restricted-imports block per folder (module boundaries), covered by tests/unit/structure/import-boundaries.test.ts
- Relevant enforced rules: per-folder import boundaries; `dcf-` class prefix (never `dsw-`); no hex/rgb literals (Tailwind tokens with dark: pair); styles via styleUrl only; dark mode = .dcf-palette-dark class (AGENTS.md Frontend hard rules)
- Run: npm run lint / lint-fix

### 3. Import and Module Conventions

- Per-folder import boundaries table (AGENTS.md Module boundaries; see STRUCTURE.md §3)
- Aliases: plugin entries @decaf-ts/harness-<id>/ui (and @harness/agent, @harness/stories/*, @harness/testing/* for what stays in src/ui); @decaf-ts/harness-core/ui/slots (plugins/core/src/ui/slots) for layouts and slots; @decaf-ts/harness/shared for shared contracts
- Harness components live in the plugin that owns them (plugins/<id>/src/ui), shared ones in plugins/core/src/ui; src/ui keeps only agent/, stories/ and testing/. Never import harness-ui/gen-ui/slots through @decaf-ts/for-angular library entries (stale node_modules build) (AGENTS.md Frontend hard rules)

### 4. Error and Logging Conventions

- All failures are BaseError subclasses from src/shared/errors.ts; never raw Error, never console.* (AGENTS.md Conventions)
- decaf service pattern: every public/protected service method takes trailing contextual args and resolves { log, ctx } via logCtx(...); services use core @service(...); @injectable/@inject only for non-service values (AGENTS.md Binding decisions 7-8)
- Durable session events are append-only; live notifications ride the EventBus; server republishes over SSE (AGENTS.md Conventions)
- LLM keys: ${credential:...} references resolve per request scope via the secret store and fail closed when unresolved; provider base URLs are redacted in logs (redactUrl) (src/backend/core/llm/LlmService.ts:1641-1686, 1610-1614)

### 5. Testing Conventions

- Test file rule: .test.ts suites under tests/unit + tests/integration; Angular unit specs (*.spec.ts) beside their source under src/frontend/src; never a *.spec.ts beside scripts under src/, bin/ or plugins/ (AGENTS.md Conventions)
- Mocking norm: real adapters preferred over mocks; reporting helpers from @decaf-ts/utils/tests (AGENTS.md Binding decision 13)
- Coverage expectation: global thresholds branches 60 / functions 81 / lines 79 / statements 77 (workdocs/reports/jest.coverage.config.cjs:32-39)

### 6. Evidence

- eslint.config.js; .prettierrc; tsconfig.json (strict, noImplicitAny, alwaysStrict, noImplicitOverride; target es2022)
- src/backend/core/agent/AgentLoopService.ts; src/backend/core/session/SessionLogService.ts; src/ui/.../harness-session-list.model.ts
- workdocs/reports/jest.coverage.config.cjs
