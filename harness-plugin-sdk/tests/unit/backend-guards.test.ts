/**
 * @module harness-plugin-sdk/tests/unit/backend-guards.test
 * @summary Unit coverage for the backend guards resolved from the harness
 * `/backend` entrypoint, including their strict reference equality with the
 * `@decaf-ts/integrations/plugins` exports and their accept/reject decisions.
 */

import { describe, expect } from "vitest";
import {
  isBackendPluginContribution as sdkIsBackendPluginContribution,
  isBackendPluginManifestEntry as sdkIsBackendPluginManifestEntry,
} from "@decaf-ts/integrations/plugins";
import {
  isBackendPluginContribution,
  isBackendPluginManifestEntry,
} from "../../src/backend";

describe("backend guard re-exports", () => {
  it("are the same references as the integrations plugin exports", () => {
    expect(isBackendPluginContribution).toBe(sdkIsBackendPluginContribution);
    expect(isBackendPluginManifestEntry).toBe(sdkIsBackendPluginManifestEntry);
  });
});

describe("isBackendPluginContribution", () => {
  it("accepts a non-array object with a known kind and non-empty id", () => {
    expect(
      isBackendPluginContribution({ kind: "tool", id: "search" })
    ).toBe(true);
    expect(
      isBackendPluginContribution({
        kind: "skill-provider",
        id: "notes",
        pluginId: "notes",
      })
    ).toBe(true);
  });

  it("rejects invalid contribution shapes", () => {
    for (const candidate of [
      undefined,
      null,
      [],
      "tool",
      42,
      {},
      { kind: "tool" },
      { kind: "tool", id: "" },
      { kind: "unknown-kind", id: "search" },
      { kind: 7, id: "search" },
      { id: "search" },
    ]) {
      expect(isBackendPluginContribution(candidate)).toBe(false);
    }
  });
});

describe("isBackendPluginManifestEntry", () => {
  it("accepts the current API version with optional capabilities and dependencies", () => {
    expect(isBackendPluginManifestEntry({ apiVersion: 2, id: "demo" })).toBe(
      true
    );
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        capabilities: ["tools", "models", "skills"],
        dependsOn: { core: "^1.0.0" },
      })
    ).toBe(true);
  });

  it("rejects an unsupported or malformed apiVersion", () => {
    for (const apiVersion of [1, 3, 2.5, "2", null, undefined]) {
      expect(
        isBackendPluginManifestEntry({ apiVersion, id: "demo" })
      ).toBe(false);
    }
  });

  it("rejects an empty or missing id", () => {
    expect(isBackendPluginManifestEntry({ apiVersion: 2 })).toBe(false);
    expect(isBackendPluginManifestEntry({ apiVersion: 2, id: "" })).toBe(
      false
    );
    expect(isBackendPluginManifestEntry({ apiVersion: 2, id: "   " })).toBe(
      false
    );
    expect(isBackendPluginManifestEntry({ apiVersion: 2, id: 5 })).toBe(false);
  });

  it("rejects unknown capabilities and malformed capability lists", () => {
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        capabilities: ["unknown-capability"],
      })
    ).toBe(false);
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        capabilities: "tools",
      })
    ).toBe(false);
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        capabilities: [7],
      })
    ).toBe(false);
  });

  it("rejects malformed dependency maps", () => {
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        dependsOn: [],
      })
    ).toBe(false);
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        dependsOn: null,
      })
    ).toBe(false);
    expect(
      isBackendPluginManifestEntry({
        apiVersion: 2,
        id: "demo",
        dependsOn: { core: "" },
      })
    ).toBe(false);
  });

  it("rejects non-object values", () => {
    for (const candidate of [undefined, null, [], "demo", 2]) {
      expect(isBackendPluginManifestEntry(candidate)).toBe(false);
    }
  });
});
