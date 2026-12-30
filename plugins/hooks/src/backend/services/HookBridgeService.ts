/**
 * @module harness-hooks/backend/services/HookBridgeService
 * @description Claude Code and Codex hook bridge.
 * @summary Listens to the core lifecycle seams and runs the matching command
 * hooks: `SessionStart` on `agent/created`, `UserPromptSubmit` on the first
 * `agent/pre-step`, `PreToolUse` / `PostToolUse` on the tool pipeline, `Stop`
 * on `agent/turn-stop-decision`, and the subagent events on `session/event`.
 * Pending context is appended as `developer/message` events at the next
 * `agent/pre-step`. Every bridge failure is logged and never breaks a turn,
 * except a `UserPromptSubmit` block which ends the turn with its reason.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { resolve } from "node:path";
import type {
  HookDialect,
  HookOutput,
  HookSourceView,
  HookSourcesResponse,
  HooksSettings,
  MatcherGroup,
} from "../../shared/contracts.js";
import {
  HooksError,
  HOOK_DENIED,
} from "../../shared/errors.js";
import { expandHookPath } from "../../shared/settings.js";
import {
  capAdditionalContext,
  evaluateMatcherForNames,
  mergeHookOutputs,
  type MergedHookOutcome,
} from "../../shared/index.js";
import { substituteCommand } from "../../shared/protocol/substitute.js";
import {
  hookTargetNames,
  resolveHookToolTargets,
  type HookToolTarget,
} from "../../shared/protocol/tool-names.js";
import { buildHookEnv } from "../runner/env.js";
import {
  runHook,
  type HookSubprocessLike,
} from "../runner/run-hook.js";
import {
  loadHookSources,
  type LoadedHookSource,
} from "../sources/load-sources.js";
import type { HookTrustStore } from "./HookTrustStore.js";
import type { HookProject } from "../../shared/store.js";

/** Structural event bus accepted by the bridge. */
export interface HookBusLike {
  register(
    event: string,
    mode: "emit" | "waterfall" | "bail" | "serial",
    handler: (...args: any[]) => any,
    ...args: any[]
  ): () => void;
}

/** Structural session event read by the bridge. */
export interface HookSessionEventLike {
  sessionId: string;
  type: string;
  payload?: Record<string, any>;
}

/** Structural session log accepted by the bridge. */
export interface HookSessionsLike {
  history(sessionId: string, ...args: any[]): Promise<HookSessionEventLike[]>;
  getSession(
    sessionId: string,
    ...args: any[]
  ): Promise<{ workspaceId?: string } | undefined>;
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: any[]
  ): Promise<unknown>;
}

/** Structural tool registry surface read by the bridge. */
export interface HookToolsLike {
  settings(...args: any[]): {
    workspaceRoot?: string;
  };
}

/** Structural redaction service (door 9). */
export interface HookRedactionLike {
  scrub(text: string): string;
}

/** Structural logger stored at initialization. */
export interface HookLoggerLike {
  debug?(message: string, ...args: any[]): void;
  info?(message: string, ...args: any[]): void;
  warn(message: string, ...args: any[]): void;
  error?(message: string, ...args: any[]): void;
}

/** Structural session event type registry accepted by the bridge. */
export interface HookSessionEventTypesLike {
  register(definition: { type: string; description?: string }): () => void;
}

/** Dependencies supplied by the bundle. */
export interface HookBridgeDependencies {
  bus: HookBusLike;
  sessions: HookSessionsLike;
  tools: HookToolsLike;
  subprocess: HookSubprocessLike;
  redaction: HookRedactionLike;
  trustStore: Pick<HookTrustStore, "isTrusted">;
  /**
   * Host registry for session event types. The bundle receives it from the
   * host context because a built plugin cannot import the shared registry.
   */
  sessionEventTypes?: HookSessionEventTypesLike;
  getSettings: () => HooksSettings;
  workspaceRoot: () => string;
  workspaceRegistry?: () =>
    | {
        requireRoot(id: string): Promise<string>;
        list?(
          ...args: any[]
        ): Promise<Array<{ workspaceId?: string; title?: string; path?: string }>>;
      }
    | undefined;
  context?: unknown;
  homeDir?: () => string;
  now?: () => number;
  /** Enabled managed user hooks, run ahead of the configured sources. */
  userSources?: (...args: MaybeContextualArg<any>) => Promise<LoadedHookSource[]>;
  /** Host command environment builder from the plugin context. */
  childEnvironment?: import("../runner/env.js").HookEnvironmentBuilder;
  /** Host isolated environment builder from the plugin context. */
  isolatedEnvironment?: import("../runner/env.js").HookIsolatedEnvironmentBuilder;
  /** Rereads the stored command filter before a hook command starts. */
  refreshFilter?: () => Promise<void>;
}

/** Error thrown by a `UserPromptSubmit` block so the turn ends failed. */
export class HookTurnBlockedError extends HooksError {
  constructor(reason: string) {
    super(reason, "HookTurnBlockedError", 400);
  }
}

