import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  redactDeep,
  redactSecrets,
} from "@decaf-ts/harness-plugin-sdk";
import { HarnessError, SessionNotFoundError } from "../../shared/errors";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { PluginLoaderService } from "../../plugins/PluginLoaderService";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import {
  CommandDisabledError,
  CommandError,
  CommandExecutionError,
  CommandTimeoutError,
  CommandUnavailableError,
  UnknownCommandError,
} from "../../plugins/commands/errors";
import type {
  CommandDescriptor,
  CommandDispatchRequest,
  CommandDispatchResult,
  CommandHandler,
} from "../../plugins/commands/types";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 30_000;
const MAX_ARGS_CHARS = 8_000;
const MAX_COMMAND_ID_CHARS = 160;

/**
 * @description Collaborators of {@link CommandDispatcherService}
 * @interface CommandDispatcherDependencies
 * @category Server
 */
export interface CommandDispatcherDependencies {
  readonly contributions: ContributionRegistry;
  readonly loader: PluginLoaderService;
  readonly sessions?: SessionLogService;
}

interface PluginState {
  disabled: Set<string>;
  failClosed: boolean;
}

interface CommandEntry {
  id: string;
  pluginId?: string;
  label?: string;
  title?: string;
  description?: string;
  category?: string;
  icon?: string;
  shortcut?: string;
  handler?: string;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object"
    ? (value as Record<string, any>)
    : {};
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function commandEntry(value: unknown): CommandEntry | undefined {
  const record = asRecord(value);
  const id = str(record["id"]);
  if (!id) return undefined;
  const data = asRecord(record["data"]);
  return {
    id,
    pluginId: str(record["pluginId"]),
    label: str(record["label"]) ?? str(data["label"]),
    title: str(record["title"]) ?? str(data["title"]),
    description: str(record["description"]) ?? str(data["description"]),
    category: str(data["category"]),
    icon: str(data["icon"]),
    shortcut: str(data["shortcut"]),
    handler: str(data["handler"]),
  };
}

function clampTimeout(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_TIMEOUT_MS;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(Math.max(Math.floor(parsed), 1), MAX_TIMEOUT_MS);
}

function requiredCommandId(value: unknown): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new CommandError("A command id is required", "CommandValidationError", 400);
  }
  const id = value.trim().replace(/^\//, "");
  if (id.length > MAX_COMMAND_ID_CHARS) {
    throw new CommandError(
      `A command id must be at most ${MAX_COMMAND_ID_CHARS} characters`,
      "CommandValidationError",
      400
    );
  }
  return id;
}

function boundedArgs(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new CommandError(
      "Command args must be a string",
      "CommandValidationError",
      400
    );
  }
  return value.length > MAX_ARGS_CHARS ? value.slice(0, MAX_ARGS_CHARS) : value;
}

/**
 * @description List and dispatch plugin slash commands inside a conversation.
 * @summary Commands are not a second catalogue: the dispatcher reads the
 * `command` contributions from the shared {@link ContributionRegistry} (the
 * SAA-3620 metadata) and joins them with the executable handlers held by
 * {@link PluginLoaderService.commands}. Dispatching validates the command,
 * rejects a disabled plugin or a missing handler cleanly, runs the handler in a
 * bounded context (clamped timeout, bounded args, abort signal), redacts
 * secrets from the result, and records `command/dispatch` and `command/result`
 * (or `command/error`) events on the invoking session so the conversation sees
 * the outcome.
 * @class CommandDispatcherService
 * @category Server
 * @example
 * ```typescript
 * const result = await commands.dispatch("dummy.echo", {
 *   sessionId,
 *   args: "hello",
 * });
 * ```
 */
export class CommandDispatcherService {
  constructor(private readonly deps: CommandDispatcherDependencies) {}

