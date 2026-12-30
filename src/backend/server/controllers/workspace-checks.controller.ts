import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { InternalError } from "@decaf-ts/db-decorators";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { TaskChecksService } from "../../core/task/checks/TaskChecksService";
import { WorkspaceCheckRun, WorkspaceChecks } from "../../core/task/checks/models";
import { TaskError } from "../../core/task/errors";
import { personCheck, requestIsLimitedDevice } from "../auth/approval-access";

// Core cannot import `expose`; a generated route would write rows around the checks of the service.
expose("never")(WorkspaceChecks);
expose("never")(WorkspaceCheckRun);

function checks(): TaskChecksService {
  return Service.get<TaskChecksService>("harness-task-checks");
}

/** Refuses a limited remote device a route that decides what runs. */
function assertComputerOnly(headers?: ApprovalAccessHeaders): void {
  if (requestIsLimitedDevice(headers)) {
    throw new InternalError(
      "This route is not open to a remote device",
      "ComputerOnlyError",
      403
    );
  }
}

function hashOf(body: { hash?: unknown } | undefined): string {
  const hash = body?.hash;
  if (typeof hash !== "string" || !hash.trim().length) {
    throw new TaskError("hash is required");
  }
  return hash.trim();
}

/** The checks named by a run request: absent for all, else 1 to 10 non-empty texts. */
function namesOf(body: { names?: unknown } | undefined): string[] | undefined {
  const names = body?.names;
  if (names === undefined) return undefined;
  if (
    !Array.isArray(names) ||
    names.length < 1 ||
    names.length > 10 ||
    !names.every(
      (name: unknown) => typeof name === "string" && name.trim().length > 0
    )
  ) {
    throw new TaskError("names must be a list of 1 to 10 check names");
  }
  return (names as string[]).map((name) => name.trim());
}

/**
 * @description REST surface for the checks of a workspace
 * @summary Mounted at `/workspaces/:id/checks`: reads what runs in the folder
 * of the workspace, saves the stored checks, approves the `.harness/checks.json`
 * file by its SHA-256, suggests the checks of the folder, writes the file from
 * the stored checks, runs the checks for a person, stops them, and answers
 * the last result of each check, one page of the runs and the log of one run.
 * A limited remote device reads the checks, the last results, the runs and the
 * log, and gets `403` on every write, on the suggestion, and on running or
 * stopping; the writes ask the human check of a widening (`401` when a
 * credential is configured and none is sent). An unknown workspace is `404`; a
 * bad field, `400`; a refused run or a file that changed, `409`. The suggestion
 * and the file route are not in `device-routes.ts`.
 * @class WorkspaceChecksController
 * @category Tasks
 */
@Controller("workspaces")
export class WorkspaceChecksController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read what runs for the workspace, and its checks file state.
   */
  @Get(":id/checks")
  view(@Param("id") id: string) {
    return checks().view(id, this.context);
  }

  /**
   * @description Save the stored checks of the workspace.
   * @throws {TaskError} (400) when a field is invalid or unknown.
   */
  @Put(":id/checks")
  async save(
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    await personCheck(headers)();
    return checks().save(id, body, this.context);
  }

  /**
   * @description Approve the checks file of the workspace folder by its hash.
   * @throws {TaskTransitionError} (409) when the hash is not the one of the file.
   */
  @Post(":id/checks/approve-file")
  async approveFile(
    @Param("id") id: string,
    @Body() body: { hash?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    await personCheck(headers)();
    return checks().approveFile(id, hashOf(body), this.context);
  }

  /**
   * @description Suggest the checks of the folder of the workspace; stores and runs nothing.
   */
  @Get(":id/checks/suggest")
  suggest(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return checks().suggest(id, this.context);
  }

  /**
   * @description Write `.harness/checks.json` from the stored checks and approve it.
   * @throws {TaskTransitionError} (409) when there is nothing to write, the folder is not real or the file exists.
   */
  @Post(":id/checks/file")
  async writeFile(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    await personCheck(headers)();
    return checks().writeFile(id, this.context);
  }

  /**
   * @description Run the checks of the workspace for a person, all or the named ones.
   * @throws {TaskError} (400) when `names` is not a list of 1 to 10 texts, or (404) for an unknown check.
   * @throws {TaskTransitionError} (409) when a run is active, the file waits for approval or is wrong, or there is no check.
   */
  @Post(":id/checks/run")
  async run(
    @Param("id") id: string,
    @Body() body: { names?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    await personCheck(headers)();
    return checks().runNow(id, namesOf(body), this.context);
  }

  /**
   * @description Stop the checks a person is running in the workspace.
   */
  @Post(":id/checks/stop")
  async stop(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    await personCheck(headers)();
    return checks().stop(id, this.context);
  }

  /**
   * @description Read the newest run of each check of the workspace, without the log.
   */
  @Get(":id/checks/last")
  last(@Param("id") id: string) {
    return checks().last(id, this.context);
  }

  /**
   * @description Read one page of the runs of the workspace, newest first, without the log.
   * @throws {TaskError} (400) when `page` or `limit` is not a whole number in its range.
   */
  @Get(":id/checks/runs")
  runs(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("taskId") taskId?: string
  ) {
    return checks().page(id, { page, limit, taskId }, this.context);
  }

  /**
   * @description Read the log kept for one run of the workspace.
   */
  @Get(":id/checks/runs/:runId/log")
  log(@Param("id") id: string, @Param("runId") runId: string) {
    return checks().runLog(id, runId, this.context);
  }
}
