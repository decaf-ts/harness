import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { InteractionService } from "../../core/interaction/InteractionService";
import { InteractionValidationError } from "../../core/interaction/errors";
import { HarnessError } from "../../../shared/errors";
import { toInteractionSnapshot } from "../../core/interaction/models";
import type {
  InteractionAuthorization,
  InteractionSnapshot,
  InteractionSubmission,
} from "../../core/interaction/types";
import type { ApprovalAccessService } from "../auth/approval-access";

function interactions(): InteractionService {
  return Service.get<InteractionService>("harness-interactions");
}

async function verifyApproval(
  headers: ApprovalAccessHeaders | undefined
): Promise<InteractionAuthorization> {
  const grant = await Service.get<ApprovalAccessService>(
    APPROVAL_ACCESS_SERVICE_KEY
  ).verify(headers ?? {});
  const actor = typeof grant.actor === "string" ? grant.actor.trim() : "";
  if (!grant.allowed || !actor) {
    throw new HarnessError(
      "A valid human approval credential or nonce is required",
      "ApprovalUnauthorizedError",
      401
    );
  }
  return { actor, credentialSource: grant.via };
}

/**
 * @description REST surface for the core pending interactions
 * @summary Serves the questions of `ask_user` and `exit_plan_mode` and any
 * approval opened on the core `InteractionService`, independent of any plugin.
 * The routes mirror the terminal surface: list pending interactions of a
 * session, read one snapshot, answer, and cancel. An approval-kind answer or
 * cancellation requires a verified human credential or single-use nonce from
 * `ApprovalAccessService`; a question stays unauthenticated.
 * @class InteractionsController
 * @category Server
 * @example
 * ```typescript
 * const pending = await fetch(
 *   "http://127.0.0.1:3080/interactions?sessionId=session-1",
 * ).then((response) => response.json());
 * console.log(pending.length);
 * ```
 */
@Controller("interactions")
export class InteractionsController {
  static readonly description =
    "Serves pending core interactions and accepts answers and cancellations under /interactions.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List pending interactions, oldest first
   * @param {string} [sessionId] - restrict to one durable session.
   * @returns {Promise<InteractionSnapshot[]>} pending snapshots.
   */
  @Get()
  pending(@Query("sessionId") sessionId?: string): Promise<InteractionSnapshot[]> {
    return interactions().listPending(sessionId, this.context);
  }

  /**
   * @description Read one interaction snapshot
   * @param {string} id - the interaction id.
   * @returns {Promise<InteractionSnapshot>} the current snapshot.
   */
  @Get(":id")
  async snapshot(@Param("id") id: string): Promise<InteractionSnapshot> {
    return toInteractionSnapshot(await interactions().read(id, this.context));
  }

  /**
   * @description Answer a question or record an approval decision
   * @summary Approval-kind interactions require a verified human credential or
   * single-use nonce, and record the server-derived actor. The answer shape of
   * a question is validated by the interaction service.
   * @param {string} id - the interaction id.
   * @param {InteractionSubmission} body - the answer body.
   * @param {ApprovalAccessHeaders} [headers] - request headers carrying the human credential.
   * @returns {Promise<InteractionSnapshot>} the settled snapshot.
   */
  @Post(":id/answer")
  async answer(
    @Param("id") id: string,
    @Body() body: InteractionSubmission,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<InteractionSnapshot> {
    const current = await interactions().read(id, this.context);
    const authorization =
      current.kind === "approval"
        ? await verifyApproval(headers)
        : undefined;
    if (!body || typeof body !== "object" || !body.answer || typeof body.answer !== "object") {
      throw new InteractionValidationError(
        "An answer submission requires an answer object"
      );
    }
    const submission: InteractionSubmission = {
      answer: body.answer,
      ...(typeof body.reason === "string" ? { reason: body.reason } : {}),
      ...(authorization ? { authorization } : {}),
    };
    return interactions().submit(id, submission, this.context);
  }

  /**
   * @description Cancel a pending interaction
   * @summary Approval-kind cancellations require the same verified human
   * credential or nonce as approval decisions.
   * @param {string} id - the interaction id.
   * @param {object} [body] - optional cancellation body carrying a `reason`.
   * @param {ApprovalAccessHeaders} [headers] - request headers carrying the human credential.
   * @returns {Promise<InteractionSnapshot>} the cancelled snapshot.
   */
  @Post(":id/cancel")
  async cancel(
    @Param("id") id: string,
    @Body() body: { reason?: string } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<InteractionSnapshot> {
    const current = await interactions().read(id, this.context);
    const authorization =
      current.kind === "approval"
        ? await verifyApproval(headers)
        : undefined;
    return interactions().cancelWith(
      id,
      body?.reason,
      authorization,
      this.context
    );
  }
}
