import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Req, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { GenuiActionInput, GenuiActionReceipt } from "../services/GenuiActionService";
import { GenuiActionService } from "../services/GenuiActionService";
import { genuiEtagMatches, GenuiAssetService } from "../services/GenuiAssetService";
import { GenuiEngineService } from "../services/GenuiEngineService";
import type { GenuiEngineJob } from "../../shared/engines";
import { GenuiNotFoundError, GenuiValidationError } from "../../shared/errors";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function actionService(): GenuiActionService {
  return Service.get<GenuiActionService>("harness-genui-actions");
}

function assetService(): GenuiAssetService {
  return Service.get<GenuiAssetService>("harness-genui-assets");
}

function engineService(): GenuiEngineService {
  return Service.get<GenuiEngineService>("harness-genui-engines");
}

interface GenuiHttpRequest {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface GenuiHttpResponse {
  setHeader(name: string, value: string | number | readonly string[]): void;
  status(code: number): GenuiHttpResponse;
  end(body?: unknown): void;
}

/**
 * @description HTTP surface for the GenUI plugin
 * @summary Mounted at `/genui` when the surface is enabled. `POST
 * /genui/actions` is the single action-intake seam: a rendered component's
 * interaction becomes a durable `genui/action` event plus the same
 * `[genui-action]` message the composer sends. `POST /genui/assets/:engine/ensure`
 * prepares one pinned engine for a drawing under the same access rule as the
 * asset route. `GET /genui/assets/:file` serves lazy engine bundles with the
 * audited flat-name regex, an explicit JavaScript content type, ETag
 * revalidation, and `nosniff`.
 * @class GenuiController
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * await fetch("http://127.0.0.1:3080/genui/actions", {
 *   method: "POST",
 *   headers: { "content-type": "application/json" },
 *   body: JSON.stringify({ sessionId: "s-1", name: "submit", payload: {} }),
 * });
 * ```
 */
@Controller("genui")
export class GenuiController {
  static readonly description =
    "Serves GenUI action intake and lazy engine asset routes under /genui.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Relay one rendered-component interaction to the model
   * @param {GenuiActionInput} body - session, action name, and payload.
   * @return {Promise<GenuiActionReceipt>} the enqueue receipt.
   * @throws {GenuiDisabledError} when the action loop is disabled.
   * @throws {GenuiValidationError} when the body is malformed.
   */
  @Post("actions")
  actions(@Body() body: GenuiActionInput): Promise<GenuiActionReceipt> {
    if (!body || typeof body !== "object") {
      throw new GenuiValidationError("A genui action requires an object body");
    }
    return actionService().relay(body, this.context);
  }

  /**
   * @description Ensure one rendering engine is installed for a drawing that needs it
   * @summary Uses the same access rule as the drawing asset route itself: the REST
   * authentication of the surface, with no extra loopback restriction, so a user on another
   * computer who can draw can also get this pinned engine. The id is one of the fixed list;
   * the answer waits for the single shared install and carries its final state.
   * @param {string} engine - engine id of the fixed list.
   * @return {Promise<GenuiEngineJob>} the final job state (`ready` or `failed`).
   */
  @ComputerOnly()
  @Post("assets/:engine/ensure")
  ensure(@Param("engine") engine: string): Promise<GenuiEngineJob> {
    return engineService().ensure(engine, this.context);
  }

  /**
   * @description Serve one lazy engine asset
   * @summary Fails closed for every non-asset name and missing file. HEAD is
   * handled by the HTTP adapter and receives the same headers.
   * @param {string} file - the flat `.js` file name.
   * @param {Request} req - the raw request (for `If-None-Match` and `?rev`).
   * @param {Response} res - the raw response.
   * @return {Promise<void>} resolves after the response is written.
   */
  @Get("assets/:file")
  async asset(
    @Param("file") file: string,
    @Req() req: GenuiHttpRequest,
    @Res() res: GenuiHttpResponse
  ): Promise<void> {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!file) {
      res.status(404).end();
      return;
    }
    let asset;
    try {
      asset = await assetService().read(file, this.context);
    } catch (error: unknown) {
      if (error instanceof GenuiNotFoundError) {
        res.status(404).end();
        return;
      }
      if (error instanceof GenuiValidationError) {
        res.status(404).end();
        return;
      }
      throw error;
    }
    const versioned = new URL(req.url ?? "/", "http://x").searchParams.has("rev");
    res.setHeader("Content-Type", asset.contentType);
    res.setHeader("ETag", asset.etag);
    res.setHeader(
      "Cache-Control",
      versioned ? "public, max-age=31536000, immutable" : "no-cache"
    );
    if (genuiEtagMatches(req.headers["if-none-match"], asset.etag)) {
      res.status(304).end();
      return;
    }
    res.status(200).end(asset.body);
  }
}

