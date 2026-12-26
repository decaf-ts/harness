import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  verifyApprovalAccess,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../CreatorPipelineService.js";
import { CreatorApprovalUnauthorizedError } from "../errors.js";
import type {
  ApproveCreatorRequestInput,
  CreateCreatorRequestInput,
  CreatorAuditView,
  CreatorRequestView,
  PlanCreatorRequestInput,
} from "../types.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function pipeline(): CreatorPipelineService {
  return Service.get<CreatorPipelineService>(CREATOR_PIPELINE_SERVICE_KEY);
}

interface ApprovalAccessServiceLike {
  verify(headers?: ApprovalAccessHeaders): Promise<{ actor: string }>;
}

async function requireApprovalAccess(
  headers: ApprovalAccessHeaders | undefined
): Promise<{ actor: string }> {
  let service: ApprovalAccessServiceLike | undefined;
  try {
    const candidate = Service.get<any>(
      APPROVAL_ACCESS_SERVICE_KEY
    ) as ApprovalAccessServiceLike | undefined;
    if (candidate && typeof candidate.verify === "function") {
      service = candidate;
    }
  } catch {
    service = undefined;
  }
  if (service) return service.verify(headers ?? {});
  const decision = verifyApprovalAccess(headers ?? {});
  if (!decision.allowed) {
    throw new CreatorApprovalUnauthorizedError(decision.reason);
  }
  return { actor: decision.actor };
}

/**
 * @description HTTP surface for the creator request pipeline.
 * @summary Mounted at `/creator` only when the host bundle exposes
 * `registerModel` and `plugins`; it is dynamically imported so the existing
 * creator controller and bundle tests stay isolated. Exposes `/creator/requests`
 * CRUD plus the stage actions `plan`, `build`, `preview`, `diff`, `approve`,
 * `apply`, `rollback`, `cancel`, and `audit`. Every response is already redacted
 * by {@link CreatorPipelineService}.
 * @class CreatorRequestsController
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * const created = await fetch("http://127.0.0.1:3080/creator/requests", {
 *   method: "POST",
 *   headers: { "content-type": "application/json" },
 *   body: JSON.stringify({ prompt: "install a plugin called harness-sample" }),
 * }).then((response) => response.json());
 * await fetch(`http://127.0.0.1:3080/creator/requests/${created.id}/plan`, {
 *   method: "POST",
 * });
 * ```
 */
@ComputerOnly()
@Controller("creator")
export class CreatorRequestsController {
  static readonly description =
    "Exposes the creator request pipeline: create, plan, preview, approve, apply, roll back, cancel, and audit.";

  /**
   * @description Lists creator requests newest first.
   * @return {Promise<CreatorRequestView[]>} the redacted request views.
   */
  @Get("requests")
  list(): Promise<CreatorRequestView[]> {
    return pipeline().list();
  }

  /**
   * @description Creates a draft creator request.
   * @param {CreateCreatorRequestInput} body The request payload.
   * @return {Promise<CreatorRequestView>} the created request view.
   */
  @Post("requests")
  create(@Body() body: CreateCreatorRequestInput): Promise<CreatorRequestView> {
    return pipeline().create(body ?? {});
  }

  /**
   * @description Reads one creator request.
   * @param {string} id The request id.
   * @return {Promise<CreatorRequestView>} the redacted request view.
   */
  @Get("requests/:id")
  get(@Param("id") id: string): Promise<CreatorRequestView> {
    return pipeline().get(id);
  }

  /**
   * @description Deletes a request that is not applied.
   * @param {string} id The request id.
   * @return {Promise<object>} an object with the deleted `id` and a `removed` flag.
   */
  @Delete("requests/:id")
  remove(@Param("id") id: string): Promise<{ id: string; removed: boolean }> {
    return pipeline().remove(id);
  }

