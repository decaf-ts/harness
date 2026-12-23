import { HarnessError } from "../../../shared/errors";
import type { CommandHandler, CommandRegistration } from "./types";

/**
 * @description Options for registering a command handler
 * @interface CommandRegistrationOptions
 * @category Plugins
 */
export interface CommandRegistrationOptions {
  /** Plugin that owns the handler; stamped by the loader when omitted. */
  pluginId?: string;
}

interface CommandHandlerEntry {
  id: string;
  pluginId?: string;
  run: CommandHandler;
  recordInput?: boolean;
  timeoutMs?: number;
}

interface CommandEntrySummary {
  id: string;
  pluginId?: string;
  recordInput?: boolean;
  timeoutMs?: number;
}

function commandKey(id: string, pluginId?: string): string {
  return `${pluginId ?? ""}\u0000${id}`;
}

function validateRegistration(
  registration: CommandRegistration | undefined
): {
  id: string;
  run: CommandHandler;
  recordInput?: boolean;
  timeoutMs?: number;
} {
  if (!registration || typeof registration !== "object") {
    throw new HarnessError(
      "A command registration object is required",
      "CommandValidationError",
      400
    );
  }
  if (typeof registration.id !== "string" || !registration.id.trim().length) {
    throw new HarnessError(
      "A command registration requires a non-empty id",
      "CommandValidationError",
      400
    );
  }
  const id = registration.id.trim();
  if (id.length > 160) {
    throw new HarnessError(
      "A command id must be at most 160 characters",
      "CommandValidationError",
      400
    );
  }
  if (typeof registration.run !== "function") {
    throw new HarnessError(
      `Command "${id}" requires a run function`,
      "CommandValidationError",
      400
    );
  }
  if (
    registration.recordInput !== undefined &&
    typeof registration.recordInput !== "boolean"
  ) {
    throw new HarnessError(
      `Command "${id}" recordInput must be a boolean`,
      "CommandValidationError",
      400
    );
  }
  if (
    registration.timeoutMs !== undefined &&
    (typeof registration.timeoutMs !== "number" ||
      !Number.isFinite(registration.timeoutMs) ||
      registration.timeoutMs <= 0)
  ) {
    throw new HarnessError(
      `Command "${id}" timeoutMs must be a positive number`,
      "CommandValidationError",
      400
    );
  }
  return {
    id,
    run: registration.run,
    ...(registration.recordInput !== undefined
      ? { recordInput: registration.recordInput }
      : {}),
    ...(registration.timeoutMs !== undefined
      ? { timeoutMs: registration.timeoutMs }
      : {}),
  };
}

/**
 * @description Registry of executable plugin command handlers
 * @summary Stores only the executable half of a slash command. Metadata lives
 * in the plugin contribution catalogue (`contribution.kind === "command"`), so
 * this registry is never a second command list. Handlers are keyed by owning
 * plugin + command id; re-registering the same pair replaces the handler and
 * returns a disposer that restores the previous one. The loader collects every
 * disposer as a plugin effect, so disabling a plugin removes its handlers along
 * with its contributions.
 * @class CommandRegistry
 * @category Plugins
 * @example
 * ```typescript
 * const commands = new CommandRegistry();
 * const dispose = commands.register({ id: "demo.echo", run: () => "hi" }, {
 *   pluginId: "demo",
 * });
 * commands.handlerFor("demo.echo", "demo"); // the run function
 * dispose();
 * ```
 */
export class CommandRegistry {
  private readonly handlers = new Map<string, CommandHandlerEntry>();

  /**
   * @description Register or replace a command handler
   * @param {CommandRegistration} registration - the id and run function.
   * @param {CommandRegistrationOptions} [options] - owning plugin id.
   * @return {function(): void} disposer restoring the previous handler.
   */
  register(
    registration: CommandRegistration,
    options: CommandRegistrationOptions = {}
  ): () => void {
    const { id, run, recordInput, timeoutMs } =
      validateRegistration(registration);
    const pluginId = options.pluginId?.trim() || undefined;
    const key = commandKey(id, pluginId);
    const previous = this.handlers.get(key);
    const entry: CommandHandlerEntry = {
      id,
      run,
      ...(pluginId ? { pluginId } : {}),
      ...(recordInput !== undefined ? { recordInput } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    };
    this.handlers.set(key, entry);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.handlers.get(key) !== entry) return;
      if (previous) this.handlers.set(key, previous);
      else this.handlers.delete(key);
    };
  }

  /**
   * @description Resolve the handler for a command
   * @summary When `pluginId` is known the exact owner pair is used; otherwise
   * the first handler with the matching id is returned. The dispatcher resolves
   * the owning plugin from the catalogue first, so cross-plugin id collisions
   * are not a concern in practice.
   * @param {string} id - the command id.
   * @param {string} [pluginId] - the owning plugin id.
   * @return {CommandHandler | undefined} the handler, when registered.
   */
  handlerFor(id: string, pluginId?: string): CommandHandler | undefined {
    if (!id) return undefined;
    if (pluginId) return this.handlers.get(commandKey(id, pluginId))?.run;
    for (const entry of this.handlers.values()) {
      if (entry.id === id) return entry.run;
    }
    return undefined;
  }

  /**
   * @description Whether a handler is registered
   * @param {string} id - the command id.
   * @param {string} [pluginId] - the owning plugin id.
   * @return {boolean} `true` when runnable.
   */
  has(id: string, pluginId?: string): boolean {
    return Boolean(this.handlerFor(id, pluginId));
  }

  /**
   * @description List registered command ids, optionally scoped to one plugin
   * @param {string} [pluginId] - only handlers owned by this plugin.
   * @return {string[]} sorted command ids.
   */
  ids(pluginId?: string): string[] {
    return this.entries(pluginId).map((entry) => entry.id);
  }

  /**
   * @description List registered handlers with their owning plugin
   * @param {string} [pluginId] - only handlers owned by this plugin.
   * @return {Array<object>} sorted entries, each `{ id, pluginId?, recordInput?, timeoutMs? }`.
   */
  entries(pluginId?: string): CommandEntrySummary[] {
    return [...this.handlers.values()]
      .filter((entry) => !pluginId || entry.pluginId === pluginId)
      .map((entry) => ({
        id: entry.id,
        ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
        ...(entry.recordInput !== undefined
          ? { recordInput: entry.recordInput }
          : {}),
        ...(entry.timeoutMs !== undefined ? { timeoutMs: entry.timeoutMs } : {}),
      }))
      .sort((left, right) => {
        if (left.pluginId !== right.pluginId) {
          return (left.pluginId ?? "").localeCompare(right.pluginId ?? "");
        }
        return left.id.localeCompare(right.id);
      });
  }

  /**
   * @description Number of registered handlers
   * @return {number} the handler count.
   */
  get size(): number {
    return this.handlers.size;
  }

  /**
   * @description Remove every handler
   */
  clear(): void {
    this.handlers.clear();
  }
}
