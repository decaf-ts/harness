import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  redactDeep,
  redactSecrets,
} from "@decaf-ts/harness-plugin-sdk";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import {
  COMMAND_DONE_EVENT,
  COMMAND_RUN_EVENT,
  CUSTOM_COMMAND_DEFINITION_ID,
} from "../../../shared/commands/types";
import type {
  CommandDescriptor,
  CommandExecution,
  CommandInputDescriptor,
  CommandResult,
  CommandSubmitAttachment,
} from "../../../shared/commands/types";
import {
  COMMAND_NAME_PATTERN,
  parseCommand,
  resolveCommand,
} from "../../../shared/commands/parse-command";
import type { CommandSource } from "./commandSource";
import type { SessionLogService } from "../../core/session/SessionLogService";
import type { PluginLoaderService } from "../../plugins/PluginLoaderService";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import {
  CommandDisabledError,
  CommandError,
  CommandExecutionError,
  CommandTimeoutError,
  CommandUnavailableError,
  CommandValidationError,
  UnknownCommandError,
} from "../../plugins/commands/errors";
import type {
  CommandDispatchRequest,
  CommandDispatchResult,
  CommandHandler,
} from "../../plugins/commands/types";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 30_000;
const MAX_DECLARED_TIMEOUT_MS = 120_000;
const MAX_ARGS_CHARS = 8_000;
const MAX_LINE_CHARS = 8_000;
const MAX_ATTACHMENTS = 10;
const MAX_RESULT_TEXT_CHARS = 8_000;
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
  /** Commands that are not contributions, as they depend on the workspace; none while no plugin provides them. */
  readonly source?: () => CommandSource | undefined;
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
  name?: string;
  definitionId?: string;
  input?: CommandInputDescriptor;
  recordInput?: boolean;
  timeoutMs?: number;
}

interface HandlerOptions {
  recordInput?: boolean;
  timeoutMs?: number;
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

function normalizeInput(value: unknown): CommandInputDescriptor | undefined {
  const record = asRecord(value);
  const hint = str(record["hint"]);
  if (!hint) return undefined;
  const attachments = record["attachments"];
  if (attachments !== undefined && typeof attachments !== "boolean") {
    return undefined;
  }
  return {
    hint,
    ...(attachments === true ? { attachments: true } : {}),
  };
}

function commandEntry(value: unknown): CommandEntry | undefined {
  const record = asRecord(value);
  const id = str(record["id"]);
  if (!id) return undefined;
  const data = asRecord(record["data"]);
  const declaredName = str(record["name"]) ?? str(data["name"]);
  const input = normalizeInput(record["input"] ?? data["input"]);
  const recordInput =
    typeof data["recordInput"] === "boolean"
      ? data["recordInput"]
      : typeof record["recordInput"] === "boolean"
        ? record["recordInput"]
        : undefined;
  const timeoutValue =
    typeof data["timeoutMs"] === "number"
      ? data["timeoutMs"]
      : typeof record["timeoutMs"] === "number"
        ? record["timeoutMs"]
        : undefined;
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
    ...(declaredName ? { name: declaredName } : {}),
    ...(str(record["definitionId"]) ?? str(data["definitionId"])
      ? {
          definitionId:
            str(record["definitionId"]) ?? str(data["definitionId"]),
        }
      : {}),
    ...(input ? { input } : {}),
    ...(recordInput !== undefined ? { recordInput } : {}),
    ...(timeoutValue !== undefined && Number.isFinite(timeoutValue) && timeoutValue > 0
      ? { timeoutMs: timeoutValue }
      : {}),
  };
}

/**
 * @description Derive a valid command name from a contribution id
 * @summary Lowercases the id, turns each run of other characters into one `-`,
 * and caps the result at 32 characters.
 * @param {string} id - the contribution id.
 * @return {string} the derived name.
 * @function deriveCommandName
 * @category Server
 */
function deriveCommandName(id: string): string {
  let name = id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!/^[a-z]/.test(name)) name = name.length ? `c-${name}` : "command";
  name = name.slice(0, 32).replace(/-+$/g, "");
  return name || "command";
}

function entryName(entry: CommandEntry): string {
  return entry.name && COMMAND_NAME_PATTERN.test(entry.name)
    ? entry.name
    : deriveCommandName(entry.id);
}

