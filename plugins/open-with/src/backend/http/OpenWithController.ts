/**
 * @module harness-open-with/backend/http/OpenWithController
 * @description REST surface of the open-with plugin.
 * @summary Mounted at `/open-with`: `GET /open-with/apps` lists discovered
 * applications, `GET /open-with/apps/:id/icon` serves the app's own icon bytes,
 * `POST /open-with/launch` launches a discovered application for a registered
 * workspace folder and `POST /open-with/launch-path` launches it on one
 * workspace-relative path. Every handler delegates to
 * {@link OpenWithService} with the injected request context. The plugin's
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
  OpenWithAppsResponse,
  OpenWithIcon,
  OpenWithLaunchResponse,
} from "../../shared/contracts.js";
import { OpenWithService } from "../services/OpenWithService.js";

function openWithService(): OpenWithService {
  return Service.get<OpenWithService>("harness-open-with");
}

/** Minimal peer request surface read by the launch route. */
interface OpenWithHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

/** Minimal response surface used to write icon bytes. */
interface OpenWithHttpResponse {
  status(code: number): OpenWithHttpResponse;
  setHeader(name: string, value: string): void;
  send(body: Uint8Array): void;
}

/**
 * @description REST controller of the open-with plugin
 * @class OpenWithController
 * @category Plugins
 * @example
 * ```ts
 * const response = await fetch("http://127.0.0.1:3080/open-with/apps");
 * const { apps } = await response.json();
 * ```
 */
@Controller("open-with")
export class OpenWithController {
  static readonly description =
    "Serves the open-with REST API for machine application discovery, icons and launching.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the applications discovered on the machine
   * @return {Promise<OpenWithAppsResponse>} ordered discovered apps.
   */
  @Get("apps")
  apps(): Promise<OpenWithAppsResponse> {
    return openWithService().apps(this.context);
  }

  /**
   * @description Serve the own icon of a discovered application
   * @param {string} id - discovered application id.
   * @param {OpenWithHttpResponse} res - response receiving the image bytes.
   * @return {Promise<void>} resolves once the image is written.
   */
  @Get("apps/:id/icon")
  async icon(
    @Param("id") id: string,
    @Res() res: OpenWithHttpResponse
  ): Promise<void> {
    const icon: OpenWithIcon = await openWithService().icon(id, this.context);
    res.status(200);
    res.setHeader("content-type", icon.contentType);
    res.setHeader("cache-control", "no-store");
    res.send(Buffer.from(icon.bytes));
  }

  /**
   * @description Launch a discovered application in a registered workspace
   * @param {unknown} body - request body (`{ workspaceId, appId }` only).
   * @param {OpenWithHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<OpenWithLaunchResponse>} `{ opened: true, appId, appName }`.
   */
  @Post("launch")
  launch(
    @Body() body: unknown,
    @Req() request: OpenWithHttpRequest
  ): Promise<OpenWithLaunchResponse> {
    return openWithService().launch(
      body,
      request?.socket?.remoteAddress,
      this.context
    );
  }

  /**
   * @description Launch a discovered application on one workspace path
   * @param {unknown} body - request body (`{ workspaceId, appId, path }` only).
   * @param {OpenWithHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<OpenWithLaunchResponse>} `{ opened: true, appId, appName }`.
   */
  @Post("launch-path")
  launchPath(
    @Body() body: unknown,
    @Req() request: OpenWithHttpRequest
  ): Promise<OpenWithLaunchResponse> {
    return openWithService().launchPath(
      body,
      request?.socket?.remoteAddress,
      this.context
    );
  }
}
