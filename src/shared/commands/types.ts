import { sessionEventTypes } from "../session/models";
import type { SessionEventTypeRegistry } from "../session/models";

/**
 * @description Durable event type written before a command handler runs
 * @summary Pairs with {@link COMMAND_DONE_EVENT} by `commandId` so one
 * invocation folds into one transcript row.
 * @const COMMAND_RUN_EVENT
 * @category Commands
 */
export const COMMAND_RUN_EVENT = "command/run";

/**
 * @description Durable event type written after a command settles
 * @summary Carries the handler's normalized {@link CommandResult}. A successful
 * result may name an earlier domain event through `sourceEventSeq`.
 * @const COMMAND_DONE_EVENT
 * @category Commands
 */
export const COMMAND_DONE_EVENT = "command/done";

/**
 * @description Durable event type carrying one human feedback remark
 * @summary Log-only: it never derives a model message and carries the optional
 * category and description with the surface that recorded it.
 * @const FEEDBACK_RECORD_EVENT
 * @category Commands
 */
export const FEEDBACK_RECORD_EVENT = "feedback/record";

/**
 * @description Stable first-party command definition identity
 * @summary First-party commands are identified by their `definitionId` so a
 * plugin that shadows a command name does not inherit first-party copy or
 * aliases.
 * @typedef CommandDefinitionId
 * @category Commands
 */
export type CommandDefinitionId = string;

/**
 * @description Pairing identity shared by one invocation's lifecycle events
 * @typedef CommandId
 * @category Commands
 */
export type CommandId = string;

/**
 * @description Immutable metadata for a command's optional unstructured input
 * @interface CommandInputDescriptor
 * @category Commands
 */
export interface CommandInputDescriptor {
  /** Placeholder shown before the user supplies free-form input. */
  hint: string;
  /**
   * Whether composer attachments may accompany an invocation. Absent or
   * `false` means the dispatcher refuses attachments before the handler runs.
   */
  attachments?: boolean;
}

/**
 * @description Successful command outcome rendered directly by the dispatching UI
 * @interface CommandResultSuccess
 * @category Commands
 */
export interface CommandResultSuccess {
  kind: "success";
  /** Human-readable settlement text. */
  text?: string;
  /** Earlier authoritative domain event that owns a richer presentation. */
  sourceEventSeq?: number;
}

/**
 * @description Failed command outcome rendered directly by the dispatching UI
 * @interface CommandResultError
 * @category Commands
 */
export interface CommandResultError {
  kind: "error";
  /** Human-readable failure text. */
  text: string;
}

/**
 * @description Expected command outcome returned by a handler
 * @typedef CommandResult
 * @category Commands
 */
export type CommandResult = CommandResultSuccess | CommandResultError;

/**
 * @description One settled command execution
 * @summary Pairs the invocation identity carried by `command/run` and
 * `command/done` with the handler's normalized result.
 * @interface CommandExecution
 * @category Commands
 */
export interface CommandExecution {
  /** Pairing id carried by this execution's lifecycle events. */
  commandId: CommandId;
  /** The handler's normalized outcome. */
  result: CommandResult;
}

/**
 * @description One browser-submitted command attachment reference
 * @summary Names an attachment uploaded through `POST /attachments`; the
 * dispatcher and the handler never receive inline bytes.
 * @interface CommandSubmitAttachment
 * @category Commands
 */
export interface CommandSubmitAttachment {
  /** Attachment id answered by `POST /attachments`. */
  id: string;
}

/**
 * @description Wire shape of one command catalogue row shared by client and server
 * @summary `id` is the plugin contribution id; `name` is the lowercase command
 * token a user types after `/`. The server derives a missing `name` from `id`.
 * `definitionId` identifies a first-party definition. The palette fields are
 * additive and present on the global `GET /commands` catalogue only.
 * @interface CommandDescriptor
 * @category Commands
 */
