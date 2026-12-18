import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  AtFileSettings,
  AtFileSettingsUpdate,
} from "../../shared/contracts";
import { FilesValidationError } from "../../shared/errors";
import { FilesSettingsService } from "../services/FilesSettingsService";

function settingsService(): FilesSettingsService {
  return Service.get<FilesSettingsService>("harness-files-settings");
}

/**
 * @description Always-served settings REST surface for the files plugin
 * @summary Mounted at `/files/settings` by the loader's always registration, so
 * the settings screen can read and update the persisted row even while the
 * files plugin is disabled. The rest of the `/files` surface stays in
 * {@link FilesController} and is gated by the live plugin state.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class FilesSettingsController
 * @category Plugins
 */
@Controller("files")
export class FilesSettingsController {
  static readonly description =
    "Serves the always-available files plugin settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the resolved files settings
   * @returns {Promise<AtFileSettings>} the current settings.
   */
  @Get("settings")
  settings(): Promise<AtFileSettings> {
    return settingsService().get(this.context);
  }

  /**
   * @description Apply one settings update
   * @summary Rejects a body without `field` or `value` before delegating;
   * per-field validation happens in {@link FilesSettingsService.update}.
   * @param {AtFileSettingsUpdate} body - the single field mutation to apply.
   * @returns {Promise<AtFileSettings>} the settings after the update.
   * @throws {FilesValidationError} when `field` or `value` is missing.
   */
  @Put("settings")
  updateSettings(
    @Body() body: AtFileSettingsUpdate
  ): Promise<AtFileSettings> {
    if (!body || typeof body !== "object" || !("field" in body)) {
      throw new FilesValidationError(
        "A files settings update requires a field and value"
      );
    }
    if (!("value" in body)) {
      throw new FilesValidationError(
        "A files settings update requires a value"
      );
    }
    return settingsService().update(body, this.context);
  }
}
