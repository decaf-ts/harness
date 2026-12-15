import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type {
  MarketplaceCatalogView,
  MarketplaceEntryView,
} from "../contracts";
import {
  buildMarketplaceCatalog,
  findCatalogEntry,
  type InstalledPluginStatus,
} from "../catalog";
import { MarketplaceError, MarketplaceNotFoundError } from "../errors";

const log = Logging.for("HarnessExtensionsMarketplace");

/**
 * @description Minimal live plugin-loader surface the marketplace reads
 * @summary Structurally matches the harness `PluginLoaderService.status`
 * method so the plugin package stays decoupled from the harness source.
 * @interface PluginStatusSource
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
interface PluginStatusSource {
  status(context?: unknown): Promise<ReadonlyArray<InstalledPluginStatus>>;
}

function installedPlugins(): PluginStatusSource | undefined {
  try {
    return Service.get("harness-plugins") as unknown as
      | PluginStatusSource
      | undefined;
  } catch (error: unknown) {
    log.warn(
      "The harness plugin loader is unavailable; the marketplace will report no installed plugins",
      { error: error instanceof Error ? error.message : String(error) }
    );
    return undefined;
  }
}

/**
 * @description REST surface for the extensions marketplace
 * @summary Mounted at `/marketplace` while the marketplace plugin is enabled.
 * `GET /marketplace/catalog` returns the curated first-party catalog merged
 * with live installed/enabled state; `GET /marketplace/catalog/:id` returns one
 * entry. The installed-plugin list itself stays core at `GET /plugins`, and
 * per-plugin detail reuses the core `GET /plugins/:id/detail` route (see each
 * entry's `detailPath`). There is deliberately **no** install route: install is
 * tool-only and approval-gated through `harness_plugins`, so a client "add
 * plugin" action routes through the creator approval flow using the entry's
 * `install` descriptor. Disabling the marketplace plugin unmounts this
 * controller, leaving only the core installed list.
 * @class MarketplaceController
 * @category Plugins
 * @example
 * ```typescript
 * const catalog = await fetch("http://127.0.0.1:3080/marketplace/catalog").then(
 *   (response) => response.json(),
 * );
 * console.log(catalog.entries.filter((entry) => !entry.installed));
 * ```
 */
@Controller("marketplace")
export class MarketplaceController {
  static readonly description =
    "Serves curated extensions marketplace catalogue endpoints under /marketplace.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the curated catalog merged with live installed state
   * @summary Reads the current plugin statuses from the loader (falling back to
   * an empty list when it is unavailable), projects the curated catalog, and
   * optionally filters by exact category.
   * @param {string} [category] - optional category filter.
   * @returns {Promise<MarketplaceCatalogView>} the catalog view.
   * @throws {MarketplaceError} when projection fails for a non-typed reason.
   * @mermaid
   * sequenceDiagram
   *   autonumber
   *   participant C as Client
   *   participant M as MarketplaceController
   *   participant L as PluginLoader
   *   C->>M: GET /marketplace/catalog?category
   *   activate M
   *   M->>L: status(context)
   *   activate L
   *   L-->>M: InstalledPluginStatus[]
   *   deactivate L
   *   M->>M: buildMarketplaceCatalog(statuses)
   *   M-->>C: MarketplaceCatalogView
   *   deactivate M
   */
  @Get("catalog")
  async catalog(
    @Query("category") category?: string
  ): Promise<MarketplaceCatalogView> {
    try {
      const loader = installedPlugins();
      const statuses = loader ? await loader.status(this.context) : [];
      const view = buildMarketplaceCatalog(statuses);
      if (!category) return view;
      const wanted = category.trim().toLowerCase();
      return {
        ...view,
        entries: view.entries.filter(
          (item) => item.category === wanted
        ),
      };
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error) throw error;
      throw new MarketplaceError(
        error,
        "MarketplaceCatalogError",
        500
      );
    }
  }

  /**
   * @description Read one curated catalog entry by id or package name
   * @param {string} id - plugin id or npm package name.
   * @returns {Promise<MarketplaceEntryView>} the catalog entry.
   * @throws {MarketplaceNotFoundError} when the entry is not curated.
   */
  @Get("catalog/:id")
  async catalogEntry(@Param("id") id: string): Promise<MarketplaceEntryView> {
    const entry = findCatalogEntry(id);
    if (!entry) {
      throw new MarketplaceNotFoundError(
        `Marketplace entry "${id}" was not found`
      );
    }
    const loader = installedPlugins();
    const statuses = loader ? await loader.status(this.context) : [];
    const view = buildMarketplaceCatalog(statuses).entries.find(
      (item) => item.id === entry.id
    );
    if (!view) {
      throw new MarketplaceNotFoundError(
        `Marketplace entry "${id}" was not found`
      );
    }
    return view;
  }
}
