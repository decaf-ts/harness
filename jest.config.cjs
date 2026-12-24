const fs = require("node:fs");
const path = require("node:path");

// The Node tests converted to Vitest import from "vitest"; Jest ignores them
// so every Node test file runs in exactly one runner while the migration is in
// progress. `tests/unit/test-runner-partition.test.ts` fails when a file is
// run by neither or by both.
function convertedToVitest(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      convertedToVitest(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      if (/from\s+["']vitest["']/.test(fs.readFileSync(full, "utf8"))) {
        out.push(full);
      }
    }
  }
  return out;
}

// Test roots converted to Vitest: the root suites, every plugin package and
// the plugin SDK. A worktree copy under `.claude/` is not a test root.
const vitestTestRoots = [
  path.join(__dirname, "tests"),
  path.join(__dirname, "harness-plugin-sdk", "tests"),
  ...fs
    .readdirSync(path.join(__dirname, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(__dirname, "plugins", entry.name, "tests"))
    .filter((dir) => fs.existsSync(dir)),
];
const vitestTests = vitestTestRoots
  .flatMap((dir) => convertedToVitest(dir))
  .map((file) => `^${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

const config = {
  verbose: true,
  rootDir: __dirname,
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: { module: "commonjs", moduleResolution: "node10", ignoreDeprecations: "6.0" } }],
  },
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
    // The frontend compiles, and its specs run, against the package subpath;
    // no self-link exists in node_modules, so resolve it to the source tree.
    "^@decaf-ts/harness/shared$": "<rootDir>/src/shared/index.ts",
    "^@decaf-ts/harness/llm$": "<rootDir>/src/backend/core/llm/public.ts",
    // Frontend `@harness/*` aliases mirroring `src/frontend/tsconfig.json`.
    "^@harness/ui$": "<rootDir>/src/ui/harness/public-api.ts",
    "^@harness/files$": "<rootDir>/src/ui/files/public-api.ts",
    "^@decaf-ts/harness-core/ui/slots$": "<rootDir>/plugins/core/src/ui/slots/public-api.ts",
    "^@harness/agent$": "<rootDir>/src/ui/agent/public-api.ts",
    "^@decaf-ts/harness-chat/shared$": "<rootDir>/plugins/chat/src/shared/index.ts",
    "^@decaf-ts/harness-chat/ui$": "<rootDir>/plugins/chat/src/ui/public-api.ts",
    "^@decaf-ts/harness-chat/ui/shell$": "<rootDir>/plugins/chat/src/ui/shell.ts",
    // Linked-workspace guard: `node_modules/@decaf-ts/for-nest/lib` is a
    // symlink into the sibling repo, so under default resolution it picks up
    // that repo's own nested `@nestjs/*` (12.4.2) while the harness uses
    // 12.6.3. Two physical copies mean two `ModuleRef` classes and Nest DI
    // aborts at boot. Pin the Nest runtime to the harness copy so a plain
    // `npx jest` run boots in-process without `--preserve-symlinks` (the
    // `test:integration` script still passes the flag to its Jest run so
    // spawned launcher subprocesses dedupe the same way).
    "^@nestjs/(core|common|platform-express)$":
      "<rootDir>/node_modules/@nestjs/$1",
  },
  // `--preserve-symlinks` also splits the Decaf metadata core when a workspace
  // package carries a `node_modules` symlink, so a `@pk()` decorated model and
  // the repository that reads it land in different `Metadata` stores; the frontend
  // `node_modules` symlink splits `@angular/*` the same way. Pin both groups to
  // the harness copy (see the resolver for detail).
  resolver: "<rootDir>/jest.decaf-resolver.cjs",
  testEnvironment: "node",
  setupFiles: ["<rootDir>/tests/jest.temp-roots.cjs"],
  globalSetup: "<rootDir>/tests/jest.home-parent.cjs",
  globalTeardown: "<rootDir>/tests/jest.home-teardown.cjs",
  // Angular client suites import zone.js, which patches Node globals for the
  // rest of the process. Run them last in every worker so a suite that depends
  // on worker_threads or real child processes never runs after them.
  testSequencer: "<rootDir>/tests/jest.sequencer.cjs",
  testRegex: "/(tests/.*\\.(test|spec)|src/frontend/src/.*\\.spec)\\.(ts|tsx)$",
  // Angular unit specs import vitest (`ng test`), which cannot load under the
  // CommonJS jest runtime: they belong to the Angular runner, not to this one.
  testPathIgnorePatterns: [
    "/node_modules/",
    "/upstream/",
    // A worktree kept under `.claude/` repeats every test and package. `<rootDir>` keeps a run
    // from inside one working: its own root holds `.claude` too.
    "<rootDir>/.claude/",
    "/src/frontend/src/.*\\.spec\\.ts$",
    "/src/ui/.*\\.spec\\.ts$",
    ...vitestTests,
  ],
  modulePathIgnorePatterns: ["<rootDir>/.claude/"],
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "json", "node"],
  collectCoverage: false,
  coverageDirectory: "./workdocs/reports/coverage",
  collectCoverageFrom: [
    "src/**/*.{js,jsx,ts,tsx}",
    "!src/backend/cli/bin",
    "!**/.angular/**",
    "!src/**/*.stories.{js,jsx,ts,tsx}",
    // Angular client surfaces, the ACP/SDK clients, and the CLI commands run
    // out of process (Playwright UI suite, spawned runtime subprocesses), so
    // the Jest runner never instruments them. They only ever register as
    // structural 0% and skew the coverage gate.
    "!src/frontend/**",
    "!src/backend/acp/**",
    "!src/backend/sdk/**",
    "!src/backend/cli/**",
    // Pure re-export barrels: they declare no executable logic of their own,
    // only `export *` lines. Their modules stay individually in scope.
    "!src/index.ts",
    "!src/backend/plugins/index.ts",
    "!src/backend/server/index.ts",
  ],
  reporters: ["default"],
  watchman: false,
  workerIdleMemoryLimit: "1GB",
  testTimeout: 30000,
};

module.exports = config;
