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
  Query,
} from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import type { BoardColumnService } from "../../core/board/BoardColumnService";
import { TaskService } from "../../core/task/TaskService";
import { TaskFlowService } from "../../core/task/TaskFlowService";
import { TaskRoutingService } from "../../core/task/TaskRoutingService";
import { TaskMessage } from "../../core/task/models";
import { TaskError, TaskTransitionError } from "../../core/task/errors";
import { personCheck } from "../auth/approval-access";
import { assertComputerOnly, isLimitedDevice } from "../auth/limited-device";
import { withApprovalWaiting } from "./approval-waiting";
import type {
  CreateTaskRequest,
  DecomposeRequest,
  RouteTaskRequest,
  TaskStatus,
  TaskView,
  UpdateTaskRequest,
} from "../../core/task/types";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(TaskMessage);

const CREATE_TASK_FIELDS: readonly (keyof CreateTaskRequest)[] = [
  "title",
  "description",
  "projectId",
  "workspaceId",
  "parentId",
  "priority",
  "assignee",
  "agentProfileId",
  "status",
  "source",
  "externalId",
  "externalUrl",
  "branch",
  "kind",
  "acceptance",
  "writeScopes",
  "labels",
  "budgetUsd",
  "budgetTokens",
];

const UPDATE_TASK_FIELDS: readonly (keyof UpdateTaskRequest)[] = [
  "title",
  "description",
  "projectId",
  "workspaceId",
  "priority",
  "assignee",
  "status",
  "branch",
  "acceptance",
  "labels",
  "budgetUsd",
  "budgetTokens",
  "afterMerge",
  "expectedRevision",
];

function pick<T extends object>(
  body: unknown,
  fields: readonly (keyof T)[]
): T {
  const source =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    const key = field as string;
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      picked[key] = source[key];
    }
  }
  return picked as T;
}

function tasks(): TaskService {
  return Service.get<TaskService>("harness-tasks");
}

function flow(): TaskFlowService {
  return Service.get<TaskFlowService>("harness-task-flow");
}

const COMPUTER_ONLY_STATUSES: readonly TaskStatus[] = [
  "in_progress",
  "done",
  "cancelled",
];

/** Refuses a limited remote device a status that stays on the computer. */
function assertTasksComputerOnly(
  headers?: ApprovalAccessHeaders,
  status?: TaskStatus
): void {
  if (status && !COMPUTER_ONLY_STATUSES.includes(status)) return;
  assertComputerOnly(headers);
}

/**
 * @description REST surface for the task board engine.
 * @summary Mounted at `/tasks`. Exposes create/list/patch plus the decomposition
 * and dependency operations that power the graph canvas. Every handler passes
 * the decaf request context so logging and authorization use the shared path.
 * @class TaskController
 * @category Tasks
 */
