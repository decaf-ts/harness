import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { HarnessError } from "../../../shared/errors";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { PermissionPresetService } from "../../core/interaction/PermissionPresetService";
import type { TaskService } from "../../core/task/TaskService";
import type { TaskFlowService } from "../../core/task/TaskFlowService";
import type { TaskView } from "../../core/task/types";
import type { WorkflowService } from "../../core/workflow/WorkflowService";
import type { ChangeLogService } from "../../core/changes/ChangeLogService";
import type { ProjectService } from "../../core/project/ProjectService";
import type {
  CreateProjectRequest,
  ProjectView,
  UpdateProjectRequest,
} from "../../core/project/models";

const log = Logging.for("HarnessProjectActions");

/** What a pause stopped: task ids, workflow run ids and conversation ids. */
export interface ProjectStopped {
  tasks: string[];
  workflows: string[];
  conversations: string[];
}

/** Answer of a pause: the project and what it stopped. */
export interface ProjectPauseResult {
  project: ProjectView;
  stopped: ProjectStopped;
}

/** Answer of a resume: the project, the task ids started and the failures. */
export interface ProjectResumeResult {
  project: ProjectView;
  started: string[];
  failed: Array<{ taskId: string; why: string }>;
}

/** Who made a change: the person or an admitted device. */
export function actorOf(headers?: ApprovalAccessHeaders): string {
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  return visitor ? `device:${visitor.label}` : "person";
}

/** Collaborators of {@link ProjectActionsService}. */
export interface ProjectActionsDependencies {
  projects: Pick<
    ProjectService,
    | "list"
    | "get"
    | "create"
    | "update"
    | "pause"
    | "resume"
    | "forgetStopped"
    | "archive"
    | "restore"
    | "stoppedTasks"
  >;
  tasks: Pick<TaskService, "list" | "get">;
  flow: Pick<TaskFlowService, "activityOf" | "move" | "start" | "startReady">;
  sessions: Pick<
    SessionLogService,
    "listSessions" | "isTurnRunning" | "cancelRunningTurns"
  >;
  changes: Pick<ChangeLogService, "record">;
  workflows: Pick<
    WorkflowService,
    "list" | "listRuns" | "isActive" | "cancelRun" | "checkApproval"
  >;
  profiles: Pick<AgentProfileService, "runtimeForRun">;
  permissions: Pick<PermissionPresetService, "approveAgentStart">;
}

function snapshot(view: ProjectView): Record<string, unknown> {
  const entries: Array<[string, unknown]> = [
    ["name", view.name],
    ["key", view.key],
    ["description", view.description],
    ["billingCode", view.billingCode],
    ["workspaceId", view.workspaceId],
    ["workspaceIds", view.workspaceIds],
    ["defaultBranch", view.defaultBranch],
    ["defaults", view.defaults],
    ["visibility", view.visibility],
    ["pinned", view.pinned],
    ["pausedAt", view.pausedAt],
    ["archivedAt", view.archivedAt],
  ];
  const result: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
} {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (before[key] !== undefined) oldValues[key] = before[key];
    if (after[key] !== undefined) newValues[key] = after[key];
  }
  return {
    ...(Object.keys(oldValues).length ? { before: oldValues } : {}),
    ...(Object.keys(newValues).length ? { after: newValues } : {}),
  };
}

function whyOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @description Pause, resume, archive and restore a project, and keep who did it
 * @summary Wraps the project writes with the work they stop, the work they start
 * and one change row for each action. The core project service cannot call the
 * task flow, which asks it.
 * @class ProjectActionsService
 * @category Projects
 */
export class ProjectActionsService {
  constructor(private readonly deps: ProjectActionsDependencies) {}