function clampTimeout(value: unknown, declared?: number): number {
  const declaredBound =
    typeof declared === "number" && Number.isFinite(declared) && declared > 0
      ? Math.min(Math.max(Math.floor(declared), 1), MAX_DECLARED_TIMEOUT_MS)
      : undefined;
  const cap = declaredBound ?? MAX_TIMEOUT_MS;
  const base =
    value === undefined || value === null
      ? (declaredBound ?? DEFAULT_TIMEOUT_MS)
      : Number(value);
  if (!Number.isFinite(base) || base <= 0) {
    return Math.min(declaredBound ?? DEFAULT_TIMEOUT_MS, cap);
  }
  return Math.min(Math.max(Math.floor(base), 1), cap);
}

function requiredCommandId(value: unknown): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new CommandValidationError("A command id is required");
  }
  const id = value.trim().replace(/^\//, "");
  if (id.length > MAX_COMMAND_ID_CHARS) {
    throw new CommandValidationError(
      `A command id must be at most ${MAX_COMMAND_ID_CHARS} characters`
    );
  }
  return id;
}

function boundedArgs(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new CommandValidationError("Command args must be a string");
  }
  return value.length > MAX_ARGS_CHARS ? value.slice(0, MAX_ARGS_CHARS) : value;
}

function renderThrown(value: unknown): string {
  try {
    if (value instanceof Error) return value.message;
    return String(value);
  } catch {
    return "command failed";
  }
}

function legacyResultText(value: unknown): string {
  const redacted = redactDeep(value);
  let json: string;
  try {
    json = JSON.stringify(redacted) ?? String(redacted);
  } catch {
    json = String(redacted);
  }
  return json.length > MAX_RESULT_TEXT_CHARS
    ? json.slice(0, MAX_RESULT_TEXT_CHARS)
    : json;
}

/**
 * @description Normalize a handler return value into a {@link CommandResult}
 * @summary A `{ kind: 'success' | 'error' }` value is validated and redacted; any
 * other (legacy) value wraps as `success` with its redacted JSON capped at
 * 8000 characters.
 * @param {unknown} value - raw handler return value.
 * @return {CommandResult} the normalized result.
 * @function normalizeResult
 * @category Server
 */
function normalizeResult(value: unknown): CommandResult {
  if (value && typeof value === "object" && !Array.isArray(value) && "kind" in value) {
    const record = value as {
      kind?: unknown;
      text?: unknown;
      sourceEventSeq?: unknown;
    };
    if (record.kind === "success") {
      const text =
        typeof record.text === "string"
          ? redactSecrets(record.text)
          : undefined;
      const seq =
        typeof record.sourceEventSeq === "number" &&
        Number.isSafeInteger(record.sourceEventSeq) &&
        record.sourceEventSeq >= 0
          ? record.sourceEventSeq
          : undefined;
      return {
        kind: "success",
        ...(text !== undefined ? { text } : {}),
        ...(seq !== undefined ? { sourceEventSeq: seq } : {}),
      };
    }
    if (record.kind === "error") {
      const raw = typeof record.text === "string" ? record.text : "";
      const text = redactSecrets(raw);
      return {
        kind: "error",
        text: text.trim().length > 0 ? text : "Command failed",
      };
    }
  }
  return { kind: "success", text: legacyResultText(value) };
}

function normalizeSubmittedAttachments(
  value: unknown
): CommandSubmitAttachment[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new CommandValidationError("Command attachments must be an array");
  }
  if (value.length > MAX_ATTACHMENTS) {
    throw new CommandValidationError(
      `A command accepts at most ${MAX_ATTACHMENTS} attachments`
    );
  }
  return value.map((entry) => {
    const record = asRecord(entry);
    const id = typeof record["id"] === "string" ? record["id"].trim() : "";
    if (!id) {
      throw new CommandValidationError(
        "Each command attachment must be an object with a non-empty id"
      );
    }
    return { id };
  });
}

