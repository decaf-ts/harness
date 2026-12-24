import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import baseConfig from "./vitest.config.ts";

const root = fileURLToPath(new URL(".", import.meta.url));
const pkg = process.env.HARNESS_COVERAGE_PACKAGE;
if (!pkg) {
  throw new Error(
    "HARNESS_COVERAGE_PACKAGE is required (for example HARNESS_COVERAGE_PACKAGE=plugins/creator)"
  );
}

export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    coverage: {
      provider: "istanbul",
      enabled: true,
      reportsDirectory: `./${pkg}/workdocs/reports/coverage`,
      reporter: ["text", "clover", "json", "lcov"],
      include: [`${root}${pkg}/src/**/*.{js,jsx,ts,tsx}`],
      thresholds: {
        branches: 60,
        functions: 81,
        lines: 79,
        statements: 77,
      },
      reportOnFailure: true,
    },
    reporters: [
      "default",
      [
        "junit",
        { outputFile: `./${pkg}/workdocs/reports/junit/junit-report.xml` },
      ],
      [
        "html",
        { outputFile: `./${pkg}/workdocs/reports/html/test-report.html` },
      ],
      ["json", { outputFile: `./${pkg}/workdocs/reports/data/report.json` }],
    ],
  },
});