  /**
   * @description Plans a request and records its redacted plan.
   * @param {string} id The request id.
   * @param {PlanCreatorRequestInput} body Optional plan overrides.
   * @return {Promise<CreatorRequestView>} the `planned` request view.
   */
  @Post("requests/:id/plan")
  plan(
    @Param("id") id: string,
    @Body() body: PlanCreatorRequestInput
  ): Promise<CreatorRequestView> {
    return pipeline().plan(id, body ?? {});
  }

  /**
   * @description Builds the sandbox preview and diff for a planned request.
   * @param {string} id The request id.
   * @return {Promise<CreatorRequestView>} the `preview` request view.
   */
  @Post("requests/:id/build")
  build(@Param("id") id: string): Promise<CreatorRequestView> {
    return pipeline().build(id);
  }

  /**
   * @description Returns the request preview and diff, or `null` when unbuilt.
   * @param {string} id The request id.
   * @return {Promise<object>} `{ requestId, status, preview, diff }`.
   */
  @Get("requests/:id/preview")
  async preview(@Param("id") id: string) {
    const view = await pipeline().get(id);
    return {
      requestId: view.id,
      status: view.status,
      preview: view.preview ?? null,
      diff: view.diff ?? null,
    };
  }

  /**
   * @description Returns the request diff, or `null` when unbuilt.
   * @param {string} id The request id.
   * @return {Promise<object>} `{ requestId, diff }`.
   */
  @Get("requests/:id/diff")
  async diff(@Param("id") id: string) {
    const view = await pipeline().get(id);
    return { requestId: view.id, diff: view.diff ?? null };
  }

  /**
   * @description Records an approval decision for a previewed request.
   * @param {string} id The request id.
   * @param {ApproveCreatorRequestInput} body The approval decision and note; any body actor is ignored.
   * @param {ApprovalAccessHeaders} [headers] Request headers carrying the human credential or nonce.
   * @return {Promise<CreatorRequestView>} the updated request view.
   */
  @Post("requests/:id/approve")
  async approve(
    @Param("id") id: string,
    @Body() body: ApproveCreatorRequestInput,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<CreatorRequestView> {
    const grant = await requireApprovalAccess(headers);
    const input = body && typeof body === "object" ? body : {};
    return pipeline().approve(id, {
      approved: input.approved,
      note: input.note,
      previewDigest: input.previewDigest,
      actor: grant.actor,
    });
  }

  /**
   * @description Applies an approved request through the plugin loader.
   * @param {string} id The request id.
   * @param {ApprovalAccessHeaders} [headers] Request headers carrying the human approval credential.
   * @return {Promise<CreatorRequestView>} the `applied` request view.
   */
  @Post("requests/:id/apply")
  async apply(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<CreatorRequestView> {
    const grant = await requireApprovalAccess(headers);
    return pipeline().apply(id, { actor: grant.actor });
  }

  /**
   * @description Rolls back an applied request.
   * @param {string} id The request id.
   * @param {ApprovalAccessHeaders} [headers] Request headers carrying the human approval credential.
   * @return {Promise<CreatorRequestView>} the `rolled_back` request view.
   */
  @Post("requests/:id/rollback")
  async rollback(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<CreatorRequestView> {
    const grant = await requireApprovalAccess(headers);
    return pipeline().rollback(id, { actor: grant.actor });
  }

  /**
   * @description Cancels a request that has not been applied.
   * @param {string} id The request id.
   * @return {Promise<CreatorRequestView>} the `cancelled` request view.
   */
  @Post("requests/:id/cancel")
  cancel(@Param("id") id: string): Promise<CreatorRequestView> {
    return pipeline().cancel(id);
  }

  /**
   * @description Returns the redacted audit trail for a request.
   * @param {string} id The request id.
   * @return {Promise<CreatorAuditView[]>} audit events, oldest first.
   */
  @Get("requests/:id/audit")
  audit(@Param("id") id: string): Promise<CreatorAuditView[]> {
    return pipeline().auditTrail(id);
  }
}