/**
 * @description List and execute plugin slash commands inside a conversation.
 * @summary Commands are not a second catalogue: the dispatcher reads the
 * `command` contributions from the shared {@link ContributionRegistry} (the
 * SAA-3620 metadata) and joins them with the executable handlers held by
 * {@link PluginLoaderService.commands}. A typed slash line goes through
 * {@link executeLine}: it parses the line, resolves the name or first-party
 * alias, refuses undeclared attachments, appends `command/run`, runs the
 * handler in a bounded context (clamped timeout, abort signal), redacts secrets
 * and appends `command/done` carrying the normalized {@link CommandResult}. The
 * legacy `dispatch` surface keeps its response and error statuses while
 * writing the same paired events.
 * @class CommandDispatcherService
 * @category Server
 * @example
 * ```typescript
 * const result = await commands.executeLine(sessionId, "/compact");
 * ```
 */
export class CommandDispatcherService {
  constructor(private readonly deps: CommandDispatcherDependencies) {}

  /**
   * @description List every runnable slash command
   * @summary Metadata comes from the live contribution catalogue; handler-only
   * registrations are included with an id-derived label so a handler never
   * becomes unreachable. Commands owned by a disabled plugin are omitted.
   * Command files listed are the global ones and those of `workspaceId`.
   * @param {string} [workspaceId] - workspace of a conversation not yet created.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @return {Promise<CommandDescriptor[]>} sorted descriptors.
   */
  async list(
    workspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandDescriptor[]> {
    const state = await this.pluginState(...args);
    if (state.failClosed) return [];
    const descriptors: CommandDescriptor[] = [];
    for (const { entry } of this.allEntries(state)) {
      if (entry.pluginId && state.disabled.has(entry.pluginId)) continue;
      descriptors.push(this.paletteDescriptor(entry, state));
    }
    descriptors.push(
      ...(await this.fileCommands(state, undefined, workspaceId, ...args)).map(
        (row) => ({ ...row, label: row.name, title: row.name })
      )
    );
    return descriptors.sort((left, right) => {
      if (left.pluginId !== right.pluginId) {
        return (left.pluginId ?? "").localeCompare(right.pluginId ?? "");
      }
      return left.id.localeCompare(right.id);
    });
  }

  /**
   * @description List the effective session command catalogue
   * @summary Returns the door-2 wire shape (no palette fields and no handler
   * metadata) sorted by `name`, without commands owned by disabled plugins. The
   * session must exist.
   * @param {string} sessionId - the session whose catalogue is requested.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @return {Promise<CommandDescriptor[]>} sorted descriptors.
   * @throws {SessionNotFoundError} when the session does not exist.
   */
  async listForSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandDescriptor[]> {
    await this.assertSession(sessionId, ...args);
    const state = await this.pluginState(...args);
    if (state.failClosed) return [];
    const descriptors = this.allEntries(state)
      .filter(({ entry }) => !(entry.pluginId && state.disabled.has(entry.pluginId)))
      .map(({ entry }) => this.wireDescriptor(entry, state));
    descriptors.push(
      ...(await this.fileCommands(state, sessionId, undefined, ...args))
    );
    return descriptors.sort((left, right) => {
      const byName = left.name.localeCompare(right.name);
      return byName !== 0 ? byName : left.id.localeCompare(right.id);
    });
  }

  /**
   * @description Parse and execute one typed slash-command line in a session
   * @summary Validates the line and attachment references (400, appends
   * nothing), resolves the command or first-party alias (404 unknown, 403
   * disabled plugin, 409 no handler, appends nothing), appends `command/run`,
   * refuses attachments the command does not declare, runs the handler under
   * its timeout, and appends `command/done`. A thrown handler error settles as
   * `{ kind: 'error' }` with HTTP 200; a timeout settles `command/done` as an
   * error and throws 504.
   * @param {string} sessionId - the target session.
   * @param {string} line - complete slash-command line.
   * @param {unknown} [attachments] - submitted attachment references `{ id }`.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @return {Promise<CommandExecution>} the pairing id and normalized result.
   * @throws {CommandValidationError} 400 invalid line, bounds or attachment shape.
   * @throws {UnknownCommandError} 404 unknown command name.
   * @throws {CommandDisabledError} 403 command owned by a disabled plugin.
   * @throws {CommandUnavailableError} 409 command without a handler.
   * @throws {SessionNotFoundError} 404 unknown session.
   * @throws {CommandTimeoutError} 504 handler timeout.
   */
  async executeLine(
    sessionId: string,
    line: string,
    attachments?: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandExecution> {
    if (typeof sessionId !== "string" || !sessionId.trim().length) {
      throw new CommandValidationError("A session id is required");
    }
    if (typeof line !== "string") {
      throw new CommandValidationError("A command line is required");
    }
    if (line.length > MAX_LINE_CHARS) {
      throw new CommandValidationError(
        `A command line must be at most ${MAX_LINE_CHARS} characters`
      );
    }
    const parsed = parseCommand(line);
    if (!parsed) {
      throw new CommandValidationError(
        "The line is not a valid slash command"
      );
    }
    const submitted = normalizeSubmittedAttachments(attachments);
    const state = await this.pluginState(...args);
    if (state.failClosed) {
      throw new CommandError(
        "Plugin state is unavailable; commands are disabled",
        "CommandStateUnavailableError",
        503
      );
    }
    await this.assertSession(sessionId, ...args);
    await this.deps.sessions?.assertDeviceMayWrite(sessionId);
    const entries = this.allEntries(state);
    const descriptors = entries.map(({ entry }) =>
      this.wireDescriptor(entry, state)
    );
    const descriptor = resolveCommand(parsed.name, descriptors);
    // the project file of a name comes first, so typing runs it
    const file = descriptor
      ? undefined
      : (await this.fileCommands(state, sessionId, undefined, ...args)).find(
          (candidate) => candidate.name === parsed.name
        );
    const entry: CommandEntry | undefined = file ?? (descriptor
      ? entries.find(
          ({ entry: candidate }) =>
            candidate.id === descriptor.id &&
            (candidate.pluginId ?? undefined) === descriptor.pluginId
        )?.entry
      : undefined);
    if (!entry) {
      throw new UnknownCommandError(
        `Command "${parsed.name}" is not registered`
      );
    }
    if (entry.pluginId && state.disabled.has(entry.pluginId)) {
      throw new CommandDisabledError(
        `Command "${parsed.name}" belongs to disabled plugin "${entry.pluginId}"`
      );
    }
    const source = file && this.deps.source?.();
    const handler: CommandHandler | undefined = file
      ? source && (() => source.send(sessionId, line, file.id, ...args))
      : this.handlerFor(entry);
    if (!handler) {
      throw new CommandUnavailableError(
        `Command "${parsed.name}" has no executable handler`
      );
    }
    const invocationId = randomUUID();
    const recordInput = entry.recordInput !== false;
    await this.appendEvent(
      sessionId,
      COMMAND_RUN_EVENT,
      {
        commandId: invocationId,
        name: parsed.name,
        ...(entry.definitionId ? { definitionId: entry.definitionId } : {}),
        ...(recordInput
          ? { rawInput: redactSecrets(parsed.rawInput) }
          : {}),
      },
      ...args
    );
    const settle = async (result: CommandResult): Promise<CommandExecution> => {
      const sanitized = await this.sanitizeResult(
        sessionId,
        result,
        ...args
      );
      await this.appendEvent(
        sessionId,
        COMMAND_DONE_EVENT,
        { commandId: invocationId, result: sanitized },
        ...args
      );
      return { commandId: invocationId, result: sanitized };
    };
    if (submitted.length > 0 && entry.input?.attachments !== true) {
      return settle({
        kind: "error",
        text: "This command does not accept attachments.",
      });
    }
    let outcome: { value: unknown; durationMs: number };
    try {
      outcome = await this.execute(
        entry.id,
        entry.pluginId ?? "unknown",
        handler,
        {
          name: parsed.name,
          definitionId: entry.definitionId,
          sessionId,
          args: parsed.rawInput.replace(/^[\t\n\r ]+/, ""),
          rawInput: parsed.rawInput,
          raw: line,
          attachments: submitted,
          timeoutMs: clampTimeout(undefined, entry.timeoutMs),
        }
      );
    } catch (error: unknown) {
      const text = redactSecrets(renderThrown(error)).trim() || "Command failed";
      if (error instanceof CommandTimeoutError) {
        await this.appendEvent(
          sessionId,
          COMMAND_DONE_EVENT,
          { commandId: invocationId, result: { kind: "error", text } },
          ...args
        );
        throw error;
      }
      return settle({ kind: "error", text });
    }
    return settle(normalizeResult(outcome.value));
  }

  /**
   * @description Dispatch one slash command through the legacy command-id surface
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
    const sessionId = str(request.sessionId);
    if (sessionId) {
      await this.assertSession(sessionId, ...args);
      await this.deps.sessions?.assertDeviceMayWrite(sessionId);
    }
    const catalogue = this.catalogueFor(id);
    const contribution = catalogue.find(
      (entry) => !(entry.pluginId && state.disabled.has(entry.pluginId))
    );
    const handlerEntries = this.deps.loader.commands.entries();
    const handlerEntry = handlerEntries
      .find((entry) => entry.id === id && (!contribution || entry.pluginId === contribution.pluginId))
      ?? handlerEntries.find((entry) => entry.id === id);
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
    const argsText = boundedArgs(request.args);
    const metadata: CommandEntry = contribution
      ? {
          ...contribution,
          ...(contribution.recordInput === undefined &&
          handlerEntry?.recordInput !== undefined
            ? { recordInput: handlerEntry.recordInput }
            : {}),
          ...(contribution.timeoutMs === undefined &&
          handlerEntry?.timeoutMs !== undefined
            ? { timeoutMs: handlerEntry.timeoutMs }
            : {}),
        }
      : {
          id,
          ...(pluginId ? { pluginId } : {}),
          ...(handlerEntry?.recordInput !== undefined
            ? { recordInput: handlerEntry.recordInput }
            : {}),
          ...(handlerEntry?.timeoutMs !== undefined
            ? { timeoutMs: handlerEntry.timeoutMs }
            : {}),
        };
    const name = entryName(metadata);
    const invocationId = randomUUID();
    if (sessionId) {
      await this.appendEvent(
        sessionId,
        COMMAND_RUN_EVENT,
        {
          commandId: invocationId,
          name,
          ...(metadata.definitionId
            ? { definitionId: metadata.definitionId }
            : {}),
          ...(metadata.recordInput === false
            ? {}
            : { rawInput: redactSecrets(argsText) }),
        },
        ...args
      );
    }
    try {
      const outcome = await this.execute(
        id,
        pluginId ?? contribution?.pluginId ?? "unknown",
        handler,
        {
          name,
          definitionId: metadata.definitionId,
          sessionId,
          taskId: str(request.taskId),
          args: argsText,
          rawInput: argsText,
          raw: `/${id}${argsText ? ` ${argsText}` : ""}`,
          attachments: [],
          timeoutMs: clampTimeout(request.timeoutMs, metadata.timeoutMs),
        }
      );
      if (sessionId) {
        const normalized = await this.sanitizeResult(
          sessionId,
          normalizeResult(outcome.value),
          ...args
        );
        await this.appendEvent(
          sessionId,
          COMMAND_DONE_EVENT,
          { commandId: invocationId, result: normalized },
          ...args
        );
      }
      return {
        commandId: id,
        ...(pluginId ? { pluginId } : {}),
        result: outcome.value,
        durationMs: outcome.durationMs,
        ...(sessionId ? { sessionId } : {}),
      };
    } catch (error: unknown) {
      if (sessionId) {
        const text =
          redactSecrets(renderThrown(error)).trim() || "Command failed";
        await this.appendEvent(
          sessionId,
          COMMAND_DONE_EVENT,
          { commandId: invocationId, result: { kind: "error", text } },
          ...args
        );
      }
      throw error;
    }
  }

  private async execute(
    id: string,
    pluginId: string,
    handler: CommandHandler,
    context: {
      name: string;
      definitionId?: string;
      sessionId?: string;
      taskId?: string;
      args: string;
      rawInput: string;
      raw: string;
      attachments: readonly CommandSubmitAttachment[];
      timeoutMs: number;
    }
  ): Promise<{ value: unknown; durationMs: number }> {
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
            ...(context.definitionId
              ? { definitionId: context.definitionId }
              : {}),
            name: context.name,
            ...(context.sessionId ? { sessionId: context.sessionId } : {}),
            ...(context.taskId ? { taskId: context.taskId } : {}),
            args: context.args,
            rawInput: context.rawInput,
            raw: context.raw,
            attachments: context.attachments,
            signal: controller.signal,
            emit,
          })
        ),
        timeout,
      ]);
      return { value: redactDeep(value), durationMs: Date.now() - started };
    } catch (error: unknown) {
      if (error instanceof CommandError) {
        const redactedMessage = redactSecrets(error.message);
        if (redactedMessage === error.message) {
          throw error;
        }
        throw new CommandError(redactedMessage, error.name, error.code);
      }
      const rawMessage = renderThrown(error);
      const failure =
        error instanceof HarnessError
          ? new HarnessError(redactSecrets(rawMessage), error.name, error.code)
          : new CommandExecutionError(
              `Command "${id}" failed: ${redactSecrets(rawMessage)}`
            );
      throw failure;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Keep a successful result's `sourceEventSeq` only when it names an existing
   * non-command event of the same session.
   */
  private async sanitizeResult(
    sessionId: string | undefined,
    result: CommandResult,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandResult> {
    if (result.kind !== "success" || result.sourceEventSeq === undefined) {
      return result;
    }
    let keep = false;
    const seq = result.sourceEventSeq;
    if (
      sessionId &&
      Number.isSafeInteger(seq) &&
      seq >= 0 &&
      this.deps.sessions &&
      typeof this.deps.sessions.history === "function"
    ) {
      const events = await this.deps.sessions.history(sessionId, ...args);
      const linked = events.find((event) => event.seq === seq);
      keep = Boolean(linked && !linked.type.startsWith("command/"));
    }
    if (keep) return result;
    const { sourceEventSeq: _dropped, ...rest } = result;
    return rest;
  }

  private async appendEvent(
    sessionId: string,
    type: string,
    payload: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.deps.sessions) return;
    await this.deps.sessions.append(sessionId, type, payload, ...args);
  }

  private allEntries(
    state: PluginState
  ): Array<{ entry: CommandEntry; disabled: boolean }> {
    const catalogue = new Map<string, CommandEntry>();
    for (const value of this.deps.contributions.contributionsOfKind("command")) {
      const entry = commandEntry(value);
      if (!entry) continue;
      catalogue.set(`${entry.pluginId ?? ""}\u0000${entry.id}`, entry);
    }
    const handlers = new Map<string, HandlerOptions & { id: string; pluginId?: string }>();
    for (const summary of this.deps.loader.commands.entries()) {
      handlers.set(`${summary.pluginId ?? ""}\u0000${summary.id}`, summary);
    }
    const merged: CommandEntry[] = [];
    for (const [key, entry] of catalogue) {
      const handler = handlers.get(key);
      merged.push({
        ...entry,
        ...(entry.recordInput === undefined && handler?.recordInput !== undefined
          ? { recordInput: handler.recordInput }
          : {}),
        ...(entry.timeoutMs === undefined && handler?.timeoutMs !== undefined
          ? { timeoutMs: handler.timeoutMs }
          : {}),
      });
    }
    for (const [key, handler] of handlers) {
      if (catalogue.has(key)) continue;
      merged.push({
        id: handler.id,
        ...(handler.pluginId ? { pluginId: handler.pluginId } : {}),
        ...(handler.recordInput !== undefined
          ? { recordInput: handler.recordInput }
          : {}),
        ...(handler.timeoutMs !== undefined
          ? { timeoutMs: handler.timeoutMs }
          : {}),
      });
    }
    return merged
      .sort((left, right) => {
        if (left.pluginId !== right.pluginId) {
          return (left.pluginId ?? "").localeCompare(right.pluginId ?? "");
        }
        return left.id.localeCompare(right.id);
      })
      .map((entry) => ({
        entry,
        disabled: Boolean(entry.pluginId && state.disabled.has(entry.pluginId)),
      }));
  }

  private handlerFor(entry: CommandEntry): CommandHandler | undefined {
    return (
      this.deps.loader.commands.handlerFor(entry.id, entry.pluginId) ??
      this.deps.loader.commands.handlerFor(entry.id)
    );
  }

  private catalogueFor(id: string): CommandEntry[] {
    const entries: CommandEntry[] = [];
    for (const value of this.deps.contributions.contributionsOfKind("command")) {
      const entry = commandEntry(value);
      if (entry?.id === id) entries.push(entry);
    }
    return entries;
  }

  /** Commands of the source as descriptors; a contributed name hides one. */
  private async fileCommands(
    state: PluginState,
    sessionId?: string,
    workspaceId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CommandDescriptor[]> {
    const source = this.deps.source?.();
    if (!source) return [];
    const taken = new Set(
      this.allEntries(state).map(({ entry }) => entryName(entry))
    );
    const rows = await source.available(sessionId, workspaceId, ...args);
    return rows
      .filter((row) => !taken.has(row.name))
      .map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        definitionId: CUSTOM_COMMAND_DEFINITION_ID,
        scope: row.scope,
        ...(row.argumentHint ? { input: { hint: row.argumentHint } } : {}),
        enabled: true,
        available: true,
      }));
  }

