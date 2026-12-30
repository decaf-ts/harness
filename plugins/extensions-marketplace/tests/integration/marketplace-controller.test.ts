/**
 * @module harness-extensions-marketplace/tests/integration/marketplace-controller.test
 * @summary Integration coverage for the marketplace REST surface: catalog and
 * per-entry reads, live installed-state merge through the harness plugin loader,
 * category filtering, and the 404 mapping for unknown entries.
 */

import { afterEach, describe, expect, vi } from "vitest";
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Query: () => () => undefined,
    Param: () => () => undefined,
    Post: () => methodDecorator(),
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import { Injectables } from "@decaf-ts/injectable-decorators";
import { MarketplaceController } from "../../src/http/MarketplaceController.js";
import {
  MarketplaceError,
  MarketplaceNotFoundError,
} from "../../src/errors.js";
import {
  MARKETPLACE_CATALOG_ENTRIES,
  buildMarketplaceCatalog,
} from "../../src/catalog.js";

function mask(): Record<symbol, unknown> {
  return (Injectables.getRegistry() as unknown as { cache: Record<symbol, unknown> })
    .cache;
}

function removePluginLoader(): void {
  delete mask()[Symbol.for("harness-plugins")];
}

function installPluginLoader(
  statuses: Array<{ name: string; enabled: boolean }>
): void {
  const loader = {
    status: vi.fn(async () => statuses),
  };
  Injectables.register(loader, Symbol.for("harness-plugins"), { singleton: true }, true);
}

describe("MarketplaceController without a plugin loader", () => {
  const controller = new MarketplaceController(undefined as any);

  afterEach(removePluginLoader);

  it("returns the curated catalog with everything not installed", async () => {
    const catalog = await controller.catalog();

    expect(catalog.catalogRevision).toBe(
      buildMarketplaceCatalog().catalogRevision
    );
    expect(catalog.entries).toHaveLength(MARKETPLACE_CATALOG_ENTRIES.length);
    expect(catalog.entries.every((entry) => entry.installed === false)).toBe(
      true
    );
    expect(catalog.entries.every((entry) => entry.enabled === false)).toBe(true);
  });

  it("filters the catalog by category", async () => {
    const catalog = await controller.catalog("attention");

    expect(catalog.entries.length).toBeGreaterThan(0);
    expect(catalog.entries.every((entry) => entry.category === "attention")).toBe(
      true
    );
    expect(
      catalog.entries.map((entry) => entry.packageName)
    ).toEqual(expect.arrayContaining([
      "@decaf-ts/harness-inbox",
      "@decaf-ts/harness-audit",
    ]));
  });

  it("treats a raw install route as absent and reuses the core detail path", async () => {
    const catalog = await controller.catalog();
    const sample = catalog.entries[0];

    expect(sample.install).toMatchObject({
      approvalGated: true,
      tool: "harness_plugins",
      action: "install",
    });
    expect(sample.detailPath).toBe(
      `/plugins/${encodeURIComponent(sample.packageName)}/detail`
    );
  });

  it("reads one entry by id and by package name", async () => {
    const sample = MARKETPLACE_CATALOG_ENTRIES[0];

    const byId = await controller.catalogEntry(sample.id);
    const byPackage = await controller.catalogEntry(sample.packageName);

    expect(byId.id).toBe(sample.id);
    expect(byId.packageName).toBe(sample.packageName);
    expect(byPackage.id).toBe(sample.id);
  });

  it("maps an unknown entry to MarketplaceNotFoundError (404)", async () => {
    const error = await controller.catalogEntry("not-a-real-entry").catch(
      (reason) => reason
    );

    expect(error).toBeInstanceOf(MarketplaceNotFoundError);
    expect((error as MarketplaceNotFoundError).code).toBe(404);
  });
});

describe("MarketplaceController with a live plugin loader", () => {
  const controller = new MarketplaceController(undefined as any);

  afterEach(removePluginLoader);

  it("merges installed/enabled state onto curated entries", async () => {
    installPluginLoader([
      { name: "@decaf-ts/harness-inbox", enabled: true },
      { name: "@decaf-ts/harness-audit", enabled: false },
    ]);

    const catalog = await controller.catalog();
    const inbox = catalog.entries.find(
      (entry) => entry.packageName === "@decaf-ts/harness-inbox"
    );
    const audit = catalog.entries.find(
      (entry) => entry.packageName === "@decaf-ts/harness-audit"
    );
    const marketplace = catalog.entries.find(
      (entry) => entry.packageName === "@decaf-ts/harness-extensions-marketplace"
    );

    expect(inbox?.installed).toBe(true);
    expect(inbox?.enabled).toBe(true);
    expect(audit?.installed).toBe(true);
    expect(audit?.enabled).toBe(false);
    expect(marketplace?.installed).toBe(false);
    expect(marketplace?.enabled).toBe(false);
  });

  it("reflects the installed state on a single entry read", async () => {
    installPluginLoader([{ name: "@decaf-ts/harness-inbox", enabled: true }]);

    const entry = await controller.catalogEntry("@decaf-ts/harness-inbox");

    expect(entry.installed).toBe(true);
    expect(entry.enabled).toBe(true);
  });

  it("wraps an unexpected loader failure in a marketplace error", async () => {
    Injectables.register(
      {
        status: vi.fn(async () => {
          throw new Error("loader unavailable");
        }),
      },
      Symbol.for("harness-plugins"),
      { singleton: true },
      true
    );

    const error = await controller.catalog().catch((reason) => reason);

    expect(error).toBeInstanceOf(MarketplaceError);
    expect((error as MarketplaceError).code).toBe(500);
  });
});
