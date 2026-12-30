import "reflect-metadata";
import { Body, Controller, Get, Headers, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError } from "../../../shared/errors";
import type { AgentConversationRow } from "../../../shared/agents/types";
import type { Session } from "../../../shared/session/models";
import { personCheck, requestIsLimitedDevice } from "../auth/approval-access";
import {
  SessionsApiService,
  type OpenAgentConversationBody,
} from "../services/SessionsApiService";

/**
 * @description REST surface for the main conversation of an agent in a workspace
 * @summary Mounted at `/agent-conversations`. A limited remote device reads the
 * list and follows its update item; it is refused on open. A person opens the
 * conversation of the agent and the human check of a wide agent goes through
 * `personCheck`.
 * @class AgentConversationsController
 * @category Server
 */
@Controller("agent-conversations")
export class AgentConversationsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Open the main conversation of an agent in a workspace, or answer the one that exists.
   * @param {OpenAgentConversationBody} body - agent id and workspace id.
   * @param {ApprovalAccessHeaders} [headers] - human credential of the person.
   * @returns {Promise<Session>} the main conversation.
   */
  @Post()
  create(
    @Body() body: OpenAgentConversationBody,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (requestIsLimitedDevice(headers)) {
      throw new ComputerOnlyError(
        "This action is not open to a remote device"
      );
    }
    return Service.get<SessionsApiService>(
      "harness-session-api"
    ).openAgentConversation(body, personCheck(headers), this.context) as Promise<Session>;
  }

  /**
   * @description Every agent of the library, by name, with what it does now in one workspace.
   * @param {string} [workspaceId] - workspace asked about.
   * @returns {Promise<AgentConversationRow[]>} one row for each agent.
   */
  @Get()
  list(@Query("workspaceId") workspaceId?: string): Promise<AgentConversationRow[]> {
    return Service.get<SessionsApiService>(
      "harness-session-api"
    ).agentConversations(workspaceId ?? "", this.context);
  }
}