  /**
   * @description Create a project and record the change
   * @param {CreateProjectRequest} request - the project fields.
   * @param {{ by: string }} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the created project.
   */
  async create(
    request: CreateProjectRequest,
    order: { by: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const created = await this.deps.projects.create(request, ...args);
    await this.deps.changes.record(
      {
        by: order.by,
        subject: "project",
        subjectId: created.id,
        action: "create",
        after: snapshot(created),
      },
      ...args
    );
    return created;
  }

  /**
   * @description Update a project and record the fields that changed
   * @param {string} id - the project id.
   * @param {UpdateProjectRequest} patch - the fields to change.
   * @param {{ by: string }} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the updated project.
   */
  async update(
    id: string,
    patch: UpdateProjectRequest,
    order: { by: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const before = snapshot(await this.deps.projects.get(id, ...args));
    const updated = await this.deps.projects.update(id, patch, ...args);
    const diff = changedFields(before, snapshot(updated));
    await this.deps.changes.record(
      {
        by: order.by,
        subject: "project",
        subjectId: updated.id,
        action: "update",
        ...diff,
      },
      ...args
    );
    return updated;
  }

  /**
   * @description Pause a project, optionally stopping what is at work
   * @summary The tasks at work are the `in_progress` tasks with an active agent
   * run or an active workflow run; the main task of a lead has no run of its
   * own and is not among them, its conversation is stopped with the
   * conversations of the folders. With `stop`, the pause stores the task ids,
   * each task goes back to `todo`, each running workflow started by hand is
   * cancelled and each running conversation of a folder without a `taskId` is
   * cancelled. A failure of one stop is logged and the others are done.
   * @param {string} id - the project id.
   * @param {{ stop?: boolean; by: string }} order - whether to stop what runs and who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectPauseResult>} the project and what was stopped.
   */
  async pause(
    id: string,
    order: { stop?: boolean; by: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectPauseResult> {
    const before = snapshot(await this.deps.projects.get(id, ...args));
    const stopped: ProjectStopped = {
      tasks: [],
      workflows: [],
      conversations: [],
    };
    if (!order.stop) {
      const project = await this.deps.projects.pause(id, [], ...args);
      await this.record("pause", id, order.by, before, project, args);
      return { project, stopped };
    }
    const rows = await this.deps.tasks.list({ projectId: id }, ...args);
    const atWork = rows.filter((task) => {
      if (task.status !== "in_progress") return false;
      if (!task.runId) return false;
      if (task.workflowId && !task.agentProfileId) {
        return this.deps.workflows.isActive(task.runId);
      }
      return this.deps.flow.activityOf(task.id).lastActivityAt !== undefined;
    });
    const taskIds = atWork.map((task) => task.id);
    const project = await this.deps.projects.pause(id, taskIds, ...args);
    for (const taskId of taskIds) {
      try {
        await this.deps.flow.move(taskId, "todo", { by: "person" }, ...args);
        stopped.tasks.push(taskId);
      } catch (error: unknown) {
        log.warn("Could not stop a task of the paused project", {
          projectId: id,
          taskId,
          error: whyOf(error),
        });
      }
    }
    for (const workflow of await this.deps.workflows.list(
      { projectId: id },
      ...args
    )) {
      for (const run of await this.deps.workflows.listRuns(
        workflow.id,
        ...args
      )) {
        if (run.status !== "running") continue;
        if (run.variables?.taskId) continue;
        try {
          await this.deps.workflows.cancelRun(
            run.id,
            "project paused",
            ...args
          );
          stopped.workflows.push(run.id);
        } catch (error: unknown) {
          log.warn("Could not cancel a workflow of the paused project", {
            projectId: id,
            runId: run.id,
            error: whyOf(error),
          });
        }
      }
    }
    const folders = new Set(project.workspaceIds);
    for (const session of await this.deps.sessions.listSessions(...args)) {
      if (!session.workspaceId || !folders.has(session.workspaceId)) continue;
      if (session.taskId) continue;
      if (!this.deps.sessions.isTurnRunning(session.sessionId)) continue;
      try {
        this.deps.sessions.cancelRunningTurns(
          session.sessionId,
          "project paused"
        );
        stopped.conversations.push(session.sessionId);
      } catch (error: unknown) {
        log.warn("Could not stop a conversation of the paused project", {
          projectId: id,
          sessionId: session.sessionId,
          error: whyOf(error),
        });
      }
    }
    await this.record("pause", id, order.by, before, project, args);
    return { project, stopped };
  }

  /**
   * @description Resume a project, ask approvals first, and start what waited
   * @summary First asks the human check, at most once, for each stored task
   * still in `todo` with an agent (by its approval mode) or a workflow; a
   * refusal goes up and the project stays paused. Then stores the resume,
   * starts each stored task still in `todo` with an agent or a workflow, keeps
   * a start failure in `failed`, forgets the stored ids and calls
   * `TaskFlowService.startReady`.
   * @param {string} id - the project id.
   * @param {{ by: string; approve?: () => Promise<unknown> }} order - who asks and the human check.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectResumeResult>} the project, the task ids started and the failures.
   */
  async resume(
    id: string,
    order: { by: string; approve?: () => Promise<unknown> },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectResumeResult> {
    const beforeView = await this.deps.projects.get(id, ...args);
    const before = snapshot(beforeView);
    const stored = await this.deps.projects.stoppedTasks(id, ...args);
    const approve = order.approve;
    let asked: Promise<unknown> | undefined;
    const approveOnce = approve
      ? (): Promise<unknown> => {
          asked ??= Promise.resolve().then(() => approve());
          return asked;
        }
      : undefined;
    if (approveOnce) {
      for (const taskId of stored) {
        const task = await this.deps.tasks
          .get(taskId, ...args)
          .catch(() => undefined);
        if (!task || task.status !== "todo") continue;
        if (task.agentProfileId) {
          let mode: string | undefined;
          try {
            mode = (
              await this.deps.profiles.runtimeForRun(
                task.agentProfileId,
                undefined,
                ...args
              )
            ).approvalMode;
          } catch (error: unknown) {
            if (error instanceof HarnessError && error.code === 404) continue;
            throw error;
          }
          await this.deps.permissions.approveAgentStart(
            mode as Parameters<
              PermissionPresetService["approveAgentStart"]
            >[0],
            approveOnce
          );
        } else if (task.workflowId) {
          try {
            await this.deps.workflows.checkApproval(
              task.workflowId,
              approveOnce,
              undefined,
              ...args
            );
          } catch (error: unknown) {
            if (error instanceof HarnessError && error.code === 404) continue;
            throw error;
          }
        }
      }
    }
    const { project, stoppedTaskIds } = await this.deps.projects.resume(
      id,
      ...args
    );
    await this.record("resume", id, order.by, before, project, args);
    const started: string[] = [];
    const failed: Array<{ taskId: string; why: string }> = [];
    for (const taskId of stoppedTaskIds) {
      const task: TaskView | undefined = await this.deps.tasks
        .get(taskId, ...args)
        .catch(() => undefined);
      if (!task || task.status !== "todo") continue;
      if (!task.agentProfileId && !task.workflowId) continue;
      try {
        await this.deps.flow.start(
          taskId,
          {
            by: "person",
            ...(approveOnce ? { approve: approveOnce } : {}),
          },
          ...args
        );
        started.push(taskId);
      } catch (error: unknown) {
        failed.push({ taskId, why: whyOf(error) });
      }
    }
    await this.deps.projects.forgetStopped(id, ...args);
    await this.deps.flow.startReady(id, ...args);
    return { project, started, failed };
  }

  /**
   * @description Archive a project and record the change
   * @param {string} id - the project id.
   * @param {{ by: string }} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the archived project.
   */
  async archive(
    id: string,
    order: { by: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const before = snapshot(await this.deps.projects.get(id, ...args));
    const project = await this.deps.projects.archive(id, ...args);
    await this.record("archive", id, order.by, before, project, args);
    return project;
  }

  /**
   * @description Restore an archived project and start what became ready
   * @summary When the restored project has no pause, calls
   * `TaskFlowService.startReady` for it: a need may have ended while it was
   * archived.
   * @param {string} id - the project id.
   * @param {{ by: string }} order - who asks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<ProjectView>} the restored project.
   */
  async restore(
    id: string,
    order: { by: string },
    ...args: MaybeContextualArg<any>
  ): Promise<ProjectView> {
    const before = snapshot(await this.deps.projects.get(id, ...args));
    const project = await this.deps.projects.restore(id, ...args);
    await this.record("restore", id, order.by, before, project, args);
    if (project.pausedAt === undefined) {
      await this.deps.flow.startReady(id, ...args);
    }
    return project;
  }

  /**
   * @description Finish a resume that was cut by a restart
   * @summary For each project with no pause and with stored stopped task ids,
   * calls {@link resume} with `by: "program"` and no approval: the person was
   * asked before the resume was stored.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when every cut resume finished.
   */
  async recover(...args: MaybeContextualArg<any>): Promise<void> {
    for (const project of await this.deps.projects.list(...args)) {
      if (project.pausedAt !== undefined) continue;
      const stopped = await this.deps.projects.stoppedTasks(
        project.id,
        ...args
      );
      if (!stopped.length) continue;
      try {
        await this.resume(project.id, { by: "program" }, ...args);
      } catch (error: unknown) {
        log.warn("Could not finish a cut project resume", {
          projectId: project.id,
          error: whyOf(error),
        });
      }
    }
  }

  private async record(
    action: string,
    id: string,
    by: string,
    before: Record<string, unknown>,
    after: ProjectView,
    args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const diff = changedFields(before, snapshot(after));
    await this.deps.changes.record(
      {
        by,
        subject: "project",
        subjectId: id,
        action,
        ...diff,
      },
      ...args
    );
  }
}
