import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { TERMINAL_INTERACTIONS_TABLE } from "../constants";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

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
 * legacy user-question round-trip, now served by the core `ask_user`; approvals settle through the interactive
 * tool guard. Rows are never deleted by the plugin, so settled interactions
 * remain queryable. The class carries additive `@uimodel`/`@uielement`
 * metadata so the settings drawer and terminal page can render it through the
 * shared decaf model renderer.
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
@table(TERMINAL_INTERACTIONS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcfh-terminal-interaction-model" })
@model()
export class TerminalInteraction extends Model {
  static readonly description =
    "Persisted question or approval interaction pending in the terminal surface.";

  constructor(data?: ModelArg<TerminalInteraction>) {
    super(data);
  }

  /** Interaction id, generated with `crypto.randomUUID()` on creation. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.id.label",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Durable session the interaction belongs to. */
  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.sessionId.label",
    type: "text",
  })
  sessionId!: string;

  /** Whether this interaction asks a question or requests an approval. */
  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.kind.label",
    type: "text",
  })
  kind!: TerminalInteractionKind;

  /** Current lifecycle status. */
  @required()
  @column()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.status.label",
    type: "text",
  })
  status!: TerminalInteractionStatus;

  /** Kind-specific request payload. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.payload.label",
  })
  payload!: Record<string, any>;

  /** Recorded answer once the interaction settles. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.answer.label",
  })
  answer?: Record<string, any>;

  /** Cancellation or decision reason. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.reason.label",
    type: "text",
  })
  reason?: string;

  /** Verified human actor recorded on an approval decision. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.actor.label",
    type: "text",
  })
  actor?: string;

  /** Credential source that authorized an approval decision. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.credentialSource.label",
    type: "text",
  })
  credentialSource?: string;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.createdAt.label",
    type: "number",
  })
  createdAt!: number;

  /** Last update timestamp in epoch milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.updatedAt.label",
    type: "number",
  })
  updatedAt!: number;

  /** Expiry timestamp in epoch milliseconds, when a timeout applies. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.terminal.interaction.expiresAt.label",
    type: "number",
  })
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
