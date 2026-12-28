import { mkdtempSync } from "node:fs";
import Module from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, expect } from "vitest";
import { isolatePersistenceRoot } from "./persistence-root";

// A CommonJS fixture entry requires `@decaf-ts/ui-decorators/plugin`, which
// would load the package's CJS build and its own Decaf metadata store while
// the ESM harness reads the ESM build. Node 24 can require the ESM build, so
// resolve that one subpath to it and keep a single metadata store.
const originalResolveFilename = (Module as unknown as {
  _resolveFilename: (...args: unknown[]) => string;
})._resolveFilename;
(Module as unknown as {
  _resolveFilename: (...args: unknown[]) => string;
})._resolveFilename = function (
  this: unknown,
  request: unknown,
  ...rest: unknown[]
): string {
  const resolved = originalResolveFilename.call(this, request, ...rest);
  if (request !== "@decaf-ts/ui-decorators/plugin") return resolved;
  return resolved.replace(
    /[\\/]lib[\\/]cjs[\\/](.+)\.cjs$/,
    "/lib/esm/$1.js"
  );
};

// A booted harness whose workspace root is the checkout creates its attachment
// folder there: point it at a temporary folder unless a suite chose one.
process.env.HARNESS__ATTACHMENTS__ROOT ||= join(
  tmpdir(),
  "harness-vitest-attachments"
);

// The harness home holds the patch overlay and the installed plugins of
// whoever runs the application: a suite reading it boots with their plugins.
// Each test file gets an empty one, under the folder of the run
// (`vitest.global-setup.ts`), which the teardown removes.
const vitestRunRoot = process.env.HARNESS_VITEST_HOMES || tmpdir();
process.env.HARNESS__HOME ||= mkdtempSync(
  join(vitestRunRoot, "harness-vitest-home-")
);

// The home owner keeps its record and running leases in the OS config folder
// (`$XDG_CONFIG_HOME/decaf-harness` on Linux, `%APPDATA%` on Windows): give
// each test file its own too, so the real folder of whoever runs the tests
// stays untouched. Child processes inherit it.
const configHome = mkdtempSync(join(vitestRunRoot, "harness-vitest-config-"));
process.env.XDG_CONFIG_HOME = configHome;
process.env.APPDATA = configHome;

// The default persistence root is `./.harness/data` in the working directory,
// which is the owner's real data in the repository or an export that carries
// it. Each test file gets a private one under the folder of the run, which the
// teardown removes; a root inside the repository is refused.
isolatePersistenceRoot();

// Importing `@decaf-ts/core/ram` after `@decaf-ts/core/fs` leaves the RAM
// adapter as the default flavour. Vite resolves external imports concurrently,
// so an integration or parity suite can start with no default adapter; set the
// RAM default before those suites boot their servers.
beforeAll(async () => {
  const testPath = expect.getState().testPath ?? "";
  if (!/[\\/]tests[\\/](integration|parity)[\\/]/.test(testPath)) return;
  await import("@decaf-ts/core/fs");
  await import("@decaf-ts/core/ram");
  const { Adapter } = await import("@decaf-ts/core");
  Adapter.setCurrent("ram");
});
