import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { InternalError } from "@decaf-ts/db-decorators";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { TaskChecksService } from "../../core/task/checks/TaskChecksService";
import { WorkspaceChecks } from "../../core/task/checks/models";
import { TaskError } from "../../core/task/errors";
import { personCheck, requestIsLimitedDevice } from "../auth/approval-access";

// Core cannot import `expose`; a generated route would write rows around the checks of the service.
expose("never")(WorkspaceChecks);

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

/**
 * @description REST surface for the checks of a workspace
 * @summary Mounted at `/workspaces/:id/checks`: reads what runs in the folder
 * of the workspace, saves the stored checks and approves the
 * `.harness/checks.json` file by its SHA-256. A limited remote device gets
 * `403` on every route; the writes ask the human check of a widening (`401`
 * when a credential is configured and none is sent). An unknown workspace is
 * `404`; a bad field, `400`; a file that changed, `409`.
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
  view(@Param("id") id: string, @Headers() headers?: ApprovalAccessHeaders) {
    assertComputerOnly(headers);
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
}
