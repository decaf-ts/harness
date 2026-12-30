import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  BoardSyncService,
  type BoardSourceSaveInput,
} from "../../core/board/BoardSyncService";
import { assertComputerOnly } from "../auth/limited-device";

function sync(): BoardSyncService {
  return Service.get<BoardSyncService>("harness-board-sync");
}

/**
 * @description REST surface for the settings of the board sources.
 * @summary Mounted at `/board/sources`: reads the lines of every source,
 * saves and forgets one source in a project or the organization, and tests a
 * connection. Writes and the test refuse a limited remote device with `403`.
 * @class BoardSourcesController
 * @category Board
 */
@Controller()
export class BoardSourcesController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Settings of every source in a scope.
   * @param {string} [projectId] - project asked; absent asks the organization.
   */
  @Get("board/sources/settings")
  settings(@Query("projectId") projectId?: string) {
    return sync().settings({ projectId }, this.context);
  }

  /**
   * @description Save the settings of one source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {BoardSourceSaveInput} body - enabled, config, optional key and project.
   * @param {string} [projectId] - project asked by the query instead of the body.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   */
  @Put("board/sources/:sourceId/settings")
  save(
    @Param("sourceId") sourceId: string,
    @Body() body: BoardSourceSaveInput,
    @Query("projectId") projectId?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    const input = {
      ...(body ?? ({} as BoardSourceSaveInput)),
      ...(body?.projectId === undefined && projectId !== undefined
        ? { projectId }
        : {}),
    } as BoardSourceSaveInput;
    return sync().save(sourceId, input, this.context);
  }

  /**
   * @description Forget the connection of one source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [projectId] - project whose connection is forgotten; absent is the organization.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   */
  @Delete("board/sources/:sourceId/settings")
  forget(
    @Param("sourceId") sourceId: string,
    @Query("projectId") projectId?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return sync().forget(sourceId, { projectId }, this.context);
  }

  /**
   * @description Test the connection of one source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [projectId] - project whose connection is tested; absent is the organization.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   */
  @Post("board/sources/:sourceId/test")
  test(
    @Param("sourceId") sourceId: string,
    @Query("projectId") projectId?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return sync().test(sourceId, { projectId }, this.context);
  }
}
