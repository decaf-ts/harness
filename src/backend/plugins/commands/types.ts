/**
 * @description Host command registry and dispatcher types.
 * @summary A plugin exposes a slash command as two halves: a `command`
 * contribution (SAA-3620 metadata: id, label, description, pluginId) and an
 * executable handler registered with {@link CommandRegistry}. The dispatcher
 * joins the live contribution catalogue with the handler registry, so command
 * metadata is never duplicated and a disabled plugin's command disappears with
 * its contribution. Wire types shared with the client live in
 * `src/shared/commands`.
 */
import type {
  CommandDefinitionId,
  CommandSubmitAttachment,
} from "../../../shared/commands/types";

export type {
  CommandDescriptor,
  CommandDefinitionId,
  CommandInputDescriptor,
  CommandResult,
  CommandSubmitAttachment,
} from "../../../shared/commands/types";

/**
 * @description Execution context handed to a command handler.
 * @summary Carries the command identity, the optional conversation/task it was
 * invoked from, the parsed input, the admitted attachment references, an abort
 * signal, and a session-scoped emitter. The host bounds argument length and
 * execution time before the handler runs.
 * @interface CommandInvocation
 * @category Plugins
 */
export interface CommandInvocation {
  /** Stable command id (the `command` contribution id). */
  commandId: string;
  /** Plugin that owns the command. */
  pluginId: string;
  /** Stable first-party definition id, when the command declares one. */
  definitionId?: CommandDefinitionId;
  /** Lowercase command name resolved from the catalogue. */
  name?: string;
  /** Conversation the command was invoked from, when known. */
  sessionId?: string;
  /** Task the command was invoked for, when known. */
  taskId?: string;
  /** Trailing argument string without the leading separator. */
  args: string;
  /** Exact text after the command name, including separator whitespace. */
  rawInput: string;
  /** Full raw invocation (for example `/dummy.echo hello`). */
  raw: string;
  /** Admitted attachment references in submission order. */
  attachments: readonly CommandSubmitAttachment[];
  /** Aborted when the host timeout elapses. */
  signal: AbortSignal;
  /** Emit an event into the invoking session, when one is present. */
  emit(type: string, payload?: Record<string, unknown>): void;
}

/**
 * @description Executable body of a plugin command.
 * @summary May return a {@link CommandResult} or a legacy value; the
 * dispatcher awaits it under a timeout and redacts secrets from the result
 * before persisting or returning it.
 * @typedef {Function} CommandHandler
 * @category Plugins
 */
export type CommandHandler = (
  invocation: CommandInvocation
) => unknown | Promise<unknown>;

/**
 * @description Handler registered with the host.
 * @summary `id` must match a `command` contribution owned by the same plugin;
 * `registerCommand` only supplies the executable half plus the execution
 * options (`recordInput`, `timeoutMs`) that are not discovery metadata.
 * @interface CommandRegistration
 * @category Plugins
 */
export interface CommandRegistration {
  /** Command id, matching the `command` contribution. */
  id: string;
  /** The executable body. */
  run: CommandHandler;
  /**
   * Whether `command/run` records `rawInput`. Defaults to `true`; a command
   * whose domain event owns the payload sets it to `false`.
   */
  recordInput?: boolean;
  /**
   * Handler time bound in milliseconds. Without it the host default (10 s) and
   * cap (30 s) apply; a declared bound raises that command's own cap up to
   * 120 s.
   */
  timeoutMs?: number;
}

/**
 * @description Request to dispatch a command through the legacy id surface.
 * @interface CommandDispatchRequest
 * @category Plugins
 */
export interface CommandDispatchRequest {
  /** Conversation to run the command inside. */
  sessionId?: string;
  /** Task the command relates to. */
  taskId?: string;
  /** Trailing argument string. */
  args?: string;
  /** Optional timeout override, clamped to the host maximum. */
  timeoutMs?: number;
}

/**
 * @description Successful command dispatch result.
 * @interface CommandDispatchResult
 * @category Plugins
 */
export interface CommandDispatchResult {
  /** The dispatched command id. */
  commandId: string;
  /** Owning plugin id. */
  pluginId?: string;
  /** Redacted return value of the handler. */
  result: unknown;
  /** Wall-clock execution time in milliseconds. */
  durationMs: number;
  /** Conversation the command ran in, when provided. */
  sessionId?: string;
}
