import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../CreatorPipelineService.js";
import type {
  ApproveCreatorRequestInput,
  CreateCreatorRequestInput,
  CreatorAuditView,
  CreatorRequestView,
  PlanCreatorRequestInput,
} from "../types.js";

function pipeline(): CreatorPipelineService {
  return Service.get<CreatorPipelineService>(CREATOR_PIPELINE_SERVICE_KEY);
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
   * @return {Promise<{ id: string; removed: boolean }>} the deleted id and a `removed` flag.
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
   * @param {ApproveCreatorRequestInput} body The approval decision, actor, and note.
   * @return {Promise<CreatorRequestView>} the updated request view.
   */
  @Post("requests/:id/approve")
  approve(
    @Param("id") id: string,
    @Body() body: ApproveCreatorRequestInput
  ): Promise<CreatorRequestView> {
    return pipeline().approve(id, body ?? {});
  }

  /**
   * @description Applies an approved request through the plugin loader.
   * @param {string} id The request id.
   * @return {Promise<CreatorRequestView>} the `applied` request view.
   */
  @Post("requests/:id/apply")
  apply(@Param("id") id: string): Promise<CreatorRequestView> {
    return pipeline().apply(id);
  }

  /**
   * @description Rolls back an applied request.
   * @param {string} id The request id.
   * @return {Promise<CreatorRequestView>} the `rolled_back` request view.
   */
  @Post("requests/:id/rollback")
  rollback(@Param("id") id: string): Promise<CreatorRequestView> {
    return pipeline().rollback(id);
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
