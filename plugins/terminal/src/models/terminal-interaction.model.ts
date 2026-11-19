import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description Every supported terminal interaction kind
 * @summary `question` interactions carry a {@link TerminalQuestionRequest}
 * payload; `approval` interactions carry a tool-approval payload.
 * @const TERMINAL_INTERACTION_KINDS
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_INTERACTION_KINDS = ["question", "approval"] as const;

/**
 * @description Kind of a persisted terminal interaction
 * @typedef {"question" | "approval"} TerminalInteractionKind
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type TerminalInteractionKind =
  (typeof TERMINAL_INTERACTION_KINDS)[number];

/**
 * @description Every supported terminal interaction status
 * @summary A row starts as `pending` and settles as `answered` (questions) or
 * `approved`/`rejected` (approvals); any pending row may become `cancelled`.
 * @const TERMINAL_INTERACTION_STATUSES
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_INTERACTION_STATUSES = [
  "pending",
  "answered",
  "approved",
  "rejected",
  "cancelled",
] as const;

/**
 * @description Lifecycle status of a persisted terminal interaction
 * @typedef {"pending" | "answered" | "approved" | "rejected" | "cancelled"} TerminalInteractionStatus
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export type TerminalInteractionStatus =
  (typeof TERMINAL_INTERACTION_STATUSES)[number];

/**
 * @description Persisted question or approval interaction
 * @summary Stored in `harness_terminal_interactions` and managed by
 * `TerminalInteractionService`. Questions settle through the web surface or the
 * `ask_user_question` round-trip; approvals settle through the interactive
 * tool guard. Rows are never deleted by the plugin, so settled interactions
 * remain queryable.
 * @param {ModelArg<TerminalInteraction>} [data] - optional initial values.
 * @class TerminalInteraction
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { TerminalInteraction } from "@decaf-ts/harness-terminal";
 *
 * const row = new TerminalInteraction({
 *   id: "5d0e3c1a-7f6b-4f0e-9d3a-1b2c3d4e5f60",
 *   sessionId: "session-1",
 *   kind: "approval",
 *   status: "pending",
 *   payload: { toolName: "shell" },
 *   createdAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_terminal_interactions")
@model()
export class TerminalInteraction extends Model {
  constructor(data?: ModelArg<TerminalInteraction>) {
    super(data);
  }

  /** Interaction id, generated with `crypto.randomUUID()` on creation. */
  @pk()
  id!: string;

  /** Durable session the interaction belongs to. */
  @required()
  @column()
  sessionId!: string;

  /** Whether this interaction asks a question or requests an approval. */
  @required()
  @column()
  kind!: TerminalInteractionKind;

  /** Current lifecycle status. */
  @required()
  @column()
  status!: TerminalInteractionStatus;

  /** Kind-specific request payload. */
  @prop()
  payload!: Record<string, any>;

  /** Recorded answer once the interaction settles. */
  @prop()
  answer?: Record<string, any>;

  /** Cancellation or decision reason. */
  @prop()
  reason?: string;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;

  /** Expiry timestamp in epoch milliseconds, when a timeout applies. */
  @prop()
  expiresAt?: number;
}

/**
 * @description Narrow an unknown value to a {@link TerminalInteractionStatus}
 * @param {unknown} value - the value to inspect.
 * @returns {boolean} true when the value is a supported status.
 * @function isTerminalInteractionStatus
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function isTerminalInteractionStatus(
  value: unknown
): value is TerminalInteractionStatus {
  return (
    typeof value === "string" &&
    (TERMINAL_INTERACTION_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * @description Narrow an unknown value to a {@link TerminalInteractionKind}
 * @param {unknown} value - the value to inspect.
 * @returns {boolean} true when the value is `question` or `approval`.
 * @function isTerminalInteractionKind
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function isTerminalInteractionKind(
  value: unknown
): value is TerminalInteractionKind {
  return (
    typeof value === "string" &&
    (TERMINAL_INTERACTION_KINDS as readonly string[]).includes(value)
  );
}
