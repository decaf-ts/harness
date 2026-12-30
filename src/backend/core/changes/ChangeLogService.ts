import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Condition,
  ModelService,
  OrderDirection,
  PagingError,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type { EventBus } from "../events/EventBus";
import { ChangeRecord, type ChangeRecordView } from "./models";

/** The one event dispatched after a change is stored. */
export const CHANGE_RECORDED_CHANNEL = "change/recorded";

/**
 * @description Input of one recorded change
 * @interface ChangeInput
 * @category Changes
 */
export interface ChangeInput {
  by: string;
  subject: "project" | "budget";
  subjectId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

function pageNumber(
  value: unknown,
  field: string,
  min: number,
  max: number
): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new HarnessError(
      `${field} must be a whole number from ${min} to ${max}`,
      "ValidationError",
      400
    );
  }
  return parsed;
}

/**
 * @description Durable log of who changed what in projects and budgets
 * @summary Registered as `harness-changes`. `record` stores the row and then
 * dispatches `change/recorded` on the event bus; a failure to store is thrown.
 * `page` reads the rows by page, newest first.
 * @class ChangeLogService
 * @extends Service
 * @category Changes
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const changes = Service.get<ChangeLogService>("harness-changes");
 * await changes.record({ by: "person", subject: "project", subjectId: "p1", action: "pause" });
 * ```
 */
@service("harness-changes")
export class ChangeLogService extends Service {
  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  private persistence?: ModelService<ChangeRecord>;

  constructor() {
    super();
  }

  private repo(): ModelService<ChangeRecord> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        ChangeRecord,
        ModelService<ChangeRecord>
      >(ChangeRecord);
    }
    return this.persistence;
  }

  private view(row: ChangeRecord): ChangeRecordView {
    return {
      id: row.id,
      at: row.at,
      by: row.by,
      subject: row.subject,
      subjectId: row.subjectId,
      action: row.action,
      ...(row.before !== undefined ? { before: { ...row.before } } : {}),
      ...(row.after !== undefined ? { after: { ...row.after } } : {}),
    };
  }

  /**
   * @description Store one change and announce it on the event bus
   * @param {ChangeInput} change - who changed what, on which subject, and the fields before and after.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves after the row is stored and the event dispatched.
   */
  async record(
    change: ChangeInput,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = await this.logCtx(args, "record", true);
    const row = new ChangeRecord({
      id: randomUUID(),
      at: Date.now(),
      by: String(change.by ?? "person"),
      subject: String(change.subject ?? ""),
      subjectId: String(change.subjectId ?? ""),
      action: String(change.action ?? ""),
      ...(change.before !== undefined ? { before: { ...change.before } } : {}),
      ...(change.after !== undefined ? { after: { ...change.after } } : {}),
    });
    const created = await this.repo().create(row, ...args);
    log.debug(`Recorded change "${created.action}" of "${created.subject}"`);
    await this.injectedBus.dispatch(
      CHANGE_RECORDED_CHANNEL,
      this.view(created),
      ...args
    );
  }

  /**
   * @description Read one page of the changes of a subject, newest first
   * @param {{ subject: string; subjectId?: string }} filter - subject and optional subject id.
   * @param {number} page - page number from 1.
   * @param {number} limit - rows per page from 1 to 100.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ rows: ChangeRecordView[]; total: number }>} the rows of the page and the total; a page after the last has no rows and the same total.
   * @throws {HarnessError} `ValidationError` (400) when `subject` is neither `project` nor `budget`.
   */
  async page(
    filter: { subject: string; subjectId?: string },
    page: number,
    limit: number,
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: ChangeRecordView[]; total: number }> {
    const { log, ctxArgs } = await this.logCtx(args, "page", true);
    const number = pageNumber(page, "page", 1, Number.MAX_SAFE_INTEGER);
    const size = pageNumber(limit, "limit", 1, 100);
    if (filter?.subject !== "project" && filter?.subject !== "budget") {
      throw new HarnessError(
        "subject must be project or budget",
        "ValidationError",
        400
      );
    }
    const repository = this.repo().repo.override({
      forcePrepareSimpleQueries: false,
      forcePrepareComplexQueries: false,
    });
    const subject = Condition.attr<ChangeRecord>("subject").eq(
      filter.subject
    );
    const where = filter.subjectId
      ? subject.and(
          Condition.attr<ChangeRecord>("subjectId").eq(filter.subjectId)
        )
      : subject;
    const pager = await repository
      .select()
      .where(where)
      .orderBy("at", OrderDirection.DSC)
      .thenBy("id", OrderDirection.ASC)
      .paginate(size, ...ctxArgs);
    let rows: ChangeRecord[] = [];
    try {
      rows = (await pager.page(number, ...ctxArgs)) as ChangeRecord[];
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
    }
    log.debug(`Read ${rows.length} of ${pager.count} change row(s)`);
    return { rows: rows.map((row) => this.view(row)), total: pager.count ?? 0 };
  }
}
