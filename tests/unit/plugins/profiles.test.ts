import "reflect-metadata";
import { PluginLoadError } from "../../../src/shared/errors";
import {
  BUILTIN_BUNDLES,
  BUILTIN_BUNDLE_ORDER,
  BUILTIN_PROFILES,
  baseBundle,
  includesWebSurface,
  resolveBundle,
  resolveProfile,
  webAppBundle,
} from "../../../src/backend/plugins/builtin/profiles";
import { describe, it, expect } from "vitest";

describe("built-in bundle and profile resolution", () => {
  it("resolves every built-in bundle by name", () => {
    for (const name of BUILTIN_BUNDLE_ORDER) {
      expect(resolveBundle(name)).toBe(BUILTIN_BUNDLES[name]);
    }
    expect(resolveBundle("base")).toBe(baseBundle);
    expect(resolveBundle("web-app")).toBe(webAppBundle);
  });

  it("throws PluginLoadError for an unknown bundle", () => {
    expect(() => resolveBundle("missing-bundle")).toThrow(PluginLoadError);
  });

  it("resolves a known profile", () => {
    expect(resolveProfile("base")).toBe(BUILTIN_PROFILES.base);
    expect(resolveProfile("web")).toBe(BUILTIN_PROFILES.web);
  });

  it("defaults unknown or missing profiles to the web profile", () => {
    expect(resolveProfile()).toBe(BUILTIN_PROFILES.web);
    expect(resolveProfile("stale-profile")).toBe(BUILTIN_PROFILES.web);
  });

  it("detects whether a profile mounts the web surface", () => {
    expect(includesWebSurface(BUILTIN_PROFILES.web)).toBe(true);
    expect(includesWebSurface(BUILTIN_PROFILES.base)).toBe(false);
  });
});
