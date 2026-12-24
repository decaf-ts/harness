import base from "../../../../vitest.config";

// Runs the persistence lock worker (`persistence-lock-worker.worker.ts`) in
// its own OS process, so the test can SIGKILL a real server and the locks and
// presence records it left behind are real files.
const config = base as Record<string, any>;
const { projects: _projects, ...test } = config.test ?? {};
export default {
  ...config,
  test: {
    ...test,
    include: ["tests/integration/core/persistence/persistence-lock-worker.worker.ts"],
    testTimeout: 200000,
    hookTimeout: 200000,
  },
};
