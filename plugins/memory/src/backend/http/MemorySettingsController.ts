/**
 * @module harness-memory/backend/http/MemorySettingsController
 * @description Settings routes of the memory plugin.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { MemorySettingsData } from "../../shared/models/MemorySettings";
import type { MemorySettingsService } from "../services/MemorySettingsService";

const settings = (): MemorySettingsService => Service.get<MemorySettingsService>("harness-memory-settings");

/**
 * @description Settings routes of the memory plugin
 * @summary Mounted at `/memory/settings` by the loader's always registration, so the routes keep
 * answering after the plugin is turned off at run time.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class MemorySettingsController
 * @category Plugins
 */
@Controller("memory")
export class MemorySettingsController {
  static readonly description = "Serves the memory settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings in force
   * @return {Promise<MemorySettingsData>} the stored row, or the environment values while none was saved.
   */
  @Get("settings")
  read(): Promise<MemorySettingsData> {
    return settings().get(this.context);
  }

  /**
   * @description Validate and save some fields
   * @param {unknown} body - fields to change.
   * @return {Promise<MemorySettingsData>} the settings after the change.
   */
  @Put("settings")
  save(@Body() body: unknown): Promise<MemorySettingsData> {
    return settings().update(body, this.context);
  }
}
