/**
 * @module harness-settings/backend/http/GeneralSettingsController
 * @description Route of the general settings.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { GeneralSettingsValues } from "../../shared/settings.js";
import { GeneralSettingsService } from "../services/GeneralSettingsService.js";

/**
 * @description REST controller of the general settings
 * @class GeneralSettingsController
 * @category Plugins
 */
@Controller("general-settings")
export class GeneralSettingsController {
  static readonly description = "Reads and saves the general and theme settings.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): GeneralSettingsService {
    return Service.get<GeneralSettingsService>("harness-general-settings");
  }

  /**
   * @description Read the settings
   * @return {Promise<GeneralSettingsValues>} every field.
   * @method get
   */
  @Get()
  get(): Promise<GeneralSettingsValues> {
    return this.service().get(this.context);
  }

  /**
   * @description Save the fields of the body; the others keep their value
   * @param {unknown} body - the fields to change.
   * @return {Promise<GeneralSettingsValues>} every field after the save.
   * @method save
   */
  @Put()
  save(@Body() body: unknown): Promise<GeneralSettingsValues> {
    return this.service().save(body, this.context);
  }
}
