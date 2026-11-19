import "reflect-metadata";
import { Controller, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { PluginLoaderService } from "../../plugins/PluginLoaderService.js";
import type { PluginStatus } from "../../plugins/types.js";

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
    private readonly loader: PluginLoaderService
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
   * @description Enable a plugin's bundles
   * @param {string} id - the plugin package name.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginsController
   */
  @Post(":id/enable")
  enable(@Param("id") id: string): Promise<PluginStatus> {
    return this.loader.enable(id, this.context);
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
    return this.loader.disable(id, this.context);
  }
}
