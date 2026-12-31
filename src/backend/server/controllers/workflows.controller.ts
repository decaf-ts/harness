import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Sse,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { map, type Observable } from "rxjs";
import { WorkflowService } from "../../core/workflow/WorkflowService";
import { WorkflowTriggerService } from "../../core/workflow/WorkflowTriggerService";
import { hasCommandBlock } from "../../core/workflow/commandBlock";
import {
  WorkflowTriggerEvent,
  WorkflowTriggerRow,
} from "../../core/workflow/models";
import type {
  CreateWorkflowRequest,
  ResumeWorkflowRunRequest,
  RunWorkflowRequest,
  UpdateWorkflowRequest,
  WorkflowDocument,
  WorkflowTriggerOverview,
  WorkflowTriggerView,
} from "../../core/workflow/types";
import { parseAfter, resolveCursor } from "../events/frames";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { remoteVisitorOf } from "@decaf-ts/harness-plugin-sdk/shared";
import { personCheck } from "../auth/approval-access";
import { assertComputerOnly, isLimitedDevice } from "../auth/limited-device";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(WorkflowTriggerRow);
expose("never")(WorkflowTriggerEvent);

/** Who answers a gate: the admitted device, or this computer when none. */
function approverOf(headers?: ApprovalAccessHeaders): {
  id: string;
  name: string;
} {
  const visitor = headers
    ? remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> })
    : undefined;
  if (!visitor) return { id: "computer", name: "This computer" };
  return {
    id: visitor.id,
    name: visitor.label?.trim() || visitor.id,
  };
}

function workflows(): WorkflowService {
  return Service.get<WorkflowService>("harness-workflows");
}

function workflowTriggers(): WorkflowTriggerService {
  return Service.get<WorkflowTriggerService>("harness-workflow-triggers");
}

