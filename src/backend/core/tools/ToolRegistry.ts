import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { LoggedEnvironment } from "@decaf-ts/logging";
import { withHarnessContext } from "../context";
import { asHarnessError, HarnessError, SessionNotFoundError } from "../../../shared/errors";
import { DELEGATED_SESSION_ORIGINS } from "../../../shared/session/models";
import { EventBus } from "../events/EventBus";
import { SessionSecretService } from "../interaction/SessionSecretService";
import { SessionLogService } from "../session/SessionLogService";
import { sessionWorkingDirectory as sessionWorkingDirectoryPath } from "../session/working-directory";
import {
  deniedToolResult,
  TOOL_NOT_OFFERED_EVENT,
  createGuardListener,
  resolvePendingAsk,
  isToolGuardMode,
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  type ToolApprovalHandler,
  type ToolApprovalPolicy,
  type ToolDeadline,
  type ToolGuardMode,
  type ToolPipelineContext,
  type ToolPostExecutionContext,
} from "./pipeline";
import type {
  ConcurrencyLimits,
  Tool,
  ToolCall,
  ToolDefinition,
  ToolExecutionContext,
  ToolErrorInfo,
  ToolResult,
} from "./Tool";
import { refreshCommandEnvironmentFilter } from "./childEnvironment";

/**
 * @description Environment shape consumed by the tool registry and built-ins
 * @summary Grouped under `harness` so it can be merged into the process
 * environment with `Environment.accumulate`. `guard.mode` is the default
 * approval policy; `tools.workspaceRoot` is the containment root; `tools.*`
 * holds the per-tool limits used by {@link registerBuiltinTools}. Byte limits
 * and timeouts are expressed in bytes and milliseconds respectively.
 * @interface HarnessToolsEnvironmentOptions
 * @category Tools
 */
export interface HarnessToolsEnvironmentOptions {
  harness: {
    guard: {
      mode: ToolGuardMode;
    };
    tools: {
      workspaceRoot: string;
      maxConcurrent: number;
      shell: {
        allowedCommands: string[];
        timeoutMs: number;
        maxOutputBytes: number;
      };
      fs: {
        maxReadBytes: number;
        maxWriteBytes: number;
      };
      webFetch: {
        allowlist: string[];
        timeoutMs: number;
        maxBytes: number;
      };
    };
  };
}

/**
 * @description Built-in defaults for the harness tools environment
 * @summary `workspaceRoot` is captured from `process.cwd()` when this module
 * loads. The guard mode defaults to `ask`, so approval-requiring tools fail
 * closed until an approval handler is wired or `HARNESS__GUARD__MODE=auto`
 * explicitly opts in. The shell allowlist covers common read/build commands,
 * concurrency is sequential by default with a small alongside limit for consecutive
 * calls of a tool that declares it, read/write/shell limits are 1 MiB, and the
 * web-fetch allowlist is empty so no host is reachable until configured.
 * @const DefaultHarnessToolsEnvironment
 * @category Tools
 */
export const DefaultHarnessToolsEnvironment: HarnessToolsEnvironmentOptions = {
  harness: {
    guard: {
      mode: "ask",
    },
    tools: {
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
      shell: {
        allowedCommands: [
          "node",
          "npm",
          "npx",
          "git",
          "ls",
          "cat",
          "pwd",
          "echo",
          "mkdir",
          "grep",
          "find",
          "cp",
          "mv",
          "sed",
          "awk",
        ],
        timeoutMs: 30_000,
        maxOutputBytes: 1_048_576,
      },
      fs: {
        maxReadBytes: 1_048_576,
        maxWriteBytes: 1_048_576,
      },
      webFetch: {
        allowlist: [],
        timeoutMs: 30_000,
        maxBytes: 1_048_576,
      },
    },
  },
};

