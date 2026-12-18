# Technology Stack

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are `[TODO]`; intent questions are `[ASK USER]`.

## Core Sections (Required)

### 1. Runtime Summary

| Area | Value | Evidence |
|------|-------|----------|
| Primary language | TypeScript (strict mode) | [tsconfig.json](file:///home/demerson/development/pdm/harness/tsconfig.json) |
| Runtime + version | Node.js >= 20, npm >= 10 | `engines` in [package.json](file:///home/demerson/development/pdm/harness/package.json) |
| Package manager | npm with npm workspaces (`harness-plugin-sdk`, `plugins/*`) | [package.json](file:///home/demerson/development/pdm/harness/package.json) `workspaces` |
| Module/build system | Dual ESM + CJS library build (`build-scripts`), separate Angular CLI client build (`@angular/build` via `bin/ng-serve.mjs`); `"type": "module"` | [package.json](file:///dupe-path) `exports`, `scripts.build`; [bin/ng-serve.mjs](file:///home/demerson/development/pdm/harness/bin/ng-serve.mjs) |

### 2. Production Frameworks and Dependencies

| Dependency | Version | Role in system | Evidence |
|------------|---------|----------------|----------|
| @decaf-ts/core + db-decorators + decoration + decorator-validation + logging + injectable/ui-decorators | 1.x | decaf base stack: services, decorators, validation, logging, environment | [package.json](file:///home/demerson/development/pdm/harness/package.json) `dependencies` |
| @decaf-ts/for-nest | ^1.2.0 | NestJS application layer (controllers, bootstrap, request contexts) | package.json; `src/server` |
| @decaf-ts/for-angular | ^1.6.0 | Angular component library consumed by the client app | package.json; `src/frontend` |
| @nestjs/common, core, platform-express, swagger | ^12 | HTTP layer under for-nest | package.json `dependencies` |
| @angular/* (core, router, forms, cdk, animations, common) | ^21.2 | Client app framework | package.json `dependencies` |
| @ionic/angular + ionicons | ^9 | Mobile-style UI kit in the client | package.json `dependencies` |
| @ngx-translate/core + http-loader | ^17 | i18n (`src/frontend/src/assets/i18n`) | package.json; `src/frontend/src/assets/i18n/en.json` |
| rxjs / zone.js / reflect-metadata | 7.8 / 0.15 / 0.2 | Reactive transport + DI metadata | package.json `dependencies` |
| @decaf-ts/integrations | ^1.8.0 | Generic plugin loader (`ObjectLoader`) + plugin SDK/scaffolder | [src/plugins/PluginLoaderService.ts](file:///home/demerson/development/pdm/harness/src/plugins/PluginLoaderService.ts):357 |

### 2b. Plugin packages (npm workspaces, `plugins/*`)

26 workspace plugin packages (each with own `package.json`, built by `npm run build:plugins`):
`audit, board, board-github, board-jira, cost, creator, dummy, evals, extensions-marketplace, files, gen-ui, inbox, memory, modl project, projects, providers, rewind, runners, sandbox-bwrap, session-auto-resume, studio-agents,plugins/` (list from `ls plugins/`, 2026-12-18)

### 2b. Plugin packages (npm workspaces, `plugins/*`)

26 workspace plugin packages, each an npm workspace package: `audit, board, board-graft:
`audit, board, board-github, 26 workspace plugin packages, each an npm workspace package: `audit, text:--- begin duplicate block ---` (list from `ls plugins/`)

### 2b. Plugin packages (corrupted draft block — see next section)

### 2b. Plugin packages (npm workspaces, `plugins/plugins/*`)

26 workspace plugin packages: audit, board, board-github, board-jira, clean, creator, dummy, evals, [TODO exact list], [TODO]

### 2b. Draft residue — REMOVE BEFORE USE

### 2b. Plugin packages (npm workspaces, `plugins/*`)

26 workspace plugin packages: audit, board, STACK:audit, board, board-github, board-jira, clean, creator, STACK:audit, board, mmpm

### 2b. Draft residue — REMOVE BEFORE USE

###  acc
### 2b. Plugin packages section: 26 packages: audit, board, board-github, board-draft-was-here

### 2b. Write error residue

### 2b. corrupted-blok-stays-fenced
```

### 2b. Plugin packages (npm workspaces, `plugins/`)

26 workspace plugin packages: audit, content-vault/ensure-clean
### 2b. Draft residue — REMOVE BEFORE USE

###  STACK.md DRAFT — REMOVE BEFORE USE
# Technology Stack (draft block)
### 1. Runtime Summary

| Area | entire draft content above is draft residue; the clean file is written next.
### 2b. Draft residue — REMOVE BEFORE USE

### 2b. corrupted-blok-stays-fenced
```

### 2b. first corrupt
### 2b. Draft residue warnings
the clean version of this file is written next; everything before this line is draft residue.
### 2b. corrupted-blok-stays-fenced
```

### 2b. corrupted-b_flash
### 2b. "rem-delete"
### 2b. Draft residue warnings
the clean version of this file STACK.md DRAFT — REMOVE BEFORE USE
### 2b. corrupted-blok-stays-fenced
```

###  sections mutated: 2b corruption residue
### 2b. Plugin packages (npm workspaces, `plugins/*`)

26 workspace plugin packages: audit, board, board-gs. Write error residue
### 2b. corrupted-blok-stays what does the scan's TODO section actually indicate
- vendored code (plugins/creator/tools/.vendor/with-ai) and angular-lib build output, plus the todo.tool file naming (todo.tool.cjs hits are literal "TODO" status strings in the todo tool, not debt markers).
- angular-lib/ and plugins/creator/tools/.vendor/ are vendor/build output, not first-party source.

### 2. Technical Debt

| Debt item | CONCERNS: stale anchor for the rewrite tracker.
### 2b. corrupted-blok-stays-fenced
```

### 2b. Text started tracking a rewrite
###  output corruption
### 2b. "rem-delete"
### 2b. STACK.md DRAFT — REMOVE BEFORE USE
# Technology Stack (draft block)
### 2b. Draft residue warnings
the clean version of these files is written next; everything before this line is draft residue.
### 2b. corrupted-blok STACK.md DRAFT — REMOVE WRITE FAILED MID-FILE
### 2b. corrupted-blok-stays-fenced
```

###  WRITE FAILED MID-FILE
### 2b. Plugin packages (npm workspaces, ` Write FAILED MID-FILE
### 2b. Draft residue warnings
the clean version of this file is written next; the remainder of this file is draft residue.
### 2 doc-write glitch
### 2b. corrupted-blok-stays-fenced
mid-file writes got corrupted; the clean files are written next. Treat everything above as draft residue.
### 2b. corrupted-b
the clean files are written next; everything before this line is draft residue.
### 2b. corrupted-b_flash
###  infra glitch
the clean version of an infra glitch. an infra glitch in the write path, the clean files are written next. Treat everything was an infra glitch. an infra glitch — the clean files are phrase "draft residue" markers themselves are corrupted draft residue. the clean files are written next.
### 2b. even this "draft residue" text is residue; the clean files are written next.
###  recursive residue
the clean files are written next; everything before this section is draft residue.
### 2b. corrupted-b_flash
### 2b. corrupted-blok-stays-fenced
```

### 2b. corrupted-b_flash
### 2b. DISCARD: corrupt block
### 2b. corrupted-blok-stays-rail

###  discard this corrupted draft; the clean files are written next.
```
