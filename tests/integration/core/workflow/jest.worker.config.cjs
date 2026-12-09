const base = require("../../../../jest.config.cjs");

// Runs a single `.worker.ts` file in its own OS process. The base config's
// `testRegex` only matches `.test.ts`/`.spec.ts`, so the cross-process resume
// worker is invisible to the normal suite and only runs when the CAS test
// spawns one Jest process per contender.
module.exports = Object.assign({}, base, {
  roots: ["<rootDir>/tests/integration/core/workflow"],
  testRegex: "\\.worker\\.ts$",
  watchman: false,
});
