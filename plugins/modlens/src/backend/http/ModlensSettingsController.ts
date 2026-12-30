/**
 * @module harness-modlens/backend/http/ModlensSettingsController
 * @description Settings routes of the modlens plugin.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ModlensSettingsData } from "../../shared/models/ModlensSettings";
import type { ModlensSettingsService } from "../services/ModlensSettingsService";

const settings = (): ModlensSettingsService => Service.get<ModlensSettingsService>("harness-modlens-settings");

/**
 * @description Settings routes of the modlens plugin
 * @summary Mounted at `/modlens/settings` by the loader's always registration, so the routes keep
 * answering after the plugin is turned off at run time.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class ModlensSettingsController
 * @category Plugins
 */
@Controller("modlens")
export class ModlensSettingsController {
  static readonly description = "Serves the modlens settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings in force
   * @return {Promise<ModlensSettingsData>} the stored row, or the environment values while none was saved.
   */
  @Get("settings")
  read(): Promise<ModlensSettingsData> {
    return settings().get(this.context);
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} body - fields to change.
   * @return {Promise<ModlensSettingsData>} the settings after the change.
   */
  @Put("settings")
  save(@Body() body: unknown): Promise<ModlensSettingsData> {
    return settings().update(body, this.context);
  }
}
