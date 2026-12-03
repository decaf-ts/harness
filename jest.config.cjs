const config = {
  verbose: true,
  // eslint-disable-next-line no-undef
  rootDir: __dirname,
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: { module: "commonjs", moduleResolution: "node10", ignoreDeprecations: "6.0" } }],
  },
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testEnvironment: "node",
  testRegex: "/tests/.*\\.(test|spec)\\.(ts|tsx)$",
  testPathIgnorePatterns: ["/node_modules/", "/upstream/"],
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "json", "node"],
  collectCoverage: false,
  coverageDirectory: "./workdocs/reports/coverage",
  collectCoverageFrom: [
    "src/**/*.{js,jsx,ts,tsx}",
    "!src/bin",
    "!src/**/*.stories.{js,jsx,ts,tsx}",
    // Angular-rendered client surfaces (bootstrap, routes, shell, pages,
    // decorated client models) never load under this Node/Jest runner; they
    // are exercised by the Playwright UI suite in tests/e2e. Instrumenting them
    // here only produces structural 0% and skews the coverage gate. Pure client
    // logic (services/, transport/, utils/) stays in scope and is Jest-tested.
    "!src/client/main.ts",
    "!src/client/app/app.config.ts",
    "!src/client/app/app.routes.ts",
    "!src/client/app/app.component.ts",
    "!src/client/app/shell/**",
    "!src/client/app/pages/**",
    "!src/client/app/models/**",
    // Pure re-export barrels: they declare no executable logic of their own,
    // only `export *` lines. Their modules stay individually in scope.
    "!src/index.ts",
    "!src/plugins/index.ts",
    "!src/server/index.ts",
  ],
  reporters: ["default"],
  watchman: false,
};

// eslint-disable-next-line no-undef
module.exports = config;