  /**
   * @description List every runnable slash command
   * @summary Metadata comes from the live contribution catalogue; handler-only
   * registrations are included with an id-derived label so a handler never
   * becomes unreachable. Commands owned by a disabled plugin are omitted.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @return {Promise<CommandDescriptor[]>} sorted descriptors.
   */
  async list(
    ...args: MaybeContextualArg<any>
  ): Promise<CommandDescriptor[]> {
    const state = await this.pluginState(...args);
    if (state.failClosed) return [];
    const catalogue = new Map<string, CommandEntry>();
    for (const value of this.deps.contributions.contributionsOfKind("command")) {
      const entry = commandEntry(value);
      if (!entry) continue;
      catalogue.set(`${entry.pluginId ?? ""}\u0000${entry.id}`, entry);
    }
    const descriptors: CommandDescriptor[] = [];
    const seen = new Set<string>();
    for (const [key, entry] of catalogue) {
      if (entry.pluginId && state.disabled.has(entry.pluginId)) continue;
      seen.add(key);
      descriptors.push(this.descriptor(entry, state));
    }
    for (const handler of this.deps.loader.commands.entries()) {
      const key = `${handler.pluginId ?? ""}\u0000${handler.id}`;
      if (seen.has(key)) continue;
      if (handler.pluginId && state.disabled.has(handler.pluginId)) continue;
      descriptors.push(
        this.descriptor(
          { id: handler.id, pluginId: handler.pluginId },
          state
        )
      );
    }
    return descriptors.sort((left, right) => {
      if (left.pluginId !== right.pluginId) {
        return (left.pluginId ?? "").localeCompare(right.pluginId ?? "");
      }
      return left.id.localeCompare(right.id);
    });
  }

  /**
   * @description Dispatch one slash command
   * @param {string} commandId - the command id (leading `/` optional).
   * @param {CommandDispatchRequest} [request] - session/task context and args.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @return {Promise<CommandDispatchResult>} the redacted handler result.
   * @throws {UnknownCommandError} when the id is not registered.
   * @throws {CommandDisabledError} when the owning plugin is disabled.
   * @throws {CommandUnavailableError} when no handler is registered.
   * @throws {CommandTimeoutError} when the handler exceeds its timeout.
   * @throws {CommandExecutionError} when the handler throws.
   */
  async dispatch(
    commandId: string,
    request: CommandDispatchRequest = {},
    ...args: MaybeContextualArg<any>
  ): Promise<CommandDispatchResult> {
    const id = requiredCommandId(commandId);
    const state = await this.pluginState(...args);
    if (state.failClosed) {
      throw new CommandError(
        "Plugin state is unavailable; commands are disabled",
        "CommandStateUnavailableError",
        503
      );
    }
    const catalogue = this.catalogueFor(id);
    const contribution = catalogue.find(
      (entry) => !(entry.pluginId && state.disabled.has(entry.pluginId))
    );
    const handlerEntry = this.deps.loader.commands
      .entries()
      .find((entry) => entry.id === id && (!contribution || entry.pluginId === contribution.pluginId))
      ?? this.deps.loader.commands.entries().find((entry) => entry.id === id);
    const pluginId = contribution?.pluginId ?? handlerEntry?.pluginId;
    if (!contribution && !handlerEntry) {
      const known = catalogue[0];
      if (known?.pluginId && state.disabled.has(known.pluginId)) {
        throw new CommandDisabledError(
          `Command "${id}" belongs to disabled plugin "${known.pluginId}"`
        );
      }
      throw new UnknownCommandError(`Command "${id}" is not registered`);
    }
    if (pluginId && state.disabled.has(pluginId)) {
      throw new CommandDisabledError(
        `Command "${id}" belongs to disabled plugin "${pluginId}"`
      );
    }
    const handler = this.deps.loader.commands.handlerFor(id, pluginId);
    if (!handler) {
      throw new CommandUnavailableError(
        `Command "${id}" has no executable handler`
      );
    }
    const sessionId = str(request.sessionId);
    if (sessionId) await this.assertSession(sessionId, ...args);
    const argsText = boundedArgs(request.args);
    const execution = await this.execute(
      id,
      pluginId ?? contribution?.pluginId ?? "unknown",
      handler,
      {
        sessionId,
        taskId: str(request.taskId),
        args: argsText,
        timeoutMs: clampTimeout(request.timeoutMs),
      }
    );
    return {
      commandId: id,
      ...(pluginId ? { pluginId } : {}),
      result: execution.result,
      durationMs: execution.durationMs,
      ...(sessionId ? { sessionId } : {}),
    };
  }