const SUBAGENT_TYPE = "general-purpose";

function isSessionNotFoundError(error: unknown): boolean {
  return (
    error instanceof NotFoundError &&
    error.constructor?.name === "SessionNotFoundError"
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return "hook bridge error";
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        !!block && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

function flattenResponse(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const text = messageText(content);
    if (text.length > 0) return text;
  }
  if (content === undefined || content === null) return "";
  try {
    return JSON.stringify(content);
  } catch {
    return String(content);
  }
}

function scrubValue<T>(value: T, scrub: (text: string) => string): T {
  if (typeof value === "string") return scrub(value) as unknown as T;
  if (Array.isArray(value)) {
    return value.map((entry) => scrubValue(entry, scrub)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = scrubValue(entry, scrub);
    }
    return out as T;
  }
  return value;
}

function summarizeStderr(stderr: string, maxChars: number): string | undefined {
  const trimmed = String(stderr ?? "").trim();
  if (trimmed.length === 0) return undefined;
  if (!Number.isFinite(maxChars) || maxChars < 1) return trimmed;
  return trimmed.length > maxChars
    ? `${trimmed.slice(0, Math.max(0, maxChars - 1))}…`
    : trimmed;
}

function waitAbortable(
  promise: Promise<unknown>,
  signal?: AbortSignal
): Promise<void> {
  if (!signal) return promise.then(() => undefined, () => undefined);
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = (): void => finish();
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(finish, finish);
  });
}

async function resolveSessionEventTypes(
  registry: HookSessionEventTypesLike | undefined,
  logger: HookLoggerLike | undefined
): Promise<HookSessionEventTypesLike | undefined> {
  if (registry) return registry;
  try {
    const specifier: string = "@decaf-ts/harness/shared";
    const module = (await import(specifier)) as {
      sessionEventTypes?: HookSessionEventTypesLike;
    };
    return module?.sessionEventTypes;
  } catch (error) {
    logger?.warn(
      `Failed to resolve the session event type registry: ${errorMessage(error)}`
    );
    return undefined;
  }
}

async function registerHookEventTypes(
  registry: HookSessionEventTypesLike | undefined,
  logger: HookLoggerLike | undefined
): Promise<() => void> {
  const target = await resolveSessionEventTypes(registry, logger);
  if (!target) {
    logger?.warn(
      "Session event type registry unavailable; hook event types are not registered"
    );
    return () => undefined;
  }
  try {
    const disposeInvoked = target.register({
      type: "hook/invoked",
      description:
        "A hook command was invoked at a hook point (log-only; no message role)",
    });
    const disposeResult = target.register({
      type: "hook/result",
      description:
        "The decoded result of one hook invocation (log-only; no message role)",
    });
    return () => {
      disposeResult();
      disposeInvoked();
    };
  } catch (error) {
    logger?.warn(
      `Failed to register hook event types: ${errorMessage(error)}`
    );
    return () => undefined;
  }
}

interface SessionBridgeState {
  openTurnId?: string;
  pendingContexts: string[];
  pendingRuns: Set<Promise<void>>;
}

interface RunHooksInput {
  point: string;
  sessionId: string;
  directory: string;
  settings: HooksSettings;
  loaded: LoadedHookSource[];
  payload: Record<string, unknown>;
  queries: string[];
  signal: AbortSignal;
  turnId?: string;
  recordEvents?: boolean;
  plainStdoutAsContext?: boolean;
  dialectFilter?: (dialect: HookDialect) => boolean;
}

/**
 * @description Lifecycle hook bridge for Claude Code and Codex command hooks
 * @class HookBridgeService
 * @extends Service
 * @category Plugins
 */
@service("harness-hooks-bridge")
export class HookBridgeService extends Service {
  private deps?: HookBridgeDependencies;
  private logger?: HookLoggerLike;
  private readonly states = new Map<string, SessionBridgeState>();
  private readonly disposers: Array<() => void> = [];
  private abortController?: AbortController;
  private handlerCounter = 0;
  private initialized = false;

