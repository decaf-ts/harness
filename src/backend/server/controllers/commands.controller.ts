import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { RemoteMethodGuard } from "../auth/remote-method.guard";
import { CommandDispatcherService } from "../services/CommandDispatcherService";
import type {
  CommandDescriptor,
  CommandDispatchRequest,
  CommandDispatchResult,
} from "../../plugins/commands/types";

/**
 * @description HTTP surface for plugin slash commands
 * @summary Lists the runnable commands from the live plugin catalogue and
 * dispatches one inside a bounded execution context. Conversation-scoped
 * dispatch is also exposed from `POST /sessions/:id/commands`; this controller
 * accepts an explicit `sessionId` so a client that already holds the session
 * can share one endpoint.
 * @class CommandsController
 * @category Server
 */
@Controller("commands")
@UseGuards(RemoteMethodGuard)
export class CommandsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly dispatcher: CommandDispatcherService
  ) {}

  /**
   * @description List every runnable slash command
   * @param {string} [workspaceId] - workspace whose command files are included.
   * @return {Promise<CommandDescriptor[]>} the command descriptors.
   * @method
   * @memberOf CommandsController
   */
  @Get()
  list(
    @Query("workspaceId") workspaceId?: string
  ): Promise<CommandDescriptor[]> {
    return this.dispatcher.list(workspaceId, this.context);
  }

  /**
   * @description Dispatch one slash command
   * @param {string} id - the command id.
   * @param {CommandDispatchRequest} body - optional session/task context and args.
   * @return {Promise<CommandDispatchResult>} the redacted result.
   * @method
   * @memberOf CommandsController
   */
  @Post(":id/dispatch")
  dispatch(
    @Param("id") id: string,
    @Body() body: CommandDispatchRequest = {}
  ): Promise<CommandDispatchResult> {
    return this.dispatcher.dispatch(id, body ?? {}, this.context);
  }
}
