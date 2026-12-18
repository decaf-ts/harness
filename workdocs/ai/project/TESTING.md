# Testing Patterns

> Generated snapshot (2026-12-18) — regenerable; do not hand-edit.
> Claims cite files; unknowns are [TODO]; intent questions are [ASK USER].

### 1. Test Stack and Commands

- Primary framework: Jest (jest.config.cjs) run with --experimental-vm-modules
- Assertion/mocking: Jest built-ins; parity UI via Playwright
- Commands:

```bash
npm run test:all         # unit + integration + frontend specs
npm run test:unit        # /tests/unit + src/frontend/src specs
npm run test:integration # /tests/integration
npm run coverage         # thresholds + html/junit reports
npm run test:circular    # dpdm circular-import check
npm run parity:all       # transcript + contract + UI parity gates
```

### 2. Test Layout

- .test.ts suites under tests/unit and tests/integration; e2e server fixtures in tests/e2e/*.mjs; parity in tests/parity/
- Angular unit specs (*.spec.ts) co-located beside their source under src/frontend/src (only Angular code gets a co-located spec)
- Setup files: [TODO list setup files]

### 3. Test Scope Matrix

| Scope | Covered? | Typical target | Notes |
|-------|----------|----------------|-------|
| Unit | yes | core services, models, UI model helpers | tests/unit/**; frontend *.spec.ts |
| Integration | yes | real adapters over real HTTP loopback; plugin activation | tests/integration/** (AGENTS.md Binding decision 13) |
| E2E/parity | yes | transcript/contract/UI parity vs upstream; e2e harness servers | tests/parity/; tests/e2e/harness-*.mjs |
| Performance | partial | bench/ scripts (ts-bench, parity-session) | scan: bench found |

### 4. Mocking and Isolation Strategy

- Real adapters preferred over mocks (AGENTS.md Binding decision 13); RAM adapter is the deterministic persistence double
- Isolation: per-test jest module registry (ESM runner flags in package.json test scripts)

### 5. Coverage and Quality Signals

- Thresholds: global branches 60 / functions 81 / lines 79 / statements 77 (workdocs/reports/jest.coverage.config.cjs:32-39)
- Reports: workdocs/reports/coverage + html + junit (jest-junit, jest-html-reporters)
- Known gaps: [TODO]

### 6. Evidence

- jest.config.cjs; workdocs/reports/jest.coverage.config.cjs; package.json test scripts
- tests/ tree; .github/workflows/jest-coverage.yaml
