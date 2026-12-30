import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  model,
  required,
  type ModelArg,
} from "@decaf-ts/decorator-validation";

/**
 * @description Persisted cost of one model call
 * @summary One row in `harness_cost_rows` capturing the provider/model, the
 * reported token usage, the per-category and total costs, and the currency. The
 * optional identity columns (`projectId`, `taskId`, `agentId`, `runId`,
 * `sessionId`, `stepId`, `blockId`) attribute the call to its originating
 * entities; `blockId` identifies the workflow block that made the call. The id of
 * a call of a session is the id of its session event, so a repeated event is one
 * row; any other call has a random id. The server closes the generated routes.
 * @class CostRow
 * @extends Model
 * @category Cost
 */
@table("harness_cost_rows")
@model()
export class CostRow extends Model {
  constructor(data?: ModelArg<CostRow>) {
    super(data);
  }

  @pk()
  id!: string;

  @column("project_id")
  projectId?: string;

  @column("task_id")
  taskId?: string;

  @column("agent_id")
  agentId?: string;

  @column("run_id")
  runId?: string;

  @column("session_id")
  sessionId?: string;

  @column("step_id")
  stepId?: string;

  @column("block_id")
  blockId?: string;

  /**
   * @description Number of the try of the task when it was not the first
   * @summary Absent means the first try (`1`); stored only above `1`.
   */
  @column("attempt")
  attempt?: number;

  @required()
  @column("provider")
  provider!: string;

  @required()
  @column("model")
  model!: string;

  @column("input_tokens")
  inputTokens!: number;

  @column("output_tokens")
  outputTokens!: number;

  @column("total_tokens")
  totalTokens?: number;

  @column("cache_read_tokens")
  cacheReadTokens?: number;

  @column("cache_write_tokens")
  cacheWriteTokens?: number;

  @column("reasoning_tokens")
  reasoningTokens?: number;

  /**
   * @description Service tier the provider reported serving the call
   * @summary Absent when the provider reported none; standard tiers may be
   * named explicitly (for example `default`).
   */
  @column("service_tier")
  serviceTier?: string;

  @column("input_cost")
  inputCost!: number;

  @column("output_cost")
  outputCost!: number;

  @column("cache_read_cost")
  cacheReadCost!: number;

  @column("cache_write_cost")
  cacheWriteCost!: number;

  @column("reasoning_cost")
  reasoningCost!: number;

  @column("total_cost")
  totalCost!: number;

  @required()
  @column("currency")
  currency!: string;

  /**
   * @description Whether a price was available when the row was recorded
   * @summary `false` means the costs are zero because no pricing matched the
   * provider/model, not because the call was free.
   */
  @column("price_known")
  priceKnown!: boolean;

  /**
   * @description The rate card applied to this call, captured at record time
   * @summary Stored as a flat snapshot of the per-million rates and currency so
   * later price changes do not rewrite historical cost rows.
   */
  @column("price_snapshot")
  priceSnapshot?: Record<string, any>;

  @column("created_at")
  createdAt!: number;
}
