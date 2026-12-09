import "reflect-metadata";
import { Controller, Get, Param, Post, Query, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { PluginLoaderService } from "../../plugins/PluginLoaderService";
import { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import type { PluginStatus } from "../../plugins/types";
import { buildPluginDetail, type PluginDetailView } from "./plugin-detail";

/**
 * @description HTTP surface for installed harness plugins
 * @summary Lists discovered plugins and toggles their bundle registrations.
 * Enabling or disabling after boot affects tools, prompt sections, and event
 * listeners; REST routes for plugin models are fixed when the Nest module is
 * built at boot. Every status carries `trustModel: "process"` because enabling
 * a plugin runs it with full process-level trust.
 * @class PluginsController
 * @category Server
 */
@Controller("plugins")
export class PluginsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly loader: PluginLoaderService,
    private readonly contributions: ContributionRegistry
  ) {}

  /**
   * @description List installed plugins and their state, including the process-level trust model
   * @return {Promise<PluginStatus[]>} the plugin statuses.
   * @method
   * @memberOf PluginsController
   */
  @Get()
  list(): Promise<PluginStatus[]> {
    return this.loader.status(this.context);
  }

  /**
   * @description Read the README, contribution map, and metadata of one plugin
   * @summary Returns the installed plugin's own README/CHANGELOG (bounded text
   * intended for the client's safe markdown subset), the capabilities it
   * declares, and every contribution it owns in the live catalog. Secrets are
   * never included; only manifest metadata and package-shipped documentation.
   * @param {string} id - the plugin package name.
   * @return {Promise<PluginDetailView>} the plugin detail payload.
   * @method
   * @memberOf PluginsController
   */
  @Get(":id/detail")
  detail(@Param("id") id: string): Promise<PluginDetailView> {
    return buildPluginDetail(
      this.loader,
      this.contributions,
      id,
      this.context
    );
  }

  /**
   * @description Read the revisioned client-plane contribution catalog
   * @summary Serves the live `@panel`/`@page`/`@flow`/`@theme`/`@locale`
   * contribution catalog tagged with its `catalogRevision`. A client that
   * already holds the current revision (`?rev=<n>`) receives a `304` so it can
   * keep its reconciled registry without re-parsing the payload.
   * @param {string} [rev] - the catalog revision the client already holds.
   * @param {any} res - the HTTP response used for the 304 revalidation path.
   * @return {void}
   * @method
   * @memberOf PluginsController
   */
  @Get("ui-contributions")
  uiContributions(@Query("rev") rev: string | undefined, @Res() res: any): void {
    const catalog = this.contributions.catalog();
    const parsed = rev === undefined ? Number.NaN : Number(rev);
    if (Number.isFinite(parsed) && parsed === catalog.catalogRevision) {
      res.status(304).end();
      return;
    }
    res.setHeader("cache-control", "no-cache");
    res.status(200).json(catalog);
  }

  /**
   * @description Serve an empty client UI entry module for plugins without a bundle
   * @summary The client probes `/plugins/:id/ui/index.js` for every plugin that
   * owns a contribution. Most plugins render through the model/rendering plane
   * and ship no client bundle, so a missing route produced a 404 on every load.
   * Returning an empty ES module keeps the best-effort dynamic import
   * successful and leaves the build-time contribution plane untouched.
   * @param {any} res - the raw HTTP response.
   * @return {void}
   * @method
   * @memberOf PluginsController
   */
  @Get(":id/ui/index.js")
  uiModule(@Res() res: any): void {
    res.setHeader("content-type", "text/javascript; charset=utf-8");
    res.setHeader("cache-control", "no-cache");
    res.status(200).send("export {};\n");
  }

  /**
   * @description Enable a plugin's bundles
   * @param {string} id - the plugin package name.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginsController
   */
  @Post(":id/enable")
  enable(@Param("id") id: string): Promise<PluginStatus> {
    return this.loader.setEnabled(id, true, this.context);
  }

  /**
   * @description Disable a plugin's bundles
   * @param {string} id - the plugin package name.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginsController
   */
  @Post(":id/disable")
  disable(@Param("id") id: string): Promise<PluginStatus> {
    return this.loader.setEnabled(id, false, this.context);
  }
}
