import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { TaskNotFoundError } from "../task/errors";
import { TASK_STATUSES, type TaskStatus } from "../task/types";
import { BASE_COLUMNS, type BoardColumnDefinition } from "./columns";

/** Most columns a board may hold. */
const MAX_COLUMNS = 24;
const COLUMN_ID = /^[a-z0-9][a-z0-9._-]{0,59}$/i;
const DEFAULT_ORDER = 100;
const MAX_TITLE_CHARS = 60;

function isBaseAnnouncement(entry: Record<string, unknown>): boolean {
  return (
    typeof entry.id === "string" &&
    (TASK_STATUSES as readonly string[]).includes(entry.id)
  );
}

/**
 * @description Owner of the columns of a board.
 * @summary Answers the columns of a project: the six base columns plus the
 * columns plugins contribute as `{ kind: "boardColumn", id, title, order,
 * accepts, sourceId? }`. A contributed column holds one status and its id is
 * `<pluginId>:<id>`. An invalid contribution is left out with one warning for
 * the life of the server; at most 24 columns are kept.
 * @class BoardColumnService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const columns = Service.get<BoardColumnService>("harness-board-columns");
 * const stop = columns.useContributed(() => myContributions);
 * const list = await columns.list({ projectId });
 * ```
 */
@service("harness-board-columns")
export class BoardColumnService extends Service {
  private contributed?: () => readonly unknown[];
  private readonly listeners = new Set<() => void>();
  private readonly warned = new Set<string>();

  constructor() {
    super();
  }

  /**
   * @description Columns of the scope, visible only, by order then id.
   * @param {{ projectId?: string }} [scope] - the project whose columns are asked; no project keeps the columns of all.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition[]>} the visible columns in board order.
   */
  async list(
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition[]> {
    const all = await this.resolve(scope, ...args);
    return all
      .filter((column) => column.hidden !== true)
      .sort((left, right) => {
        const byOrder = left.order - right.order;
        if (byOrder !== 0) return byOrder;
        return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
      });
  }

  /**
   * @description One column of the scope, hidden or not.
   * @param {string} columnId - the column id.
   * @param {{ projectId?: string }} [scope] - the project whose columns are searched.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition>} the column.
   * @throws {TaskNotFoundError} (404) when the column does not exist in the scope.
   */
  async find(
    columnId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition> {
    const all = await this.resolve(scope, ...args);
    const found = all.find((column) => column.id === columnId);
    if (!found) {
      throw new TaskNotFoundError(`Column "${String(columnId)}" was not found`);
    }
    return found;
  }

  /**
   * @description Give the reader of the contributed columns.
   * @param {function(): readonly unknown[]} read - reads the current `boardColumn` contributions.
   * @returns {function(): void} stops reading.
   */
  useContributed(read: () => readonly unknown[]): () => void {
    this.contributed = read;
    return () => {
      if (this.contributed === read) this.contributed = undefined;
    };
  }

  /**
   * @description Listen to a change of the columns.
   * @param {function(): void} listener - called after {@link BoardColumnService.changed}.
   * @returns {function(): void} stops listening.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Tell the listeners that the columns changed.
   * @returns {void}
   */
  changed(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A listener that throws never breaks the others.
      }
    }
  }

  private async resolve(
    scope: { projectId?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition[]> {
    const { log } = await this.logCtx(args, "list", true);
    const warn = (key: string, message: string): void => {
      if (this.warned.has(key)) return;
      this.warned.add(key);
      log.warn(message);
    };
    const columns: BoardColumnDefinition[] = BASE_COLUMNS.map((column) => ({
      ...column,
    }));
    const entries = this.contributed?.() ?? [];
    let overflow = false;
    for (const [index, raw] of entries.entries()) {
      const entry =
        raw && typeof raw === "object"
          ? (raw as Record<string, unknown>)
          : undefined;
      if (entry && isBaseAnnouncement(entry)) continue;
      const pluginId =
        entry && typeof entry.pluginId === "string" && entry.pluginId.length
          ? entry.pluginId
          : undefined;
      const entryId = entry
        ? typeof entry.id === "string"
          ? entry.id
          : String(entry.id ?? "")
        : `#${index}`;
      const key = `${pluginId ?? ""}:boardColumn:${entryId}`;
      const refuse = (reason: string): void => {
        warn(
          `refused:${key}`,
          `Board column "${entryId}" was left out: ${reason}`
        );
      };
      if (!entry) {
        refuse("not an object");
        continue;
      }
      if (!pluginId) {
        refuse("the contribution has no plugin id");
        continue;
      }
      if (typeof entry.id !== "string" || !COLUMN_ID.test(entry.id)) {
        refuse("the id is not valid");
        continue;
      }
      const title =
        typeof entry.title === "string" ? entry.title.trim() : "";
      if (title.length < 1 || title.length > MAX_TITLE_CHARS) {
        refuse("the title must be text of 1 to 60 characters");
        continue;
      }
      if (
        typeof entry.accepts !== "string" ||
        !(TASK_STATUSES as readonly string[]).includes(entry.accepts)
      ) {
        refuse("accepts must be one of the task statuses");
        continue;
      }
      const order =
        entry.order === undefined ? DEFAULT_ORDER : entry.order;
      if (typeof order !== "number" || !Number.isFinite(order)) {
        refuse("the order must be a finite number");
        continue;
      }
      const sourceId =
        typeof entry.sourceId === "string" && entry.sourceId.trim().length
          ? entry.sourceId.trim()
          : undefined;
      if (columns.length >= MAX_COLUMNS) {
        overflow = true;
        continue;
      }
      columns.push({
        id: `${pluginId}:${entry.id}`,
        title,
        status: entry.accepts as TaskStatus,
        order,
        origin: "plugin",
        pluginId,
        ...(sourceId !== undefined ? { sourceId } : {}),
      });
    }
    if (overflow) {
      warn("limit", `Board columns after ${MAX_COLUMNS} were left out`);
    }
    return columns.filter(
      (column) =>
        column.projectId === undefined ||
        (scope?.projectId !== undefined && column.projectId === scope.projectId)
    );
  }
}
