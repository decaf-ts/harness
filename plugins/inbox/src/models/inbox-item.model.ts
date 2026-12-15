import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  InboxCategory,
  InboxListFilter,
  InboxSeverity,
  InboxStatus,
  InboxItemView,
} from "../contracts";

/**
 * @description A persisted inbox item projected from a core event
 * @summary Append-mostly record behind the inbox plugin. Items start `unread`
 * and are marked `read` by the read/mark-read controllers; interaction
 * resolution also marks the matching item read. The projection service owns
 * writes; the generated REST surface should not be used to mutate rows.
 * @param {ModelArg<InboxItem>} [data] - optional initial property bag.
 * @class InboxItem
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { InboxItem } from "@decaf-ts/harness-inbox";
 *
 * const item = new InboxItem({
 *   id: "inbox-1",
 *   kind: "interaction/approval",
 *   title: "Approval requested",
 *   severity: "warning",
 *   status: "unread",
 *   category: "interaction",
 *   occurredAt: Date.now(),
 * });
 * ```
 */
@table("harness_inbox_items")
@model()
export class InboxItem extends Model {
  static readonly description =
    "Persisted inbox item projected from agent questions, approvals, and notices.";

  constructor(data?: ModelArg<InboxItem>) {
    super(data);
  }

  /** Unique item id (assigned by the projection service). */
  @pk()
  id!: string;

  /** Event-derived kind, e.g. `interaction/approval` or `workflow/run-end`. */
  @required()
  @column()
  kind!: string;

  /** Short human-readable title. */
  @required()
  @column()
  title!: string;

  /** Optional longer body. */
  @prop()
  body?: string;

  /** Severity controlling how the item is styled. */
  @column()
  severity!: InboxSeverity;

  /** Read state; defaults to `unread`. */
  @column()
  status!: InboxStatus;

  /** Coarse source category. */
  @column()
  category!: InboxCategory;

  /** Owning session, when the source event belongs to one. */
  @column()
  sessionId?: string;

  /** Correlation id, e.g. an interaction id used to auto-resolve items. */
  @prop()
  refId?: string;

  /** Millisecond timestamp of the source event. */
  @column()
  occurredAt!: number;

  /** Millisecond timestamp the item was marked read. */
  @prop()
  readAt?: number;

  /**
   * @description Project the row to the public view shape
   * @returns {InboxItemView} the view.
   */
  toView(): InboxItemView {
    return {
      id: this.id,
      kind: this.kind,
      title: this.title,
      ...(this.body !== undefined ? { body: this.body } : {}),
      severity: this.severity,
      status: this.status,
      category: this.category,
      ...(this.sessionId !== undefined ? { sessionId: this.sessionId } : {}),
      ...(this.refId !== undefined ? { refId: this.refId } : {}),
      occurredAt: this.occurredAt,
      ...(this.readAt !== undefined ? { readAt: this.readAt } : {}),
    };
  }
}

/**
 * @description Whether an inbox row matches a list filter
 * @param {InboxItem} row - the row to test.
 * @param {InboxListFilter} filter - the requested filter.
 * @returns {boolean} true when the row matches.
 * @function matchesInboxFilter
 * @category Plugins
 * @memberOf module:harness-inbox
 */
export function matchesInboxFilter(
  row: InboxItem,
  filter: InboxListFilter
): boolean {
  if (filter.status && row.status !== filter.status) return false;
  if (filter.category && row.category !== filter.category) return false;
  if (filter.kind && row.kind !== filter.kind) return false;
  if (filter.sessionId && row.sessionId !== filter.sessionId) return false;
  return true;
}
