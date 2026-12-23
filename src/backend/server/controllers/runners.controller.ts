import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { HarnessError } from "../../../shared/errors";
import { RunnerService } from "../services/RunnerService";
import type {
  RunnerCatalogView,
  RunnerMutationOptions,
  RunnerView,
} from "../services/RunnerService";

interface RunnerBody {
  organizationId?: string;
}

interface RunnerAssignmentBody extends RunnerBody {
  assigned?: boolean;
}

function options(body: RunnerBody | null | undefined): RunnerMutationOptions {
  return body?.organizationId
    ? { organizationId: body.organizationId }
    : {};
}

@Controller("runners")
export class RunnerController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly runners: RunnerService
  ) {}

  @Get()
  list(
    @Query("organizationId") organizationId?: string
  ): Promise<RunnerCatalogView> {
    return this.runners.list({ organizationId }, this.context);
  }

  @Post(":id/register")
  register(
    @Param("id") id: string,
    @Body() body?: RunnerBody
  ): Promise<RunnerView> {
    if (body != null && (typeof body !== "object" || Array.isArray(body))) {
      throw new HarnessError(
        "A runner registration body must be an object",
        "ValidationError",
        400
      );
    }
    return this.runners.register(id, options(body), this.context);
  }

  @Put(":id/assignment")
  assign(
    @Param("id") id: string,
    @Body() body?: RunnerAssignmentBody
  ): Promise<RunnerView> {
    if (body != null && (typeof body !== "object" || Array.isArray(body))) {
      throw new HarnessError(
        "A runner assignment body must be an object",
        "ValidationError",
        400
      );
    }
    const assigned = body?.assigned === undefined ? true : body.assigned;
    if (typeof assigned !== "boolean") {
      throw new HarnessError(
        "A runner assignment requires a boolean `assigned` field",
        "ValidationError",
        400
      );
    }
    return this.runners.assign(id, assigned, options(body), this.context);
  }
}
