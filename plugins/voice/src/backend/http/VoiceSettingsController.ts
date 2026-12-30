import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceSettings } from "../../shared/models/VoiceSettings.js";
import type { VoiceSettingsService } from "../services/VoiceSettingsService.js";

function settingsService(): VoiceSettingsService {
  return Service.get<VoiceSettingsService>("harness-voice-settings");
}

/**
 * @description Settings routes of the voice plugin
 * @summary `GET`/`PUT /voice/settings`. Registered in `registerAlways`, so a form that is open
 * when the plugin is turned off can still be saved.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceSettingsController
 * @category Plugins
 */
@Controller("voice")
export class VoiceSettingsController {
  static readonly description =
    "Serves the voice dictation settings.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Reads the voice settings
   * @return {Promise<VoiceSettings>} the settings row; the reference of the key, never the key.
   */
  @Get("settings")
  readSettings(): Promise<VoiceSettings> {
    return settingsService().get(this.context);
  }

  /**
   * @description Saves the voice settings
   * @param {unknown} body - fields to change.
   * @return {Promise<VoiceSettings>} settings after the change.
   */
  @Put("settings")
  saveSettings(@Body() body: unknown): Promise<VoiceSettings> {
    return settingsService().update(body, this.context);
  }
}
