/**
 * Exercises `bin/dev-home.cjs`: the development harness home of the
 * repository scripts is `HARNESS__HOME` when set and not empty, otherwise
 * `<home>/.decaf-harness-dev`.
 */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { devHarnessHome, applyDevHarnessHome } = require(
  resolve(__dirname, "..", "..", "..", "bin", "dev-home.cjs")
) as {
  devHarnessHome: (env?: NodeJS.ProcessEnv) => string;
  applyDevHarnessHome: (env?: NodeJS.ProcessEnv) => string;
};

describe("bin/dev-home.cjs", () => {
  it("uses HARNESS__HOME when it is set and not empty", () => {
    expect(devHarnessHome({ HARNESS__HOME: "  /some/harness  " })).toBe(
      "/some/harness"
    );
  });

  it("falls back to <home>/.decaf-harness-dev when HARNESS__HOME is unset or empty", () => {
    const expected = join(homedir(), ".decaf-harness-dev");
    expect(devHarnessHome({})).toBe(expected);
    expect(devHarnessHome({ HARNESS__HOME: "   " })).toBe(expected);
  });

  it("sets HARNESS__HOME only when it is unset or empty", () => {
    const empty: NodeJS.ProcessEnv = { HARNESS__HOME: "" };
    expect(applyDevHarnessHome(empty)).toBe(
      join(homedir(), ".decaf-harness-dev")
    );
    expect(empty.HARNESS__HOME).toBe(join(homedir(), ".decaf-harness-dev"));

    const configured: NodeJS.ProcessEnv = { HARNESS__HOME: "/kept/harness" };
    expect(applyDevHarnessHome(configured)).toBe("/kept/harness");
    expect(configured.HARNESS__HOME).toBe("/kept/harness");
  });
});