  /**
   * @description Attach the bridge to the core lifecycle seams
   * @param {HookBridgeDependencies} deps - host services and settings source.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<function(): Promise<void>>} async disposer draining detached runs.
   * @method initialize
   */
  async initialize(
    deps: HookBridgeDependencies,
    ...args: MaybeContextualArg<any>
  ): Promise<() => Promise<void>> {
    const { log } = this.logCtx(args, this.initialize);
    this.deps = deps;
    this.logger = log as unknown as HookLoggerLike;
    this.abortController = new AbortController();
    this.states.clear();
    this.disposers.length = 0;
    this.initialized = true;
    this.disposers.push(
      await registerHookEventTypes(deps.sessionEventTypes, this.logger)
    );
    const contextArgs = deps.context === undefined ? [] : [deps.context];
    this.disposers.push(
      deps.bus.register(
        "agent/created",
        "emit",
        (payload: any) => this.onAgentCreated(payload),
        ...contextArgs,
        { description: "Runs SessionStart command hooks when a session agent is created." }
      )
    );
    this.disposers.push(
      deps.bus.register(
        "agent/pre-step",
        "waterfall",
        (payload: any, next: any) => this.onPreStep(payload, next),
        ...contextArgs,
        { description: "Runs UserPromptSubmit hooks and appends pending hook context before an agent step." }
      )
    );
    this.disposers.push(
      deps.bus.register(
        "tools/pre-execute",
        "bail",
        (payload: any) => this.onPreToolUse(payload),
        ...contextArgs,
        { description: "Runs PreToolUse hooks to allow, deny or ask approval for a tool call before the guard." }
      )
    );
    this.disposers.push(
      deps.bus.register(
        "tools/post-execute",
        "serial",
        (payload: any) => this.onPostToolUse(payload),
        ...contextArgs,
        { description: "Runs PostToolUse hooks and appends their feedback to the tool result." }
      )
    );
    this.disposers.push(
      deps.bus.register(
        "agent/turn-stop-decision",
        "bail",
        (payload: any) => this.onStopDecision(payload),
        ...contextArgs,
        { description: "Runs Stop hooks and requests another step when a hook blocks stopping." }
      )
    );
    this.disposers.push(
      deps.bus.register(
        "session/event",
        "emit",
        (event: any) => this.onSessionEvent(event),
        ...contextArgs,
        { description: "Runs SubagentStart and SubagentStop hooks from session subagent events." }
      )
    );
    log.info("Initialized hooks bridge");
    let disposed = false;
    return async () => {
      if (disposed) return;
      disposed = true;
      await this.dispose();
    };
  }

  private async dispose(): Promise<void> {
    for (const dispose of this.disposers.splice(0)) {
      try {
        dispose();
      } catch {
        // Disposal continues past a failing disposer.
      }
    }
    this.abortController?.abort(new HooksError("hook bridge disposed"));
    const pending: Promise<void>[] = [];
    for (const state of this.states.values()) {
      for (const run of state.pendingRuns) pending.push(run);
    }
    await Promise.allSettled(pending);
    this.states.clear();
    this.initialized = false;
  }

  /**
   * @description Read the live hooks configuration
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {HooksSettings} the effective settings.
   * @method getSettings
   */
  getSettings(...args: MaybeContextualArg<any>): HooksSettings {
    this.logCtx(this.withContext(args), this.getSettings);
    return this.deps!.getSettings();
  }

  /**
   * @description Resolve the workspace directories a source listing covers
   * @summary A requested workspace wins; otherwise the configured workspace root
   * plus every workspace registered in the workspace registry.
   * @param {string} [requested] - optional requested workspace directory.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<string[]>} the resolved workspace directories.
   * @method resolveWorkspaces
   */
  async resolveWorkspaces(requested?: string, ...args: MaybeContextualArg<any>): Promise<string[]> {
    await this.logCtx(args, "resolveWorkspaces", true);
    if (typeof requested === "string" && requested.trim().length > 0) {
      return [resolve(requested.trim())];
    }
    const fallback = this.deps!.workspaceRoot();
    const workspaces: string[] = [];
    try {
      const registry = this.deps?.workspaceRegistry?.();
      const entries = registry?.list
        ? await registry.list(...this.arg(args))
        : [];
      for (const entry of entries) {
        if (typeof entry?.path === "string" && entry.path.length > 0) {
          workspaces.push(resolve(entry.path));
        }
      }
    } catch {
      // The configured root still covers the listing.
    }
    if (!workspaces.includes(fallback)) workspaces.unshift(fallback);
    return [...new Set(workspaces)];
  }

