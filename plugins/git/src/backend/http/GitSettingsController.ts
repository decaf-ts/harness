import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { GitSettingsValues } from "../../shared/settings.js";
import { GIT_SETTINGS_ID } from "../../shared/models/GitSettings.js";
import type { GitSettingsService } from "../services/GitSettingsService.js";

/** Answer of the settings routes: the form values and the id of the only row. */
export type GitSettingsAnswer = GitSettingsValues & { id: string };

function settings(): GitSettingsService {
  return Service.get<GitSettingsService>("harness-git-settings");
}

/**
 * @description Settings routes of the git plugin
 * @summary Mounted at `/git/settings` by the loader's always registration, so the routes keep
 * answering after the plugin is turned off at run time.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class GitSettingsController
 * @category Plugins
 */
@Controller("git")
export class GitSettingsController {
  static readonly description = "Serves the git settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the persisted git settings
   * @return {Promise<GitSettingsAnswer>} the current settings.
   */
  @Get("settings")
  async getSettings(): Promise<GitSettingsAnswer> {
    return { id: GIT_SETTINGS_ID, ...(await settings().get(this.context)) };
  }

  /**
   * @description Validate and save a settings patch
   * @param {unknown} body - fields to change.
   * @return {Promise<GitSettingsAnswer>} settings after the change.
   * @throws {GitValidationError} (400) for an unknown field or a refused value.
   */
  @Put("settings")
  async updateSettings(@Body() body: unknown): Promise<GitSettingsAnswer> {
    return { id: GIT_SETTINGS_ID, ...(await settings().save(body, this.context)) };
  }
}
