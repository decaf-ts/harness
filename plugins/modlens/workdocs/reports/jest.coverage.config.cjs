/* eslint-disable @typescript-eslint/no-require-imports */
const base = require("../../jest.config.cjs");

module.exports = {
  ...base,
  collectCoverage: true,
  coverageDirectory: "./workdocs/reports/coverage",
  coverageThreshold: {
    global: {
      branches: 60,
      functions: 81,
      lines: 79,
      statements: 77,
    },
  },
};
