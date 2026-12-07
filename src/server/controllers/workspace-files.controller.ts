import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/for-nest";
import { HarnessError } from "../../core/errors";
import { WorkspaceFiles } from "../../core/workspace/WorkspaceFiles";

function optionalInteger(value: unknown, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new HarnessError(
      `The ${field} query parameter must be an integer`,
      "ValidationError",
      400
    );
  }
  return parsed;
}

@Controller("workspaces")
export class WorkspaceFilesController {
  constructor(
    @Service("harness-workspace-files")
    private readonly files: WorkspaceFiles
  ) {}

  @Get(":workspaceId/files/read")
  read(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = ".",
    @Query("offset") offset?: string,
    @Query("limit") limit?: string
  ) {
    return this.files.read(workspaceId, path, {
      offset: optionalInteger(offset, "offset"),
      limit: optionalInteger(limit, "limit"),
    });
  }

  @Get(":workspaceId/files/list")
  list(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = ".",
    @Query("depth") depth?: string
  ) {
    return this.files.list(
      workspaceId,
      path,
      optionalInteger(depth, "depth")
    );
  }

  @Get(":workspaceId/files/meta")
  meta(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = "."
  ) {
    return this.files.meta(workspaceId, path);
  }
}