/**
 * @description Accumulated process environment for tool settings
 * @summary Built from {@link DefaultHarnessToolsEnvironment} through
 * `LoggedEnvironment.accumulate`, so nested `harness__...` variables override
 * the defaults. Immutable after creation.
 * @const HarnessToolsEnvironment
 * @category Tools
 */
export const HarnessToolsEnvironment = LoggedEnvironment.accumulate(
  DefaultHarnessToolsEnvironment
);

/**
 * @description Runtime configuration of a {@link ToolRegistry}
 * @summary `guardMode` is the approval policy, `workspaceRoot` the containment
 * root for built-in tools, `maxConcurrent` the configured batch cap, and
 * `approvalHandler` the optional `ask`-mode callback.
 * @interface ToolRegistryConfig
 * @category Tools
 */
export interface ToolRegistryConfig {
  guardMode: ToolGuardMode;
  workspaceRoot: string;
  approvalHandler?: ToolApprovalHandler;
  /** Per-session verdict asked before the guard mode applies. */
  approvalPolicy?: ToolApprovalPolicy;
  maxConcurrent: number;
}

/**
 * @description Resolve the registry configuration from the environment
 * @summary Reads `HarnessToolsEnvironment.harness`. An unknown guard mode
 * throws at configuration time instead of falling back silently; the live
 * server path resolves its own `harness.guard` default of `ask` in
 * `base.bundle`.
 * @returns {ToolRegistryConfig} the resolved configuration.
 * @throws {HarnessError} named `ConfigurationError` (400) when the configured
 * guard mode is not `auto`, `ask`, or `never`.
 * @function defaultToolRegistryConfig
 * @category Tools
 */
