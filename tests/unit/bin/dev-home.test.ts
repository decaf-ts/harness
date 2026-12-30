/**
 * Exercises `bin/dev-home.cjs`: the development default harness home of the
 * repository scripts is `HARNESS__DEFAULT_HOME` when set and not empty,
 * otherwise `<home>/.decaf-harness-dev`; it never sets `HARNESS__HOME`, so the
 * folder stays editable.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..", "..", "..");
const require = createRequire(import.meta.url);
const { devHarnessHome, applyDevHarnessHome } = require(
  resolve(ROOT, "bin", "dev-home.cjs")
) as {
  devHarnessHome: (env?: NodeJS.ProcessEnv) => string;
  applyDevHarnessHome: (env?: NodeJS.ProcessEnv) => string;
};

describe("bin/dev-home.cjs", () => {
  it("uses HARNESS__DEFAULT_HOME when it is set and not empty", () => {
    expect(devHarnessHome({ HARNESS__DEFAULT_HOME: "  /some/harness  " })).toBe(
      "/some/harness"
    );
  });

  it("falls back to <home>/.decaf-harness-dev when HARNESS__DEFAULT_HOME is unset or empty", () => {
    const expected = join(homedir(), ".decaf-harness-dev");
    expect(devHarnessHome({})).toBe(expected);
    expect(devHarnessHome({ HARNESS__DEFAULT_HOME: "   " })).toBe(expected);
  });

  it("sets HARNESS__DEFAULT_HOME only when it is unset or empty and leaves HARNESS__HOME alone", () => {
    const empty: NodeJS.ProcessEnv = { HARNESS__DEFAULT_HOME: "" };
    expect(applyDevHarnessHome(empty)).toBe(
      join(homedir(), ".decaf-harness-dev")
    );
    expect(empty.HARNESS__DEFAULT_HOME).toBe(
      join(homedir(), ".decaf-harness-dev")
    );
    expect(empty.HARNESS__HOME).toBeUndefined();

    const configured: NodeJS.ProcessEnv = {
      HARNESS__DEFAULT_HOME: "/kept/default",
    };
    expect(applyDevHarnessHome(configured)).toBe("/kept/default");
    expect(configured.HARNESS__DEFAULT_HOME).toBe("/kept/default");

    const locked: NodeJS.ProcessEnv = { HARNESS__HOME: "/kept/harness" };
    expect(applyDevHarnessHome(locked)).toBe(
      join(homedir(), ".decaf-harness-dev")
    );
    expect(locked.HARNESS__HOME).toBe("/kept/harness");
    expect(locked.HARNESS__DEFAULT_HOME).toBe(
      join(homedir(), ".decaf-harness-dev")
    );
  });

  it("leaves the installed command and the server launcher on the installed folder", () => {
    for (const file of ["bin/harness.cjs", "bin/server.cjs"]) {
      expect(readFileSync(join(ROOT, file), "utf8"), file).not.toContain(
        "dev-home"
      );
    }
    for (const file of ["bin/dev-cli.mjs", "bin/ng-serve.mjs", "bin/mmpm.cjs"]) {
      expect(readFileSync(join(ROOT, file), "utf8"), file).toContain(
        "dev-home"
      );
    }
  });
});
