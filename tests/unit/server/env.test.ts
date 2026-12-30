import "reflect-metadata";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import {
  HarnessServerEnvironment,
  env,
  envStringArray,
  expandHomePath,
  harnessHomePath,
  resolveHarnessHome,
  resolvePersistenceRoot,
} from "../../../src/backend/core/config";
import { describe, it, expect } from "vitest";

describe("server environment helpers", () => {
  it("exposes the accumulated singleton", () => {
    expect(env).toBe(HarnessServerEnvironment);
    expect(env.harness.profile).toBe("web");
    expect(env.persistence.adapter).toBe("fs");
  });

  describe("envStringArray", () => {
    it("returns an empty array for absent values", () => {
      expect(envStringArray(undefined)).toEqual([]);
      expect(envStringArray(null)).toEqual([]);
      expect(envStringArray("")).toEqual([]);
    });

    it("splits and trims comma-separated overrides", () => {
      expect(envStringArray(" a , b ,, c ")).toEqual(["a", "b", "c"]);
    });

    it("coerces real arrays to strings", () => {
      expect(envStringArray(["a", 2])).toEqual(["a", "2"]);
    });

    it("unwraps array-backed environment proxies by direct index, not slice()", () => {
      // `Environment.buildEnvProxy` binds Array.prototype methods (and length)
      // to the seeded default array, so a slice()-based implementation sees the
      // empty seed instead of the indexed runtime overrides.
      expect(
        envStringArray({ 0: "x", 1: "y", slice: () => ["wrong"] })
      ).toEqual(["x", "y"]);
    });

    it("coerces indexed values and stops at the first undefined index", () => {
      expect(envStringArray({ 0: "p", 1: "q" })).toEqual(["p", "q"]);
      expect(envStringArray({ 0: "a", 2: "c", length: 3 })).toEqual(["a"]);
      expect(envStringArray({ length: 2 })).toEqual([]);
    });

    it("returns an empty array for unsupported shapes", () => {
      expect(envStringArray({ length: Number.NaN })).toEqual([]);
      expect(envStringArray({})).toEqual([]);
      expect(envStringArray(7)).toEqual([]);
    });
  });

  describe("expandHomePath", () => {
    it("leaves empty and relative values unchanged", () => {
      expect(expandHomePath("")).toBe("");
      expect(expandHomePath("./relative")).toBe("./relative");
      expect(expandHomePath("/absolute/path")).toBe("/absolute/path");
    });

    it("expands a bare tilde to the home directory", () => {
      expect(expandHomePath("~")).toBe(homedir());
    });

    it("expands tilde-prefixed paths with either separator", () => {
      expect(expandHomePath("~/skills")).toBe(join(homedir(), "skills"));
      expect(expandHomePath("~\\skills")).toBe(join(homedir(), "skills"));
    });
  });

  describe("resolved directories", () => {
    it("resolves the harness home to an absolute path", () => {
      const resolvedHome = resolveHarnessHome();
      const expanded = expandHomePath(env.harness.home);
      const expected = isAbsolute(expanded) ? expanded : resolve(expanded);
      expect(isAbsolute(resolvedHome)).toBe(true);
      expect(resolvedHome).toBe(expected);
    });

    it("resolves the persistence root to an absolute path", () => {
      const resolvedRoot = resolvePersistenceRoot();
      const expanded = expandHomePath(env.persistence.root);
      const expected = isAbsolute(expanded) ? expanded : resolve(expanded);
      expect(isAbsolute(resolvedRoot)).toBe(true);
      expect(resolvedRoot).toBe(expected);
    });

    it("joins home-relative segments onto the resolved home", () => {
      expect(harnessHomePath("sessions", "one.json")).toBe(
        join(resolveHarnessHome(), "sessions", "one.json")
      );
    });
  });

  it("refuses a persistence variable that nothing reads", () => {
    process.env.HARNESS__PERSISTENCE__ROOT = "/tmp/ignored";
    try {
      expect(() => resolvePersistenceRoot()).toThrow(
        /HARNESS__PERSISTENCE__ROOT.*PERSISTENCE__ROOT/
      );
    } finally {
      delete process.env.HARNESS__PERSISTENCE__ROOT;
    }
  });
});
