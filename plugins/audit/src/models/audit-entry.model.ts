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
  AuditCategory,
  AuditEntryView,
  AuditListFilter,
  AuditSeverity,
} from "../contracts";

/**
 * @description A persisted, append-only audit entry projected from a core event
 * @summary One row per meaningful core event. The projection service only
 * creates rows; reads back the `/audit` controller and there is no
 * update/delete path in the plugin, so the trail stays append-only.
 * @param {ModelArg<AuditEntry>} [data] - optional initial property bag.
 * @class AuditEntry
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { AuditEntry } from "@decaf-ts/harness-audit";
 *
 * const row = new AuditEntry({
 *   id: "audit-1",
 *   at: Date.now(),
 *   category: "workflow",
 *   action: "workflow/run-end",
 *   summary: "Workflow run completed",
 * });
 * ```
 */
@table("harness_audit_entries")
@model()
export class AuditEntry extends Model {
  static readonly description =
    "Persisted append-only audit entry projected from core harness events.";

  constructor(data?: ModelArg<AuditEntry>) {
    super(data);
  }

  /** Unique entry id (assigned by the projection service). */
  @pk()
  id!: string;

  /** Millisecond timestamp of the audited event. */
  @column()
  at!: number;

  /** Coarse category. */
  @column()
  category!: AuditCategory;

  /** Dotted or slashed action identifying what happened. */
  @required()
  @column()
  action!: string;

  /** Human-readable summary line. */
  @required()
  @column()
  summary!: string;

  /** Optional actor (agent, user, or subsystem). */
  @prop()
  actor?: string;

  /** Owning session, when applicable. */
  @column()
  sessionId?: string;

  /** Correlation id for the affected object. */
  @prop()
  refId?: string;

  /** Optional severity. */
  @prop()
  severity?: AuditSeverity;

  /** Optional bounded structured detail. */
  @prop()
  details?: Record<string, unknown>;

  /**
   * @description Project the row to the public view shape
   * @returns {AuditEntryView} the view.
   */
  toView(): AuditEntryView {
    return {
      id: this.id,
      at: this.at,
      category: this.category,
      action: this.action,
      summary: this.summary,
      ...(this.actor !== undefined ? { actor: this.actor } : {}),
      ...(this.sessionId !== undefined ? { sessionId: this.sessionId } : {}),
      ...(this.refId !== undefined ? { refId: this.refId } : {}),
      ...(this.severity !== undefined ? { severity: this.severity } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

/**
 * @description Whether an audit row matches a list filter
 * @param {AuditEntry} row - the row to test.
 * @param {AuditListFilter} filter - the requested filter.
 * @returns {boolean} true when the row matches.
 * @function matchesAuditFilter
 * @category Plugins
 * @memberOf module:harness-audit
 */
export function matchesAuditFilter(
  row: AuditEntry,
  filter: AuditListFilter
): boolean {
  if (filter.category && row.category !== filter.category) return false;
  if (filter.action && row.action !== filter.action) return false;
  if (filter.sessionId && row.sessionId !== filter.sessionId) return false;
  if (filter.since !== undefined && row.at < filter.since) return false;
  if (filter.until !== undefined && row.at > filter.until) return false;
  return true;
}
