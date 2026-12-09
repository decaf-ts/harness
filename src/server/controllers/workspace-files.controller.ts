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

/**
 * @description Read-only REST surface for workspace file browsing.
 * @summary Mounted under `/workspaces/:workspaceId/files`; lists directory
 * entries and reads bounded text windows for the tree/preview UI. Paths are
 * resolved and guarded by {@link WorkspaceFiles} against escaping the workspace
 * root.
 * @class WorkspaceFilesController
 * @category Workspaces
 */
@Controller("workspaces")
export class WorkspaceFilesController {
  constructor(
    @Service("harness-workspace-files")
    private readonly files: WorkspaceFiles
  ) {}

  /**
   * @description Read a bounded text window of one workspace file.
   */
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

  /**
   * @description List workspace directory entries to a bounded depth.
   */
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

  /**
   * @description Read metadata for one workspace path.
   */
  @Get(":workspaceId/files/meta")
  meta(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string = "."
  ) {
    return this.files.meta(workspaceId, path);
  }
}
