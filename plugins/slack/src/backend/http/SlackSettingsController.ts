import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { SlackSettings } from "../../shared/models/SlackSettings.js";
import type { SlackSettingsService } from "../services/SlackSettingsService.js";

function settingsService(): SlackSettingsService {
  return Service.get<SlackSettingsService>("harness-slack-settings");
}

/**
 * @description Settings routes of the slack plugin
 * @summary `GET`/`PUT /slack/settings`. Registered in `registerAlways`, so a
 * form that is open when the plugin is turned off can still be saved.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class SlackSettingsController
 * @category Plugins
 */
@Controller("slack")
export class SlackSettingsController {
  static readonly description = "Serves the Slack notification settings.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Reads the Slack settings
   * @return {Promise<SlackSettings>} the settings row; the reference of the key, never the key.
   */
  @Get("settings")
  readSettings(): Promise<SlackSettings> {
    return settingsService().get(this.context);
  }

  /**
   * @description Saves the Slack settings, testing the connection when the key or the channel is new
   * @param {unknown} body - fields to change.
   * @return {Promise<SlackSettings>} settings after the change.
   */
  @Put("settings")
  saveSettings(@Body() body: unknown): Promise<SlackSettings> {
    return settingsService().update(body, this.context);
  }
}
