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
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  BoardSyncService,
  type BoardSourceSaveInput,
} from "../../core/board/BoardSyncService";
import { BoardSyncRow } from "../../core/board/models";
import { assertComputerOnly } from "../auth/limited-device";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(BoardSyncRow);

function sync(): BoardSyncService {
  return Service.get(
    "harness-board-sync"
  ) as unknown as BoardSyncService;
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

  /**
   * @description Read one page of the log of one source in a scope.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [projectId] - project whose binding log is asked; absent asks the organization.
   * @param {string} [page] - page number from 1.
   * @param {string} [limit] - rows of the page, 1 to 200.
   */
  @Get("board/sources/:sourceId/log")
  log(
    @Param("sourceId") sourceId: string,
    @Query("projectId") projectId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    return sync().log(
      sourceId,
      {
        projectId,
        page: page === undefined || page === "" ? 1 : Number(page),
        limit: limit === undefined || limit === "" ? 50 : Number(limit),
      },
      this.context
    );
  }

  /**
   * @description Bring tickets named by addresses.
   * @param {{ links?: string[]; workspaceId?: string; projectId?: string }} body - the addresses and the scope.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   */
  @Post("board/intake/links")
  links(
    @Body() body: { links?: string[]; workspaceId?: string; projectId?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return sync().links(
      {
        links: body?.links as string[],
        ...(body?.workspaceId !== undefined
          ? { workspaceId: body.workspaceId }
          : {}),
        ...(body?.projectId !== undefined ? { projectId: body.projectId } : {}),
      },
      this.context
    );
  }

  /**
   * @description Read one board source and import its tickets.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {string} [organizationId] - organization scope of the reading.
   * @param {string} [projectId] - project scope of the reading.
   * @param {string} [workspaceId] - workspace scope of the reading.
   */
  @Post("board/intake/:sourceId")
  intake(
    @Param("sourceId") sourceId: string,
    @Query("organizationId") organizationId?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return sync().sync(
      sourceId,
      { organizationId, projectId, workspaceId },
      this.context
    );
  }
}
