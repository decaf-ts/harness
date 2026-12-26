/**
 * @module harness-browser/backend/http/BrowserController
 * @description HTTP surface of the browser plugin.
 */
import "reflect-metadata";
import { Body, Controller, Delete, Get, Param, Post, Req, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { websocketSupport } from "@decaf-ts/harness-plugin-sdk/backend";
import { BrowserInstallError } from "../../shared/errors.js";
import type { IBrowserViewSource } from "../../shared/view-source.js";
import { parseBrowserCommand } from "../screencast/core.js";
import type { BrowserInstallService } from "../services/BrowserInstallService.js";
import type { BrowserRuntimeService } from "../services/BrowserRuntimeService.js";
import type { BrowserSettingsService } from "../services/BrowserSettingsService.js";
import type { ChromeResolverService } from "../services/ChromeResolverService.js";
/** Response surface the routes write to. */
export interface IBrowserHttpResponse {
  status(code: number): IBrowserHttpResponse;
  json(body: unknown): unknown;
}

/** Request facts the view routes read. */
export interface IBrowserHttpRequest {
  readonly method?: string;
  readonly socket?: { readonly localPort?: number };
}

const settingsService = (): BrowserSettingsService => Service.get<BrowserSettingsService>("harness-browser-settings");
const runtimeService = (): BrowserRuntimeService => Service.get<BrowserRuntimeService>("harness-browser-runtime");
const installService = (): BrowserInstallService => Service.get<BrowserInstallService>("harness-browser-install");
const chromeService = (): ChromeResolverService => Service.get<ChromeResolverService>("harness-browser-chrome");

/**
 * Writes a failure as JSON with its status and the detail the client can act on.
 * @param {IBrowserHttpResponse} response - response to write to.
 * @param {unknown} error - failure to report.
 * @param {number} [code] - status to use instead of the code of the error.
 */
export function writeError(response: IBrowserHttpResponse, error: unknown, code?: number): void {
  const failure = error as { code?: unknown; message?: string; field?: string; reason?: string };
  const status = code ?? (typeof failure.code === "number" && failure.code >= 400 && failure.code <= 599 ? failure.code : 500);
  response.status(status).json({
    statusCode: status,
    error: error instanceof Error ? error.constructor.name : "BrowserError",
    // The decaf errors lead their message with the name and the code, which the body already has.
    message: (failure.message ?? String(error)).replace(/^\[[^\]]*\]\[\d+\]\s*/, ""),
    ...(failure.field === undefined ? {} : { field: failure.field }),
    ...(failure.reason === undefined ? {} : { reason: failure.reason }),
  });
}

/**
 * @description View and Chrome routes of the browser plugin.
 * @summary Every handler writes its own response: the plugin gateway answers a returned value
 * with a fixed status, and these routes need theirs.
 * @param {DecafRequestContext} context - request context injected by `for-nest`.
 * @class BrowserController
 * @category Plugins
 */
@Controller("browser")
export class BrowserController {
  static readonly description =
    "Serves the live browser views, the Chrome discovery status and the browser install.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Report the browser found on the server, or how to get one.
   * @param {IBrowserHttpResponse} response - `200 {state, chrome, activeSessions}`; on
   * `no-chrome` it also carries the platform, the candidates searched and the install options;
   * when this Node takes no WebSocket it carries `cause`.
   */
  @Get("chrome/status")
  async chromeStatus(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => {
      const { activeSessions } = runtimeService();
      const reason = websocketSupport();
      const cause = reason === undefined ? {} : { cause: reason };
      if (!(await settingsService().get(this.context)).enabled) {
        return { state: "disabled", chrome: { source: "none" }, activeSessions, ...cause };
      }
      const { chrome, searched } = await chromeService().resolve(this.context);
      return chrome === undefined
        ? { ...chromeService().noChrome(searched), chrome: { source: "none" }, activeSessions, ...cause }
        : { state: "ready", chrome, activeSessions, ...cause };
    });
  }

  /**
   * @description Download a browser to the server.
   * @param {IBrowserHttpResponse} response - `202` with the state when the install started, `200`
   * when one runs or a browser is already there, `422` when no build exists for the machine.
   */
  @Post("chrome/install")
  async startInstall(@Res() response: IBrowserHttpResponse): Promise<void> {
    try {
      const { started, event } = await installService().start(this.context);
      response.status(started ? 202 : 200).json(event);
    } catch (error) {
      if (!(error instanceof BrowserInstallError)) return writeError(response, error);
      response.status(422).json({ ...installService().current, code: error.failure, error: error.detail });
    }
  }

  /**
   * @description The present state of the install job in JSON.
   * @param {IBrowserHttpResponse} response - `200` with the current install event.
   */
  @Get("chrome/install")
  async installState(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => installService().current);
  }

  /**
   * @description Cancel the install; during the system-libraries step only that step.
   * @param {IBrowserHttpResponse} response - `200` with the resulting state.
   */
  @Delete("chrome/install")
  async cancelInstall(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, () => installService().cancel());
  }

  /**
   * @description Tabs of the browser of a session; never starts a browser.
   * @param {string} sessionId - harness session id.
   * @param {IBrowserHttpResponse} response - answers `{ tabs }`.
   */
  @Get("sessions/:sessionId/tabs")
  async sessionTabs(@Param("sessionId") sessionId: string, @Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => ({ tabs: await runtimeService().tabs(sessionId, this.context) }));
  }

  /**
   * @description End the browser of a session, when its panel tab is closed.
   * @param {string} sessionId - harness session id.
   * @param {IBrowserHttpResponse} response - answers `{ ok: true }`.
   */
  @Delete("sessions/:sessionId")
  async endSession(@Param("sessionId") sessionId: string, @Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => {
      await runtimeService().cleanupSession(sessionId, this.context);
      return { ok: true };
    });
  }

  /**
   * @description Run one panel command on a view.
   * @summary The local port of the request is stored in the view before the command is looked
   * at: it is the harness port a view may not open. A command with no port stores none, and then
   * every loopback address counts as the harness.
   * @param {string} viewId - view id of an open view.
   * @param {string} command - command name, the same as `t` in the body.
   * @param {unknown} body - the command.
   * @param {IBrowserHttpRequest} request - its local port is the harness port, closed to the view.
   * @param {IBrowserHttpResponse} response - `200 {ok: true}`, `404` without an open view,
   * `422` on a malformed command, `423` on a refused address.
   */
  @Post("view/:viewId/:command")
  async command(
    @Param("viewId") viewId: string,
    @Param("command") command: string,
    @Body() body: unknown,
    @Req() request: IBrowserHttpRequest,
    @Res() response: IBrowserHttpResponse
  ): Promise<void> {
    await this.answer(response, async () => {
      this.views().setHarnessPort(viewId, request?.socket?.localPort, this.context);
      await this.views().command(viewId, parseBrowserCommand(command, body), this.context);
      return { ok: true };
    });
  }

  /** Source of the views; the only thing the view routes know about the browser. */
  protected views(): IBrowserViewSource {
    return Service.get("harness-browser-views") as unknown as IBrowserViewSource;
  }

  private async answer(response: IBrowserHttpResponse, body: () => Promise<unknown>): Promise<void> {
    try {
      response.status(200).json(await body());
    } catch (error) {
      writeError(response, error);
    }
  }
}
