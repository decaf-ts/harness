import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "../../../shared/errors";
import type { CostService } from "../../core/cost/CostService";
import { dayRange } from "../../core/cost/days";
import type { ProjectService } from "../../core/project/ProjectService";
import type { AgentProfileService } from "../../core/studio/AgentProfileService";
import type { TaskService } from "../../core/task/TaskService";
import { TASK_KINDS } from "../../core/task/types";

const log = Logging.for("HarnessCostReport");

/** One project named in the cost readings. */
export interface CostReportProjectName {
  name: string;
  billingCode?: string;
}

/**
 * @description Names of the projects, tasks and agents that have calls in a range of days
 * @summary Answer of `GET /ai/cost/names`: one entry for each id that appears in
 * the calls of the range and has a row; an id with no row has no entry.
 * @interface CostReportNames
 * @category Cost
 */
export interface CostReportNames {
  projects: Record<string, CostReportProjectName>;
  tasks: Record<string, string>;
  agents: Record<string, string>;
}

/** Collaborators of {@link CostReportService}. */
export interface CostReportDependencies {
  cost?: () => Pick<CostService, "groups"> | undefined;
  projects?: () => Pick<ProjectService, "list"> | undefined;
  tasks?: () => Pick<TaskService, "list"> | undefined;
  profiles?: () => Pick<AgentProfileService, "list"> | undefined;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * @description Reads with the calls, for the screens: the names of the ids the calls hold
 * @class CostReportService
 * @category Cost
 */
export class CostReportService {
  constructor(private readonly deps: CostReportDependencies) {}

  /**
   * @description Names of the projects, tasks and agents that have calls in a range of local days
   * @summary Reads the equal calls of the range with {@link CostService.groups},
   * keeps the ids that are there, and looks each up in its owner: project
   * (`name` and `billingCode` when set), task (`title`) and agent (`name`). An
   * id with no row is left out. A lookup that fails is logged and leaves its
   * ids unnamed.
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<CostReportNames>} the names by id.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @category Cost
   */
  async names(
    from: unknown,
    to: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CostReportNames> {
    if (!dayRange(from, to)) {
      throw new HarnessError(
        "`from` and `to` must be real days as YYYY-MM-DD, and `from` cannot be after `to`",
        "ValidationError",
        400
      );
    }
    const groups = this.cost()?.groups(from, to, ...args);
    const rows = groups ? await groups : [];
    const projectIds = new Set<string>();
    const taskIds = new Set<string>();
    const agentIds = new Set<string>();
    for (const row of rows) {
      if (row.projectId) projectIds.add(row.projectId);
      if (row.taskId) taskIds.add(row.taskId);
      if (row.agentId) agentIds.add(row.agentId);
    }
    const projects: Record<string, CostReportProjectName> = {};
    const tasks: Record<string, string> = {};
    const agents: Record<string, string> = {};
    if (projectIds.size) {
      try {
        const list = this.deps.projects?.();
        const views = list ? await list.list(...args) : [];
        for (const view of views) {
          if (!projectIds.has(view.id)) continue;
          projects[view.id] = {
            name: view.name,
            ...(view.billingCode ? { billingCode: view.billingCode } : {}),
          };
        }
      } catch (error: unknown) {
        log.warn("Could not read the project names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    if (taskIds.size) {
      try {
        const list = this.deps.tasks?.();
        const views = list ? await list.list({ kinds: TASK_KINDS }, ...args) : [];
        for (const view of views) {
          if (taskIds.has(view.id)) tasks[view.id] = view.title;
        }
      } catch (error: unknown) {
        log.warn("Could not read the task names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    if (agentIds.size) {
      try {
        const list = this.deps.profiles?.();
        const views = list ? await list.list(...args) : [];
        for (const view of views) {
          if (agentIds.has(view.id)) agents[view.id] = view.name;
        }
      } catch (error: unknown) {
        log.warn("Could not read the agent names of the cost calls", {
          error: messageOf(error),
        });
      }
    }
    return { projects, tasks, agents };
  }

  private cost(): Pick<CostService, "groups"> | undefined {
    try {
      return this.deps.cost?.();
    } catch {
      return undefined;
    }
  }
}