  /**
   * @description List resolved hook sources and the live settings
   * @summary Reads every configured source for the requested workspace, or for
   * the configured root plus every registered workspace when omitted (user
   * sources appear once; project sources once per workspace). Never returns a
   * secret value.
   * @param {string} [workspace] - optional workspace directory.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookSourcesResponse>} the sources, settings, workspace and commands.
   * @method sources
   */
  async sources(
    workspace?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<HookSourcesResponse> {
    const { log } = (await this.logCtx(args, "sources", true)).for(this.sources);
    const settings = this.getSettings();
    const workspaces = await this.resolveWorkspaces(workspace, ...args);
    const rows: HookSourceView[] = [];
    for (let index = 0; index < workspaces.length; index += 1) {
      const directory = workspaces[index];
      const result = await loadHookSources({
        settings,
        workspace: directory,
        home: this.home(),
        trustStore: this.deps!.trustStore,
        contextArgs: args,
      });
      for (const row of result.sources) {
        if (index > 0 && row.scope !== "project") continue;
        rows.push(row);
      }
    }
    const commands = rows.flatMap((row) => row.commands ?? []);
    log.debug(`Listed ${rows.length} hook source(s)`, {
      workspaces: workspaces.length,
    });
    return {
      sources: rows,
      settings,
      workspace:
        typeof workspace === "string" && workspace.trim().length > 0
          ? resolve(workspace.trim())
          : workspaces[0],
      commands,
    };
  }

  /**
   * @description The registered projects the managed hooks can be saved in
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<HookProject[]>} id, name and root of each workspace.
   * @method projects
   */
  async projects(...args: MaybeContextualArg<any>): Promise<HookProject[]> {
    await this.logCtx(args, "projects", true);
    try {
      const entries = (await this.deps?.workspaceRegistry?.()?.list?.(...this.arg(args))) ?? [];
      return entries.flatMap((entry) =>
        entry.workspaceId && entry.path
          ? [{ id: entry.workspaceId, name: entry.title || entry.path, root: entry.path }]
          : []
      );
    } catch {
      return [];
    }
  }

  /**
   * @description Resolve a registered project to its canonical root
   * @param {string} workspaceId - workspace registry id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<string | undefined>} undefined for an unknown project.
   * @method projectRoot
   */
  async projectRoot(
    workspaceId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    await this.logCtx(args, "projectRoot", true);
    try {
      return await this.deps?.workspaceRegistry?.()?.requireRoot(workspaceId);
    } catch {
      return undefined;
    }
  }

  /**
   * @description Home directory `~` expands to
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {string} the absolute home directory.
   * @method homeDirectory
   */
  homeDirectory(...args: MaybeContextualArg<any>): string {
    this.logCtx(this.withContext(args), this.homeDirectory);
    return this.home();
  }

  private arg(args: any[] = []): any[] {
    if (args.length) return args;
    return this.deps?.context === undefined ? [] : [this.deps.context];
  }

  /** The synchronous `logCtx` needs a context; adds a base one when none came. */
  private withContext(args: any[]): any[] {
    return args.some((value) => value instanceof Context) ? args : [...args, new Context()];
  }

  private warn(message: string): void {
    this.logger?.warn(message);
  }

  private debug(message: string): void {
    this.logger?.debug?.(message);
  }

  private scrub(text: string): string {
    try {
      return this.deps?.redaction?.scrub(text) ?? text;
    } catch {
      return text;
    }
  }

  private stateFor(sessionId: string): SessionBridgeState {
    let state = this.states.get(sessionId);
    if (!state) {
      state = { pendingContexts: [], pendingRuns: new Set() };
      this.states.set(sessionId, state);
    }
    return state;
  }

  private trackDetached(sessionId: string, run: Promise<void>): void {
    const state = this.stateFor(sessionId);
    const tracked: Promise<void> = run
      .catch((error: unknown) => {
        this.warn(`Detached hook run failed: ${errorMessage(error)}`);
      })
      .finally(() => {
        state.pendingRuns.delete(tracked);
      });
    state.pendingRuns.add(tracked);
  }

  private async resolveSessionDirectory(sessionId: string): Promise<string> {
    const deps = this.deps!;
    if (sessionId) {
      try {
        const events = await deps.sessions.history(sessionId, ...this.arg());
        let cwd: string | undefined;
        for (const event of events) {
          if (event.type === "workspace-root/change") {
            const value = event.payload?.["cwd"];
            if (typeof value === "string" && value.length > 0) cwd = value;
          }
        }
        if (cwd) return cwd;
      } catch (error: unknown) {
        if (!isSessionNotFoundError(error)) throw error;
        // A missing conversation row (for example a deleted conversation) falls
        // through to the configured root.
      }
      try {
        const session = await deps.sessions.getSession(sessionId, ...this.arg());
        const workspaceId =
          typeof session?.workspaceId === "string"
            ? session.workspaceId.trim()
            : "";
        if (workspaceId) {
          const registry = deps.workspaceRegistry?.();
          if (registry) return await registry.requireRoot(workspaceId);
        }
      } catch (error: unknown) {
        if (!isSessionNotFoundError(error)) throw error;
        // A missing conversation row (for example a deleted conversation) falls
        // through to the configured root.
      }
    }
    return deps.workspaceRoot();
  }

  private async appendHookEvent(
    sessionId: string,
    type: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    const scrubbed = scrubValue(payload, (text) => this.scrub(text));
    await this.deps!.sessions.append(sessionId, type, scrubbed, ...this.arg());
  }

  private eventBase(
    sessionId: string,
    event: string,
    cwd: string
  ): Record<string, unknown> {
    return {
      session_id: sessionId,
      transcript_path: "",
      cwd,
      hook_event_name: event,
    };
  }

  private home(): string {
    try {
      return (
        this.deps?.homeDir?.() ??
        (process.env["HOME"]?.trim() || homedir())
      );
    } catch {
      return process.env["HOME"]?.trim() || homedir();
    }
  }

  private async runHooksFor(
    input: RunHooksInput
  ): Promise<{ outputs: HookOutput[]; merged: MergedHookOutcome }> {
    const deps = this.deps!;
    const outputs: HookOutput[] = [];
    const recordEvents = Boolean(
      input.recordEvents && input.turnId && input.sessionId
    );
    const home = this.home();
    const projectDir = input.settings.projectDir
      ? expandHookPath(input.settings.projectDir, {
          workspace: input.directory,
          home,
        })
      : input.directory;
    const pluginRoot = input.settings.pluginRoot
      ? expandHookPath(input.settings.pluginRoot, {
          workspace: input.directory,
          home,
        })
      : undefined;

    for (const loaded of input.loaded) {
      const dialect = loaded.view.dialect;
      if (input.dialectFilter && !input.dialectFilter(dialect)) continue;
      const groups: MatcherGroup[] = loaded.parsed.events[input.point] ?? [];
      for (const group of groups) {
        if (group.hooks.length === 0) continue;
        const evaluation = evaluateMatcherForNames(
          group.matcher,
          input.queries,
          dialect
        );
        if (evaluation.warning) this.warn(evaluation.warning);
        if (!evaluation.matched) continue;
        for (const hook of group.hooks) {
          const handlerId = `hook:${input.point}:${++this.handlerCounter}`;
          const command = substituteCommand(hook.command, {
            projectDir,
            ...(pluginRoot !== undefined ? { pluginRoot } : {}),
          });
          if (recordEvents) {
            try {
              await this.appendHookEvent(input.sessionId, "hook/invoked", {
                turnId: input.turnId,
                handlerId,
                event: input.point,
                ...(group.matcher !== undefined
                  ? { matcher: group.matcher }
                  : {}),
                command,
                source: loaded.view.id,
              });
            } catch (error: unknown) {
              this.warn(
                `Failed to record hook/invoked: ${errorMessage(error)}`
              );
            }
          }
          try {
            await deps.refreshFilter?.();
          } catch {
            // Keep the last filter known; settings unavailability does not stop the hook.
          }
          const env = buildHookEnv({
            sessionId: input.sessionId,
            passthrough: input.settings.envPassthrough,
            projectDir,
            ...(pluginRoot !== undefined ? { pluginRoot } : {}),
            ...(deps.childEnvironment
              ? { childEnvironment: deps.childEnvironment }
              : {}),
            ...(deps.isolatedEnvironment
              ? { isolatedEnvironment: deps.isolatedEnvironment }
              : {}),
          });
          const timeoutMs =
            hook.timeoutSec !== undefined
              ? hook.timeoutSec * 1000
              : input.settings.defaultTimeoutSec * 1000;
          const { output, durationMs } = await runHook({
            subprocess: deps.subprocess,
            command,
            payload: input.payload,
            env,
            cwd: input.directory,
            sessionId: input.sessionId || "hooks",
            timeoutMs,
            signal: input.signal,
            expectedEventName: input.point,
            trailingNewline: dialect === "claude-code",
            ...(deps.now ? { now: deps.now } : {}),
          });
          if (output.warning) {
            this.warn(
              `hooks: ${loaded.view.id} ${input.point}: ${output.warning}`
            );
          }
          if (
            input.plainStdoutAsContext === true &&
            dialect === "codex" &&
            output.exitCode === 0 &&
            output.additionalContext === undefined &&
            output.stdout.length > 0 &&
            !output.stdout.startsWith("{")
          ) {
            output.additionalContext = capAdditionalContext(output.stdout);
          }
          if (output.updatedInput !== undefined) {
            this.warn(
              `hooks: ${input.point} hook requested updatedInput, which is not honored (ignored)`
            );
          }
          if (output.systemMessage !== undefined) {
            this.warn(
              `hooks: ${input.point} hook emitted a systemMessage, which is not surfaced (ignored)`
            );
          }
          if (output.continue === false) {
            this.warn(
              `hooks: ${input.point} hook requested continue:false, which is not honored (ignored)`
            );
          }
          if (recordEvents) {
            const stderrSummary = summarizeStderr(
              output.stderr,
              input.settings.stderrSummaryMaxChars
            );
            try {
              await this.appendHookEvent(input.sessionId, "hook/result", {
                turnId: input.turnId,
                handlerId,
                exitCode: output.exitCode,
                durationMs,
                decision: output.decision,
                ...(output.continue === false ? { continue: false } : {}),
                ...(output.reason !== undefined
                  ? { reason: output.reason }
                  : {}),
                ...(stderrSummary !== undefined ? { stderrSummary } : {}),
                ...(output.timedOut === true ? { timedOut: true } : {}),
                ...(output.updatedInput !== undefined
                  ? { updatedInput: output.updatedInput }
                  : {}),
                ...(output.systemMessage !== undefined
                  ? { systemMessage: output.systemMessage }
                  : {}),
              });
            } catch (error: unknown) {
              this.warn(
                `Failed to record hook/result: ${errorMessage(error)}`
              );
            }
          }
          outputs.push(output);
        }
      }
    }
    return { outputs, merged: mergeHookOutputs(outputs) };
  }

  private async loadFor(sessionId: string, directory: string) {
    const settings = this.deps!.getSettings();
    const loaded = await loadHookSources({
      settings,
      workspace: directory,
      home: this.home(),
      trustStore: this.deps!.trustStore,
      contextArgs: this.arg(),
    });
    const user = (await this.deps!.userSources?.(...this.arg())) ?? [];
    return { settings, loaded: [...user, ...loaded.loaded], sources: loaded.sources };
  }

  private async handleSessionStart(sessionId: string): Promise<void> {
    const settings = this.deps!.getSettings();
    if (!settings.enabled) return;
    const directory = await this.resolveSessionDirectory(sessionId);
    const { loaded } = await this.loadFor(sessionId, directory);
    const payload = {
      ...this.eventBase(sessionId, "SessionStart", directory),
      source: "startup",
    };
    const { merged } = await this.runHooksFor({
      point: "SessionStart",
      sessionId,
      directory,
      settings,
      loaded,
      payload,
      queries: ["startup"],
      signal: this.abortController?.signal ?? new AbortController().signal,
      plainStdoutAsContext: true,
    });
    if (merged.additionalContext.length > 0) {
      this.stateFor(sessionId).pendingContexts.push(merged.additionalContext);
    }
  }

  private async onAgentCreated(payload: any): Promise<void> {
    try {
      const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId : "";
      if (!sessionId) return;
      const settings = this.deps?.getSettings();
      if (!settings?.enabled) return;
      this.trackDetached(sessionId, this.handleSessionStart(sessionId));
    } catch (error: unknown) {
      this.warn(`SessionStart hook failed: ${errorMessage(error)}`);
    }
  }

  private async waitPending(sessionId: string, signal?: AbortSignal): Promise<void> {
    const state = this.states.get(sessionId);
    if (!state || state.pendingRuns.size === 0) return;
    const pending = [...state.pendingRuns];
    await Promise.all(pending.map((run) => waitAbortable(run, signal)));
  }

  private async onPreStep(payload: any, next: any): Promise<any> {
    try {
      return await this.handlePreStep(payload, next);
    } catch (error: unknown) {
      if (error instanceof HookTurnBlockedError) throw error;
      this.warn(`Pre-step hook bridge failed: ${errorMessage(error)}`);
      return next();
    }
  }

  private async handlePreStep(payload: any, next: any): Promise<any> {
    const deps = this.deps!;
    const settings = deps.getSettings();
    if (!settings.enabled) return next();
    const sessionId = typeof payload?.sessionId === "string" ? payload.sessionId : "";
    if (!sessionId) return next();
    const state = this.stateFor(sessionId);
    if (typeof payload?.turnId === "string") {
      state.openTurnId = payload.turnId;
    }
    const signal: AbortSignal | undefined =
      payload?.request?.signal ?? payload?.signal;
    await this.waitPending(sessionId, signal);
    if (signal?.aborted) return next();
    const directory = await this.resolveSessionDirectory(sessionId);
    if (payload?.step === 0 && payload?.input) {
      const prompt = messageText(payload.input.content);
      const { loaded } = await this.loadFor(sessionId, directory);
      const { merged } = await this.runHooksFor({
        point: "UserPromptSubmit",
        sessionId,
        directory,
        settings,
        loaded,
        payload: {
          ...this.eventBase(sessionId, "UserPromptSubmit", directory),
          prompt,
        },
        queries: [""],
        signal: this.abortController?.signal ?? new AbortController().signal,
        turnId: payload.turnId,
        recordEvents: true,
        plainStdoutAsContext: true,
      });
      if (merged.decision === "deny") {
        throw new HookTurnBlockedError(
          merged.reason ?? "blocked by UserPromptSubmit hook"
        );
      }
      if (merged.additionalContext.length > 0) {
        state.pendingContexts.push(merged.additionalContext);
      }
    }
    let contextMessage: Record<string, unknown> | undefined;
    if (state.pendingContexts.length > 0) {
      const content = capAdditionalContext(
        state.pendingContexts
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0)
          .join("\n\n")
      );
      state.pendingContexts = [];
      if (content.length > 0) {
        const turnId =
          typeof payload?.turnId === "string" ? payload.turnId : "";
        contextMessage = {
          id: `hook-context-${randomUUID()}`,
          role: "user",
          content,
        };
        try {
          await deps.sessions.append(
            sessionId,
            "developer/message",
            { turnId, message: contextMessage },
            ...this.arg()
          );
        } catch (error: unknown) {
          this.warn(
            `Failed to append hook context message: ${errorMessage(error)}`
          );
        }
      }
    }
    const downstream = await next();
    if (contextMessage && downstream && typeof downstream === "object") {
      const request = (downstream as Record<string, any>).request;
      if (request && typeof request === "object") {
        return {
          ...downstream,
          request: {
            ...request,
            messages: [
              ...(Array.isArray(request.messages) ? request.messages : []),
              contextMessage,
            ],
          },
        };
      }
    }
    return downstream;
  }

