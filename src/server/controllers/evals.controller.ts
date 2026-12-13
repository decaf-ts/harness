import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { EvalService } from "../../core/eval/EvalService";
import type {
  CreateEvalSuiteRequest,
  EvalCaseInput,
  PromptVariant,
  RunEvalSuiteRequest,
  UpdateEvalSuiteRequest,
} from "../../core/eval/models";

function evals(): EvalService {
  return Service.get<EvalService>("harness-evals");
}

/**
 * @description REST surface for the eval plane (suites, datasets, runs, results).
 * @summary Mounted at `/evals`. Management routes cover suite CRUD and frozen
 * datasets; execution routes run a suite and stream nothing (the run completes
 * synchronously for deterministic fixtures); results routes expose per-case
 * grader scores. `POST /evals/prompt/compare` runs the prompt-evaluation
 * variant matrix. Every handler passes the decaf request context.
 * @class EvalsController
 * @category Evals
 */
@Controller("evals")
export class EvalsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List eval suites, optionally scoped to a project.
   */
  @Get()
  list(@Query("projectId") projectId?: string) {
    return evals().listSuites({ projectId }, this.context);
  }

  /**
   * @description Create an eval suite.
   */
  @Post()
  create(@Body() body: CreateEvalSuiteRequest) {
    return evals().createSuite(body, this.context);
  }

  /**
   * @description Compare prompt variants on a frozen dataset.
   */
  @Post("prompt/compare")
  compare(
    @Body()
    body: {
      suiteId?: string;
      cases?: EvalCaseInput[];
      variants?: PromptVariant[];
      modelIds?: string[];
    }
  ) {
    return evals().comparePrompt(
      {
        suiteId: body?.suiteId,
        cases: body?.cases,
        variants: body?.variants ?? [],
        modelIds: body?.modelIds,
      },
      this.context
    );
  }

  /**
   * @description Run one eval suite.
   */
  @Post(":id/run")
  run(@Param("id") id: string, @Body() body: RunEvalSuiteRequest) {
    return evals().run(id, body ?? {}, this.context);
  }

  /**
   * @description List runs for a suite.
   */
  @Get(":id/runs")
  runs(@Param("id") id: string) {
    return evals().listRuns(id, this.context);
  }

  /**
   * @description List the frozen cases of a suite.
   */
  @Get(":id/cases")
  cases(@Param("id") id: string) {
    return evals().listCases(id, this.context);
  }

  /**
   * @description Replace a suite's dataset and freeze a new revision.
   */
  @Put(":id/cases")
  freeze(
    @Param("id") id: string,
    @Body() body: { cases?: EvalCaseInput[]; revision?: string }
  ) {
    return evals().freezeDataset(
      id,
      body?.cases ?? [],
      body?.revision,
      this.context
    );
  }

  /**
   * @description Read one eval run.
   */
  @Get("runs/:runId")
  runDetail(@Param("runId") runId: string) {
    return evals().getRun(runId, this.context);
  }

  /**
   * @description List the per-case results of one run.
   */
  @Get("runs/:runId/results")
  results(@Param("runId") runId: string) {
    return evals().listResults(runId, this.context);
  }

  /**
   * @description Read one eval suite.
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return evals().getSuite(id, this.context);
  }

  /**
   * @description Patch an eval suite.
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateEvalSuiteRequest) {
    return evals().updateSuite(id, body ?? {}, this.context);
  }

  /**
   * @description Delete an eval suite and its cases.
   */
  @Delete(":id")
  remove(@Param("id") id: string) {
    return evals().removeSuite(id, this.context);
  }
}
