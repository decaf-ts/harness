import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import baseConfig from "./vitest.config.ts";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    // Coverage runs keep headroom for the Istanbul instrumentation on small machines.
    maxWorkers: Math.max(1, Math.min(6, availableParallelism() - 1)),
    coverage: {
      provider: "istanbul",
      enabled: true,
      reportsDirectory: "./workdocs/reports/coverage",
      reporter: ["text", "clover", "json", "lcov"],
      // Absolute patterns keep the measured set to the root `src` tree;
      // relative ones also match `plugins/*/src` paths when tests import them.
      include: [`${root}src/**/*.{js,jsx,ts,tsx}`],
      exclude: [
        `${root}src/backend/cli/bin/**`,
        `${root}**/.angular/**`,
        `${root}src/**/*.stories.{js,jsx,ts,tsx}`,
        `${root}src/frontend/**`,
        `${root}src/backend/acp/**`,
        `${root}src/backend/sdk/**`,
        `${root}src/backend/cli/**`,
        `${root}src/index.ts`,
        `${root}src/backend/plugins/index.ts`,
        `${root}src/backend/server/index.ts`,
        // Specs are executed by their own runner, never production code.
        `${root}src/**/*.spec.{js,jsx,ts,tsx}`,
        `${root}src/**/*.test.{js,jsx,ts,tsx}`,
        // Storybook mock apps and UI test fixtures are not runtime modules.
        `${root}src/ui/stories/**`,
        `${root}src/ui/testing/**`,
      ],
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
      ["junit", { outputFile: "./workdocs/reports/junit/junit-report.xml" }],
      ["html", { outputFile: "./workdocs/reports/html/test-report.html" }],
      ["json", { outputFile: "./workdocs/reports/data/report.json" }],
    ],
  },
});
