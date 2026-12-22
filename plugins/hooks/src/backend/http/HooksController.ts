/**
 * @module harness-hooks/backend/http/HooksController
 * @description REST surface of the hooks plugin.
 * @summary Serves the local-only hooks routes: `GET /hooks/sources` (resolved
 * sources plus the live settings), `POST /hooks/trust` (trust a project source
 * at its shown sha256) and `DELETE /hooks/trust` (remove the trust). Every
 * route answers 403 to a non-local peer.
 */
import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { resolve } from "node:path";
import type { HookSourcesResponse, HookTrustResponse } from "../../shared/contracts.js";
import {
  HooksForbiddenError,
  HooksNotFoundError,
  HooksValidationError,
} from "../../shared/errors.js";
import { HookBridgeService } from "../services/HookBridgeService.js";
import { HookTrustStore } from "../services/HookTrustStore.js";
import { decideHooksAccess } from "./local-access.js";

interface HookHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function bridgeService(): HookBridgeService {
  return Service.get<HookBridgeService>("harness-hooks-bridge");
}

function trustStore(): HookTrustStore {
  return Service.get<HookTrustStore>("harness-hooks-trust");
}

function requireString(
  body: Record<string, unknown>,
  key: string
): string {
  const value = body[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HooksValidationError(
      `The request requires a non-empty ${key} string`
    );
  }
  return value.trim();
}

function asBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HooksValidationError("The request body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

/**
 * @description REST controller of the hooks plugin
 * @class HooksController
 * @category Plugins
 */
@Controller("hooks")
export class HooksController {
  static readonly description =
    "Serves the local-only hooks source listing and project trust routes.";

  constructor(private readonly context: DecafRequestContext) {}

  private assertLocal(request?: HookHttpRequest): void {
    const decision = decideHooksAccess(request?.socket?.remoteAddress);
    if (!decision.allowed) {
      throw new HooksForbiddenError(
        decision.reason ?? "Hooks routes are local only"
      );
    }
  }

  /**
   * @description List resolved hook sources and the live settings
   * @param {string} [workspace] - optional workspace directory to scope project sources.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<HookSourcesResponse>} sources, settings, workspace and commands.
   * @method sources
   */
  @Get("sources")
  sources(
    @Query("workspace") workspace: string | undefined,
    @Req() request: HookHttpRequest
  ): Promise<HookSourcesResponse> {
    this.assertLocal(request);
    return bridgeService().sources(workspace, this.context as any);
  }

  /**
   * @description Trust a hook source file at its current sha256
   * @param {unknown} rawBody - `{ workspace, sourceId, sha256 }` body.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<void>} responds 200 with `{ trusted: true }`.
   * @method trust
   */
  @Post("trust")
  async trust(
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const workspace = resolve(requireString(body, "workspace"));
    const sourceId = requireString(body, "sourceId");
    const sha256 = requireString(body, "sha256");
    const bridge = bridgeService();
    const configured = bridge
      .getSettings()
      .sources.find((source) => source.id === sourceId);
    if (!configured) {
      throw new HooksNotFoundError(`Unknown hook source "${sourceId}"`);
    }
    const listing = await bridge.sources(workspace, this.context as any);
    const row =
      listing.sources.find(
        (source) => source.id === sourceId && source.workspace === workspace
      ) ?? listing.sources.find((source) => source.id === sourceId);
    if (!row) {
      throw new HooksNotFoundError(`Unknown hook source "${sourceId}"`);
    }
    if (typeof row.sha256 !== "string" || row.sha256.length === 0) {
      throw new HooksValidationError(
        `Hook source "${sourceId}" has no readable content to trust`
      );
    }
    if (row.sha256 !== sha256) {
      throw new HooksValidationError(
        `Hook source "${sourceId}" changed since it was shown; reload and trust it again`
      );
    }
    await trustStore().trust(workspace, sourceId, sha256, this.context as any);
    response.status(200).json({ trusted: true });
  }

  /**
   * @description Remove the trust of a project hook source
   * @param {unknown} rawBody - `{ workspace, sourceId }` body.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<HookTrustResponse>} `{ trusted: false }`.
   * @method untrust
   */
  @Delete("trust")
  async untrust(
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest
  ): Promise<HookTrustResponse> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const workspace = resolve(requireString(body, "workspace"));
    const sourceId = requireString(body, "sourceId");
    const configured = bridgeService()
      .getSettings()
      .sources.find((source) => source.id === sourceId);
    if (!configured) {
      throw new HooksNotFoundError(`Unknown hook source "${sourceId}"`);
    }
    const removed = await trustStore().untrust(
      workspace,
      sourceId,
      this.context as any
    );
    if (!removed) {
      throw new HooksNotFoundError(
        `Hook source "${sourceId}" is not trusted`
      );
    }
    return { trusted: false };
  }
}
