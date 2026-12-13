/**
 * @description Host command registry and dispatcher types.
 * @summary A plugin exposes a slash command as two halves: a `command`
 * contribution (SAA-3620 metadata: id, label, description, pluginId) and an
 * executable handler registered with {@link CommandRegistry}. The dispatcher
 * joins the live contribution catalogue with the handler registry, so command
 * metadata is never duplicated and a disabled plugin's command disappears with
 * its contribution.
 */

/**
 * @description Bounded execution context handed to a command handler.
 * @summary Carries the command identity, the optional conversation/task it was
 * invoked from, the raw argument string, an abort signal, and a session-scoped
 * emitter. The host bounds argument length and execution time before the
 * handler runs.
 * @interface CommandExecution
 * @category Plugins
 */
export interface CommandExecution {
  /** Stable command id (the `command` contribution id). */
  commandId: string;
  /** Plugin that owns the command. */
  pluginId: string;
  /** Conversation the command was invoked from, when known. */
  sessionId?: string;
  /** Task the command was invoked for, when known. */
  taskId?: string;
  /** Trailing argument string after the command name. */
  args: string;
  /** Full raw invocation (for example `/dummy.echo hello`). */
  raw: string;
  /** Aborted when the host timeout elapses. */
  signal: AbortSignal;
  /** Emit an event into the invoking session, when one is present. */
  emit(type: string, payload?: Record<string, unknown>): void;
}

/**
 * @description Executable body of a plugin command.
 * @summary May return a value or a promise; the dispatcher awaits it under a
 * timeout and redacts secrets from the result before returning it.
 * @typedef {Function} CommandHandler
 * @category Plugins
 */
export type CommandHandler = (
  execution: CommandExecution
) => unknown | Promise<unknown>;

/**
 * @description Handler registered with the host.
 * @summary `id` must match a `command` contribution owned by the same plugin;
 * `registerCommand` only supplies the executable half.
 * @interface CommandRegistration
 * @category Plugins
 */
export interface CommandRegistration {
  /** Command id, matching the `command` contribution. */
  id: string;
  /** The executable body. */
  run: CommandHandler;
}

/**
 * @description Public command descriptor returned by the dispatcher's list.
 * @summary Metadata is read from the `command` contribution, so it matches the
 * SAA-3620 catalogue. `available` reports whether a handler is registered;
 * `enabled` reports whether the owning plugin is active.
 * @interface CommandDescriptor
 * @category Plugins
 */
export interface CommandDescriptor {
  /** Stable command id. */
  id: string;
  /** Owning plugin id. */
  pluginId?: string;
  /** Human-readable label (`/id`). */
  label: string;
  /** Full title. */
  title: string;
  /** Optional description. */
  description?: string;
  /** Optional palette category. */
  category?: string;
  /** Optional icon identifier. */
  icon?: string;
  /** Optional shortcut hint. */
  shortcut?: string;
  /** Handler identifier declared by the contribution, when present. */
  handler?: string;
  /** Whether the owning plugin is currently active. */
  enabled: boolean;
  /** Whether an executable handler is registered. */
  available: boolean;
}

/**
 * @description Request to dispatch a command.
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
