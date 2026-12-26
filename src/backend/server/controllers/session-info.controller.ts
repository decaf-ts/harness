import "reflect-metadata";
import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import "../../core/info/SessionInfoService";
import type { SessionInfoService } from "../../core/info/SessionInfoService";
import type {
  SessionConnectorsAnswer,
  SessionInstructionsAnswer,
  SessionTasksAnswer,
  SessionTaskStopAnswer,
} from "../../../shared/session/info";
import { RemoteMethodGuard } from "../auth/remote-method.guard";

function info(): SessionInfoService {
  return Service.get<SessionInfoService>("harness-session-info");
}

/**
 * @description HTTP surface of the session info box
 * @summary Mounted at `/sessions` behind {@link RemoteMethodGuard}; every route checks that the
 * conversation exists first and answers `404` otherwise.
 * @class SessionInfoController
 * @category Server
 * @memberOf module:harness/server/controllers
 */
@Controller("sessions")
@UseGuards(RemoteMethodGuard)
export class SessionInfoController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the connector states of the configured servers
   * @param {string} id - the conversation id.
   * @return {Promise<SessionConnectorsAnswer>} the connectors of the setting, in its order.
   */
  @Get(":id/connectors")
  connectors(@Param("id") id: string): Promise<SessionConnectorsAnswer> {
    return info().connectors(id, this.context);
  }

  /**
   * @description Read the instruction files whose text entered the prompt
   * @param {string} id - the conversation id.
   * @return {Promise<SessionInstructionsAnswer>} the instruction files in loader order.
   */
  @Get(":id/instructions")
  instructions(@Param("id") id: string): Promise<SessionInstructionsAnswer> {
    return info().instructions(id, this.context);
  }

  /**
   * @description List what runs in the background for a conversation
   * @param {string} id - the conversation id.
   * @return {Promise<SessionTasksAnswer>} the running tasks and the count of ended ones.
   */
  @Get(":id/tasks")
  tasks(@Param("id") id: string): Promise<SessionTasksAnswer> {
    return info().tasks(id, this.context);
  }

  /**
   * @description Stop one background task of a conversation
   * @param {string} id - the conversation id.
   * @param {string} taskId - job id of a command or child session id of an agent.
   * @return {Promise<SessionTaskStopAnswer>} `{ stopped: false }` when it had already ended.
   */
  @Post(":id/tasks/:taskId/stop")
  @HttpCode(200)
  stopTask(
    @Param("id") id: string,
    @Param("taskId") taskId: string
  ): Promise<SessionTaskStopAnswer> {
    return info().stopTask(id, taskId, this.context);
  }
}
