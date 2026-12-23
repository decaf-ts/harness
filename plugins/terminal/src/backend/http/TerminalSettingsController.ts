import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  TerminalSettingsData,
  TerminalSettingsPatch,
} from "../../shared/live";
import { TerminalSettingsService } from "../services/TerminalSettingsService";

function terminalSettings(): TerminalSettingsService {
  return Service.get<TerminalSettingsService>("harness-terminal-settings");
}

/**
 * @description Settings routes of the terminal plugin
 * @summary Mounted at `/terminal/settings` by the loader's always registration, so the routes keep
 * answering after the plugin is turned off. A server that starts with the plugin off never loads its
 * code and has no such route. The rest of `/terminal` stays in {@link TerminalController}.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class TerminalSettingsController
 * @category Plugins
 */
@Controller("terminal")
export class TerminalSettingsController {
  static readonly description =
    "Serves the terminal settings routes, also after the plugin is turned off.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the persisted terminal settings
   * @returns {Promise<TerminalSettingsData>} the current settings.
   */
  @Get("settings")
  getSettings(): Promise<TerminalSettingsData> {
    return terminalSettings().get(this.context);
  }

  /**
   * @description Save a terminal settings patch
   * @param {TerminalSettingsPatch} body - fields to change.
   * @returns {Promise<TerminalSettingsData>} settings after the change.
   */
  @Put("settings")
  updateSettings(
    @Body() body: TerminalSettingsPatch
  ): Promise<TerminalSettingsData> {
    return terminalSettings().update(body, this.context);
  }
}
