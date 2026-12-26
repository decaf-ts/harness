/**
 * @module harness-hooks/backend/http/HooksController
 * @description REST surface of the hooks plugin.
 * @summary Serves the local-only hooks routes: `GET /hooks/sources` (resolved
 * sources plus the live settings), `POST /hooks/settings` (save the settings), `POST /hooks/trust` (trust a project source
 * at its shown sha256), `DELETE /hooks/trust` (remove the trust), the managed
 * hook routes under `/hooks/entries` and `POST /hooks/import`. Every route
 * answers 403 to a non-local peer.
 */
import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { resolve } from "node:path";
import type { HookSourcesResponse, HookTrustResponse, HooksSettings } from "../../shared/contracts.js";
import {
  HooksForbiddenError,
  HooksNotFoundError,
  HooksValidationError,
} from "../../shared/errors.js";
import { HookBridgeService } from "../services/HookBridgeService.js";
import { HookTrustStore } from "../services/HookTrustStore.js";
import { HookStore, type HookStoreResult, type HookTarget } from "../services/HookStore.js";
import { HooksSettingsService } from "../services/HooksSettingsService.js";
import { scanLegacyHooks } from "../sources/legacy-hooks.js";
import {
  PROJECT_HOOK_FILES,
  PROJECT_HOOK_SOURCE_IDS,
  type HookEntriesResponse,
  type HookInput,
  type HookPatch,
  type HookStoreErrorCode,
  type ProjectHookFile,
} from "../../shared/store.js";
import { decideHooksAccess } from "./local-access.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

interface HookHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function bridgeService(): HookBridgeService {
  return Service.get<HookBridgeService>("harness-hooks-bridge");
}

function trustStore(): HookTrustStore {
  return Service.get<HookTrustStore>("harness-hooks-trust");
}

function hookStore(): HookStore {
  return Service.get<HookStore>("harness-hooks-store");
}

const ERROR_STATUS: Partial<Record<HookStoreErrorCode, number>> = {
  unknownProject: 404,
  notFound: 404,
  duplicate: 409,
  operationFailed: 500,
};

/** Sends a store outcome: the value, or `{ code }` with its status. */
function respond<T>(response: any, result: HookStoreResult<T>): void {
  if (result.ok) response.status(200).json(result.value);
  else {
    response
      .status(ERROR_STATUS[result.code] ?? 400)
      .json({ code: result.code, error: result.code });
  }
}

/** Whether a source id is configured, or one of the managed project files. */
function isKnownSource(sourceId: string, context: any): boolean {
  return (
    Object.values(PROJECT_HOOK_SOURCE_IDS).includes(sourceId) ||
    bridgeService()
      .getSettings(context)
      .sources.some((source) => source.id === sourceId)
  );
}

/** Resolves `{ workspaceId?, file? }` through the workspace registry. */
async function targetOf(
  workspaceId: unknown,
  file: unknown,
  context: any
): Promise<HookTarget | undefined> {
  if (typeof workspaceId !== "string" || workspaceId === "") return {};
  const root = await bridgeService().projectRoot(workspaceId, context);
  if (!root) return undefined;
  return {
    root,
    file: PROJECT_HOOK_FILES.includes(file as ProjectHookFile)
      ? (file as ProjectHookFile)
      : "settings.json",
  };
}