  private async onPreToolUse(payload: any): Promise<any> {
    try {
      return await this.handlePreToolUse(payload);
    } catch (error: unknown) {
      this.warn(`PreToolUse hook bridge failed: ${errorMessage(error)}`);
      return undefined;
    }
  }

  private async handlePreToolUse(payload: any): Promise<any> {
    const deps = this.deps!;
    const settings = deps.getSettings();
    if (!settings.enabled) return undefined;
    const sessionId =
      typeof payload?.sessionId === "string" ? payload.sessionId : "";
    const harnessName =
      payload?.call?.name ?? payload?.tool?.name ?? payload?.tool?.name;
    if (typeof harnessName !== "string" || harnessName.length === 0) {
      return undefined;
    }
    const directory = await this.resolveSessionDirectory(sessionId);
    const turnId = sessionId
      ? this.states.get(sessionId)?.openTurnId
      : undefined;
    const { loaded } = await this.loadFor(sessionId, directory);
    const toolAliases = Array.isArray(payload?.tool?.aliases)
      ? payload.tool.aliases.filter(
          (alias: unknown): alias is string => typeof alias === "string"
        )
      : [];
    const targets: HookToolTarget[] = resolveHookToolTargets(
      harnessName,
      (payload?.call?.args ?? {}) as Record<string, unknown>,
      directory,
      toolAliases
    );
    const outputs: HookOutput[] = [];
    for (const target of targets) {
      const queries = hookTargetNames(target);
      const { outputs: targetOutputs } = await this.runHooksFor({
        point: "PreToolUse",
        sessionId,
        directory,
        settings,
        loaded,
        payload: {
          ...this.eventBase(sessionId, "PreToolUse", directory),
          tool_name: target.claudeName,
          tool_input: target.toolInput,
          tool_use_id: payload?.call?.id ?? "",
        },
        queries,
        signal: this.abortController?.signal ?? new AbortController().signal,
        ...(turnId ? { turnId } : {}),
        recordEvents: Boolean(turnId),
      });
      outputs.push(...targetOutputs);
    }
    const merged = mergeHookOutputs(outputs);
    if (merged.decision === "deny") {
      return {
        ...payload,
        decision: {
          kind: "deny",
          reason: merged.reason ?? "blocked by PreToolUse hook",
          code: HOOK_DENIED,
        },
      };
    }
    if (merged.decision === "ask") {
      // Deny outranks ask: leave the ask pending so later listeners can still
      // refuse, and let the registry prompt once the channel settled.
      payload.ask = merged.reason !== undefined ? { reason: merged.reason } : {};
    }
    return undefined;
  }

