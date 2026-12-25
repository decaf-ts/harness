import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  childEnvironment,
  isolatedEnvironment,
} from "../../../../src/backend/core/tools/childEnvironment";

describe("the one child process environment", () => {
  const source: NodeJS.ProcessEnv = {
    Path: "/usr/bin",
    home: "/home/user",
    LANG: "C",
    FAKE_PROVIDER_API_KEY: "fake-server-key",
    DATABASE_URL: "postgres://user:fake@db/app",
  };

  it("copies only the allowlist names, matched case-insensitively", () => {
    const env = childEnvironment({}, { source });
    expect(env).toEqual({ Path: "/usr/bin", home: "/home/user", LANG: "C" });
  });

  it("applies the explicit entries of the caller last, replacing an allowed name", () => {
    const env = childEnvironment(
      { HARNESS_SECRET_1: "fake-value", LANG: "C.UTF-8" },
      { source }
    );
    expect(env).toEqual({
      Path: "/usr/bin",
      home: "/home/user",
      LANG: "C.UTF-8",
      HARNESS_SECRET_1: "fake-value",
    });
  });

  it("removes an allowed name when the caller gives it as undefined", () => {
    const env = childEnvironment({ PATH: undefined }, { source });
    expect(env).toEqual({ home: "/home/user", LANG: "C" });
  });

  it("isolated environment names every other source variable undefined and keeps the allowlist by default", () => {
    const env = isolatedEnvironment(undefined, { source });
    expect(env).toEqual({
      Path: "/usr/bin",
      home: "/home/user",
      LANG: "C",
      FAKE_PROVIDER_API_KEY: undefined,
      DATABASE_URL: undefined,
    });
    expect("FAKE_PROVIDER_API_KEY" in env).toBe(true);
  });

  it("isolated environment treats the caller entries as the whole environment, case-insensitively", () => {
    const env = isolatedEnvironment({ PATH: "/bin", HARNESS_SECRET_1: "fake-value" }, { source });
    expect(env).toEqual({
      PATH: "/bin",
      HARNESS_SECRET_1: "fake-value",
      home: undefined,
      LANG: undefined,
      FAKE_PROVIDER_API_KEY: undefined,
      DATABASE_URL: undefined,
    });
    expect("Path" in env).toBe(false);
  });
});
