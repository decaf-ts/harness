/**
 * @module harness-extensions-marketplace/tests/unit/catalog.test
 * @summary Unit coverage for the curated marketplace catalog: stable revision,
 * complete entries, the approval-gated install descriptor, installed-state
 * merge, detail paths, and lookup by id / package name.
 */

import { describe, expect } from "vitest";
import {
  MARKETPLACE_CATALOG_ENTRIES,
  MARKETPLACE_CATALOG_REVISION,
  buildMarketplaceCatalog,
  detailPathFor,
  findCatalogEntry,
} from "../../src/catalog.js";

describe("extensions marketplace catalog", () => {
  it("serves a stable revision and preserves the curated order", () => {
    const first = buildMarketplaceCatalog();
    const second = buildMarketplaceCatalog();

    expect(MARKETPLACE_CATALOG_REVISION).toBe(2);
    expect(first.catalogRevision).toBe(MARKETPLACE_CATALOG_REVISION);
    expect(second.catalogRevision).toBe(first.catalogRevision);
    expect(first.entries.map((entry) => entry.packageName)).toEqual(
      MARKETPLACE_CATALOG_ENTRIES.map((entry) => entry.packageName)
    );
  });

  it("round-trips every entry with a complete install descriptor", () => {
    const { entries } = buildMarketplaceCatalog();

    expect(entries.length).toBe(MARKETPLACE_CATALOG_ENTRIES.length);
    for (const entry of entries) {
      expect(typeof entry.id).toBe("string");
      expect(entry.id.length).toBeGreaterThan(0);
      expect(entry.packageName.startsWith("@decaf-ts/harness-")).toBe(true);
      expect(typeof entry.name).toBe("string");
      expect(entry.name.length).toBeGreaterThan(0);
      expect(typeof entry.description).toBe("string");
      expect(entry.description.length).toBeGreaterThan(0);
      expect(typeof entry.category).toBe("string");
      expect(entry.npm).toBe(entry.packageName);
      expect(entry.source).toContain("github.com/decaf-ts/harness");
      expect(entry.bundled).toBe(true);
      expect(entry.install).toEqual({
        approvalGated: true,
        tool: "harness_plugins",
        action: "install",
        npm: entry.npm,
      });
      expect(entry.detailPath).toBe(detailPathFor(entry.packageName));
      expect(entry.detailPath).toBe(
        `/plugins/${encodeURIComponent(entry.packageName)}/detail`
      );
    }
  });

  it("reports clean installed:false/enabled:false state when nothing is installed", () => {
    const { entries } = buildMarketplaceCatalog();

    for (const entry of entries) {
      expect(entry.installed).toBe(false);
      expect(entry.enabled).toBe(false);
    }
  });

  it("merges installed/enabled state by package name without reordering", () => {
    const [first, second] = MARKETPLACE_CATALOG_ENTRIES;
    const { entries } = buildMarketplaceCatalog([
      { name: first.packageName, enabled: true },
      { name: second.packageName, enabled: false },
    ]);

    expect(entries.map((entry) => entry.packageName)).toEqual(
      MARKETPLACE_CATALOG_ENTRIES.map((entry) => entry.packageName)
    );

    const installedFirst = entries.find(
      (entry) => entry.packageName === first.packageName
    );
    const installedSecond = entries.find(
      (entry) => entry.packageName === second.packageName
    );
    expect(installedFirst?.installed).toBe(true);
    expect(installedFirst?.enabled).toBe(true);
    expect(installedSecond?.installed).toBe(true);
    expect(installedSecond?.enabled).toBe(false);

    const notInstalled = entries.filter(
      (entry) =>
        entry.packageName !== first.packageName &&
        entry.packageName !== second.packageName
    );
    expect(notInstalled.length).toBeGreaterThan(0);
    expect(notInstalled.every((entry) => entry.installed === false)).toBe(true);
    expect(notInstalled.every((entry) => entry.enabled === false)).toBe(true);
  });

  it("finds entries by id and by package name", () => {
    const sample = MARKETPLACE_CATALOG_ENTRIES[0];

    expect(findCatalogEntry(sample.id)).toBe(sample);
    expect(findCatalogEntry(sample.packageName)).toBe(sample);
    expect(findCatalogEntry("does.not.exist")).toBeUndefined();
    expect(findCatalogEntry("@decaf-ts/harness-does-not-exist")).toBeUndefined();
  });

  it("curates the marketplace, inbox, and audit plugins", () => {
    expect(findCatalogEntry("extensions.marketplace")?.packageName).toBe(
      "@decaf-ts/harness-extensions-marketplace"
    );
    expect(findCatalogEntry("inbox")?.packageName).toBe(
      "@decaf-ts/harness-inbox"
    );
    expect(findCatalogEntry("audit")?.packageName).toBe(
      "@decaf-ts/harness-audit"
    );
  });

  it("keeps the curated entries frozen and leaves the input statuses untouched", () => {
    const installed = [{ name: MARKETPLACE_CATALOG_ENTRIES[0].packageName, enabled: true }];
    const snapshot = JSON.parse(JSON.stringify(installed));

    buildMarketplaceCatalog(installed);

    expect(installed).toEqual(snapshot);
    expect(Object.isFrozen(MARKETPLACE_CATALOG_ENTRIES)).toBe(true);
  });
});
