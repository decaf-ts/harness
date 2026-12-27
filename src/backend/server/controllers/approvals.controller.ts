import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorIsLimited,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { HarnessError } from "../../../shared/errors";
import type {
  ApprovalBrokerService,
  ApprovalDecision,
} from "../../core/tools/ApprovalBrokerService";
import type { ApprovalAccessService } from "../auth/approval-access";

const MAX_APPROVAL_REASON_CHARS = 512;

function broker(): ApprovalBrokerService {
  return Service.get<ApprovalBrokerService>("harness-approval-broker");
}

function approvalAccess(): ApprovalAccessService {
  return Service.get<ApprovalAccessService>(APPROVAL_ACCESS_SERVICE_KEY);
}

/**
 * @description REST controller exposing pending tool approvals and decisions
 * @summary Serves `GET /approvals`, `GET /approvals/access`, `GET /approvals/:id`,
 * `POST /approvals/session`, and human-only `POST /approvals/:id` over the
 * approval broker service.
 * @class ApprovalsController
 * @category Server
 */
@Controller("approvals")
export class ApprovalsController {
  static readonly description =
    "Serves pending tool approvals and accepts explicit human approval decisions under /approvals.";

  /**
   * @description Lists currently pending approval requests
   * @return {ApprovalRequest[]} pending requests in creation order.
   * @method
   * @memberOf ApprovalsController
   */
  @Get()
  list() {
    return broker().pending();
  }

  /**
   * @description What the page has to ask after a refused decision
   * @param {ApprovalAccessHeaders} [headers] - request headers; a device is told `via: "device"`.
   * @return {Promise<object>} `{ secret: "pin" | "token" | null }`, with `via: "device"` for a device.
   * @method
   * @memberOf ApprovalsController
   */
  @Get("access")
  async access(@Headers() headers?: ApprovalAccessHeaders) {
    const visitor = remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> });
    const secret = await approvalAccess().secret(headers);
    const answer =
      secret === "pin"
        ? { secret, pinLength: await approvalAccess().pinLength() }
        : { secret };
    return remoteVisitorIsLimited(visitor) ? { ...answer, via: "device" } : answer;
  }

  /**
   * @description Returns one approval snapshot by id
   * @param {string} id - approval request id.
   * @return {ApprovalSnapshot} the current approval snapshot.
   * @throws {HarnessError} with `ApprovalNotFoundError` (404) when unknown.
   * @method
   * @memberOf ApprovalsController
   */
  @Get(":id")
  get(@Param("id") id: string) {
    const snapshot = broker().get(id);
    if (!snapshot) {
      throw new HarnessError(
        `Approval request "${id}" was not found`,
        "ApprovalNotFoundError",
        404
      );
    }
    return snapshot;
  }

  /**
   * @description Issues a short-lived single-use approval session token
   * @param {ApprovalAccessHeaders} [headers] - request headers carrying a static human credential.
   * @return {ApprovalSession} the issued token, expiry, derived actor, and header name.
   * @throws {HarnessError} with `ApprovalUnauthorizedError` (401) when the credential is missing or invalid.
   * @method
   * @memberOf ApprovalsController
   */
  @Post("session")
  createSession(@Headers() headers?: ApprovalAccessHeaders) {
    return approvalAccess().issueSession(headers ?? {});
  }

  /**
   * @description Records an explicit human approval or rejection
   * @param {string} id - approval request id.
   * @param {object} body - decision payload requiring a boolean `approved` flag.
   * @param {ApprovalAccessHeaders} [headers] - request headers carrying the human credential or nonce.
   * @return {Promise<ApprovalSnapshot>} the resolved approval snapshot.
   * @throws {HarnessError} with `ApprovalValidationError` (400) for invalid bodies.
   * @method
   * @memberOf ApprovalsController
   */
  @Post(":id")
  async respond(
    @Param("id") id: string,
    @Body()
    body: {
      approved?: unknown;
      actor?: unknown;
      reason?: unknown;
      at?: unknown;
    },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const grant = await approvalAccess().verify(headers ?? {});
    if (!body || typeof body !== "object" || typeof body.approved !== "boolean") {
      throw new HarnessError(
        "Approval responses require an explicit boolean approved flag",
        "ApprovalValidationError",
        400
      );
    }
    if (
      typeof body.reason === "string" &&
      body.reason.length > MAX_APPROVAL_REASON_CHARS
    ) {
      throw new HarnessError(
        `Approval reason must be at most ${MAX_APPROVAL_REASON_CHARS} characters`,
        "ApprovalValidationError",
        400
      );
    }
    const decision: ApprovalDecision = {
      id,
      approved: body.approved,
      actor: grant.actor,
      via: grant.via,
      ...(typeof body.reason === "string" ? { reason: body.reason } : {}),
      at: Date.now(),
    };
    return broker()
      .respond(id, decision)
      .then(() => broker().get(id));
  }
}
