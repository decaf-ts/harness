# Technology Stack

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

## Core Sections (Required)

### 1. Runtime Summary

| Area | Value | Evidence |
|------|-------|----------|
| Primary language | TypeScript (strict mode) | [tsconfig.json](file:///home/demerson/development/pdm/harness/tsconfig.json) |
| Runtime + version | Node.js >= 20, npm >= 10 | `engines` in [package.json](file:///home/demerson/development/pdm/harness/package.json) |
| Package manager | npm with npm workspaces (`harness-plugin-sdk`, `plugins/*`) | package.json `workspaces` |
| Module/build system | Dual ESM+CJS library build (`build-scripts`, outputs `lib/esm`, `lib/cjs`, `lib/types`), separate Angular CLI client build; `"type": "module"` | package.json `exports`, `type` |

### 2. Production Frameworks and Dependencies

| Dependency | Version | Role in system | Evidence |
|------------|---------|----------------|----------|
| @decaf-ts/core, db-decorators, decoration, decorator-validation, logging, injectable-decorators, ui-decorators | 1.x | decaf base stack: services, decorators, validation, logging, environment | package.json `dependencies` |
| @decaf-ts/for-nest | ^1.2.0 | NestJS application layer (controllers, bootstrap, request contexts) | package.json; `src/server` |
| @decaf-ts/for-angular | ^1.6.0 | Angular component library consumed by the client app | package.json; `src/frontend` |
| @nestjs/* (common, core, platform-express, swagger) | ^12 | HTTP layer under for-nest | package.json `dependencies` |
| @angular/* (core, router, forms, cdk, common, animations) | ^21.2 | Client app framework | package.json `dependencies` |
| @ionic/angular + ionicons | ^9 | Mobile-style UI kit in the client | package.json `dependencies` |
| @ngx-translate/core + http-loader | ^17 | i18n catalogues (`src/frontend/src/assets/i18n/`) | package.json; i18n dir |
| rxjs, zone.js, reflect-metadata | 7.8 / 0.15 / 0.2 | Reactive transport + DI metadata | package.json `dependencies` |
| @decaf-ts/integrations | ^1.8.0 | Generic plugin loader (`ObjectLoader`) + plugin SDK/scaffolder | src/plugins/PluginLoaderService.ts:357 |

### 2b. Plugin packages (npm workspaces, `plugins/*`)

26 workspace plugin packages, each built by `npm run build:plugins`: audit, board,
board-github, board-jira, cost, creator, dummy, evals, extensions-marketplace,
files, gen-ui, inbox, memory, modlens, office, projects, providers, rewind,
runners, sandbox-bwrap, session-auto-resume, studio-agents, studio-workflows,
terminal, workflow, workspaces. (Evidence: `ls plugins/`, package.json
`scripts.build:plugins`.)

### 3. Development Toolchain

| Tool | Purpose | Evidence |
|------|---------|----------|
| Jest (via jest.config.cjs, ESM runner flags) | unit + integration tests | package.json `scripts.test:*`; jest.config.cjs |
| Playwright | parity UI capture/validate (`tests/parity/ui`) | package.json `scripts.parity:ui:*` |
| ESLint + Prettier | lint/format | eslint.config.js, .prettierrc |
| build-scripts + bin/*.mjs | library build, env patching, dev server | package.json scripts; bin/ |
| dpdm | circular-import check (`test:circular`) | package.json `scripts.test:circular` |
| GitHub Actions | CI: jest-coverage, CodeQL, Snyk, Trivy, docker-publish, parity-gates | .github/workflows/ |

### 4. Key Commands

```bash
npm run do-install      # install (scaffold-managed .npmtoken)
npm run init            # install + build:plugins + build + onboard
npm run build           # dev library build; build:prod for production
npm run test:all        # unit + integration + frontend specs
npm run lint            # eslint
npm start               # dev server via bin/ng-serve.mjs
```

### 5. Environment and Config

- Config sources: `.env.template` -> `.env.local` (via `npm run onboard` = `bin/init-env.mjs`); grouped `GROUP__KEY` overrides read through `Environment.accumulate`
- Required env vars: provider API key (the only `# --- Required` block entry); optional: `HARNESS__AUTH__TOKEN`, `HARNESS__HOST/PORT`, `PERSISTENCE__ADAPTER/ROOT`, `HARNESS__LLM__PROVIDER/BASE_URL/MODEL`, `PLUGINS__ENABLED__N`, `HARNESS__CORS__ORIGINS`
- Deployment/runtime constraints: local/loopback-first tool; Docker image published to ghcr.io/decaf-ts/harness; config immutable after boot

### 6. Evidence

- package.json (engines, workspaces, exports, scripts)
- .env.template
- .github/workflows/
- src/plugins/PluginLoaderService.ts
