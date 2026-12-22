// A booted harness whose workspace root is the checkout creates its attachment
// folder there: point it at a temporary folder unless a suite chose one.
const { tmpdir } = require("node:os");
const { join } = require("node:path");

process.env.HARNESS__ATTACHMENTS__ROOT ||= join(
  tmpdir(),
  "harness-jest-attachments"
);