  private async execute(
    id: string,
    pluginId: string,
    handler: CommandHandler,
    context: {
      sessionId?: string;
      taskId?: string;
      args: string;
      timeoutMs: number;
    }
  ): Promise<{ result: unknown; durationMs: number }> {
    const controller = new AbortController();
    const emit = (type: string, payload: Record<string, unknown> = {}): void => {
      if (!context.sessionId || !this.deps.sessions) return;
      void this.deps.sessions
        .append(context.sessionId, type, {
          commandId: id,
          pluginId,
          ...(context.taskId ? { taskId: context.taskId } : {}),
          ...payload,
        })
        .catch(() => undefined);
    };
    emit("command/dispatch", { args: redactSecrets(context.args) });
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new CommandTimeoutError(
            `Command "${id}" exceeded ${context.timeoutMs}ms`
          )
        );
      }, context.timeoutMs);
      timer.unref?.();
    });
    try {
      const value = await Promise.race([
        Promise.resolve().then(() =>
          handler({
            commandId: id,
            pluginId,
            ...(context.sessionId ? { sessionId: context.sessionId } : {}),
            ...(context.taskId ? { taskId: context.taskId } : {}),
            args: context.args,
            raw: `/${id}${context.args ? ` ${context.args}` : ""}`,
            signal: controller.signal,
            emit,
          })
        ),
        timeout,
      ]);
      const result = redactDeep(value);
      const durationMs = Date.now() - started;
      emit("command/result", { result, durationMs });
      return { result, durationMs };
    } catch (error: unknown) {
      if (error instanceof CommandError) {
        const redactedMessage = redactSecrets(error.message);
        emit("command/error", { error: redactedMessage });
        if (redactedMessage === error.message) {
          throw error;
        }
        throw new CommandError(redactedMessage, error.name, error.code);
      }
      const rawMessage =
        error instanceof Error ? error.message : String(error);
      const failure =
        error instanceof HarnessError
          ? new HarnessError(
              redactSecrets(rawMessage),
              error.name,
              error.code
            )
          : new CommandExecutionError(
              `Command "${id}" failed: ${redactSecrets(rawMessage)}`
            );
      emit("command/error", { error: redactSecrets(failure.message) });
      throw failure;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private catalogueFor(id: string): CommandEntry[] {
    const entries: CommandEntry[] = [];
    for (const value of this.deps.contributions.contributionsOfKind("command")) {
      const entry = commandEntry(value);
      if (entry?.id === id) entries.push(entry);
    }
    return entries;
  }

  private descriptor(
    entry: CommandEntry,
    state: PluginState
  ): CommandDescriptor {
    const label = entry.label ?? entry.title ?? entry.id;
    const handler = this.deps.loader.commands.handlerFor(entry.id, entry.pluginId);
    return {
      id: entry.id,
      ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
      label,
      title: entry.title ?? label,
      ...(entry.description ? { description: entry.description } : {}),
      ...(entry.category ? { category: entry.category } : {}),
      ...(entry.icon ? { icon: entry.icon } : {}),
      ...(entry.shortcut ? { shortcut: entry.shortcut } : {}),
      ...(entry.handler ? { handler: entry.handler } : {}),
      enabled: !(entry.pluginId && state.disabled.has(entry.pluginId)),
      available: Boolean(handler),
    };
  }

  private async pluginState(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginState> {
    const disabled = new Set<string>();
    try {
      const statuses = await this.deps.loader.status(...args);
      for (const status of statuses) {
        if (status.enabled) continue;
        if (status.id) disabled.add(status.id);
        if (status.name) disabled.add(status.name);
      }
    } catch {
      // Fail closed: an unreadable plugin state must not expose executable
      // handlers whose owning plugin may already be disabled.
      return { disabled, failClosed: true };
    }
    return { disabled, failClosed: false };
  }

  private async assertSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.deps.sessions) return;
    try {
      await this.deps.sessions.getSession(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError) throw error;
      throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
    }
  }
}