@Controller("tasks")
export class TaskController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly routing: TaskRoutingService
  ) {}

  /**
   * @description List tasks filtered by status, project, workspace, parent, or source.
   */
  @Get()
  async list(
    @Query("status") status?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string,
    @Query("parentId") parentId?: string,
    @Query("source") source?: string
  ) {
    const listed = await tasks().list(
      {
        status: status as TaskStatus | undefined,
        projectId,
        workspaceId,
        parentId,
        source,
      },
      this.context
    );
    return Promise.all(listed.map((task) => withApprovalWaiting(task)));
  }

  /**
   * @description Create a task.
   */
  @Post()
  async create(@Body() body: CreateTaskRequest) {
    const request = pick<CreateTaskRequest>(body, CREATE_TASK_FIELDS);
    if (
      request.kind !== undefined &&
      request.kind !== null &&
      request.kind !== "work" &&
      request.kind !== "code"
    ) {
      throw new TaskError(
        `kind must be one of work, code; received "${String(request.kind)}"`
      );
    }
    return withApprovalWaiting(await tasks().create(request, this.context));
  }

  /**
   * @description Read one task.
   */
  @Get(":id")
  async get(@Param("id") id: string) {
    return withApprovalWaiting(await tasks().get(id, this.context), {
      ended: true,
    });
  }

  /**
   * @description Read one page of the thread of one task, oldest first
   * @summary The newest `limit` rows (50 when absent, 1 to 200), older than
   * the row `before`; `400` for a `limit` out of the range or a `before` that
   * is not a row of this task.
   */
  @Get(":id/thread")
  thread(
    @Param("id") id: string,
    @Query("before") before?: string,
    @Query("limit") limit?: string
  ) {
    const page: { before?: string; limit?: number } = {};
    if (before !== undefined && before !== "") page.before = before;
    if (limit !== undefined && limit !== "") {
      const parsed = Number(limit);
      if (!Number.isInteger(parsed)) {
        throw new TaskError("limit must be between 1 and 200");
      }
      page.limit = parsed;
    }
    return tasks().thread(id, page, this.context);
  }

  /**
   * @description The tasks a task may move under, and the top when it has a task above.
   * @summary The top is `{ id: "", title: "" }` first for a card with no team that
   * has a task above. A limited remote device is refused with `403`.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   */
  @Get(":id/parents")
  parents(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return flow().parentsOf(id, this.context);
  }

  /**
   * @description Move a task that did not begin under another task, or to the top.
   * @summary `revision` must be the present one of the task (`409` otherwise); a
   * refused move is `409` with its reason. A limited remote device is refused with `403`.
   * @throws {TaskError} (400) when `parentId` or `revision` is malformed.
   * @throws {TaskNotFoundError} (404) when the task or the new parent is unknown.
   * @throws {TaskTransitionError} (409) when the revision is old or the move is refused.
   */
  @Post(":id/parent")
  async moveUnder(
    @Param("id") id: string,
    @Body() body: { parentId?: unknown; revision?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    const parentId = body?.parentId;
    const revision = body?.revision;
    if (
      parentId !== null &&
      (typeof parentId !== "string" || !parentId.trim().length)
    ) {
      throw new TaskError("parentId must be a task id or null");
    }
    if (
      typeof revision !== "number" ||
      !Number.isInteger(revision) ||
      revision < 0
    ) {
      throw new TaskError("revision must be a whole number");
    }
    return withApprovalWaiting(
      await flow().moveUnder(
        id,
        parentId,
        { by: "person", revision },
        this.context
      )
    );
  }

  /**
   * @description Read the evidence of one task: checks, verdicts, the change and the summary.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   */
  @Get(":id/evidence")
  evidence(@Param("id") id: string) {
    return flow().evidence(id, this.context);
  }

  /**
   * @description Read the pull request of a task as the drawer shows it
   * @summary The last reading (state, checks, failed checks, when it was read
   * or why it could not be) and what is kept for the person. A limited remote
   * device may read it.
   * @throws {TaskNotFoundError} (404) when the task is unknown or has no pull request.
   */
  @Get(":id/pull-request")
  pullRequest(@Param("id") id: string) {
    return flow().pullRequestView(id, this.context);
  }

  /**
   * @description Read the pull request of a task now
   * @summary Reads the site at once and answers the view; a problem reading
   * the site is in the answer, not an error. A limited remote device is
   * refused with `403`.
   * @throws {TaskNotFoundError} (404) when the task is unknown or has no pull request.
   */
  @Post(":id/pull-request/check")
  async checkPullRequest(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return flow().checkPullRequest(id, this.context);
  }

  /**
   * @description Send the rows kept for the person to who works on the task
   * @summary Takes 1 to 50 row ids; each must be a row of this task kept for
   * the person. A limited remote device is refused with `403` and `personCheck`
   * asks for the human credential.
   * @throws {TaskError} (400) when `ids` is not 1 to 50 row ids.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task is not in review, has a holder, has no pull request, or an id was already sent.
   */
  @Post(":id/pull-request/send")
  async sendPullRequest(
    @Param("id") id: string,
    @Body() body: { ids?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    const raw = body?.ids;
    const ids = Array.isArray(raw)
      ? raw.filter((value): value is string => typeof value === "string" && value.length > 0)
      : [];
    if (
      !Array.isArray(raw) ||
      ids.length !== raw.length ||
      ids.length < 1 ||
      ids.length > 50
    ) {
      throw new TaskError("ids must be between 1 and 50 row ids");
    }
    return withApprovalWaiting(
      await flow().sendPullRequest(
        id,
        ids,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Finish a task in review without waiting for its pull request
   * @summary A limited remote device is refused with `403`.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task is not in review, has a holder, or has no pull request.
   */
  @Post(":id/pull-request/finish")
  async finishPullRequest(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().finishPullRequest(
        id,
        { by: "person" },
        this.context
      )
    );
  }

  /**
   * @description Read the checks of the folder of a task.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   */
  @Get(":id/checks")
  checksView(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return flow().taskChecks(id, this.context);
  }

  /**
   * @description Approve the checks file of a task by its hash and run the checks again.
   * @throws {TaskTransitionError} (409) when the hash is not the one of the folder of the task.
   */
  @Post(":id/checks/approve")
  async approveChecks(
    @Param("id") id: string,
    @Body() body: { hash?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    await personCheck(headers)();
    const hash =
      typeof body?.hash === "string" && body.hash.trim().length
        ? body.hash.trim()
        : "";
    if (!hash) throw new TaskError("hash is required");
    await flow().approveChecks(id, hash, this.context);
    return withApprovalWaiting(
      await flow().retry(
        id,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Add one message of the person to the thread of a task.
   * @throws {TaskError} (400) when the text is missing, empty or over 20000 characters.
   */
  @Post(":id/message")
  async message(@Param("id") id: string, @Body() body: { text?: string }) {
    const text = body?.text;
    if (
      typeof text !== "string" ||
      !text.trim().length ||
      text.length > 20000
    ) {
      throw new TaskError("text must be between 1 and 20000 characters");
    }
    const { row } = await flow().message(
      id,
      { author: "person", text },
      this.context
    );
    return row;
  }

  /**
   * @description Answer an open question of a task as the person.
   * @summary Takes an option label and/or free text; at least one is required.
   * @throws {TaskError} (400) when neither option nor text is given, or the option is not a label.
   * @throws {TaskTransitionError} (409) when the question was already answered.
   */
  @Post(":id/questions/:messageId/answer")
  async answerQuestion(
    @Param("id") id: string,
    @Param("messageId") messageId: string,
    @Body() body: { option?: string; text?: string }
  ) {
    const option = body?.option;
    const text = body?.text;
    const hasOption =
      typeof option === "string" && option.trim().length > 0;
    const hasText = typeof text === "string" && text.trim().length > 0;
    if (
      (option !== undefined && option !== null && typeof option !== "string") ||
      (text !== undefined && text !== null && typeof text !== "string") ||
      (!hasOption && !hasText)
    ) {
      throw new TaskError("option or text is required");
    }
    return flow().answer(
      id,
      messageId,
      {
        ...(hasOption ? { option } : {}),
        ...(hasText ? { text } : {}),
        by: "person",
      },
      this.context
    );
  }

  /**
   * @description Patch mutable task fields; a changed status goes through the flow.
   */
  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: UpdateTaskRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const patch = pick<UpdateTaskRequest>(body, UPDATE_TASK_FIELDS);
    if (
      Object.prototype.hasOwnProperty.call(patch, "budgetUsd") ||
      Object.prototype.hasOwnProperty.call(patch, "budgetTokens") ||
      Object.prototype.hasOwnProperty.call(patch, "afterMerge")
    ) {
      assertTasksComputerOnly(headers);
    }
    const target = patch.status;
    delete patch.status;
    const current = await tasks().get(id, this.context);
    if (target && target !== current.status) {
      assertTasksComputerOnly(headers, target);
      if (current.status === "in_progress") {
        assertTasksComputerOnly(headers, "in_progress");
      }
    }
    let updated: TaskView | undefined;
    if (Object.keys(patch).length > 0) {
      updated = await tasks().update(id, patch, this.context);
    }
    if (target && target !== current.status) {
      return withApprovalWaiting(
        await flow().move(
          id,
          target,
          { by: "person", approve: personCheck(headers) },
          this.context
        )
      );
    }
    return withApprovalWaiting(updated ?? current);
  }

  /**
   * @description Read the current route (agent, workflow, or chat) of a task.
   */
  @Get(":id/route")
  currentRoute(@Param("id") id: string) {
    return this.routing.current(id, this.context);
  }

  /**
   * @description Route a task to an agent, a workflow, or a chat.
   * @summary Idempotent: repeating the same target returns the existing link
   * unless `force` is set. References are validated before anything starts, and
   * an agent with a wide mode asks for the human credential (`401` without it).
   * A limited remote device may route to a chat, not to an agent, a workflow or
   * a running task.
   */
  @Post(":id/route")
  async route(
    @Param("id") id: string,
    @Body() body: RouteTaskRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (body?.target === "agent" || body?.target === "workflow") {
      assertTasksComputerOnly(headers, "in_progress");
    } else if (body?.target === "chat" && isLimitedDevice(headers)) {
      const current = await tasks().get(id, this.context);
      if (current.status === "in_progress") {
        assertTasksComputerOnly(headers, "in_progress");
      }
    }
    return this.routing.route(
      id,
      { ...body, approve: personCheck(headers) },
      this.context
    );
  }

  /**
   * @description Clear every routing link on a task (unassign).
   * @summary A limited remote device may not clear the route of a running task.
   */
  @Delete(":id/route")
  async unroute(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const current = await tasks().get(id, this.context);
    if (current.status === "in_progress") {
      assertTasksComputerOnly(headers, "in_progress");
    }
    if (current.holder && !current.runId) {
      throw new TaskTransitionError("Cancel the task first");
    }
    return this.routing.unroute(id, this.context);
  }

  /**
   * @description Show what planning a task again would add, change and cancel, storing nothing.
   * @throws {TaskError} (400) when the list is missing, empty or a field has the wrong type.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task ended.
   * @throws {TaskError|TaskCycleError} (422) when the plan is refused.
   */
  @Post(":id/plan/preview")
  async previewPlan(
    @Param("id") id: string,
    @Body() body: { tasks?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return flow().previewPlan(id, body?.tasks, this.context);
  }

  /**
   * @description Apply a plan again to the subtasks of a task, when the token is still the present one.
   * @throws {TaskError} (400) when the list is missing, empty or a field has the wrong type.
   * @throws {TaskNotFoundError} (404) when the task is unknown.
   * @throws {TaskTransitionError} (409) when the task ended or the token is old.
   * @throws {TaskError|TaskCycleError} (422) when the plan is refused.
   */
  @Post(":id/plan/apply")
  async applyPlan(
    @Param("id") id: string,
    @Body() body: { tasks?: unknown; token?: unknown },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return flow().applyPlan(
      id,
      { tasks: body?.tasks, token: body?.token },
      { by: "person" },
      this.context
    );
  }

  /**
   * @description Decompose a task into child tasks linked by `parentId`.
   */
  @Post(":id/decompose")
  async decompose(@Param("id") id: string, @Body() body: DecomposeRequest) {
    return Promise.all(
      (await tasks().decompose(id, body, this.context)).map((task) =>
        withApprovalWaiting(task)
      )
    );
  }

  /**
   * @description Start the agent of a task, or continue the conversation of its run.
   */
  @Post(":id/start")
  async start(
    @Param("id") id: string,
    @Body() body: { force?: boolean },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().start(
        id,
        {
          by: "person",
          approve: personCheck(headers),
          ...(body?.force ? { force: true } : {}),
        },
        this.context
      )
    );
  }

  /**
   * @description Cancel a task, its run and the open tasks below it.
   */
  @Post(":id/cancel")
  async cancel(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().cancel(
        id,
        {
          by: "person",
          approve: personCheck(headers),
          ...(body?.reason ? { reason: body.reason } : {}),
        },
        this.context
      )
    );
  }

  /**
   * @description Remove the folder and the branch a merged task kept.
   * @summary Only for a task with `folderKept: "folder"`; a limited remote device
   * is refused with `403` and `personCheck` asks for the human credential.
   * @throws {TaskTransitionError} (409) when there is no kept folder or it would lose something.
   */
  @Delete(":id/folder")
  async removeFolder(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().removeFolder(
        id,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Stop the agent of a task and keep the task waiting for the person.
   * @throws {TaskTransitionError} (409) when nothing of this task is running.
   */
  @Post(":id/stop")
  async stop(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().stop(
        id,
        {
          by: "person",
          approve: personCheck(headers),
          ...(body?.reason ? { reason: body.reason } : {}),
        },
        this.context
      )
    );
  }

  /**
   * @description Ask for changes on a task in review; the text reaches the agent in the same conversation.
   * @throws {TaskError} (400) when the text is missing, empty or over 20000 characters.
   * @throws {TaskTransitionError} (409) when the task cannot take changes.
   */
  @Post(":id/request-changes")
  async requestChanges(
    @Param("id") id: string,
    @Body() body: { text?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    const text = body?.text;
    if (
      typeof text !== "string" ||
      !text.trim().length ||
      text.length > 20000
    ) {
      throw new TaskError("text must be between 1 and 20000 characters");
    }
    return withApprovalWaiting(
      await flow().requestChanges(
        id,
        { by: "person", approve: personCheck(headers), text },
        this.context
      )
    );
  }

  /**
   * @description Ask the reviewer of a task to review its present change again.
   * @throws {TaskTransitionError} (409) with no reviewer, not in review, or nothing to review.
   */
  @Post(":id/review")
  async review(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().review(
        id,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Try a blocked or reviewed task again.
   */
  @Post(":id/retry")
  async retry(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().retry(
        id,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Approve a task in review.
   */
  @Post(":id/approve")
  async approve(
    @Param("id") id: string,
    @Body() body: { note?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertTasksComputerOnly(headers);
    return withApprovalWaiting(
      await flow().approve(
        id,
        {
          by: "person",
          approve: personCheck(headers),
          ...(body?.note ? { note: body.note } : {}),
        },
        this.context
      )
    );
  }

  /**
   * @description Apply a validated status transition through the task flow.
   */
  @Post(":id/transition")
  async transition(
    @Param("id") id: string,
    @Body() body: { status?: TaskStatus },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const target = (body?.status ?? "todo") as TaskStatus;
    assertTasksComputerOnly(headers, target);
    if (isLimitedDevice(headers)) {
      const current = await tasks().get(id, this.context);
      if (current.status === "in_progress" && target !== current.status) {
        assertTasksComputerOnly(headers, "in_progress");
      }
    }
    return withApprovalWaiting(
      await flow().move(
        id,
        target,
        { by: "person", approve: personCheck(headers) },
        this.context
      )
    );
  }

  /**
   * @description Move a card to a board column.
   * @summary The body names the column, never the status. The column must
   * exist in the project of the card and not be hidden; a limited remote
   * device gets `403` for a column whose status differs from the card and
   * stays on the computer. The move runs through the task flow with the
   * column, which moves the status as any move does and stores the place.
   * @throws {TaskError} (400) when `columnId` is missing.
   * @throws {TaskNotFoundError} (404) when the task or the column does not exist in the project of the card.
   * @throws {TaskTransitionError} (409) when the column is hidden or the move is refused.
   */
  @Post(":id/column")
  async moveToColumn(
    @Param("id") id: string,
    @Body() body: { columnId?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const columnId =
      typeof body?.columnId === "string" ? body.columnId.trim() : "";
    if (!columnId) {
      throw new TaskError("columnId is required");
    }
    const task = await tasks().get(id, this.context);
    const column = await Service.get<BoardColumnService>(
      "harness-board-columns"
    ).find(columnId, { projectId: task.projectId }, this.context);
    if (column.hidden) {
      throw new TaskTransitionError("This column is hidden");
    }
    if (column.status !== task.status) {
      assertTasksComputerOnly(headers, column.status);
      if (isLimitedDevice(headers) && task.status === "in_progress") {
        assertTasksComputerOnly(headers, "in_progress");
      }
    }
    return withApprovalWaiting(
      await flow().move(
        id,
        column.status,
        {
          by: "person",
          approve: personCheck(headers),
          column: {
            id: column.id,
            status: column.status,
            title: column.title,
            origin: column.origin,
          },
        },
        this.context
      )
    );
  }

  /**
   * @description List the tasks this task depends on.
   */
  @Get(":id/dependencies")
  dependencies(@Param("id") id: string) {
    return tasks().dependenciesOf(id, this.context);
  }

  /**
   * @description Replace the dependencies of a task, rejecting cycles.
   */
  @Post(":id/dependencies")
  async setDependencies(
    @Param("id") id: string,
    @Body() body: { dependsOnTaskIds?: string[] }
  ) {
    return Promise.all(
      (
        await tasks().setDependencies(
          id,
          body?.dependsOnTaskIds ?? [],
          this.context
        )
      ).map((task) => withApprovalWaiting(task))
    );
  }
}
