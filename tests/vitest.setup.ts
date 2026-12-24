import { mkdtempSync } from "node:fs";
import Module from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, expect } from "vitest";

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

// The Jest runner evaluates the harness ESM modules in import order, where
// `@decaf-ts/core/ram` follows `@decaf-ts/core/fs` and leaves the RAM adapter
// as the default flavour. Vite resolves external imports concurrently, so an
// integration or parity suite can start with no default adapter; set the same
// default the Jest runner left before those suites boot their servers.
beforeAll(async () => {
  const testPath = expect.getState().testPath ?? "";
  if (!/[\\/]tests[\\/](integration|parity)[\\/]/.test(testPath)) return;
  await import("@decaf-ts/core/fs");
  await import("@decaf-ts/core/ram");
  const { Adapter } = await import("@decaf-ts/core");
  Adapter.setCurrent("ram");
});
