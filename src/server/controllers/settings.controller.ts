import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { HarnessError } from "../../core/errors.js";
import { SettingsService } from "../services/SettingsService.js";
import type { HarnessSettingsDocument } from "../models/settings.model.js";

/**
 * @description HTTP surface for the singleton harness settings
 * @class SettingsController
 * @category Server
 */
@Controller("settings")
export class SettingsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly settings: SettingsService
  ) {}

  /**
   * @description Read the current settings
   * @return {Promise<HarnessSettingsDocument>} the persisted settings.
   * @method
   * @memberOf SettingsController
   */
  @Get()
  get(): Promise<HarnessSettingsDocument> {
    return this.settings.get(this.context);
  }

  /**
   * @description Merge a partial settings document
   * @param {Record<string, any>} body - the values to merge.
   * @return {Promise<HarnessSettingsDocument>} the updated settings.
   * @method
   * @memberOf SettingsController
   */
  @Put()
  update(
    @Body() body: Record<string, any> = {}
  ): Promise<HarnessSettingsDocument> {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HarnessError(
        "Settings updates require an object body",
        "ValidationError",
        400
      );
    }
    const values =
      body.values && typeof body.values === "object" && !Array.isArray(body.values)
        ? body.values
        : body;
    return this.settings.update(values, this.context);
  }
}
