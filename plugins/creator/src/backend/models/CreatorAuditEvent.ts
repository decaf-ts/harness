import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import type { CreatorAuditOutcome } from "../console/types.js";

/**
 * @description Persisted audit event for a creator request stage.
 * @summary Append-only rows in the `harness_creator_audit` table record each
 * stage transition, its outcome, and redacted metadata. Audit data never stores
 * secret values. The model is registered for persistence but kept off the
 * generated CRUD routes so the audit trail stays append-only. `expose` names a
 * flavour no adapter has, so for-nest generates no CRUD route for it.
 * @class CreatorAuditEvent
 * @extends Model
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * const event = new CreatorAuditEvent({
 *   id: "0b9d1f64-0000-4000-8000-000000000000",
 *   requestId: "3f2c1a9e-0000-4000-8000-000000000000",
 *   stage: "plan",
 *   action: "plan",
 *   outcome: "ok",
 *   createdAt: Date.now(),
 * });
 * ```
 */
@table("harness_creator_audit")
@model()
@expose("never")
export class CreatorAuditEvent extends Model {
  static readonly description =
    "Persisted audit event recorded for each creator request stage.";

  /**
   * @description Builds a creator audit event model.
   * @param {ModelArg<CreatorAuditEvent>} [data] Initial field values.
   */
  constructor(data?: ModelArg<CreatorAuditEvent>) {
    super(data);
  }

  /** Audit event primary key (UUID). */
  @pk()
  id!: string;

  /** Request the event belongs to. */
  @required()
  @column("request_id")
  requestId!: string;

  /** Pipeline stage (for example `plan`, `build`, `apply`). */
  @required()
  @column()
  stage!: string;

  /** Action recorded for the stage. */
  @required()
  @column()
  action!: string;

  /** Stage outcome. */
  @required()
  @column()
  outcome!: CreatorAuditOutcome;

  /** Optional redacted message. */
  @column()
  message?: string;

  /** Optional redacted metadata such as identifiers, counts, and hashes. */
  @column("metadata")
  metadata?: Record<string, unknown>;

  /** Epoch milliseconds when the event was recorded. */
  @column("created_at")
  createdAt!: number;
}
