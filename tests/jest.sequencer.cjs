const BaseSequencer = require("@jest/test-sequencer").default;

// Angular client suites import zone.js, which patches Node globals (timers,
// promises, EventTarget) for the remainder of the Jest worker process. Suites
// that spawn real child processes or worker threads then hang or lose worker
// replies when they share a worker with a client suite. Sorting client suites
// last keeps every other suite in that worker ahead of the patch.
const isClientSuite = (test) =>
  test.path.includes("/tests/integration/frontend/") ||
  test.path.includes("/src/frontend/src/");

class HarnessSequencer extends BaseSequencer {
  sort(tests) {
    return [...tests].sort((left, right) => {
      const rank = Number(isClientSuite(left)) - Number(isClientSuite(right));
      return rank !== 0 ? rank : left.path.localeCompare(right.path);
    });
  }
}

module.exports = HarnessSequencer;
