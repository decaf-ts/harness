// A booted harness whose workspace root is the checkout creates its attachment
// folder there: point it at a temporary folder unless a suite chose one.
const { tmpdir } = require("node:os");
const { join } = require("node:path");

process.env.HARNESS__ATTACHMENTS__ROOT ||= join(
  tmpdir(),
  "harness-jest-attachments"
);

// The harness home holds the patch overlay and the installed plugins of whoever runs the
// application: a suite reading it boots with their plugins. Each test file gets an empty one, under
// the folder of the run (`jest.home-parent.cjs`), which the teardown removes.
process.env.HARNESS__HOME ||= require("node:fs").mkdtempSync(
  join(process.env.HARNESS_JEST_HOMES || tmpdir(), "harness-jest-home-")
);
