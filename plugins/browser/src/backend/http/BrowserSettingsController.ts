/**
 * @module harness-browser/backend/http/BrowserSettingsController
 * @description Settings routes of the browser plugin.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { DEFAULT_BROWSER_SETTINGS } from "../../shared/settings.js";
import type { BrowserSettingsService } from "../services/BrowserSettingsService.js";
import { type IBrowserHttpResponse, writeError } from "./BrowserController.js";

const settingsService = (): BrowserSettingsService => Service.get<BrowserSettingsService>("harness-browser-settings");

/**
 * @description Read and save the browser settings.
 * @summary Mounted by the loader's always registration, so the routes keep answering after the
 * plugin is turned off at run time. Like the other browser routes, it writes its own response.
 * @param {DecafRequestContext} context - request context injected by `for-nest`.
 * @class BrowserSettingsController
 * @category Plugins
 */
@Controller("browser")
export class BrowserSettingsController {
  static readonly description = "Serves the browser settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings, their defaults, whether the host has a display and the folder `outputDir` must stay inside.
   * @param {IBrowserHttpResponse} response - `200 {settings, defaults, display, outputDirRoot}`.
   */
  @Get("settings")
  async settings(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => ({
      settings: await settingsService().get(this.context),
      defaults: { ...DEFAULT_BROWSER_SETTINGS, id: undefined },
      display: settingsService().display(),
      outputDirRoot: settingsService().outputDirRoot(),
    }));
  }

  /**
   * @description Change some settings.
   * @param {unknown} body - `{settings: patch}`.
   * @param {IBrowserHttpResponse} response - `200 {settings}`, or `422` naming the invalid field.
   */
  @Put("settings")
  async updateSettings(@Body() body: unknown, @Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => ({
      settings: await settingsService().update((body as { settings?: unknown } | undefined)?.settings, this.context),
    }));
  }

  private async answer(response: IBrowserHttpResponse, body: () => Promise<unknown>): Promise<void> {
    try {
      response.status(200).json(await body());
    } catch (error) {
      writeError(response, error);
    }
  }
}
