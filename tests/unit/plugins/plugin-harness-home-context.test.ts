import "reflect-metadata";
import { restrictBundleContext } from "../../../src/backend/plugins/capabilities";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { describe, expect, it } from "vitest";

describe("plugin context harness home", () => {
  it("keeps harnessHome readable on a capability-restricted context", () => {
    const base = {
      pluginId: "example",
      harnessHome: "/tmp/harness-home-context",
      registerModel: () => () => undefined,
    } as unknown as BundleContext;
    const restricted = restrictBundleContext(base, new Set());
    expect(restricted.harnessHome).toBe("/tmp/harness-home-context");
    expect(() => restricted.registerModel({})).toThrow();
  });
});
