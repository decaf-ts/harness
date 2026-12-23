// A booted harness whose workspace root is the checkout creates its attachment
// folder there: point it at a temporary folder unless a suite chose one.
const { tmpdir } = require("node:os");
const { join } = require("node:path");

process.env.HARNESS__ATTACHMENTS__ROOT ||= join(
  tmpdir(),
  "harness-jest-attachments"
);

// The harness home holds the patch overlay and the installed plugins of whoever runs the
// application: a suite reading it boots with their plugins. Each process gets an empty one.
process.env.HARNESS__HOME ||= require("node:fs").mkdtempSync(
  join(tmpdir(), "harness-jest-home-")
);
