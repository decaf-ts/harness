/**
 * @module harness-plugin-sdk/tests/unit/import-paths.test
 * @summary Unit coverage for the package entrypoints: the `package.json`
 * export map, package self-reference resolution, and the adapter surface each
 * source entrypoint (`root`, `/shared`, `/testing`, `/backend`) exposes.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import * as backendSource from "../../src/backend";
import * as rootSource from "../../src/index";
import * as sharedSource from "../../src/shared/index";
import * as testingSource from "../../src/testing/index";

interface PackageManifest {
  version: string;
  exports: Record<string, unknown>;
  dependencies: Record<string, string>;
}

const packageJson = JSON.parse(
  readFileSync(join(__dirname, "../../package.json"), "utf8")
) as PackageManifest;

const asRecord = (value: unknown): Record<string, unknown> =>
  value as Record<string, unknown>;

const ROOT_SURFACE = [
  "definePlugin",
  "defineBundle",
  "registerContributions",
  "panel",
  "page",
  "flow",
  "theme",
  "locale",
  "createPanelModel",
  "createPageModel",
  "createFlowModel",
  "createLocaleModel",
  "collectContributions",
  "contributionKey",
  "dedupeContributions",
  "withPluginId",
  "orderContributions",
  "catalogFromContributions",
  "emptyCatalog",
  "contributionsOfKind",
  "findContribution",
  "hasContribution",
  "catalogSize",
  "catalogContributions",
  "BundledSkillProvider",
  "createBundledSkillProvider",
  "createMockBundleContext",
  "assertBundleContext",
  "assertBundleServiceCall",
  "assertNoBundleServiceCall",
  "assertBundleServiceCallCount",
];

const SHARED_SURFACE = [
  "contributionKey",
  "dedupeContributions",
  "collectContributions",
  "collectContributionsOfKind",
  "withPluginId",
  "orderContributions",
  "createPanelModel",
  "createPageModel",
  "createFlowModel",
  "createLocaleModel",
  "emptyCatalog",
  "catalogFromContributions",
  "contributionsOfKind",
  "findContribution",
  "hasContribution",
  "catalogSize",
  "catalogContributions",
];

const TESTING_SURFACE = [
  "createMockPluginContext",
  "RecordingContributionRegistry",
  "InMemoryEventBus",
  "runPlugin",
  "runBundle",
  "createMockBundleContext",
  "assertBundleContext",
  "assertBundleServiceCall",
  "assertNoBundleServiceCall",
  "assertBundleServiceCallCount",
  "assertContribution",
  "assertNoContribution",
  "assertCatalogContains",
  "assertContributionOrder",
  "requireContribution",
];

const BACKEND_SURFACE = [
  "definePlugin",
  "defineBundle",
  "registerContributions",
  "isBackendPluginContribution",
  "isBackendPluginManifestEntry",
];

function expectSurface(
  module: Record<string, unknown>,
  names: string[]
): void {
  for (const name of names) {
    expect(module[name]).toBeDefined();
  }
}

describe("package export map", () => {
  it("declares the thin-adapter version and dependency ranges", () => {
    expect(packageJson.version).toBe("0.2.0");
    expect(packageJson.dependencies["@decaf-ts/integrations"]).toBe("^0.18.0");
    expect(packageJson.dependencies["@decaf-ts/ui-decorators"]).toBe("^0.25.0");
  });

  it("maps root, /shared, /testing, and /backend subpaths", () => {
    expect(packageJson.exports["."]).toBeDefined();
    expect(packageJson.exports["./shared"]).toBeDefined();
    expect(packageJson.exports["./testing"]).toBeDefined();
    expect(packageJson.exports["./backend"]).toBeDefined();
    expect(packageJson.exports["./package.json"]).toBeDefined();
  });

  it("resolves the package name and every subpath through node resolution", () => {
    const root = require.resolve("@decaf-ts/harness-plugin-sdk");
    const shared = require.resolve("@decaf-ts/harness-plugin-sdk/shared");
    const testing = require.resolve("@decaf-ts/harness-plugin-sdk/testing");
    const backend = require.resolve("@decaf-ts/harness-plugin-sdk/backend");

    for (const resolved of [root, shared, testing, backend]) {
      expect(existsSync(resolved)).toBe(true);
      expect(resolved).toContain(`${join("harness-plugin-sdk", "lib")}`);
    }
    expect(shared).not.toBe(root);
    expect(testing).not.toBe(root);
    expect(backend).not.toBe(root);
  });
});

describe("source entrypoints", () => {
  it("exposes the full adapter surface from the root entrypoint", () => {
    expectSurface(asRecord(rootSource), ROOT_SURFACE);
  });

  it("exposes the shared helpers from /shared", () => {
    expectSurface(asRecord(sharedSource), SHARED_SURFACE);
  });

  it("exposes the testing utilities from /testing", () => {
    expectSurface(asRecord(testingSource), TESTING_SURFACE);
  });

  it("exposes the backend contract and guards from /backend", () => {
    expectSurface(asRecord(backendSource), BACKEND_SURFACE);
  });
});