const UNKNOWN_PROJECT = { ok: false, code: "unknownProject" } as const;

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
   * @description Save the hooks settings
   * @param {unknown} body - a whole settings document.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<object>} `{ settings }` as saved.
   * @method saveSettings
   */
  @ComputerOnly()
  @Post("settings")
  async saveSettings(
    @Body() body: unknown,
    @Req() request: HookHttpRequest
  ): Promise<{ settings: HooksSettings }> {
    this.assertLocal(request);
    const service = Service.get<HooksSettingsService>("harness-hooks-settings");
    return { settings: await service.save(body, this.context) };
  }

  /**
   * @description Trust a hook source file at its current sha256
   * @param {unknown} rawBody - `{ workspace, sourceId, sha256 }` body.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<void>} responds 200 with `{ trusted: true }`.
   * @method trust
   */
  @ComputerOnly()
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
    if (!isKnownSource(sourceId, this.context)) {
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
  @ComputerOnly()
  @Delete("trust")
  async untrust(
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest
  ): Promise<HookTrustResponse> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const workspace = resolve(requireString(body, "workspace"));
    const sourceId = requireString(body, "sourceId");
    if (!isKnownSource(sourceId, this.context)) {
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

  /**
   * @description List the managed hooks of a scope with the import candidates
   * @param {string} [workspaceId] - registered project; omit for the user scope.
   * @param {string} [file] - project file, `settings.json` by default.
   * @param {HookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<void>} responds a {@link HookEntriesResponse} or `{ code }`.
   * @method entries
   */
  @Get("entries")
  async entries(
    @Query("workspaceId") workspaceId: string | undefined,
    @Query("file") file: string | undefined,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const target = await targetOf(workspaceId, file, this.context);
    if (!target) return respond(response, UNKNOWN_PROJECT);
    const bridge = bridgeService();
    const running = new Set<string>();
    if (target.root) {
      const listing = await bridge.sources(target.root, this.context as any);
      for (const row of listing.sources) {
        if (row.resolvedPath) running.add(row.resolvedPath);
      }
    }
    const state = target.root
      ? await hookStore().projectState(target.root, target.file!, trustStore(), this.context as any)
      : undefined;
    const value: HookEntriesResponse = {
      projects: await bridge.projects(this.context as any),
      entries: await hookStore().list(target, this.context as any),
      legacy: await scanLegacyHooks({
        home: bridge.homeDirectory(this.context as any),
        ...(target.root ? { projectRoot: target.root } : {}),
        exclude: running,
      }),
      ...(state ? { projectFile: { ...state, workspace: target.root! } } : {}),
    };
    respond(response, { ok: true, value });
  }

  /**
   * @description Create a hook; it is on only when `confirmed` is true
   * @param {unknown} rawBody - scope, hook fields and `confirmed`.
   * @return {Promise<void>} responds the row or `{ code }`.
   * @method create
   */
  @ComputerOnly()
  @Post("entries")
  async create(
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const target = await targetOf(body["workspaceId"], body["file"], this.context);
    if (!target) return respond(response, UNKNOWN_PROJECT);
    respond(
      response,
      await hookStore().create(
        target,
        body as unknown as HookInput,
        {
          enabled: body["confirmed"] === true,
          origin: "created",
          trust: trustStore(),
        },
        this.context as any
      )
    );
  }

  /**
   * @description Edit or switch a hook; switching on needs `confirmed`
   * @param {string} id - row id.
   * @param {unknown} rawBody - scope, patch and `confirmed`.
   * @return {Promise<void>} responds the row or `{ code }`.
   * @method update
   */
  @ComputerOnly()
  @Post("entries/:id")
  async update(
    @Param("id") id: string,
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    if (body["enabled"] === true && body["confirmed"] !== true) {
      return respond(response, { ok: false, code: "confirmationRequired" });
    }
    const target = await targetOf(body["workspaceId"], body["file"], this.context);
    if (!target) return respond(response, UNKNOWN_PROJECT);
    const patch: HookPatch = {
      ...(typeof body["event"] === "string" ? { event: body["event"] } : {}),
      ...(typeof body["matcher"] === "string" || body["matcher"] === null
        ? { matcher: body["matcher"] }
        : {}),
      ...(typeof body["command"] === "string" ? { command: body["command"] } : {}),
      ...(typeof body["timeoutSec"] === "number" || body["timeoutSec"] === null
        ? { timeoutSec: body["timeoutSec"] }
        : {}),
      ...(body["dialect"] === "claude-code" || body["dialect"] === "codex"
        ? { dialect: body["dialect"] }
        : {}),
      ...(typeof body["enabled"] === "boolean" ? { enabled: body["enabled"] } : {}),
    };
    respond(response, await hookStore().update(target, id, patch, trustStore(), this.context as any));
  }

  /**
   * @description Delete a hook
   * @param {string} id - row id.
   * @param {unknown} rawBody - scope.
   * @return {Promise<void>} responds `{ id }` or `{ code }`.
   * @method remove
   */
  @ComputerOnly()
  @Delete("entries/:id")
  async remove(
    @Param("id") id: string,
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const target = await targetOf(body["workspaceId"], body["file"], this.context);
    if (!target) return respond(response, UNKNOWN_PROJECT);
    respond(response, await hookStore().remove(target, id, trustStore(), this.context as any));
  }

  /**
   * @description Import one candidate, always switched off
   * @summary The candidate is read again, so the file as it is now is stored.
   * @param {unknown} rawBody - target scope and `candidateId`.
   * @return {Promise<void>} responds the row or `{ code }`.
   * @method importHook
   */
  @ComputerOnly()
  @Post("import")
  async importHook(
    @Body() rawBody: unknown,
    @Req() request: HookHttpRequest,
    @Res() response: any
  ): Promise<void> {
    this.assertLocal(request);
    const body = asBody(rawBody);
    const target = await targetOf(body["workspaceId"], body["file"], this.context);
    if (!target) return respond(response, UNKNOWN_PROJECT);
    const candidates = await scanLegacyHooks({
      home: bridgeService().homeDirectory(this.context as any),
      ...(target.root ? { projectRoot: target.root } : {}),
    });
    const candidate = candidates.find(
      (item) => item.candidateId === body["candidateId"]
    );
    if (!candidate) return respond(response, { ok: false, code: "notFound" });
    respond(
      response,
      await hookStore().create(
        target,
        {
          event: candidate.event,
          matcher: candidate.matcher,
          command: candidate.command,
          timeoutSec: candidate.timeoutSec,
          dialect: candidate.harness,
        },
        { enabled: false, origin: "imported", trust: trustStore() },
        this.context as any
      )
    );
  }
}
