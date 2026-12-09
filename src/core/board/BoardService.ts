import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { BoardSourceError } from "../task/errors";
import type { Task } from "../task/models";
import { TaskService } from "../task/TaskService";
import type {
  BoardIntakeResult,
  BoardView,
  ExternalTaskInput,
  TaskView,
} from "../task/types";
import { BoardSourceRegistry } from "./BoardSourceRegistry";
import { LOCAL_BOARD_SOURCE } from "./types";

/**
 * @description Board aggregation service.
 * @summary Combines the local task columns with every registered board source
 * and imports external items on demand. The local source always exists; Jira
 * and GitHub intakes appear only while their plugins are enabled because the
 * plugin bundle owns the registry registration.
 * @class BoardService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { BoardService } from "@decaf-ts/harness";
 *
 * const board = Service.get<BoardService>("harness-board");
 * console.log((await board.view()).columns.length);
 * await board.intake("jira");
 * ```
 */
@service("harness-board")
export class BoardService extends Service {
  constructor() {
    super();
  }

  private tasks(): TaskService {
    return Service.get<TaskService>("harness-tasks");
  }

  private sources(): BoardSourceRegistry {
    return Service.get<BoardSourceRegistry>("harness-board-sources");
  }

  /**
   * @description Build the aggregate board view.
   * @param {object} [filter] - optional project scope.
   * @param {string} [filter.projectId] - restrict the board to one project.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardView>} columns plus the available board sources.
   */
  async view(
    filter: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardView> {
    return {
      columns: await this.tasks().columns(filter, ...args),
      sources: [LOCAL_BOARD_SOURCE, ...this.sources().list()],
    };
  }

  /**
   * @description Import external items from one board source.
   * @summary Pulls the provider rows and upserts them by `(source, externalId)`.
   * New rows are created with the provider's source; existing rows have their
   * title/description/assignee/link refreshed without clobbering their local
   * workflow status.
   * @param {string} sourceId - registered source id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardIntakeResult>} imported rows and a skipped count.
   */
  async intake(
    sourceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardIntakeResult> {
    const provider = this.sources().get(sourceId);
    if (!provider) {
      throw new BoardSourceError(`Unknown board source "${sourceId}"`);
    }
    const items = (await this.sources().intake(sourceId)) as ExternalTaskInput[];
    if (!Array.isArray(items)) {
      throw new BoardSourceError(
        `Board source "${sourceId}" returned a non-array intake payload`
      );
    }
    const existing = (await this.tasks().list(
      { source: provider.source },
      ...args
    )) as TaskView[];
    const byExternal = new Map(
      existing
        .filter((task) => task.externalId)
        .map((task) => [task.externalId as string, task])
    );
    const imported: TaskView[] = [];
    let skipped = 0;
    for (const item of items) {
      const externalId =
        typeof item?.externalId === "string" ? item.externalId.trim() : "";
      if (!externalId) {
        skipped += 1;
        continue;
      }
      const current = byExternal.get(externalId);
      if (current) {
        imported.push(
          await this.tasks().update(
            current.id,
            {
              title: item.title ?? current.title,
              description: item.description,
              assignee: item.assignee,
              branch: item.branch,
            },
            ...args
          )
        );
        continue;
      }
      imported.push(
        await this.tasks().create(
          {
            title: item.title,
            description: item.description,
            priority: item.priority,
            assignee: item.assignee,
            status: item.status,
            source: provider.source,
            externalId,
            externalUrl: item.externalUrl,
            branch: item.branch,
          },
          ...args
        )
      );
    }
    return { sourceId, imported, skipped };
  }
}

/**
 * @description Compatibility alias exposing the persisted task row type.
 * @typedef {Task} BoardTaskRow
 */
export type BoardTaskRow = Task;
