/**
 * @module harness-plugin-sdk/tests/unit/adapter-reexports.test
 * @summary Unit coverage proving the harness adapter does not duplicate the
 * generic SDK: every re-exported authoring, contribution, catalog, testing,
 * and assertion reference is strictly the same object as the
 * `@decaf-ts/integrations/plugins/sdk` export, while the bundled skill provider
 * is the local `../../src/skills` implementation.
 */

import { describe, expect } from "vitest";
import * as sdk from "@decaf-ts/integrations/plugins/sdk";
import * as plugins from "@decaf-ts/integrations/plugins";
import * as backend from "../../src/backend";
import * as root from "../../src/index";
import * as shared from "../../src/shared/index";
import * as skills from "../../src/skills";
import * as testing from "../../src/testing/index";

const asRecord = (value: unknown): Record<string, unknown> =>
  value as Record<string, unknown>;

const sdkRecord = asRecord(sdk);
const pluginsRecord = asRecord(plugins);

function expectSameReferences(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
  names: string[]
): void {
  for (const name of names) {
    expect(actual[name]).toBeDefined();
    expect(expected[name]).toBeDefined();
    expect(actual[name]).toBe(expected[name]);
  }
}

describe("root adapter re-exports", () => {
  it("re-exports the authoring and decorator surface by reference", () => {
    expectSameReferences(asRecord(root), sdkRecord, [
      "definePlugin",
      "defineBundle",
      "registerContributions",
      "panel",
      "page",
      "flow",
      "theme",
      "locale",
    ]);
  });

  it("re-exports contribution models, helpers, and catalog utilities by reference", () => {
    expectSameReferences(asRecord(root), sdkRecord, [
      "createPanelModel",
      "createPageModel",
      "createFlowModel",
      "createLocaleModel",
      "contributionKey",
      "dedupeContributions",
      "collectContributions",
      "collectContributionsOfKind",
      "withPluginId",
      "orderContributions",
      "emptyCatalog",
      "catalogFromContributions",
      "contributionsOfKind",
      "findContribution",
      "hasContribution",
      "catalogSize",
      "catalogContributions",
    ]);
  });

  it("re-exports testing utilities and assertions by reference", () => {
    expectSameReferences(asRecord(root), sdkRecord, [
      "createMockPluginContext",
      "RecordingContributionRegistry",
      "InMemoryEventBus",
      "runPlugin",
      "runBundle",
      "assertContribution",
      "assertNoContribution",
      "assertCatalogContains",
      "assertContributionOrder",
      "requireContribution",
    ]);
  });

  it("re-exports the local bundled skill provider by reference", () => {
    expectSameReferences(asRecord(root), asRecord(skills), [
      "BundledSkillProvider",
      "createBundledSkillProvider",
    ]);
  });

  it("adds only the harness mock and assertions that the generic SDK lacks", () => {
    expect("createMockBundleContext" in sdkRecord).toBe(false);
    expect("assertBundleContext" in sdkRecord).toBe(false);
    expect("assertBundleServiceCall" in sdkRecord).toBe(false);

    expect(typeof root.createMockBundleContext).toBe("function");
    expect(typeof root.assertBundleContext).toBe("function");
    expect(typeof root.assertBundleServiceCall).toBe("function");
    expect(typeof root.assertNoBundleServiceCall).toBe("function");
    expect(typeof root.assertBundleServiceCallCount).toBe("function");
  });
});

describe("shared adapter re-exports", () => {
  it("re-exports contributions, models, catalog, and catalog assertions by reference", () => {
    expectSameReferences(asRecord(shared), sdkRecord, [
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
    ]);
  });
});

describe("testing adapter re-exports", () => {
  it("re-exports mock context, runners, and assertions by reference", () => {
    expectSameReferences(asRecord(testing), sdkRecord, [
      "createMockPluginContext",
      "RecordingContributionRegistry",
      "InMemoryEventBus",
      "runPlugin",
      "runBundle",
      "assertContribution",
      "assertNoContribution",
      "assertCatalogContains",
      "assertContributionOrder",
      "requireContribution",
    ]);
  });
});

describe("backend adapter re-exports", () => {
  it("re-exports the SDK and the backend guards by reference", () => {
    expectSameReferences(asRecord(backend), sdkRecord, [
      "definePlugin",
      "defineBundle",
      "registerContributions",
    ]);
    expectSameReferences(asRecord(backend), pluginsRecord, [
      "isBackendPluginContribution",
      "isBackendPluginManifestEntry",
    ]);
  });
});