export function defaultToolRegistryConfig(): ToolRegistryConfig {
  const env = HarnessToolsEnvironment.harness;
  const runtime = (
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process;
  const configured: unknown = runtime?.env?.HARNESS__GUARD__MODE;
  const guardMode: unknown =
    typeof configured === "undefined"
      ? DefaultHarnessToolsEnvironment.harness.guard.mode
      : configured;
  if (!isToolGuardMode(guardMode)) {
    throw new HarnessError(
      `Unknown tool guard mode "${String(guardMode)}"; expected auto, ask or never`,
      "ConfigurationError",
      400
    );
  }
  return {
    guardMode,
    workspaceRoot: env.tools.workspaceRoot,
    maxConcurrent: env.tools.maxConcurrent,
  };
}

/** Most consecutive calls of one tool that may run beside each other. */
export const ALONGSIDE_LIMIT = 4;

/**
 * @description Decaf service that owns tool registration and execution
 * @summary Registers tools reversibly, enforces the approval guard through
 * {@link EventBus}, runs batches in order (consecutive calls of a tool that
 * declares `runsAlongside` run together up to a small limit) with optional
 * per-call timeouts, and persists every outcome as a `tool/result` session event. The
 * registry is the single owner of call identity, timing, and result
 * normalization; tools only return content.
 * @class ToolRegistry
 * @extends Service
 * @category Tools
 * @example
 * ```typescript
 * const registry = new ToolRegistry();
 * registry.configure({ workspaceRoot: process.cwd(), guardMode: "ask" });
 * const dispose = registry.register(new FsReadTool({ workspaceRoot: process.cwd() }));
 * const results = await registry.execute(sessionId, [
 *   { id: "call-1", name: "fs_read", args: { path: "package.json" } },
 * ]);
 * dispose();
 * ```
 */
@service("harness-tools")
export class ToolRegistry extends Service {
  /**
   * @description Event bus used for the pre- and post-execute channels
   * @summary Injected by the decaf service container under `harness-event-bus`.
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  /**
   * @description Session log used to append `tool/result` events
   * @summary Injected by the decaf service container under `harness-sessions`.
   */
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  /**
   * @description Secret answers of the session, hidden in every tool result
   * @summary Injected by the decaf service container under `harness-session-secrets`.
   */
  @service("harness-session-secrets")
  protected secrets!: SessionSecretService;

  private readonly tools = new Map<string, Tool>();
  private readonly aliases = new Map<string, Tool>();
  private config: ToolRegistryConfig = defaultToolRegistryConfig();
  private guardDisposer?: () => void;

  /**
   * @description Create an empty registry with environment default settings
   * @summary No tools are registered. The configuration is resolved once via
   * {@link defaultToolRegistryConfig}; call {@link ToolRegistry.configure} to
   * override it.
   */
  constructor() {
    super();
  }

  /**
   * @description Merge new settings and reinstall the guard listener
   * @summary Shallow-merges the supplied partial config over the current one,
   * validates it, replaces the guard listener, and logs the effective settings.
   * Invalid values leave the previous configuration untouched.
   * @param {Object} [config] - partial {@link ToolRegistryConfig} to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   * @throws {HarnessError} when the guard mode is unknown, the workspace root is
   * empty, or `maxConcurrent` is not a positive integer.
   */
  configure(
    config: Partial<ToolRegistryConfig> = {},
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.configure);
    const merged: ToolRegistryConfig = { ...this.config, ...config };
    if (!isToolGuardMode(merged.guardMode)) {
      throw new HarnessError(
        `Unknown tool guard mode "${String(merged.guardMode)}"; expected auto, ask or never`
      );
    }
    if (!merged.workspaceRoot) {
      throw new HarnessError("Tool registry requires a workspace root");
    }
    if (
      !Number.isInteger(merged.maxConcurrent) ||
      merged.maxConcurrent < 1
    ) {
      throw new HarnessError(
        `Tool registry maxConcurrent must be a positive integer, got ${merged.maxConcurrent}`
      );
    }
    this.config = merged;
    if (this.guardDisposer) {
      this.guardDisposer();
      this.guardDisposer = undefined;
    }
    this.ensureGuard();
    log.info("Configured harness tool registry", {
      guardMode: merged.guardMode,
      workspaceRoot: merged.workspaceRoot,
      maxConcurrent: merged.maxConcurrent,
    });
  }

  /**
   * @description Read a snapshot of the active configuration
   * @summary Returns a shallow copy, so mutating the result does not affect the
   * registry.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {ToolRegistryConfig} a copy of the current configuration.
   */
  settings(...args: MaybeContextualArg<any>): Readonly<ToolRegistryConfig> {
    const { log } = this.logCtx(withHarnessContext(args), this.settings);
    log.debug("Reading harness tool registry settings");
    return { ...this.config };
  }

  /**
   * @description Reports whether guarded tools have a live human approval channel
   * @param {MaybeContextualArg<any>} [args] - optional decaf context argument.
   * @return {"interactive" | "unavailable"} `interactive` when guard mode is `ask`
   * and an approval handler is configured; otherwise `unavailable`.
   * @method approvalChannel
   */
  approvalChannel(args?: MaybeContextualArg<any>): "interactive" | "unavailable" {
    const { log } = this.logCtx(
      withHarnessContext(args === undefined ? [] : [args]),
      this.approvalChannel
    );
    const channel =
      this.config.guardMode === "ask" &&
      typeof this.config.approvalHandler === "function"
        ? "interactive"
        : "unavailable";
    log.debug("Resolved tool approval channel", {
      channel,
      guardMode: this.config.guardMode,
    });
    return channel;
  }

  /**
   * @description Register a tool and return its disposer
   * @summary Adds the tool under its `name` and each of its hidden `aliases`,
   * and idempotently removes exactly that instance and its aliases when the
   * disposer is called. Re-registering a name or alias that is still held by
   * another tool throws.
   * @param {Tool} tool - the tool instance to register.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} an idempotent disposer for this registration.
   * @throws {HarnessError} when the tool has no name, does not implement
   * `execute`, lacks an object parameter schema, or its name is already
   * registered.
   */
  register(
    tool: Tool,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    this.assertTool(tool);
    if (this.tools.has(tool.name)) {
      throw new HarnessError(
        `Tool "${tool.name}" is already registered; dispose the previous registration first`
      );
    }
    const aliases = [...new Set(tool.aliases ?? [])];
    for (const alias of aliases) {
      if (
        !alias ||
        alias === tool.name ||
        this.tools.has(alias) ||
        this.aliases.has(alias)
      ) {
        throw new HarnessError(
          `Tool "${tool.name}" cannot register alias "${String(alias)}"`
        );
      }
    }
    this.tools.set(tool.name, tool);
    for (const alias of aliases) this.aliases.set(alias, tool);
    this.ensureGuard();
    log.debug(`Registered tool "${tool.name}"`, {
      requiresApproval: tool.requiresApproval === true,
      ...(aliases.length ? { aliases } : {}),
    });

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.tools.get(tool.name) === tool) {
        this.tools.delete(tool.name);
      }
      for (const alias of aliases) {
        if (this.aliases.get(alias) === tool) this.aliases.delete(alias);
      }
    };
  }

  /**
   * @description Whether a tool name or alias is currently registered
   * @param {string} name - the tool name or alias.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {boolean} true when a tool is registered under the name.
   */
  has(name: string, ...args: MaybeContextualArg<any>): boolean {
    const { log } = this.logCtx(withHarnessContext(args), this.has);
    const present = this.tools.has(name) || this.aliases.has(name);
    log.debug(`Tool "${name}" is ${present ? "registered" : "missing"}`);
    return present;
  }

  /**
   * @description Resolve a registered tool by name or alias
   * @param {string} name - the tool name or alias.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Tool | undefined} the tool instance, or undefined when absent.
   */
  get(name: string, ...args: MaybeContextualArg<any>): Tool | undefined {
    const { log } = this.logCtx(withHarnessContext(args), this.get);
    log.debug(`Resolving tool "${name}"`);
    return this.tools.get(name) ?? this.aliases.get(name);
  }

  /**
   * @description List definitions of every registered tool
   * @summary Order follows insertion order of the underlying map; hidden
   * aliases are not listed. Suitable for building the LLM tool schema list.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Array<ToolDefinition>} one definition per registered tool.
   */
  list(...args: MaybeContextualArg<any>): ToolDefinition[] {
    const { log } = this.logCtx(withHarnessContext(args), this.list);
    const definitions = [...this.tools.values()].map((tool) =>
      tool.definition()
    );
    log.debug(`Listing ${definitions.length} registered tool(s)`);
    return definitions;
  }

  /**
   * @description Execute a batch of tool calls for a session
   * @summary Runs each call through the pre-execute guard, the tool body
   * (unless denied), the post-execute chain, and then appends a `tool/result`
   * session event. Results are returned in batch order regardless of concurrency.
   * Failures, denials, and timeouts are normalized into failed results instead
   * of rejecting the batch.
   * @param {string} sessionId - the session whose log receives the results; also
   * selects the per-session working directory.
   * @param {Array<ToolCall>} batch - the calls to run; an empty batch resolves to
   * an empty array without touching the bus or log.
   * @param {ConcurrencyLimits} [limits] - optional concurrency and timeout
   * overrides. Concurrency defaults to the registry setting and is clamped to
   * the batch length; `timeoutMs` applies per call; `signal` cancels the batch
   * so unstarted calls return a failed `ToolCancelledError` (499) without
   * invoking the tool body and in-flight tools see it through
   * `ToolExecutionContext.signal`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Array<ToolResult>>} normalized results in input order.
   * @throws {HarnessError} when `sessionId` is missing or `batch` is not an
   * array. Individual tool failures do not reject.
   */
  async execute(
    sessionId: string,
    batch: ToolCall[],
    limits: ConcurrencyLimits = {},
    ...args: MaybeContextualArg<any>
  ): Promise<ToolResult[]> {
    const { log } = (await this.logCtx(args, "execute", true)).for(
      this.execute
    );
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError("Tool execution requires a session id");
    }
    if (!Array.isArray(batch)) {
      throw new HarnessError("Tool execution requires a batch array");
    }
    this.ensureGuard();
    if (batch.length === 0) return [];
    // One cheap reread per batch: a filter saved by another server reaches the commands.
    await refreshCommandEnvironmentFilter();

    const results: ToolResult[] = new Array(batch.length);
    const runAt = async (index: number): Promise<void> => {
      results[index] = await this.runOne(
        sessionId,
        batch[index],
        limits.timeoutMs,
        limits.signal,
        limits.toolNames,
        ...args
      );
    };
    const requested =
      limits.maxConcurrent ??
      (this.config.maxConcurrent > 1
        ? this.config.maxConcurrent
        : ALONGSIDE_LIMIT);
    const together = Math.max(
      1,
      Math.min(ALONGSIDE_LIMIT, Number.isInteger(requested) ? requested : ALONGSIDE_LIMIT)
    );
    log.info(
      `Executing ${batch.length} tool call(s) for session "${sessionId}"`,
      { concurrency: together, timeoutMs: limits.timeoutMs ?? 0 }
    );

    let index = 0;
    while (index < batch.length) {
      const tool = this.toolOf(batch[index]);
      if (!tool?.runsAlongside) {
        await runAt(index);
        index += 1;
        continue;
      }
      let end = index + 1;
      while (end < batch.length) {
        const next = this.toolOf(batch[end]);
        if (!next?.runsAlongside || next.name !== tool.name) break;
        end += 1;
      }
      let cursor = index;
      const worker = async (): Promise<void> => {
        while (cursor < end) {
          const current = cursor;
          cursor += 1;
          await runAt(current);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(together, end - index) }, () => worker())
      );
      index = end;
    }
    return results;
  }

  /** The tool a call resolves to, by name or hidden alias. */
  private toolOf(call: ToolCall): Tool | undefined {
    return this.tools.get(call.name) ?? this.aliases.get(call.name);
  }

  private cancelledCall(): HarnessError {
    return new HarnessError("Tool call cancelled", "ToolCancelledError", 499);
  }

  private async runOne(
    sessionId: string,
    call: ToolCall,
    timeoutMs: number | undefined,
    batchSignal: AbortSignal | undefined,
    allowedToolNames: readonly string[] | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<ToolResult> {
    const started = Date.now();
    const tool = this.tools.get(call.name) ?? this.aliases.get(call.name);
    // Guards, hooks and observers see the canonical name of a hidden alias.
    if (tool && call.name !== tool.name) call = { ...call, name: tool.name };
    let result: ToolResult;
    let granted: ToolExecutionContext["sandboxGrant"];
    let writeGrant: ToolExecutionContext["writeGrant"];
    let approvalId: string | undefined;
    const definition: ToolDefinition =
      tool?.definition() ?? {
        name: call.name,
        description: "",
        parameters: {},
      };
    const allowed = allowedToolNames ? new Set(allowedToolNames) : undefined;

    if (allowed && !allowed.has(call.name)) {
      const why = await this.bus
        .dispatch<ToolPipelineContext>(
          TOOL_NOT_OFFERED_EVENT,
          { call, tool: definition, sessionId },
          ...args
        )
        .catch(() => undefined);
      result =
        why?.decision?.kind === "deny"
          ? deniedToolResult(call, why.decision)
          : this.errorResult(
              call,
              new HarnessError(
                `Tool "${call.name}" is not offered to this turn`,
                "ToolNotAllowedError",
                403
              ),
              started
            );
    } else if (batchSignal?.aborted) {
      result = this.errorResult(call, this.cancelledCall(), started);
    } else if (!tool) {
      result = this.errorResult(
        call,
        new HarnessError(
          `Tool "${call.name}" is not registered`,
          "ToolNotFoundError",
          404
        ),
        started
      );
    } else {
      try {
        const workspaceRoot = await this.sessionWorkspaceRoot(
          sessionId,
          ...args
        );
        const pre = await this.bus.dispatch<ToolPipelineContext>(
          TOOL_PRE_EXECUTE_EVENT,
          { call, tool: definition, sessionId, workspaceRoot, signal: batchSignal },
          ...args
        );
        let decision = pre?.decision;
        if (pre?.ask && decision?.kind !== "deny") {
          decision = await resolvePendingAsk(pre, this.config.approvalHandler);
          if (!decision && pre.escalation) {
            // The answer may take long: a parent narrowed meanwhile limits its child.
            const verdict = await this.config.approvalPolicy?.({
              call,
              tool: definition,
              sessionId,
              workspaceRoot,
            });
            if (typeof verdict === "object") {
              decision = {
                kind: "deny",
                reason: verdict.deny,
                code: "SANDBOX_ESCALATION_REFUSED",
              };
            }
          }
          // The wider mode is granted by the answer to this very prompt.
          if (!decision) {
            granted = pre.escalation?.mode;
            writeGrant = pre.escalation?.writeTarget;
          }
        }
        if (batchSignal?.aborted) throw this.cancelledCall();
        if (
          decision?.kind === "allow" &&
          typeof decision.approvalId === "string" &&
          decision.approvalId.trim().length > 0
        ) {
          approvalId = decision.approvalId;
        }
        result =
          decision && decision.kind === "deny"
            ? deniedToolResult(call, decision)
            : await this.invoke(
                tool,
                call,
                sessionId,
                timeoutMs,
                pre?.deadline,
                batchSignal,
                workspaceRoot,
                { sandboxGrant: granted, writeGrant, approvalId },
                ...args
              );
      } catch (error: unknown) {
        result = this.errorResult(call, error, started);
      }
    }
    // Before the listeners: they spill, record and hand the result to hooks.
    try {
      const { content, error, meta } = result;
      result = {
        ...result,
        ...(await this.secrets.redact(
          sessionId,
          { content, ...(error ? { error } : {}), ...(meta ? { meta } : {}) },
          ...args
        )),
      };
    } catch (error: unknown) {
      // What to hide is unknown, so nothing is shown.
      result = this.errorResult(call, error, started);
    }

    try {
      const post = await this.bus.dispatch<ToolPostExecutionContext>(
        TOOL_POST_EXECUTE_EVENT,
        {
          call,
          tool: definition,
          result,
          sessionId,
          ...(granted ? { sandboxGrant: granted } : {}),
        },
        ...args
      );
      if (post?.result) result = post.result;
    } catch (error: unknown) {
      result = this.errorResult(call, error, started);
    }

    await this.appendResult(sessionId, call, result, ...args);
    return result;
  }

  private async invoke(
    tool: Tool,
    call: ToolCall,
    sessionId: string,
    timeoutMs: number | undefined,
    deadline: ToolDeadline | undefined,
    batchSignal: AbortSignal | undefined,
    workspaceRoot: string,
    {
      sandboxGrant,
      writeGrant,
      approvalId,
    }: Pick<ToolExecutionContext, "sandboxGrant" | "writeGrant" | "approvalId">,
    ...args: MaybeContextualArg<any>[]
  ): Promise<ToolResult> {
    const started = Date.now();
    const controller = new AbortController();
    const sources = [controller.signal, deadline?.signal, batchSignal].filter(
      (entry, index, all): entry is AbortSignal =>
        Boolean(entry) && all.indexOf(entry) === index
    );
    const signal = sources.length === 1 ? sources[0] : AbortSignal.any(sources);
    const attachmentSessionIds = await this.attachmentSessionIds(sessionId, ...args);
    const context: ToolExecutionContext = {
      sessionId,
      ...(attachmentSessionIds.length > 1 ? { attachmentSessionIds } : {}),
      workspaceRoot,
      workingDirectory: this.sessionWorkingDirectory(sessionId, workspaceRoot),
      signal,
      ...(sandboxGrant ? { sandboxGrant } : {}),
      ...(writeGrant ? { writeGrant } : {}),
      ...(approvalId ? { approvalId } : {}),
    };
    const effectiveTimeout = deadline?.timeoutMs ?? timeoutMs;
    try {
      const execution = Promise.resolve(
        tool.execute(call.args ?? {}, context, ...args)
      );
      const output =
        effectiveTimeout && effectiveTimeout > 0
          ? await withTimeout(execution, effectiveTimeout, controller)
          : await execution;
      return this.normalizeOutput(call, output, started);
    } finally {
      deadline?.dispose();
    }
  }

  private normalizeOutput(
    call: ToolCall,
    output: string | { content?: string; isError?: boolean; error?: ToolErrorInfo; meta?: Record<string, any> },
    started: number
  ): ToolResult {
    const normalized =
      typeof output === "string" ? { content: output } : output ?? {};
    return {
      callId: call.id,
      name: call.name,
      content:
        typeof normalized.content === "string"
          ? normalized.content
          : String(normalized.content ?? ""),
      isError: normalized.isError === true,
      ...(normalized.error ? { error: normalized.error } : {}),
      ...(normalized.meta ? { meta: normalized.meta } : {}),
      durationMs: Date.now() - started,
    };
  }

  private errorResult(
    call: ToolCall,
    error: unknown,
    started: number
  ): ToolResult {
    const failure = asHarnessError(
      error,
      `Tool "${call.name}" failed`,
      "ToolExecutionError"
    );
    const name = this.errorName(failure, "ToolExecutionError");
    const code =
      typeof (failure as any).code === "number" ||
      typeof (failure as any).code === "string"
        ? String((failure as any).code)
        : undefined;
    return {
      callId: call.id,
      name: call.name,
      content: failure.message,
      isError: true,
      error: {
        name,
        ...(code ? { code } : {}),
        message: failure.message,
      },
      durationMs: Date.now() - started,
    };
  }

  private errorName(
    failure: { name: string; message: string },
    fallback: string
  ): string {
    if (failure.name && failure.name !== "Error" && failure.name !== "BaseError") {
      return failure.name;
    }
    const declared = /^\[([^\]\s]+)\]/.exec(failure.message)?.[1];
    return declared ?? fallback;
  }

  private async appendResult(
    sessionId: string,
    call: ToolCall,
    result: ToolResult,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const message = {
      id: call.id,
      role: "tool",
      name: call.name,
      tool_call_id: call.id,
      content: result.content,
    };
    await this.sessions.append(
      sessionId,
      "tool/result",
      { call, result, message },
      ...args
    );
  }

  /**
   * @description Resolve the workspace root for a tool call's session.
   * @summary Reads the session's `workspaceId`; when non-empty, resolves the
   * registered workspace through `harness-workspace-registry` with
   * `requireRoot` (canonical realpath plus allowed/forbidden-root validation)
   * and propagates any fail-closed resolution error. Falls back to the
   * configured `workspaceRoot` when the session has no workspace scope or its
   * row is missing (for example a deleted conversation); the approval guard
   * still runs before the tool.
   * @param {string} sessionId - the session executing the tool call.
   * @param {...MaybeContextualArg<any>} args - trailing context arguments.
   * @returns {Promise<string>} the absolute workspace root to expose to tools.
   * @throws {WorkspaceError} when a scoped session's workspace cannot be found
   * or its path fails validation.
   * @method
   */
  private async sessionWorkspaceRoot(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string> {
    let session: unknown;
    try {
      session = await this.sessions.getSession(sessionId, ...args);
    } catch (error: unknown) {
      // A missing conversation row (for example a deleted conversation) runs
      // in the configured root; the approval guard still runs before it.
      if (!(error instanceof SessionNotFoundError)) throw error;
    }
    const workspaceId = (session as { workspaceId?: string } | undefined)?.workspaceId;
    if (typeof workspaceId === "string" && workspaceId.trim().length > 0) {
      const registry = Service.get<any>("harness-workspace-registry") as {
        requireRoot(id: string): Promise<string>;
      };
      return await registry.requireRoot(workspaceId.trim());
    }
    return this.config.workspaceRoot;
  }

  /**
   * @description Conversation views whose attachments a delegated session may read
   * @summary Own session first; a session created as a delegated sub-agent
   * (subagent, agentic or workflow) also gets every ancestor conversation at
   * every depth. Other conversations keep only their own view.
   * @param {string} sessionId - the session executing the tool call.
   * @param {...MaybeContextualArg<any>} args - trailing context arguments.
   * @returns {Promise<string[]>} own session id followed by ancestor session ids.
   * @method
   */
  private async attachmentSessionIds(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string[]> {
    const ids = [sessionId];
    const sessions = this.sessions as SessionLogService | undefined;
    if (!sessions || typeof sessions.getSession !== "function") return ids;
    try {
      let current = await sessions.getSession(sessionId, ...args);
      if (!DELEGATED_SESSION_ORIGINS.has(current.origin ?? "")) return ids;
      const seen = new Set(ids);
      while (
        current.parentSessionId &&
        !seen.has(current.parentSessionId) &&
        ids.length < 64
      ) {
        const parentId = current.parentSessionId;
        seen.add(parentId);
        ids.push(parentId);
        try {
          current = await sessions.getSession(parentId, ...args);
        } catch {
          break;
        }
      }
    } catch {
      // A missing session row keeps only the caller's own view.
    }
    return ids;
  }

  /**
   * @description Derive the per-session working directory under a workspace root.
   * @summary Sanitizes the session id into a safe folder name beneath
   * `<root>/.harness/sessions/`, using the session's resolved workspace root
   * when supplied and otherwise the configured root.
   * @param {string} sessionId - the session id.
   * @param {string} [rootOverride] - resolved workspace root for the session.
   * @returns {string} the session working directory path.
   * @method
   */
  private sessionWorkingDirectory(sessionId: string, rootOverride?: string): string {
    return sessionWorkingDirectoryPath(
      sessionId,
      rootOverride ?? this.config.workspaceRoot
    );
  }

  private ensureGuard(): void {
    if (this.guardDisposer || !this.bus) return;
    this.guardDisposer = this.bus.register(
      TOOL_PRE_EXECUTE_EVENT,
      "bail",
      createGuardListener(
        this.config.guardMode,
        this.config.approvalHandler,
        this.config.approvalPolicy
      )
    );
  }

  private assertTool(tool: Tool): void {
    if (!tool || typeof tool.name !== "string" || tool.name.length === 0) {
      throw new HarnessError("Cannot register a tool without a name");
    }
    if (typeof tool.execute !== "function") {
      throw new HarnessError(
        `Tool "${tool.name}" does not implement execute()`
      );
    }
    if (
      !tool.parameters ||
      typeof tool.parameters !== "object" ||
      Array.isArray(tool.parameters)
    ) {
      throw new HarnessError(
        `Tool "${tool.name}" requires a JSON schema parameter object`
      );
    }
    if (
      tool.aliases !== undefined &&
      (!Array.isArray(tool.aliases) ||
        !tool.aliases.every(
          (alias) => typeof alias === "string" && alias.length > 0
        ))
    ) {
      throw new HarnessError(
        `Tool "${tool.name}" aliases must be non-empty strings`
      );
    }
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  controller: AbortController
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(
        new HarnessError(
          `Tool execution timed out after ${timeoutMs}ms`,
          "ToolTimeoutError",
          504
        )
      );
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