  private async onPostToolUse(payload: any): Promise<any> {
    try {
      return await this.handlePostToolUse(payload);
    } catch (error: unknown) {
      this.warn(`PostToolUse hook bridge failed: ${errorMessage(error)}`);
      return undefined;
    }
  }

  private async handlePostToolUse(payload: any): Promise<any> {
    const deps = this.deps!;
    const settings = deps.getSettings();
    if (!settings.enabled) return undefined;
    const errorName = payload?.result?.error?.name;
    if (
      errorName === "ApprovalError" ||
      errorName === "ToolCancelledError" ||
      errorName === "ToolNotFoundError"
    ) {
      return undefined;
    }
    const sessionId =
      typeof payload?.sessionId === "string" ? payload.sessionId : "";
    const harnessName = payload?.call?.name ?? payload?.tool?.name;
    if (typeof harnessName !== "string" || harnessName.length === 0) {
      return undefined;
    }
    const directory = await this.resolveSessionDirectory(sessionId);
    const turnId = sessionId
      ? this.states.get(sessionId)?.openTurnId
      : undefined;
    const { loaded } = await this.loadFor(sessionId, directory);
    const toolAliases = Array.isArray(payload?.tool?.aliases)
      ? payload.tool.aliases.filter(
          (alias: unknown): alias is string => typeof alias === "string"
        )
      : [];
    const targets = resolveHookToolTargets(
      harnessName,
      (payload?.call?.args ?? {}) as Record<string, unknown>,
      directory,
      toolAliases
    );
    const toolResponse = flattenResponse(payload?.result?.content);
    const outputs: HookOutput[] = [];
    for (const target of targets) {
      const queries = hookTargetNames(target);
      const { outputs: targetOutputs } = await this.runHooksFor({
        point: "PostToolUse",
        sessionId,
        directory,
        settings,
        loaded,
        payload: {
          ...this.eventBase(sessionId, "PostToolUse", directory),
          tool_name: target.claudeName,
          tool_input: target.toolInput,
          tool_use_id: payload?.call?.id ?? "",
          tool_response: toolResponse,
        },
        queries,
        signal: this.abortController?.signal ?? new AbortController().signal,
        ...(turnId ? { turnId } : {}),
        recordEvents: Boolean(turnId),
      });
      outputs.push(...targetOutputs);
    }
    const merged = mergeHookOutputs(outputs);
    if (merged.additionalContext.length > 0 && sessionId) {
      this.stateFor(sessionId).pendingContexts.push(merged.additionalContext);
    }
    if (merged.decision === "deny") {
      const reason = merged.reason ?? "blocked by PostToolUse hook";
      const existing = payload?.result?.content;
      const content =
        typeof existing === "string" && existing.length > 0
          ? `${existing}\n\n${reason}`
          : reason;
      return {
        ...payload,
        result: { ...payload.result, content },
      };
    }
    return undefined;
  }