export interface CommandDescriptor {
  /** Stable command id (the `command` contribution id). */
  id: string;
  /** Lowercase command name without the leading slash. */
  name: string;
  /** Human-readable summary used in discovery UI. */
  description?: string;
  /** Stable first-party identity, when the command declares one. */
  definitionId?: CommandDefinitionId;
  /** Optional free-form input hint and attachment flag. */
  input?: CommandInputDescriptor;
  /** Set on a custom command file: the scope its badge shows. */
  scope?: "global" | "project";
  /** Owning plugin id. */
  pluginId?: string;
  /** Whether the owning plugin is currently active. */
  enabled: boolean;
  /** Whether an executable handler is registered. */
  available: boolean;
  /** Human-readable label (`/id`); global palette catalogue only. */
  label?: string;
  /** Full title; global palette catalogue only. */
  title?: string;
  /** Optional palette category. */
  category?: string;
  /** Optional icon identifier. */
  icon?: string;
  /** Optional shortcut hint. */
  shortcut?: string;
  /** Handler identifier declared by the contribution, when present. */
  handler?: string;
}

/**
 * @description `definitionId` of every command backed by a command file
 * @const CUSTOM_COMMAND_DEFINITION_ID
 * @category Commands
 */
export const CUSTOM_COMMAND_DEFINITION_ID = "harness.command.custom";

/**
 * @description Durable event payload written before a command handler runs
 * @interface CommandRunPayload
 * @category Commands
 */
export interface CommandRunPayload {
  /** Pairing id unique per session. */
  commandId: CommandId;
  /** Lowercase command token split by `parseCommand`. */
  name: string;
  /** Stable first-party identity, when the command declares one. */
  definitionId?: CommandDefinitionId;
  /** Exact input after the command name; omitted when `recordInput` is false. */
  rawInput?: string;
}

/**
 * @description Durable event payload written after a command settles
 * @interface CommandDonePayload
 * @category Commands
 */
export interface CommandDonePayload {
  /** Pairing id shared with the matching `command/run`. */
  commandId: CommandId;
  /** The handler's normalized outcome. */
  result: CommandResult;
}

/**
 * @description Fixed feedback category taxonomy
 * @typedef FeedbackCategory
 * @category Commands
 */
export type FeedbackCategory =
  | "task-result"
  | "instruction-following"
  | "product-interaction"
  | "service-stability"
  | "resource-cost"
  | "security-privacy-permission"
  | "other";

/**
 * @description Every feedback category in presentation order
 * @const FEEDBACK_CATEGORIES
 * @category Commands
 */
export const FEEDBACK_CATEGORIES = [
  "task-result",
  "instruction-following",
  "product-interaction",
  "service-stability",
  "resource-cost",
  "security-privacy-permission",
  "other",
] as const satisfies readonly FeedbackCategory[];

/**
 * @description Normalized feedback remark recorded as `feedback/record`
 * @interface FeedbackRecord
 * @category Commands
 */
export interface FeedbackRecord {
  /** Category the human filed the remark under. */
  category?: FeedbackCategory;
  /** Free-text remark with surrounding whitespace removed; never empty when present. */
  description?: string;
  /** Surface that recorded the remark. */
  source: "command" | "dialog";
}

/**
 * @description Whether a value is a fixed feedback category
 * @param {unknown} value - candidate category.
 * @return {boolean} true when the value is one of {@link FEEDBACK_CATEGORIES}.
 * @function isFeedbackCategory
 * @category Commands
 */
export function isFeedbackCategory(
  value: unknown
): value is FeedbackCategory {
  return (
    typeof value === "string" &&
    (FEEDBACK_CATEGORIES as readonly string[]).includes(value)
  );
}

/**
 * @description Register the command and feedback session event types
 * @summary Registers `command/run`, `command/done` and `feedback/record` as
 * log-only types (no `messageRole`), so `deriveMessages` never turns them into
 * model messages. The returned disposer removes only these definitions.
 * @param {SessionEventTypeRegistry} [registry=sessionEventTypes] - registry to extend.
 * @return {function(): void} disposer removing the registrations.
 * @function registerCommandEventTypes
 * @category Commands
 */
export function registerCommandEventTypes(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  const disposers = [
    registry.register({
      type: COMMAND_RUN_EVENT,
      description:
        "A resolved slash command entered its handler, paired with command/done by commandId",
    }),
    registry.register({
      type: COMMAND_DONE_EVENT,
      description:
        "A slash command settled with its normalized result and optional source event",
    }),
    registry.register({
      type: FEEDBACK_RECORD_EVENT,
      description: "A human feedback remark was recorded for the session",
    }),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers) dispose();
  };
}
