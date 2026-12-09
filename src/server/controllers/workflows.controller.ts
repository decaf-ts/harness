import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { WorkflowService } from "../../core/workflow/WorkflowService";
import type {
  CreateWorkflowRequest,
  ResumeWorkflowRunRequest,
  RunWorkflowRequest,
  UpdateWorkflowRequest,
  WorkflowDocument,
} from "../../core/workflow/types";

function workflows(): WorkflowService {
  return Service.get<WorkflowService>("harness-workflows");
}

/**
 * @description REST surface for the workflow editor and engine.
 * @summary Mounted at `/workflows`. Exposes workflow CRUD, validation,
 * versioning/publishing, and run lifecycle (start, list, read, resume),
 * delegating to the {@link WorkflowService}.
 * @class WorkflowController
 * @category Server
 */
@Controller("workflows")
export class WorkflowController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List workflows, optionally scoped to a project.
   * @param {string} [projectId] - only return workflows in this project.
   * @return {Promise<WorkflowView[]>} the workflows.
   * @method
   * @memberOf WorkflowController
   */
  @Get()
  list(@Query("projectId") projectId?: string) {
    return workflows().list({ projectId }, this.context);
  }

  /**
   * @description Create a workflow.
   * @param {CreateWorkflowRequest} body - the create payload.
   * @return {Promise<WorkflowView>} the created workflow.
   * @method
   * @memberOf WorkflowController
   */
  @Post()
  create(@Body() body: CreateWorkflowRequest) {
    return workflows().create(body, this.context);
  }

  /**
   * @description Validate an unsaved workflow document.
   * @param {object} body - the document to validate (`.document`).
   * @return {WorkflowValidationResult} the validation result.
   * @method
   * @memberOf WorkflowController
   */
  @Post("validate")
  validate(@Body() body: { document?: WorkflowDocument }) {
    return workflows().validate(body?.document as WorkflowDocument);
  }

  /**
   * @description Fetch a workflow run by id.
   * @param {string} runId - the run id.
   * @return {Promise<WorkflowRunView>} the run view.
   * @method
   * @memberOf WorkflowController
   */
  @Get("runs/:runId")
  getRun(@Param("runId") runId: string) {
    return workflows().getRun(runId, this.context);
  }

  /**
   * @description Resume a run paused at a human gate.
   * @param {string} runId - the run id.
   * @param {ResumeWorkflowRunRequest} body - the gate decision.
   * @return {Promise<WorkflowRunView>} the updated run.
   * @method
   * @memberOf WorkflowController
   */
  @Post("runs/:runId/resume")
  resume(
    @Param("runId") runId: string,
    @Body() body: ResumeWorkflowRunRequest
  ) {
    return workflows().resume(runId, body, {}, this.context);
  }

  /**
   * @description Fetch a workflow by id.
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowView>} the workflow.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return workflows().get(id, this.context);
  }

  /**
   * @description Patch a workflow's metadata or document.
   * @param {string} id - the workflow id.
   * @param {UpdateWorkflowRequest} body - the fields to update.
   * @return {Promise<WorkflowView>} the updated workflow.
   * @method
   * @memberOf WorkflowController
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateWorkflowRequest) {
    return workflows().update(id, body ?? {}, this.context);
  }

  /**
   * @description Delete a workflow.
   * @param {string} id - the workflow id.
   * @return {Promise<{id: string, removed: boolean}>} the removal receipt.
   * @method
   * @memberOf WorkflowController
   */
  @Delete(":id")
  async remove(@Param("id") id: string) {
    await workflows().remove(id, this.context);
    return { id, removed: true };
  }

  /**
   * @description Validate a persisted workflow's current document.
   * @summary Returns the stored document's validation result (issues, mix, and
   * badge) without re-saving or executing it.
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowValidationResult>} the validation result.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/validate")
  validateOne(@Param("id") id: string) {
    return workflows().validateById(id, this.context);
  }

  /**
   * @description Publish the current workflow document as a new version.
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowVersionView>} the published version.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/publish")
  publish(@Param("id") id: string) {
    return workflows().publish(id, this.context);
  }

  /**
   * @description List published versions of a workflow.
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowVersionView[]>} the published versions.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/versions")
  versions(@Param("id") id: string) {
    return workflows().versionsOf(id, this.context);
  }

  /**
   * @description Fetch a specific published revision of a workflow.
   * @param {string} id - the workflow id.
   * @param {string} revision - the revision number (parsed to a number).
   * @return {Promise<WorkflowVersionView>} the published version.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/versions/:revision")
  version(@Param("id") id: string, @Param("revision") revision: string) {
    return workflows().getVersion(id, Number(revision), this.context);
  }

  /**
   * @description Start a run of a workflow.
   * @param {string} id - the workflow id.
   * @param {RunWorkflowRequest} body - run input, variables, and overrides.
   * @return {Promise<WorkflowRunView>} the resulting run.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/run")
  run(@Param("id") id: string, @Body() body: RunWorkflowRequest) {
    return workflows().run(id, body ?? {}, {}, this.context);
  }

  /**
   * @description List runs of a workflow.
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowRunView[]>} the workflow's runs.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/runs")
  runs(@Param("id") id: string) {
    return workflows().listRuns(id, this.context);
  }
}