  private async onStopDecision(payload: any): Promise<any> {
    try {
      const deps = this.deps!;
      const settings = deps.getSettings();
      if (!settings.enabled) return undefined;
      const sessionId =
        typeof payload?.sessionId === "string" ? payload.sessionId : "";
      if (!sessionId) return undefined;
      const turnId =
        typeof payload?.turnId === "string" ? payload.turnId : undefined;
      if (turnId) this.stateFor(sessionId).openTurnId = turnId;
      const directory = await this.resolveSessionDirectory(sessionId);
      const { loaded } = await this.loadFor(sessionId, directory);
      const { merged } = await this.runHooksFor({
        point: "Stop",
        sessionId,
        directory,
        settings,
        loaded,
        payload: {
          ...this.eventBase(sessionId, "Stop", directory),
          stop_hook_active: Number(payload?.continuations ?? 0) > 0,
        },
        queries: [""],
        signal: this.abortController?.signal ?? new AbortController().signal,
        ...(turnId ? { turnId } : {}),
        recordEvents: Boolean(turnId),
      });
      if (merged.decision === "deny") {
        return {
          continue: true,
          reason: merged.reason ?? "continue: blocked by Stop hook",
          maxContinuations: settings.maxStopContinuations,
        };
      }
      return undefined;
    } catch (error: unknown) {
      this.warn(`Stop hook bridge failed: ${errorMessage(error)}`);
      return undefined;
    }
  }

