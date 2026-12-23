/**
 * @module harness-browser/backend/http/BrowserController
 * @description HTTP surface of the browser plugin.
 */
import "reflect-metadata";
import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { BrowserInstallError, BrowserNotFoundError } from "../../shared/errors.js";
import { DEFAULT_BROWSER_SETTINGS } from "../../shared/settings.js";
import type { IBrowserViewSource } from "../../shared/view-source.js";
import { parseBrowserCommand } from "../screencast/core.js";
import { type ISseResponse, SseStream, SseViewSink } from "../screencast/sse-sink.js";
import type { BrowserInstallService } from "../services/BrowserInstallService.js";
import type { BrowserRuntimeService } from "../services/BrowserRuntimeService.js";
import type { BrowserSettingsService } from "../services/BrowserSettingsService.js";
import type { ChromeResolverService } from "../services/ChromeResolverService.js";

/** Response surface the routes write to. */
export interface IBrowserHttpResponse extends ISseResponse {
  status(code: number): IBrowserHttpResponse;
  json(body: unknown): unknown;
}

/** Request facts the view routes read. */
export interface IBrowserHttpRequest {
  readonly method?: string;
  readonly socket?: { readonly localPort?: number };
}

/** Longest view id, which is a path segment chosen by the panel. */
const MAX_VIEW_ID = 128;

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
function writeError(response: IBrowserHttpResponse, error: unknown, code?: number): void {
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
 * @description View, settings and Chrome routes of the browser plugin.
 * @summary Every handler writes its own response: the plugin gateway answers a returned value
 * with a fixed status, and these routes need theirs.
 * @param {DecafRequestContext} context - request context injected by `for-nest`.
 * @class BrowserController
 * @category Plugins
 */
@Controller("browser")
export class BrowserController {
  static readonly description =
    "Serves the live browser views, the browser settings, the Chrome discovery status and the browser install.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings, their defaults and whether the host has a display.
   * @param {IBrowserHttpResponse} response - `200 {settings, defaults, display}`.
   */
  @Get("settings")
  async settings(@Res() response: IBrowserHttpResponse): Promise<void> {
    await this.answer(response, async () => ({
      settings: await settingsService().get(this.context),
      defaults: { ...DEFAULT_BROWSER_SETTINGS, id: undefined },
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
   * @description Stream the state of the install, starting with the current one.
   * @param {IBrowserHttpRequest} request - a `HEAD` request gets no stream.
   * @param {IBrowserHttpResponse} response - `200` event stream, ended when the plugin stops.
   */
  @Get("chrome/install")
  installEvents(@Req() request: IBrowserHttpRequest, @Res() response: IBrowserHttpResponse): void {
    if (request.method === "HEAD") {
      response.status(200).end();
      return;
    }
    const stream = new SseStream(response);
    stream.onClose(
      installService().subscribe(
        (event) => stream.event(event.t, event),
        () => stream.end()
      )
    );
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
   * @description Stream the events of a view.
   * @summary A view id longer than the limit answers `410`, which the panel reports as a view that
   * is gone instead of a missing backend.
   * @param {string} viewId - view id chosen by the panel.
   * @param {string | undefined} sessionId - session whose agent browser the view may show.
   * @param {IBrowserHttpRequest} request - its local port is the harness one, closed to the view.
   * @param {IBrowserHttpResponse} response - `200` event stream.
   */
  @Get("view/:viewId/stream")
  stream(
    @Param("viewId") viewId: string,
    @Query("sessionId") sessionId: string | undefined,
    @Req() request: IBrowserHttpRequest,
    @Res() response: IBrowserHttpResponse
  ): void {
    if (viewId.length > MAX_VIEW_ID) {
      writeError(response, new BrowserNotFoundError("The browser view does not exist"), 410);
      return;
    }
    if (request.method === "HEAD") {
      response.status(200).end();
      return;
    }
    const stream = new SseStream(response);
    const sink = new SseViewSink(stream);
    stream.onClose(() => this.views().detach(viewId, sink, this.context));
    const harnessPort = request.socket?.localPort;
    this.views().attach(viewId, sink, {
      ...(sessionId ? { sessionId } : {}),
      ...(harnessPort === undefined ? {} : { harnessPort }),
    }, this.context);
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
   * @param {string} viewId - view id of an open stream.
   * @param {string} command - command name, the same as `t` in the body.
   * @param {unknown} body - the command.
   * @param {IBrowserHttpResponse} response - `200 {ok: true}`, `404` without an open stream,
   * `422` on a malformed command, `423` on a refused address.
   */
  @Post("view/:viewId/:command")
  async command(
    @Param("viewId") viewId: string,
    @Param("command") command: string,
    @Body() body: unknown,
    @Res() response: IBrowserHttpResponse
  ): Promise<void> {
    await this.answer(response, async () => {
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
