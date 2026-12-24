import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Mirrors `tests/jest.temp-roots.cjs`: a booted harness whose workspace root
// is the checkout creates its attachment folder there: point it at a temporary
// folder unless a suite chose one.
process.env.HARNESS__ATTACHMENTS__ROOT ||= join(
  tmpdir(),
  "harness-vitest-attachments"
);

// The harness home holds the patch overlay and the installed plugins of
// whoever runs the application: a suite reading it boots with their plugins.
// Each test file gets an empty one, under the folder of the run
// (`vitest.global-setup.ts`), which the teardown removes.
process.env.HARNESS__HOME ||= mkdtempSync(
  join(process.env.HARNESS_VITEST_HOMES || tmpdir(), "harness-vitest-home-")
);
