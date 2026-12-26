import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/for-nest";
import { HarnessError } from "../../../shared/errors";
import {
  childEnvironment,
  refreshCommandEnvironmentFilter,
} from "../../core/tools/childEnvironment";
import { commandMark } from "../../core/tools/processTree";
import {
  HarnessJobService,
  type JobOutputReadLike,
  type JobReadLike,
  type JobViewLike,
} from "../../core/tools/builtin/job.service";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

export interface CreateJobBody {
  argv?: string[];
  cwd?: string;
  label?: string;
  sessionId?: string;
}

export interface KillJobBody {
  reason?: string;
  sessionId?: string;
}

@Controller("jobs")
export class JobsController {
  constructor(
    @Service("harness-jobs") protected readonly jobs: HarnessJobService
  ) {}

  @ComputerOnly({ unless: "terminal" })
  @Post()
  async create(@Body() body: CreateJobBody = {}): Promise<JobViewLike> {
    if (!Array.isArray(body.argv) || body.argv.length === 0) {
      throw new HarnessError("jobs create requires a non-empty argv array");
    }
    await refreshCommandEnvironmentFilter();
    return this.jobs.createCommandJob(
      {
        argv: body.argv,
        cwd: body.cwd,
        label: body.label,
        env: childEnvironment({ ...commandMark() }),
      },
      body.sessionId
    );
  }

  @Get()
  async list(@Query("sessionId") sessionId?: string): Promise<JobViewLike[]> {
    return this.jobs.list(sessionId);
  }

  @Get(":jobId")
  async get(
    @Param("jobId") jobId: string,
    @Query("sessionId") sessionId?: string
  ): Promise<JobViewLike> {
    return this.jobs.get(jobId, sessionId);
  }

  @Get(":jobId/output")
  async output(
    @Param("jobId") jobId: string,
    @Query("sessionId") sessionId?: string,
    @Query("from") from?: string
  ): Promise<JobReadLike | JobOutputReadLike> {
    if (from !== undefined) {
      const offset = Number(from);
      return this.jobs.readAt(jobId, offset, sessionId);
    }
    return this.jobs.output(jobId, sessionId);
  }

  @ComputerOnly({ unless: "terminal" })
  @Post(":jobId/kill")
  async kill(
    @Param("jobId") jobId: string,
    @Body() body: KillJobBody = {}
  ): Promise<{ outcome: "requested" | "already-finished"; job: JobViewLike }> {
    const outcome = await this.jobs.kill(
      jobId,
      body.sessionId,
      body.reason
    );
    const job = await this.jobs.get(jobId, body.sessionId);
    return { outcome, job };
  }
}