  private async handleSubagentStart(
    childSessionId: string,
    descriptor: Record<string, any>
  ): Promise<void> {
    const settings = this.deps!.getSettings();
    if (!settings.enabled) return;
    const directory = await this.resolveSessionDirectory(childSessionId);
    const { loaded } = await this.loadFor(childSessionId, directory);
    const { merged } = await this.runHooksFor({
      point: "SubagentStart",
      sessionId: childSessionId,
      directory,
      settings,
      loaded,
      payload: {
        ...this.eventBase(childSessionId, "SubagentStart", directory),
        agent_id: childSessionId,
        agent_type: SUBAGENT_TYPE,
      },
      queries: [SUBAGENT_TYPE],
      signal: this.abortController?.signal ?? new AbortController().signal,
      dialectFilter: (dialect) => dialect === "claude-code",
    });
    void descriptor;
    if (merged.additionalContext.length > 0) {
      this.stateFor(childSessionId).pendingContexts.push(
        merged.additionalContext
      );
    }
  }

  private async handleSubagentStop(
    childSessionId: string,
    descriptor: Record<string, any>
  ): Promise<void> {
    const settings = this.deps!.getSettings();
    if (!settings.enabled) return;
    const directory = await this.resolveSessionDirectory(childSessionId);
    const { loaded } = await this.loadFor(childSessionId, directory);
    await this.runHooksFor({
      point: "SubagentStop",
      sessionId: childSessionId,
      directory,
      settings,
      loaded,
      payload: {
        ...this.eventBase(childSessionId, "SubagentStop", directory),
        agent_id: childSessionId,
        agent_type: SUBAGENT_TYPE,
        stop_hook_active: false,
      },
      queries: [SUBAGENT_TYPE],
      signal: this.abortController?.signal ?? new AbortController().signal,
      dialectFilter: (dialect) => dialect === "claude-code",
    });
    void descriptor;
  }

  private async onSessionEvent(event: any): Promise<void> {
    try {
      if (!event || typeof event !== "object") return;
      if (event.type === "turn/end") {
        if (typeof event.sessionId === "string") {
          const state = this.states.get(event.sessionId);
          if (state) state.openTurnId = undefined;
        }
        return;
      }
      if (
        event.type !== "subagent/descriptor" &&
        event.type !== "subagent/end"
      ) {
        return;
      }
      const settings = this.deps?.getSettings();
      if (!settings?.enabled) return;
      const childSessionId =
        typeof event.sessionId === "string" ? event.sessionId : "";
      if (!childSessionId) return;
      if (event.type === "subagent/descriptor") {
        this.trackDetached(
          childSessionId,
          this.handleSubagentStart(childSessionId, event.payload ?? {})
        );
      } else {
        this.trackDetached(
          childSessionId,
          this.handleSubagentStop(childSessionId, event.payload ?? {})
        );
      }
    } catch (error: unknown) {
      this.warn(`Subagent hook bridge failed: ${errorMessage(error)}`);
    }
  }
}
