import "reflect-metadata";
import { Controller, Get, Param, Post, Query, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { PluginLoaderService } from "../../plugins/PluginLoaderService";
import { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import type { PluginStatus } from "../../plugins/types";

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
   * @description Read the revisioned client-plane contribution catalog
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
