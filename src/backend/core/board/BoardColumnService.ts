import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Adapter,
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { Model } from "@decaf-ts/decorator-validation";
import { TaskError, TaskNotFoundError } from "../task/errors";
import { TASK_STATUSES, type TaskStatus } from "../task/types";
import { asFsStore } from "../persistence/fsStore";
import type { BoardSourceRegistry } from "./BoardSourceRegistry";
import { BASE_COLUMNS, type BoardColumnDefinition } from "./columns";
import { BoardColumnRow } from "./models";

/** Most columns a board may hold. */
const MAX_COLUMNS = 24;
const COLUMN_ID = /^[a-z0-9][a-z0-9._-]{0,59}$/i;
const DEFAULT_ORDER = 100;
const MAX_TITLE_CHARS = 60;
/** Statuses that a visible column must keep holding (every status but `cancelled`). */
const HELD_STATUSES = TASK_STATUSES.filter(
  (status) => status !== "cancelled"
) as readonly TaskStatus[];

function isBaseAnnouncement(entry: Record<string, unknown>): boolean {
  return (
    typeof entry.id === "string" &&
    (TASK_STATUSES as readonly string[]).includes(entry.id)
  );
}

function scopeKey(projectId?: string): string {
  return projectId ?? "all";
}

function byOrder(
  left: BoardColumnDefinition,
  right: BoardColumnDefinition
): number {
  if (left.order !== right.order) return left.order - right.order;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/** A field present in a row wins over what the column had. */
function applyRow(column: BoardColumnDefinition, row: BoardColumnRow): void {
  if (row.title !== undefined) column.title = row.title;
  if (row.order !== undefined) column.order = row.order;
  if (row.hidden !== undefined) column.hidden = row.hidden;
  if (row.sourceId !== undefined) {
    if (row.sourceId === "") delete column.sourceId;
    else column.sourceId = row.sourceId;
  }
}

/**
 * @description Owner of the columns of a board.
 * @summary Answers the columns of a project: the six base columns, the
 * columns of a person (`own:<uuid>` rows with a status) and the columns
 * plugins contribute as `{ kind: "boardColumn", id, title, order, accepts,
 * sourceId? }`. A contributed column holds one status and its id is
 * `<pluginId>:<id>`. Over every column the row of `all` applies, then the row
 * of the project: a field present in a row wins. A row over a column that does
 * not exist now is kept and does nothing. A person creates, renames, hides,
 * orders, gives a source to and removes any column in a scope; a status that
 * would be left with no visible column is refused with `409`, and a status
 * with no visible column because a plugin is off is answered with its base
 * column forced visible (`forced: true`). An invalid contribution is left out
 * with one warning for the life of the server; at most 24 columns are kept.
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
 * const created = await columns.create({ projectId, title: "QA", status: "in_review" });
 * ```
 */
@service("harness-board-columns")
export class BoardColumnService extends Service {
  private contributed?: () => readonly unknown[];
  private readonly listeners = new Set<() => void>();
  private readonly warned = new Set<string>();
  private rows?: ModelService<BoardColumnRow>;
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Columns of the scope, hidden ones too, by order then id.
   * @summary Each column carries the revision of the row of this scope (`0`
   * when the scope has no row) and `forced: true` when it is a base column
   * answering visible because no other visible column holds its status.
   * @param {{ projectId?: string }} [scope] - the project whose columns are asked; no project keeps the columns of all.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition[]>} the columns of the scope in board order.
   */
  async all(
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition[]> {
    const { log } = await this.logCtx(args, "all", true);
    const target = this.scopeOf(scope);
    const rows = await this.loadRows(...args);
    return this.build(target, rows, log, true).sort(byOrder);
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
    const { log } = await this.logCtx(args, "list", true);
    const target = this.scopeOf(scope);
    const rows = await this.loadRows(...args);
    return this.build(target, rows, log, true)
      .filter((column) => column.hidden !== true)
      .sort(byOrder);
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
    const all = await this.all(scope, ...args);
    const found = all.find((column) => column.id === columnId);
    if (!found) {
      throw new TaskNotFoundError(`Column "${String(columnId)}" was not found`);
    }
    return found;
  }

  /**
   * @description Whether some scope knows a column
   * @summary The `all` scope plus every project that has column rows. Base and
   * plugin columns are known in every scope; a column of a person made for one
   * project is known only in its project.
   * @param {string} columnId - the column id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} `true` when some scope holds the column.
   * @category Board
   */
  async exists(
    columnId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = await this.logCtx(args, "exists", true);
    const rows = await this.loadRows(...args);
    return this.scopesWithRows(rows, rows).some((scope) =>
      this.build(scope, rows, log, true).some(
        (column) => column.id === columnId
      )
    );
  }

  /**
   * @description Create a column of a person in the scope.
   * @summary The column id is `own:<uuid>` and its order is the highest of the
   * scope plus 10. No board holds more than 24 columns.
   * @param {{ projectId?: string; title: string; status: TaskStatus; source?: string }} input - the column to create; no project makes it for every project.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition>} the created column.
   * @throws {TaskError} (400) when the title, the status or the source is not valid.
   * @throws {TaskError} (409) when the scope already holds 24 columns.
   */
  async create(
    input: {
      projectId?: string;
      title: string;
      status: TaskStatus;
      source?: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition> {
    return this.enqueue(async () => {
      const projectId = this.projectIdOf(input?.projectId);
      const scope = projectId === undefined ? {} : { projectId };
      const title = this.validateTitle(input?.title);
      const status = this.validateStatus(input?.status);
      const sourceId =
        input?.source === undefined ||
        input?.source === null ||
        input.source === ""
          ? undefined
          : this.validateSource(input.source);
      const rows = await this.loadRows(...args);
      const current = this.build(scope, rows, undefined, false);
      if (current.length >= MAX_COLUMNS) {
        throw new TaskError(
          `A board has at most ${MAX_COLUMNS} columns`,
          409
        );
      }
      const order =
        current.reduce((highest, column) => Math.max(highest, column.order), 0) +
        10;
      const columnId = `own:${randomUUID()}`;
      const now = Date.now();
      const row = new BoardColumnRow({
        id: `${scopeKey(projectId)}:${columnId}`,
        columnId,
        ...(projectId !== undefined ? { projectId } : {}),
        title,
        status,
        order,
        ...(sourceId !== undefined ? { sourceId } : {}),
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      await this.repo().create(row, ...args);
      this.changed();
      return this.definitionOf(scope, [...rows, row], columnId);
    });
  }

  /**
   * @description Change a column of the scope.
   * @summary Writes the row of the scope given (`projectId`, or `all`) with
   * only the fields of the patch over what it had. A status is never changed.
   * `source: null` (or `""`) takes the source away. `expectedRevision` must
   * match the row of that scope (`0` with none). Hiding a column that is the
   * last visible one of its status is refused with `409`.
   * @param {string} columnId - the column to change.
   * @param {{ projectId?: string; title?: string; hidden?: boolean; source?: string | null; expectedRevision?: number }} patch - the fields to change and its scope.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition>} the column as it is now in the scope.
   * @throws {TaskNotFoundError} (404) when the column does not exist in the scope.
   * @throws {TaskError} (400) when a field is not valid.
   * @throws {TaskError} (409) when `expectedRevision` differs or a status would lose its last visible column.
   */
  async change(
    columnId: string,
    patch: {
      projectId?: string;
      title?: string;
      hidden?: boolean;
      source?: string | null;
      expectedRevision?: number;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition> {
    return this.enqueue(async () => {
      const projectId = this.projectIdOf(patch?.projectId);
      const scope = projectId === undefined ? {} : { projectId };
      const rows = await this.loadRows(...args);
      const current = this.build(scope, rows, undefined, true).find(
        (column) => column.id === columnId
      );
      if (!current) {
        throw new TaskNotFoundError(
          `Column "${String(columnId)}" was not found`
        );
      }
      const key = scopeKey(projectId);
      const rowId = `${key}:${columnId}`;
      const existing = rows.find((row) => row.id === rowId);
      if (patch?.expectedRevision !== undefined) {
        if (
          typeof patch.expectedRevision !== "number" ||
          !Number.isFinite(patch.expectedRevision)
        ) {
          throw new TaskError("expectedRevision must be a number", 400);
        }
        const currentRevision = existing?.revision ?? 0;
        if (patch.expectedRevision !== currentRevision) {
          throw new TaskError(
            `The column is at revision ${currentRevision}, not ${patch.expectedRevision}`,
            409
          );
        }
      }
      const title =
        patch?.title === undefined ? undefined : this.validateTitle(patch.title);
      if (patch?.hidden !== undefined && typeof patch.hidden !== "boolean") {
        throw new TaskError("hidden must be true or false", 400);
      }
      let sourceId: string | undefined;
      let sourceSet = false;
      if (
        patch &&
        Object.prototype.hasOwnProperty.call(patch, "source") &&
        patch.source !== undefined
      ) {
        sourceSet = true;
        if (patch.source === null || patch.source === "") sourceId = "";
        else if (typeof patch.source === "string") {
          sourceId = this.validateSource(patch.source);
        } else {
          throw new TaskError("The source must be a source id or null", 400);
        }
      }
      const now = Date.now();
      const next = new BoardColumnRow({
        id: rowId,
        columnId,
        ...(projectId !== undefined ? { projectId } : {}),
        ...(existing?.title !== undefined
          ? { title: existing.title }
          : {}),
        ...(existing?.status !== undefined
          ? { status: existing.status }
          : {}),
        ...(existing?.order !== undefined
          ? { order: existing.order }
          : {}),
        ...(existing?.hidden !== undefined
          ? { hidden: existing.hidden }
          : {}),
        ...(existing?.sourceId !== undefined
          ? { sourceId: existing.sourceId }
          : {}),
        ...(title !== undefined ? { title } : {}),
        ...(patch?.hidden !== undefined ? { hidden: patch.hidden } : {}),
        ...(sourceSet ? { sourceId } : {}),
        revision: (existing?.revision ?? 0) + 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });
      const simulated = [
        ...rows.filter((row) => row.id !== rowId),
        next,
      ];
      if (patch?.hidden === true) {
        const scopes: Array<{ projectId?: string }> =
          key === "all" ? this.scopesWithRows(rows, simulated) : [scope];
        this.assertStatusesHeld(scopes, simulated);
      }
      await this.writeRow(next, existing, ...args);
      this.changed();
      return this.definitionOf(scope, simulated, columnId);
    });
  }

  /**
   * @description Store the order of the visible columns of the scope.
   * @summary `ids` must be exactly the visible ids of the scope, each once;
   * each column is stored at `(position + 1) * 10` in the row of the scope.
   * @param {{ projectId?: string; ids: string[] }} input - the scope and the visible column ids in their new order.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnDefinition[]>} the visible columns in their new order.
   * @throws {TaskError} (400) when `ids` is not the list of visible columns of the scope.
   */
  async order(
    input: { projectId?: string; ids: string[] },
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnDefinition[]> {
    return this.enqueue(async () => {
      const projectId = this.projectIdOf(input?.projectId);
      const scope = projectId === undefined ? {} : { projectId };
      const rows = await this.loadRows(...args);
      const visible = this.build(scope, rows, undefined, true)
        .filter((column) => column.hidden !== true)
        .sort(byOrder);
      const expected = visible.map((column) => column.id);
      const given = Array.isArray(input?.ids)
        ? input.ids.map((id) => String(id))
        : [];
      if (
        given.length !== expected.length ||
        new Set(given).size !== given.length ||
        !expected.every((id) => given.includes(id))
      ) {
        throw new TaskError(
          "The list of columns is not the one of this board",
          400
        );
      }
      const key = scopeKey(projectId);
      const now = Date.now();
      const byId = new Map(rows.map((row) => [row.id, row]));
      const written = new Map<string, BoardColumnRow>();
      for (const [index, columnId] of given.entries()) {
        const rowId = `${key}:${columnId}`;
        const existing = byId.get(rowId);
        const next = new BoardColumnRow({
          id: rowId,
          columnId,
          ...(projectId !== undefined ? { projectId } : {}),
          ...(existing?.title !== undefined
            ? { title: existing.title }
            : {}),
          ...(existing?.status !== undefined
            ? { status: existing.status }
            : {}),
          ...(existing?.hidden !== undefined
            ? { hidden: existing.hidden }
            : {}),
          ...(existing?.sourceId !== undefined
            ? { sourceId: existing.sourceId }
            : {}),
          order: (index + 1) * 10,
          revision: (existing?.revision ?? 0) + 1,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
        await this.writeRow(next, existing, ...args);
        written.set(rowId, next);
      }
      this.changed();
      const after = rows.map((row) => written.get(row.id) ?? row);
      for (const [rowId, row] of written) {
        if (!byId.has(rowId)) after.push(row);
      }
      return this.build(scope, after, undefined, true)
        .filter((column) => column.hidden !== true)
        .sort(byOrder);
    });
  }

  /**
   * @description Remove a column or undo its changes in the scope.
   * @summary A column of a person made in this scope is deleted with its rows
   * of every scope (`reset: false`). Any other column deletes the row of this
   * scope so it returns as it was (`reset: true`), also when it has no row.
   * A column of a person made for all cannot be removed in a project (`409`).
   * A removal that would leave a status without a visible column is refused
   * with `409`.
   * @param {string} columnId - the column to remove or reset.
   * @param {{ projectId?: string }} [scope] - the scope of the removal.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ id: string; reset: boolean }>} the column id and whether it was reset instead of removed.
   * @throws {TaskNotFoundError} (404) when the column does not exist in the scope.
   * @throws {TaskError} (409) when the column belongs to all projects or a status would lose its last visible column.
   */
  async remove(
    columnId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; reset: boolean }> {
    return this.enqueue(async () => {
      const projectId = this.projectIdOf(scope?.projectId);
      const target = projectId === undefined ? {} : { projectId };
      const rows = await this.loadRows(...args);
      const column = this.build(target, rows, undefined, true).find(
        (candidate) => candidate.id === columnId
      );
      if (!column) {
        throw new TaskNotFoundError(
          `Column "${String(columnId)}" was not found`
        );
      }
      const key = scopeKey(projectId);
      if (column.origin === "person") {
        const defining = rows.find(
          (row) =>
            row.columnId === columnId &&
            row.status !== undefined &&
            (row.projectId === undefined || row.projectId === projectId)
        );
        if (defining && defining.projectId === undefined && projectId !== undefined) {
          throw new TaskError("This column belongs to all projects", 409);
        }
        const simulated = rows.filter((row) => row.columnId !== columnId);
        const scopes =
          defining?.projectId === undefined
            ? this.scopesWithRows(rows, simulated)
            : [target];
        this.assertStatusesHeld(scopes, simulated);
        for (const row of rows) {
          if (row.columnId !== columnId) continue;
          await this.deleteRow(row.id, ...args);
        }
        this.changed();
        return { id: columnId, reset: false };
      }
      const rowId = `${key}:${columnId}`;
      const existing = rows.find((row) => row.id === rowId);
      const simulated = rows.filter((row) => row.id !== rowId);
      const scopes =
        key === "all" ? this.scopesWithRows(rows, simulated) : [target];
      this.assertStatusesHeld(scopes, simulated);
      if (existing) await this.deleteRow(existing.id, ...args);
      this.changed();
      return { id: columnId, reset: true };
    });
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

  private repo(): ModelService<BoardColumnRow> {
    this.rows ??= ModelService.forModel<
      BoardColumnRow,
      ModelService<BoardColumnRow>
    >(BoardColumnRow);
    return this.rows;
  }

  /** Runs one change of the store at a time. */
  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const previous = this.queue;
    const result = previous.then(run, run);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  /** Reads the table, hydrating it from disk first on the fs adapter. */
  private async loadRows(
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnRow[]> {
    await asFsStore(Adapter.current)?.hydrateTable(
      Model.tableName(BoardColumnRow)
    );
    return (await this.repo().select().execute(...args)) as BoardColumnRow[];
  }

  private async writeRow(
    row: BoardColumnRow,
    existing: BoardColumnRow | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (existing) await this.repo().update(row, ...args);
    else await this.repo().create(row, ...args);
  }

  private async deleteRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.repo().delete(id, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  private projectIdOf(value: unknown): string | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "string") {
      throw new TaskError("projectId must be text", 400);
    }
    const trimmed = value.trim();
    return trimmed.length ? trimmed : undefined;
  }

  private scopeOf(scope?: {
    projectId?: string;
  }): { projectId?: string } {
    const projectId = this.projectIdOf(scope?.projectId);
    return projectId === undefined ? {} : { projectId };
  }

  private validateTitle(title: unknown): string {
    const value = typeof title === "string" ? title.trim() : "";
    if (value.length < 1 || value.length > MAX_TITLE_CHARS) {
      throw new TaskError(
        `The title must be text of 1 to ${MAX_TITLE_CHARS} characters`,
        400
      );
    }
    return value;
  }

  private validateStatus(status: unknown): TaskStatus {
    if (
      typeof status !== "string" ||
      !(TASK_STATUSES as readonly string[]).includes(status)
    ) {
      throw new TaskError(
        `Unknown task status "${String(status)}"`,
        400
      );
    }
    return status as TaskStatus;
  }

  private validateSource(source: string): string {
    const value = source.trim();
    const allowed = new Set<string>(["local"]);
    try {
      const registry = Service.get<BoardSourceRegistry>("harness-board-sources");
      for (const entry of registry.list()) allowed.add(entry.id);
    } catch {
      // With no registry booted only the local source is known.
    }
    if (!value.length || !allowed.has(value)) {
      throw new TaskError(`Unknown board source "${value}"`, 400);
    }
    return value;
  }

  /** The `all` scope plus every project that has rows. */
  private scopesWithRows(
    rows: readonly BoardColumnRow[],
    simulated: readonly BoardColumnRow[]
  ): Array<{ projectId?: string }> {
    const projects = new Set<string>();
    for (const row of [...rows, ...simulated]) {
      if (row.projectId !== undefined && row.projectId.length) {
        projects.add(row.projectId);
      }
    }
    return [
      {},
      ...[...projects].sort().map((projectId) => ({ projectId })),
    ];
  }

  private assertStatusesHeld(
    scopes: ReadonlyArray<{ projectId?: string }>,
    rows: readonly BoardColumnRow[]
  ): void {
    for (const scope of scopes) {
      const visible = this.build(scope, rows, undefined, false).filter(
        (column) => column.hidden !== true
      );
      for (const status of HELD_STATUSES) {
        if (!visible.some((column) => column.status === status)) {
          throw new TaskError(
            `Something must hold the cards that are "${status}"`,
            409
          );
        }
      }
    }
  }

  private definitionOf(
    scope: { projectId?: string },
    rows: readonly BoardColumnRow[],
    columnId: string
  ): BoardColumnDefinition {
    const found = this.build(scope, rows, undefined, true).find(
      (column) => column.id === columnId
    );
    if (!found) {
      throw new TaskNotFoundError(
        `Column "${String(columnId)}" was not found`
      );
    }
    return found;
  }

  private build(
    scope: { projectId?: string },
    rows: readonly BoardColumnRow[],
    log: { warn: (message: string) => void } | undefined,
    force: boolean
  ): BoardColumnDefinition[] {
    const warn = (key: string, message: string): void => {
      if (!log || this.warned.has(key)) return;
      this.warned.add(key);
      log.warn(message);
    };
    const columns: BoardColumnDefinition[] = BASE_COLUMNS.map((column) => ({
      ...column,
    }));
    for (const row of rows) {
      if (row.status === undefined || !row.columnId) continue;
      if (row.projectId !== undefined && row.projectId !== scope.projectId) {
        continue;
      }
      if (!(TASK_STATUSES as readonly string[]).includes(row.status)) continue;
      if (columns.some((column) => column.id === row.columnId)) continue;
      columns.push({
        id: row.columnId,
        title: (row.title ?? row.columnId).trim() || row.columnId,
        status: row.status,
        order: row.order ?? DEFAULT_ORDER,
        origin: "person",
        ...(row.projectId !== undefined ? { projectId: row.projectId } : {}),
      });
    }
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
    const byId = new Map(rows.map((row) => [row.id, row]));
    const key = scopeKey(scope.projectId);
    for (const column of columns) {
      const allRow = byId.get(`all:${column.id}`);
      if (allRow) applyRow(column, allRow);
      if (scope.projectId !== undefined) {
        const projectRow = byId.get(`${scope.projectId}:${column.id}`);
        if (projectRow) applyRow(column, projectRow);
      }
      column.revision = byId.get(`${key}:${column.id}`)?.revision ?? 0;
    }
    if (force) {
      for (const status of HELD_STATUSES) {
        const visible = columns.some(
          (column) => column.hidden !== true && column.status === status
        );
        if (visible) continue;
        const base = columns.find(
          (column) => column.id === status && column.origin === "core"
        );
        if (base) {
          base.hidden = false;
          base.forced = true;
        }
      }
    }
    return columns.filter(
      (column) =>
        column.projectId === undefined ||
        (scope.projectId !== undefined && column.projectId === scope.projectId)
    );
  }
}
