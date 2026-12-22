/**
 * @module harness-browser/backend/http/BrowserController
 * @description HTTP surface of the browser plugin.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { DEFAULT_BROWSER_SETTINGS } from "../../shared/settings.js";
import type { BrowserRuntimeService } from "../services/BrowserRuntimeService.js";
import type { BrowserSettingsService } from "../services/BrowserSettingsService.js";
import type { ChromeResolverService } from "../services/ChromeResolverService.js";

/** Response surface the routes write to. */
export interface IBrowserHttpResponse {
  status(code: number): IBrowserHttpResponse;
  json(body: unknown): unknown;
}

const settingsService = (): BrowserSettingsService => Service.get<BrowserSettingsService>("harness-browser-settings");
const runtimeService = (): BrowserRuntimeService => Service.get<BrowserRuntimeService>("harness-browser-runtime");
const chromeService = (): ChromeResolverService => Service.get<ChromeResolverService>("harness-browser-chrome");

/** Writes a failure as JSON with its status and the detail the client can act on. */
function writeError(response: IBrowserHttpResponse, error: unknown): void {
  const failure = error as { code?: unknown; name?: string; message?: string; field?: string; reason?: string };
  const status = typeof failure.code === "number" && failure.code >= 400 && failure.code <= 599 ? failure.code : 500;
  response.status(status).json({
    statusCode: status,
    error: failure.name ?? "BrowserError",
    // The decaf errors lead their message with the name and the code, which the body already has.
    message: (failure.message ?? String(error)).replace(/^\[[^\]]*\]\[\d+\]\s*/, ""),
    ...(failure.field === undefined ? {} : { field: failure.field }),
    ...(failure.reason === undefined ? {} : { reason: failure.reason }),
  });
}

/**
 * @description Settings and Chrome status routes of the browser plugin.
 * @summary Every handler writes its own response: the plugin gateway answers a returned value
 * with a fixed status, and these routes need theirs.
 * @param {DecafRequestContext} context - request context injected by `for-nest`.
 * @class BrowserController
 * @category Plugins
 */
@Controller("browser")
export class BrowserController {
  static readonly description = "Serves the browser settings and the Chrome discovery status.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings, their defaults and whether the host has a display.
   * @param {IBrowserHttpResponse} response - `200 {settings, defaults, display}`.
   */
  @Get("settings")
  async settings(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => ({
      settings: await settingsService().get(this.context),
      defaults: DEFAULT_BROWSER_SETTINGS,
      display: settingsService().display(),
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

  /**
   * @description Report the browser found on the server, or how to get one.
   * @param {IBrowserHttpResponse} response - `200 {state, chrome, activeSessions}`; on
   * `no-chrome` it also carries the platform, the candidates searched and the install options.
   */
  @Get("chrome/status")
  async chromeStatus(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => {
      const { activeSessions } = runtimeService();
      if (!(await settingsService().get(this.context)).enabled) {
        return { state: "disabled", chrome: { source: "none" }, activeSessions };
      }
      const { chrome, searched } = await chromeService().resolve(this.context);
      return chrome === undefined
        ? { ...chromeService().noChrome(searched), chrome: { source: "none" }, activeSessions }
        : { state: "ready", chrome, activeSessions };
    });
  }

  private async answer(response: IBrowserHttpResponse, body: () => Promise<unknown>): Promise<void> {
    try {
      response.status(200).json(await body());
    } catch (error) {
      writeError(response, error);
    }
  }
}
