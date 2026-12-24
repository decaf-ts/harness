import "reflect-metadata";
import {
  BUNDLE_CONTEXT_SERVICE_KEYS,
  isHarnessBundle,
  isHarnessProfile,
} from "../../../src/backend/plugins/types";
import { describe, it, expect } from "vitest";

describe("plugin type guards", () => {
  describe("isHarnessBundle", () => {
    it("accepts objects with a non-empty name and register function", () => {
      expect(
        isHarnessBundle({ name: "bundle", register: () => undefined })
      ).toBe(true);
      expect(
        isHarnessBundle({
          name: "async-bundle",
          register: async () => undefined,
        })
      ).toBe(true);
    });

    it("rejects incomplete or malformed bundles", () => {
      expect(isHarnessBundle(null)).toBe(false);
      expect(isHarnessBundle(undefined)).toBe(false);
      expect(isHarnessBundle("bundle")).toBe(false);
      expect(isHarnessBundle({})).toBe(false);
      expect(isHarnessBundle({ name: "" , register: () => undefined })).toBe(
        false
      );
      expect(isHarnessBundle({ name: "bundle" })).toBe(false);
      expect(isHarnessBundle({ name: "bundle", register: "nope" })).toBe(false);
    });
  });

  describe("isHarnessProfile", () => {
    it("accepts a name and an array of bundle names", () => {
      expect(isHarnessProfile({ name: "base", bundles: [] })).toBe(true);
      expect(isHarnessProfile({ name: "web", bundles: ["base", "web-app"] })).toBe(
        true
      );
    });

    it("rejects malformed profiles", () => {
      expect(isHarnessProfile(null)).toBe(false);
      expect(isHarnessProfile({})).toBe(false);
      expect(isHarnessProfile({ name: "base" })).toBe(false);
      expect(isHarnessProfile({ name: "base", bundles: "base" })).toBe(false);
      expect(isHarnessProfile({ name: "base", bundles: [1] })).toBe(false);
      expect(isHarnessProfile({ bundles: [] })).toBe(false);
    });
  });

  it("publishes the bundle context service keys", () => {
    expect(BUNDLE_CONTEXT_SERVICE_KEYS).toEqual({
      bus: "harness-event-bus",
      registry: "harness-registry",
      sessions: "harness-sessions",
      tools: "harness-tools",
      prompts: "harness-prompts",
      skills: "harness-skills",
      skillCatalog: "harness-skill-catalog",
      agents: "harness-agents",
      llm: "harness-llm",
      plugins: "harness-plugins",
    });
  });
});