  private wireDescriptor(
    entry: CommandEntry,
    state: PluginState
  ): CommandDescriptor {
    const handler = this.handlerFor(entry);
    return {
      id: entry.id,
      name: entryName(entry),
      ...(entry.description ? { description: entry.description } : {}),
      ...(entry.definitionId ? { definitionId: entry.definitionId } : {}),
      ...(entry.input ? { input: entry.input } : {}),
      ...(entry.pluginId ? { pluginId: entry.pluginId } : {}),
      enabled: !(entry.pluginId && state.disabled.has(entry.pluginId)),
      available: Boolean(handler),
    };
  }

  private paletteDescriptor(
    entry: CommandEntry,
    state: PluginState
  ): CommandDescriptor {
    const label = entry.label ?? entry.title ?? entry.id;
    const base = this.wireDescriptor(entry, state);
    return {
      ...base,
      label,
      title: entry.title ?? label,
      ...(entry.category ? { category: entry.category } : {}),
      ...(entry.icon ? { icon: entry.icon } : {}),
      ...(entry.shortcut ? { shortcut: entry.shortcut } : {}),
      ...(entry.handler ? { handler: entry.handler } : {}),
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


/**
 * @description Host service exposing the live command dispatcher to plugins
 * @summary The Nest provider creates one `CommandDispatcherService` per
 * server and attaches it here, so a plugin that cannot import host internals
 * (the control plugin's contribution adapter) can reuse the same command plane
 * through `Service.get("harness-command-dispatcher")` instead of building a
 * parallel dispatcher. `dispatch` and `list` delegate to the attached instance
 * and fail closed with `CAPABILITY_UNAVAILABLE` when no dispatcher is attached.
 * @class CommandDispatcherHostService
 * @extends Service
 * @category Server
 */
@service("harness-command-dispatcher")
export class CommandDispatcherHostService extends Service {
  private dispatcher?: CommandDispatcherService;

  /**
   * @description Attach the live dispatcher instance
   * @param {CommandDispatcherService} dispatcher - dispatcher created by the server module.
   * @return {function(): void} disposer restoring the previous dispatcher.
   * @function attach
   */
  attach(dispatcher: CommandDispatcherService): () => void {
    const previous = this.dispatcher;
    this.dispatcher = dispatcher;
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.dispatcher === dispatcher) this.dispatcher = previous;
    };
  }

  /**
   * @description Whether a dispatcher is attached
   * @return {boolean} true when dispatch is available.
   * @function connected
   */
  connected(): boolean {
    return Boolean(this.dispatcher);
  }

  /**
   * @description Dispatch one slash command through the shared dispatcher
   * @param {string} commandId - command id.
   * @param {Object} [request={}] - optional session/task/args request.
   * @param {...any} args - decaf request context arguments.
   * @return {Promise<Object>} the dispatch result.
   * @function dispatch
   */
  async dispatch(
    commandId: string,
    request: CommandDispatchRequest = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<CommandDispatchResult> {
    if (!this.dispatcher) {
      throw new CommandError(
        "The command dispatcher is unavailable",
        "CommandStateUnavailableError",
        503
      );
    }
    return this.dispatcher.dispatch(commandId, request, ...args);
  }

  /**
   * @description List runnable slash commands through the shared dispatcher
   * @param {string} [workspaceId] - optional workspace scope.
   * @param {...any} args - decaf request context arguments.
   * @return {Promise<Array<Object>>} command descriptors.
   * @function list
   */
  async list(
    workspaceId?: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<CommandDescriptor[]> {
    if (!this.dispatcher) {
      throw new CommandError(
        "The command dispatcher is unavailable",
        "CommandStateUnavailableError",
        503
      );
    }
    return this.dispatcher.list(workspaceId, ...args);
  }
}
