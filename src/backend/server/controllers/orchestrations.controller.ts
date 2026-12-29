import "reflect-metadata";
import { Body, Controller, Headers, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import {
  remoteVisitorIsLimited,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError } from "../../../shared/errors";
import { personCheck } from "../auth/approval-access";
import {
  SessionsApiService,
  type CreateOrchestrationBody,
} from "../services/SessionsApiService";

const ORCHESTRATION_FIELDS: readonly (keyof CreateOrchestrationBody)[] = [
  "sessionId",
  "workspaceId",
  "teamId",
  "worktrees",
  "title",
];

function pick(body: unknown): CreateOrchestrationBody {
  const source =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const picked: Record<string, unknown> = {};
  for (const field of ORCHESTRATION_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      picked[field] = source[field];
    }
  }
  return picked as unknown as CreateOrchestrationBody;
}

function isLimitedDevice(headers?: ApprovalAccessHeaders): boolean {
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  return remoteVisitorIsLimited(visitor);
}

/**
 * @description REST surface for the conversations of the leads of teams
 * @summary Mounted at `/orchestrations`. A limited remote device is refused;
 * a person opens the conversation of the lead and the human check of a wide
 * agent goes through `personCheck`.
 * @class OrchestrationsController
 * @category Server
 */
@Controller("orchestrations")
export class OrchestrationsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Open the conversation of the lead of a team, or answer the one in use.
   * @param {CreateOrchestrationBody} body - session id, workspace, team and optional choices.
   * @param {ApprovalAccessHeaders} [headers] - human credential of the person.
   * @returns {Promise<Session>} the orchestration conversation.
   */
  @Post()
  create(
    @Body() body: CreateOrchestrationBody,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (isLimitedDevice(headers)) {
      throw new ComputerOnlyError(
        "This action is not open to a remote device"
      );
    }
    return Service.get<SessionsApiService>(
      "harness-session-api"
    ).createOrchestration(pick(body), personCheck(headers), this.context);
  }
}
