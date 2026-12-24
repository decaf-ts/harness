import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { version } from "@decaf-ts/db-decorators";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import type {
  CreatorAction,
  CreatorApproval,
  CreatorApply,
  CreatorDiff,
  CreatorPlan,
  CreatorPreview,
  CreatorRequestStatus,
  CreatorRollback,
  CreatorSourceFileMeta,
} from "../console/types.js";

/**
 * @description Persisted creator request aggregate.
 * @summary Stores the request prompt, resolved action, stage artifacts, and
 * timestamps in the `harness_creator_requests` table. Stage methods update the
 * row transactionally through {@link CreatorPipelineService}; the pipeline
 * redacts it before returning a view. The model is registered for persistence
 * but kept off the generated CRUD routes, so a request can only advance through
 * the approval-gated creator pipeline. `expose` names a flavour no adapter has,
 * so for-nest generates no CRUD route for it.
 * @class CreatorRequest
 * @extends Model
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * const request = new CreatorRequest({
 *   id: "3f2c1a9e-0000-4000-8000-000000000000",
 *   prompt: "add a plugin called harness-sample",
 *   action: "install",
 *   status: "draft",
 *   createdAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_creator_requests")
@model()
@expose("never")
export class CreatorRequest extends Model {
  static readonly description =
    "Persisted creator request aggregate tracking its plan, preview, approval, and apply state.";

  /**
   * @description Builds a creator request model.
   * @param {ModelArg<CreatorRequest>} [data] Initial field values.
   */
  constructor(data?: ModelArg<CreatorRequest>) {
    super(data);
  }

  /** Request primary key (UUID). */
  @pk()
  id!: string;

  /** Redacted natural-language request. */
  @required()
  @column()
  prompt!: string;

  /** Resolved request action. */
  @required()
  @column()
  action!: CreatorAction;

  /** Current lifecycle status. */
  @required()
  @column()
  status!: CreatorRequestStatus;

  /** Optional redacted target package name. */
  @column()
  target?: string;

  /** Optional registry URL used for install. */
  @column()
  registry?: string;

  /** Optional confined local source directory retained for build. */
  @column("source_dir")
  sourceDir?: string;

  /** Authored source file metadata (paths, sizes, digests; never content). */
  @list(() => Object)
  @column("source_files")
  sourceFiles?: CreatorSourceFileMeta[];

  /** Persisted plan, when planned. */
  @column("plan")
  plan?: CreatorPlan;

  /** Persisted preview, when built. */
  @column("preview")
  preview?: CreatorPreview;

  /** Persisted diff, when built. */
  @column("diff")
  diff?: CreatorDiff;

  /** Persisted approval, when approved or rejected. */
  @column("approval")
  approval?: CreatorApproval;

  /** Persisted apply result, when applied. */
  @column("apply")
  apply?: CreatorApply;

  /** Persisted rollback result, when rolled back. */
  @column("rollback")
  rollback?: CreatorRollback;

  /** Optional redacted last error message. */
  @column()
  error?: string;

  /** Absolute sandbox build directory retained for apply, when applicable. */
  @column("sandbox_dir")
  sandboxDir?: string;

  /** Epoch milliseconds when the request was created. */
  @column("created_at")
  createdAt!: number;

  /** Epoch milliseconds when the request was last updated. */
  @column("updated_at")
  updatedAt!: number;

  /** Optimistic-concurrency version incremented on each update. */
  @column("version")
  @version()
  version!: number;
}
