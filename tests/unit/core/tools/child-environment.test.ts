import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  childEnvironment,
  isolatedEnvironment,
} from "../../../../src/backend/core/tools/childEnvironment";

describe("the one child process environment", () => {
  const source: NodeJS.ProcessEnv = {
    PATH: "/usr/bin",
    HOME: "/home/user",
    LANG: "C",
    FAKE_PROVIDER_API_KEY: "fake-server-key",
    DATABASE_URL: "postgres://user:fake@db/app",
  };

  it("copies only the allowlist names exactly on POSIX", () => {
    const env = childEnvironment({}, { source: { ...source, Path: "/bin" }, platform: "linux" });
    expect(env).toEqual({ PATH: "/usr/bin", HOME: "/home/user", LANG: "C" });
  });

  it("matches allowlist names case-insensitively on Windows", () => {
    const env = childEnvironment(
      {},
      {
        source: { Path: "/usr/bin", home: "/home/user", LANG: "C", FAKE_PROVIDER_API_KEY: "k" },
        platform: "win32",
      }
    );
    expect(env).toEqual({ Path: "/usr/bin", home: "/home/user", LANG: "C" });
  });

  it("applies the explicit entries of the caller last, replacing an allowed name", () => {
    const env = childEnvironment(
      { HARNESS_SECRET_1: "fake-value", LANG: "C.UTF-8" },
      { source }
    );
    expect(env).toEqual({
      PATH: "/usr/bin",
      HOME: "/home/user",
      LANG: "C.UTF-8",
      HARNESS_SECRET_1: "fake-value",
    });
  });

  it("removes an allowed name when the caller gives it as undefined", () => {
    const env = childEnvironment({ PATH: undefined }, { source });
    expect(env).toEqual({ HOME: "/home/user", LANG: "C" });
    const otherCase = childEnvironment({ Path: undefined }, { source, platform: "linux" });
    expect(otherCase).toEqual({ PATH: "/usr/bin", HOME: "/home/user", LANG: "C" });
    const windows = childEnvironment(
      { PATH: undefined },
      { source: { Path: "/usr/bin", LANG: "C" }, platform: "win32" }
    );
    expect(windows).toEqual({ LANG: "C" });
  });

  it("isolated environment names every other source variable undefined and keeps the allowlist by default", () => {
    const env = isolatedEnvironment(undefined, { source });
    expect(env).toEqual({
      PATH: "/usr/bin",
      HOME: "/home/user",
      LANG: "C",
      FAKE_PROVIDER_API_KEY: undefined,
      DATABASE_URL: undefined,
    });
    expect("FAKE_PROVIDER_API_KEY" in env).toBe(true);
  });

  it("isolated environment keeps another-case source name as undefined on POSIX", () => {
    const env = isolatedEnvironment(
      { PATH: "/bin", HARNESS_SECRET_1: "fake-value" },
      {
        source: {
          Path: "/usr/bin",
          harness_secret_1: "fake-lower",
          LANG: "C",
          FAKE_PROVIDER_API_KEY: "fake-server-key",
        },
        platform: "linux",
      }
    );
    expect(env).toEqual({
      PATH: "/bin",
      HARNESS_SECRET_1: "fake-value",
      Path: undefined,
      harness_secret_1: undefined,
      LANG: undefined,
      FAKE_PROVIDER_API_KEY: undefined,
    });
    expect("harness_secret_1" in env).toBe(true);
  });

  it("isolated environment folds case on Windows and treats the caller entries as the whole environment", () => {
    const env = isolatedEnvironment(
      { PATH: "/bin", HARNESS_SECRET_1: "fake-value" },
      {
        source: { Path: "/usr/bin", home: "/home/user", LANG: "C", FAKE_PROVIDER_API_KEY: "k" },
        platform: "win32",
      }
    );
    expect(env).toEqual({
      PATH: "/bin",
      HARNESS_SECRET_1: "fake-value",
      home: undefined,
      LANG: undefined,
      FAKE_PROVIDER_API_KEY: undefined,
    });
    expect("Path" in env).toBe(false);
  });
});
