/**
 * @module harness-open-in-app/backend/http/OpenInAppController
 * @description REST surface of the open-in-app plugin.
 * @summary Mounted at `/open-in-app`: `GET /open-in-app/apps` lists discovered
 * applications, `GET /open-in-app/apps/:id/icon` serves the app's own icon bytes,
 * `POST /open-in-app/launch` launches a discovered application for a registered
 * workspace folder and `POST /open-in-app/launch-path` launches it on one
 * workspace-relative path. Every handler delegates to
 * {@link OpenInAppService} with the injected request context. The plugin's
 * controller registration gates every route: disabling the plugin makes them
 * answer `404` without a restart.
 */
import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  OpenInAppsResponse,
  OpenInAppIcon,
  OpenInAppLaunchResponse,
} from "../../shared/contracts.js";
import { OpenInAppService } from "../services/OpenInAppService.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function openInAppService(): OpenInAppService {
  return Service.get<OpenInAppService>("harness-open-in-app");
}

/** Minimal peer request surface read by the launch route. */
interface OpenInAppHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

/** Minimal response surface used to write icon bytes. */
interface OpenInAppHttpResponse {
  status(code: number): OpenInAppHttpResponse;
  setHeader(name: string, value: string): void;
  send(body: Uint8Array): void;
}

/**
 * @description REST controller of the open-in-app plugin
 * @class OpenInAppController
 * @category Plugins
 * @example
 * ```ts
 * const response = await fetch("http://127.0.0.1:3080/open-in-app/apps");
 * const { apps } = await response.json();
 * ```
 */
@Controller("open-in-app")
export class OpenInAppController {
  static readonly description =
    "Serves the open-in-app REST API for machine application discovery, icons and launching.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the applications discovered on the machine
   * @return {Promise<OpenInAppsResponse>} ordered discovered apps.
   */
  @Get("apps")
  apps(): Promise<OpenInAppsResponse> {
    return openInAppService().apps(this.context);
  }

  /**
   * @description Serve the own icon of a discovered application
   * @param {string} id - discovered application id.
   * @param {OpenInAppHttpResponse} res - response receiving the image bytes.
   * @return {Promise<void>} resolves once the image is written.
   */
  @Get("apps/:id/icon")
  async icon(
    @Param("id") id: string,
    @Res() res: OpenInAppHttpResponse
  ): Promise<void> {
    const icon: OpenInAppIcon = await openInAppService().icon(id, this.context);
    res.status(200);
    res.setHeader("content-type", icon.contentType);
    res.setHeader("cache-control", "no-store");
    res.send(Buffer.from(icon.bytes));
  }

  /**
   * @description Launch a discovered application in a registered workspace
   * @param {unknown} body - request body (`{ workspaceId, appId }` only).
   * @param {OpenInAppHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<OpenInAppLaunchResponse>} `{ opened: true, appId, appName }`.
   */
  @ComputerOnly()
  @Post("launch")
  launch(
    @Body() body: unknown,
    @Req() request: OpenInAppHttpRequest
  ): Promise<OpenInAppLaunchResponse> {
    return openInAppService().launch(
      body,
      request?.socket?.remoteAddress,
      this.context
    );
  }

  /**
   * @description Launch a discovered application on one workspace path
   * @param {unknown} body - request body (`{ workspaceId, appId, path }` only).
   * @param {OpenInAppHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<OpenInAppLaunchResponse>} `{ opened: true, appId, appName }`.
   */
  @ComputerOnly()
  @Post("launch-path")
  launchPath(
    @Body() body: unknown,
    @Req() request: OpenInAppHttpRequest
  ): Promise<OpenInAppLaunchResponse> {
    return openInAppService().launchPath(
      body,
      request?.socket?.remoteAddress,
      this.context
    );
  }
}
