import base from "../../../../vitest.config";

// Runs the cross-process resume worker (`resume-cas-worker.worker.ts`) in its
// own OS process. The root config only matches `*.test.ts`, so the worker is
// invisible to the normal suite and runs only when the CAS test spawns one
// Vitest process per contender.
const config = base as Record<string, any>;
// This child runs one worker file, not the root project split.
const { projects: _projects, ...test } = config.test ?? {};
export default {
  ...config,
  test: {
    ...test,
    include: ["tests/integration/core/workflow/resume-cas-worker.worker.ts"],
    testTimeout: 200000,
    hookTimeout: 200000,
  },
};
