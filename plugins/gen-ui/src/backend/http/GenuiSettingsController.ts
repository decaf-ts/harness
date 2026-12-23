/**
 * @module harness-genui/backend/http/GenuiSettingsController
 * @description Settings routes of the genui plugin.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { GenuiSettingsData } from "../../shared/models/GenuiSettings";
import type { GenuiSettingsService } from "../services/GenuiSettingsService";

const settings = (): GenuiSettingsService => Service.get<GenuiSettingsService>("harness-genui-settings");

/**
 * @description Settings routes of the genui plugin
 * @summary Mounted at `/genui/settings` by the loader's always registration, so the routes keep
 * answering after the plugin is turned off at run time.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class GenuiSettingsController
 * @category Plugins
 */
@Controller("genui")
export class GenuiSettingsController {
  static readonly description = "Serves the genui settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings in force
   * @return {Promise<GenuiSettingsData>} the stored row, or the environment values while none was saved.
   */
  @Get("settings")
  read(): Promise<GenuiSettingsData> {
    return settings().get(this.context);
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} body - fields to change.
   * @return {Promise<GenuiSettingsData>} the settings after the change.
   */
  @Put("settings")
  save(@Body() body: unknown): Promise<GenuiSettingsData> {
    return settings().update(body, this.context);
  }
}