/** Whether a document has an `agent` block, which runs tools. */
function documentHasAgentBlock(document?: WorkflowDocument): boolean {
  return (document?.nodes ?? []).some((node) => node.kind === "agent");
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
  getRun(
    @Param("runId") runId: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    return workflows().getRunFor(
      runId,
      approverOf(headers).id,
      this.context
    );
  }

  /**
   * @description List the persisted lifecycle events of a run.
   * @summary Returns the append-only run event log ordered by ascending `seq`,
   * optionally only events after a cursor. This backs run-history replay in the
   * UI and the QA live matrix.
   * @param {string} runId - the run id.
   * @param {string} [after] - exclusive lower-bound sequence cursor.
   * @return {Promise<WorkflowRunEventView[]>} the ordered events.
   * @method
   * @memberOf WorkflowController
   */
  @Get("runs/:runId/events")
  runEvents(
    @Param("runId") runId: string,
    @Query("after") after?: string
  ) {
    return workflows().listRunEvents(runId, parseAfter(after), this.context);
  }

  /**
   * @description Stream a run's lifecycle events, replaying history first.
   * @summary Subscribes to the live `workflow/run` channel and replays the
   * persisted event log after the `after` cursor (an SSE `Last-Event-ID` is also
   * accepted), then follows live traffic with sequence deduplication. The stream
   * completes on a terminal `workflow/run-end`.
   * @param {string} runId - the run id.
   * @param {string} [after] - explicit cursor query value.
   * @return {Observable<MessageEvent>} the event stream.
   * @method
   * @memberOf WorkflowController
   */
  @Sse("runs/:runId/stream")
  streamRun(
    @Param("runId") runId: string,
    @Query("after") after?: string,
    @Headers("last-event-id") lastEventId?: string
  ): Observable<MessageEvent> {
    const cursor = resolveCursor(after, lastEventId);
    return workflows()
      .streamRun(runId, cursor, this.context)
      .pipe(
        map((event) => ({
          id: `${event.runId}:${event.seq}`,
          type: event.type,
          data: event,
        }))
      );
  }

  /**
   * @description Resume a run paused at a human gate, or a run a person paused
   * @summary A run paused by a person takes no `decision` in the body; a run at
   * a gate still needs it.
   * @param {string} runId - the run id.
   * @param {ResumeWorkflowRunRequest} body - the gate decision; empty for a paused run.
   * @param {ApprovalAccessHeaders} [headers] - headers of the request.
   * @return {Promise<WorkflowRunView>} the updated run.
   * @throws {HarnessError} `403` for a limited remote device when the workflow has an `agent` block or a command.
   * @method
   * @memberOf WorkflowController
   */
  @Post("runs/:runId/resume")
  async resume(
    @Param("runId") runId: string,
    @Body() body: ResumeWorkflowRunRequest = {},
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (
      (await workflows().runHasAgentBlock(runId, this.context)) ||
      (await workflows().runHasCommandBlock(runId, this.context))
    ) {
      assertComputerOnly(headers);
    }
    return workflows().resume(
      runId,
      body ?? {},
      { by: approverOf(headers) },
      this.context
    );
  }

  /**
   * @description Ask a live run to stop before its next block
   * @summary The block at work finishes first; the row is stored `paused` and
   * a later `resume` goes on from there, also after a restart.
   * @param {string} runId - the run id.
   * @return {Promise<WorkflowRunView>} the run as it is now, with `pausing: true`.
   * @throws {HarnessError} `404` for an unknown run, `409` when it is not going.
   * @method
   * @memberOf WorkflowController
   */
  @Post("runs/:runId/pause")
  pauseRun(@Param("runId") runId: string) {
    return workflows().pauseRun(runId, this.context);
  }

  /**
   * @description Cancel a workflow run.
   * @summary Drives the run to a deterministic terminal `cancelled` state. A
   * live run is aborted cooperatively (including its in-flight LLM call) and the
   * request waits for the terminal write; an already-terminal run is idempotent.
   * @param {string} runId - the run id.
   * @param {object} body - optional `{ reason }`.
   * @return {Promise<WorkflowRunCancelResult>} the resulting state.
   * @method
   * @memberOf WorkflowController
   */
  @Post("runs/:runId/cancel")
  cancelRun(
    @Param("runId") runId: string,
    @Body() body: { reason?: string } = {}
  ) {
    return workflows().cancelRun(runId, body?.reason, this.context);
  }

  /**
   * @description One line for each workflow with a trigger, and the runs that wait for the person
   * @return {Promise<WorkflowTriggerOverview>} the triggers and the waiting runs.
   * @method
   * @memberOf WorkflowController
   */
  @Get("triggers")
  triggers(): Promise<WorkflowTriggerOverview> {
    return workflowTriggers().overview(this.context);
  }

  /**
   * @description Read the trigger of one workflow, with its state and note
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowTriggerView>} the trigger view.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/trigger")
  trigger(@Param("id") id: string): Promise<WorkflowTriggerView> {
    return workflowTriggers().view(id, this.context);
  }

  /**
   * @description Turn the trigger of one workflow on or off
   * @param {string} id - the workflow id.
   * @param {object} body - `on`, and `atOnce` and `perHour` when changed.
   * @param {ApprovalAccessHeaders} [headers] - human credential for a command or a wide agent; a limited device gets 403.
   * @return {Promise<WorkflowTriggerView>} the trigger view.
   * @throws {HarnessError} `401` when the check is needed and was not given, `403` for a limited device.
   * @method
   * @memberOf WorkflowController
   */
  @Put(":id/trigger")
  setTrigger(
    @Param("id") id: string,
    @Body() body: { on?: boolean; atOnce?: number; perHour?: number } = {},
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<WorkflowTriggerView> {
    assertComputerOnly(headers);
    return workflowTriggers().set(
      id,
      {
        on: body?.on as boolean,
        ...(body?.atOnce !== undefined ? { atOnce: body.atOnce } : {}),
        ...(body?.perHour !== undefined ? { perHour: body.perHour } : {}),
      },
      { approve: personCheck(headers) },
      this.context
    );
  }

  /**
   * @description One page of the events a trigger received, newest first
   * @param {string} id - the workflow id.
   * @param {string} [page] - page number from 1.
   * @param {string} [limit] - rows of a page, 1 to 100.
   * @return {Promise<{ rows: WorkflowTriggerEvent[]; total: number }>} the rows of the page and the total.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/trigger/events")
  triggerEvents(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ): Promise<{ rows: WorkflowTriggerEvent[]; total: number }> {
    return workflowTriggers().events(id, { page, limit }, this.context);
  }

  /**
   * @description Read the usual cost, tokens and price of each block of a workflow
   * @param {string} id - the workflow id.
   * @return {Promise<WorkflowAverages>} the averages by block id.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/averages")
  averages(@Param("id") id: string) {
    return workflows().averages(id, this.context);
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
   * @param {ApprovalAccessHeaders} [headers] - headers of the request; a limited device is told in the trigger of the workflow.
   * @return {Promise<WorkflowVersionView>} the published version.
   * @throws {HarnessError} `403` for a limited remote device when the document has a command.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/publish")
  async publish(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (isLimitedDevice(headers)) {
      const document = await workflows().documentForRun(
        id,
        undefined,
        this.context
      );
      if (hasCommandBlock(document)) assertComputerOnly(headers);
    }
    return workflows().publish(
      id,
      { limited: isLimitedDevice(headers) },
      this.context
    );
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
   * @param {ApprovalAccessHeaders} [headers] - human credential for an agent with a wide mode.
   * @return {Promise<WorkflowRunView>} the resulting run.
   * @throws {HarnessError} `401` when the mode of an agent or a command asks for a credential that was not sent.
   * @throws {HarnessError} `403` for a limited remote device when the workflow has an `agent` block or a command.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/run")
  async run(
    @Param("id") id: string,
    @Body() body: RunWorkflowRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const document = await workflows().documentForRun(
      id,
      body?.revision,
      this.context
    );
    if (documentHasAgentBlock(document) || hasCommandBlock(document)) {
      assertComputerOnly(headers);
    }
    return workflows().run(
      id,
      body ?? {},
      { approve: personCheck(headers), cause: { kind: "person" } },
      this.context
    );
  }

  /**
   * @description Make a published version the draft of a workflow.
   * @param {string} id - the workflow id.
   * @param {string} revision - the published revision to restore (parsed to a number).
   * @param {ApprovalAccessHeaders} [headers] - headers of the request.
   * @return {Promise<WorkflowView>} the workflow with that version as its draft.
   * @throws {HarnessError} `403` for a limited remote device.
   * @method
   * @memberOf WorkflowController
   */
  @Post(":id/versions/:revision/restore")
  restoreVersion(
    @Param("id") id: string,
    @Param("revision") revision: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return workflows().restore(id, Number(revision), this.context);
  }

  /**
   * @description List runs of a workflow.
   * @param {string} id - the workflow id.
   * @param {string} [page] - page number from 1; with it the answer is one page and the total.
   * @param {string} [limit] - rows of a page, 1 to 100.
   * @param {ApprovalAccessHeaders} [headers] - headers of the request; the admitted device or the computer names the viewer of each waiting gate.
   * @return {Promise<WorkflowRunView[] | WorkflowRunPage>} the workflow's runs.
   * @method
   * @memberOf WorkflowController
   */
  @Get(":id/runs")
  runs(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (page === undefined) return workflows().listRuns(id, this.context);
    return workflows().listRunsPage(
      id,
      { page, limit },
      approverOf(headers).id,
      this.context
    );
  }
}
