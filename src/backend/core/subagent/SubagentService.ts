import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { SessionLogService } from "../session/SessionLogService";
import type { AgentModelSelection } from "../agent/Agent";
import type {
  AgentLoopService,
  AgentTurnOptions,
  LlmServiceLike,
} from "../agent/AgentLoopService";
import type { LlmResponse } from "../llm/LlmService";
import type { Session } from "../../../shared/session/models";
import type { AgentRuntime } from "../../../shared/agents";
import { PERMISSION_MODE_PRESETS } from "../interaction/types";
import type { PermissionPresetService } from "../interaction/PermissionPresetService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import { SubagentError } from "./errors";
import {
  registerSubagentEventTypes,
  SUBAGENT_CANCELLED_EVENT_TYPE,
  SUBAGENT_CHILD_EVENT_TYPE,
  SUBAGENT_DESCRIPTOR_EVENT_TYPE,
  SUBAGENT_END_EVENT_TYPE,
} from "./events";
import {
  ForkSubagentProvider,
  SpawnSubagentProvider,
} from "./providers";
import {
  assertDepth,
  FORK_PROVIDER_NAME,
  isSubagentDescriptor,
  SPAWN_PROVIDER_NAME,
  SUBAGENT_DESCRIPTOR_VERSION,
  type SubagentChildRecord,
  type SubagentContinueRequest,
  type SubagentDescriptor,
  type SubagentProvider,
  type SubagentRunResult,
  type SubagentStartRequest,
} from "./types";

export interface SubagentDependencies {
  sessions?: SessionLogService;
  agents?: AgentLoopService;
  llm?: LlmServiceLike;
  maxDepth?: number;
  defaultProvider?: string;
  maxSteps?: number;
  /** Agent profile service used when a start names an agent. */
  profiles?: AgentProfileService;
}

interface ActiveChild {
  readonly controller: AbortController;
  readonly parentSessionId: string;
  readonly label: string;
  readonly startedAt: number;
  readonly detach?: () => void;
}

const DEFAULT_MAX_DEPTH = 1;
const DEFAULT_AGENT_MAX_STEPS = 8;

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

function modelIdOf(model: string | AgentModelSelection | undefined): string | undefined {
  if (typeof model === "string") return model.length > 0 ? model : undefined;
  if (model && typeof model.model === "string" && model.model.length > 0) {
    return model.model;
  }
  return undefined;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function asDescriptor(value: unknown): SubagentDescriptor | undefined {
  if (!isSubagentDescriptor(value)) return undefined;
  return {
    version: value.version,
    provider: value.provider,
    parentSessionId: value.parentSessionId,
    depth: value.depth,
    label: value.label,
    context: value.context,
    createdAt: value.createdAt,
  };
}

function asChildRecord(value: unknown): SubagentChildRecord | undefined {
  const descriptor = asDescriptor(value);
  if (!descriptor) return undefined;
  const childSessionId = nonEmpty((value as Record<string, unknown>).childSessionId);
  if (!childSessionId) return undefined;
  return { ...descriptor, childSessionId };
}

function responseText(response?: LlmResponse): string {
  const content = response?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("");
}

/**
 * @description Spawns, forks, continues, and controls subagent child sessions
 * @summary Owns the subagent provider registry and the durable child
 * descriptors. `spawn` and `fork` create one child session per call with a
 * depth cap; `continue` resumes an existing continuable child without creating
 * a duplicate; `cancel` aborts an in-flight child turn. Every turn runs through
 * `AgentLoopService` and appends the durable `subagent/*` events.
 * @class SubagentService
 * @extends Service
 * @category Subagent
 */
@service("harness-subagents")
export class SubagentService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  @service("harness-agents")
  protected injectedAgents!: AgentLoopService;

  private sessionsRef?: SessionLogService;
  private agentsRef?: AgentLoopService;
  private llmRef?: LlmServiceLike;
  private profilesRef?: AgentProfileService;
  private maxDepthRef = DEFAULT_MAX_DEPTH;
  private defaultProviderRef: string = SPAWN_PROVIDER_NAME;
  private maxStepsRef?: number;
  private readonly providers = new Map<string, SubagentProvider>();
  private readonly active = new Map<string, ActiveChild>();
  private readonly changeListeners = new Set<(conversations: string[]) => void>();

  constructor() {
    super();
    this.providers.set(SPAWN_PROVIDER_NAME, new SpawnSubagentProvider());
    this.providers.set(FORK_PROVIDER_NAME, new ForkSubagentProvider());
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  private get agentLoop(): AgentLoopService {
    return this.agentsRef ?? this.injectedAgents;
  }

  private profileService(): AgentProfileService | undefined {
    if (this.profilesRef) return this.profilesRef;
    return tryService<AgentProfileService>("harness-agent-profiles");
  }

  initialize(
    deps: SubagentDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.agents) this.agentsRef = deps.agents;
    if (deps.llm) this.llmRef = deps.llm;
    if (deps.profiles) this.profilesRef = deps.profiles;
    if (deps.maxDepth !== undefined) {
      this.maxDepthRef = assertDepth(deps.maxDepth, "subagent maxDepth");
    }
    if (deps.defaultProvider) {
      this.defaultProviderRef = this.expectProviderName(
        deps.defaultProvider
      ).name;
    }
    if (deps.maxSteps !== undefined) {
      if (!Number.isInteger(deps.maxSteps) || deps.maxSteps < 1) {
        throw new SubagentError(
          "subagent maxSteps must be a positive integer",
          "INVALID_REQUEST"
        );
      }
      this.maxStepsRef = deps.maxSteps;
    }
    const disposeTypes = registerSubagentEventTypes();
    log.info("Initialized subagent seam", {
      providers: [...this.providers.keys()],
      maxDepth: this.maxDepthRef,
      defaultProvider: this.defaultProviderRef,
    });
    return () => disposeTypes();
  }

  get maxDepth(): number {
    return this.maxDepthRef;
  }

  get defaultProvider(): string {
    return this.defaultProviderRef;
  }

  registerProvider(provider: SubagentProvider): () => void {
    if (!provider || !nonEmpty(provider.name)) {
      throw new SubagentError(
        "A subagent provider requires a non-empty name",
        "INVALID_REQUEST"
      );
    }
    if (typeof provider.prepare !== "function") {
      throw new SubagentError(
        `Subagent provider "${provider.name}" must implement prepare()`,
        "UNSUPPORTED_CAPABILITY"
      );
    }
    if (this.providers.has(provider.name)) {
      throw new SubagentError(
        `A subagent provider named "${provider.name}" is already registered`,
        "DUPLICATE_PROVIDER"
      );
    }
    this.providers.set(provider.name, provider);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.providers.get(provider.name) === provider) {
        this.providers.delete(provider.name);
      }
    };
  }

  listProviders(): SubagentProvider[] {
    return [...this.providers.values()];
  }

  providerNames(): string[] {
    return [...this.providers.keys()];
  }

  getProvider(name: string): SubagentProvider | undefined {
    return this.providers.get(name);
  }

  spawn(
    request: Omit<SubagentStartRequest, "provider">,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentRunResult> {
    return this.start(
      { ...request, provider: SPAWN_PROVIDER_NAME },
      ...args
    );
  }

  /**
   * @description Fork a child conversation from the parent's completed turns
   * @summary A fork never takes an agent profile: calling with `agentProfileId`
   * is refused before any session is opened.
   * @param {Omit<SubagentStartRequest, "provider">} request - the fork request.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<SubagentRunResult>} the settled forked child result.
   * @throws {SubagentError} `INVALID_REQUEST` when `agentProfileId` is supplied.
   * @category Subagent
   */
  async fork(
    request: Omit<SubagentStartRequest, "provider">,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentRunResult> {
    if ((request as SubagentStartRequest)?.agentProfileId !== undefined) {
      throw new SubagentError(
        "subagent_fork does not take an agent",
        "INVALID_REQUEST"
      );
    }
    return this.start({ ...request, provider: FORK_PROVIDER_NAME }, ...args);
  }

  /**
   * @description Start one delegated child conversation and run its first turn
   * @summary With `agentProfileId`, resolves `runtimeOf` once, marks the child
   * with the profile id and frozen revision, titles it with the agent name,
   * stores the agent approval mode, and leaves the agent's text, model,
   * reserves, effort, limits, tools, skills, memory and instructions to the
   * agent loop. `model`, `systemPrompt` and `maxDepth` are refused with an agent,
   * `maxSteps` may only be smaller than the default, and a conversation already
   * running an agent cannot call another. Without an agent, the existing
   * subagent behavior is unchanged.
   * @param {SubagentStartRequest} request - the child request and optional agent.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<SubagentRunResult>} the settled child turn result.
   * @throws {SubagentError} on invalid request, depth, provider or agent.
   * @category Subagent
   */
  async start(
    request: SubagentStartRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentRunResult> {
    const { log } = (await this.logCtx(args, "start", true)).for(this.start);
    const parentSessionId = nonEmpty(request?.parentSessionId);
    if (!parentSessionId) {
      throw new SubagentError(
        "A subagent start requires a parent session id",
        "INVALID_REQUEST"
      );
    }
    const prompt = nonEmpty(request.prompt);
    if (!prompt) {
      throw new SubagentError(
        "A subagent start requires a non-empty prompt",
        "INVALID_REQUEST"
      );
    }
    const provider = this.expectProviderName(
      request.provider ?? this.defaultProviderRef
    );
    const maxDepth =
      request.maxDepth === undefined
        ? this.maxDepthRef
        : assertDepth(request.maxDepth, "subagent maxDepth");
    assertDepth(maxDepth, "subagent maxDepth");

    const parent = await this.sessionLog.getSession(parentSessionId, ...args);
    const agentProfileId = nonEmpty(request.agentProfileId);
    if (agentProfileId && nonEmpty(parent.agentProfileId)) {
      throw new SubagentError(
        "An agent called by a conversation cannot call another agent",
        "INVALID_REQUEST"
      );
    }
    const parentDescriptor = await this.descriptorOf(
      parentSessionId,
      ...args
    );
    const depth = (parentDescriptor?.depth ?? 0) + 1;
    if (depth > maxDepth) {
      throw new SubagentError(
        `delegation depth ${depth} exceeds maxDepth ${maxDepth}`,
        "INVALID_DEPTH"
      );
    }
    let agentRuntime: AgentRuntime | undefined;
    if (agentProfileId) {
      if (provider.name === FORK_PROVIDER_NAME) {
        throw new SubagentError(
          "subagent_fork does not take an agent",
          "INVALID_REQUEST"
        );
      }
      if (
        request.model !== undefined ||
        request.systemPrompt !== undefined ||
        request.maxDepth !== undefined
      ) {
        throw new SubagentError(
          "A start with an agent cannot set model, systemPrompt or maxDepth; the agent record supplies them",
          "INVALID_REQUEST"
        );
      }
      if (request.maxSteps !== undefined) {
        const ceiling = this.maxStepsRef ?? DEFAULT_AGENT_MAX_STEPS;
        if (request.maxSteps >= ceiling) {
          throw new SubagentError(
            `maxSteps ${request.maxSteps} must be smaller than the default maxSteps ${ceiling} when an agent is named`,
            "INVALID_REQUEST"
          );
        }
      }
      const profiles = this.profileService();
      if (!profiles) {
        throw new SubagentError(
          "The agent profile service is unavailable",
          "NO_PROVIDER"
        );
      }
      try {
        agentRuntime = await profiles.runtimeOf(
          agentProfileId,
          undefined,
          undefined,
          ...args
        );
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : String(error);
        throw new SubagentError(
          `Agent "${agentProfileId}" could not be resolved: ${message}`,
          "INVALID_REQUEST"
        );
      }
    }

    const label = agentRuntime
      ? agentRuntime.name?.trim() || agentRuntime.agentId
      : nonEmpty(request.label) ?? `subagent ${provider.name}`;
    const requestedModel = modelIdOf(request.model);
    const childModel = agentRuntime
      ? undefined
      : requestedModel ?? nonEmpty(parent.model);
    const childSessionId =
      nonEmpty(request.childSessionId) ??
      `subagent-${provider.name}-${randomUUID()}`;
    const createdAt = Date.now();
    const descriptor: SubagentDescriptor = {
      version: SUBAGENT_DESCRIPTOR_VERSION,
      provider: provider.name,
      parentSessionId,
      depth,
      label,
      context: provider.context,
      createdAt,
    };

    try {
      await this.sessionLog.createSession(
        {
          sessionId: childSessionId,
          // The child is never wider than its parent.
          parentSessionId,
          origin: "subagent",
          title: label,
          ...(agentRuntime
            ? {
                agentProfileId: agentRuntime.agentId,
                ...(agentRuntime.revision !== undefined
                  ? { agentRevision: agentRuntime.revision }
                  : {}),
              }
            : {
                model: childModel ?? "",
                ...(parent.provider ? { provider: parent.provider } : {}),
                ...(parent.reasoningEffort
                  ? { reasoningEffort: parent.reasoningEffort }
                  : {}),
              }),
          status: "active",
        },
        ...args
      );
      if (agentRuntime?.approvalMode) {
        const presets = tryService<PermissionPresetService>(
          "harness-permissions"
        );
        if (presets) {
          await presets.select(
            childSessionId,
            PERMISSION_MODE_PRESETS[agentRuntime.approvalMode],
            ...args
          );
        }
      }
      await this.sessionLog.append(
        childSessionId,
        SUBAGENT_DESCRIPTOR_EVENT_TYPE,
        { ...descriptor },
        ...args
      );
      await this.sessionLog.append(
        parentSessionId,
        SUBAGENT_CHILD_EVENT_TYPE,
        { ...descriptor, childSessionId },
        ...args
      );

      const parentHistory = provider.inheritsParentContext
        ? await this.sessionLog.history(parentSessionId, ...args)
        : [];
      const prepared = await provider.prepare({
        parentSessionId,
        childSessionId,
        prompt,
        parentHistory,
      });
      for (const seed of prepared.seed ?? []) {
        await this.sessionLog.append(
          childSessionId,
          seed.type,
          seed.payload,
          ...args
        );
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : String(error);
      throw new SubagentError(
        `Failed to establish subagent child "${childSessionId}": ${message}`,
        "CHILD_FAILED"
      );
    }

    const controller = new AbortController();
    const detach = this.linkSignal(request.signal, controller);
    this.active.set(childSessionId, {
      controller,
      parentSessionId,
      label,
      startedAt: Date.now(),
      detach,
    });
    this.notifyChange(parentSessionId);

    log.info(`Started ${provider.name} subagent child`, {
      childSessionId,
      parentSessionId,
      depth,
    });

    try {
      const options: AgentTurnOptions = { signal: controller.signal };
      if (!agentRuntime) {
        this.inherit(options, parent, request.model, childModel);
      }
      if (this.llmRef) options.llm = this.llmRef;
      const maxSteps = request.maxSteps ?? this.maxStepsRef;
      if (maxSteps !== undefined) options.maxSteps = maxSteps;
      if (!agentRuntime) {
        if (request.systemPrompt !== undefined) {
          options.systemPrompt = request.systemPrompt;
        }
        if (request.toolNames !== undefined) {
          options.toolNames = request.toolNames;
        }
      }

      const turn = await this.agentLoop.runTurn(
        childSessionId,
        prompt,
        options,
        ...args
      );
      const content = responseText(turn.response);
      await this.sessionLog
        .append(
          childSessionId,
          SUBAGENT_END_EVENT_TYPE,
          {
            finishReason: turn.finishReason,
            steps: turn.steps,
            cancelled: turn.cancelled,
          },
          ...args
        )
        .catch(() => undefined);
      log.info(`Settled subagent child "${childSessionId}"`, {
        finishReason: turn.finishReason,
        cancelled: turn.cancelled,
      });
      return {
        childSessionId,
        parentSessionId,
        provider: provider.name,
        depth,
        label,
        finishReason: turn.finishReason,
        steps: turn.steps,
        cancelled: turn.cancelled,
        content,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      await this.sessionLog
        .append(
          childSessionId,
          SUBAGENT_END_EVENT_TYPE,
          {
            finishReason: "error",
            steps: 0,
            cancelled: controller.signal.aborted,
            error: message,
          },
          ...args
        )
        .catch(() => undefined);
      throw new SubagentError(
        `Subagent child "${childSessionId}" failed: ${message}`,
        "CHILD_FAILED"
      );
    } finally {
      this.active.delete(childSessionId);
      detach?.();
      this.notifyChange(parentSessionId);
    }
  }

  /**
   * @description Continue an existing subagent child with another turn
   * @summary Validates that the target session is a known subagent child whose
   * provider declares `continuable`, then runs a fresh turn in that same child
   * session and records `subagent/end` with `continued: true`. It never spawns
   * or forks a duplicate child. Omitted model/LLM/steps fall back to the child's
   * recorded model and the service defaults. A child marked with an agent keeps
   * its stored profile id and revision; model, system prompt and tool overrides
   * are not applied to it, so the agent loop resolves the same runtime. A child
   * that is already running a turn fails with `CHILD_BUSY` (HTTP 409); an
   * unknown or non-child session fails with `INVALID_REQUEST`, and a
   * non-continuable provider with `UNSUPPORTED_CAPABILITY`.
   * @param {SubagentContinueRequest} request - the child id, prompt, and turn overrides.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<SubagentRunResult>} the settled child turn result.
   * @category Subagent
   */
  async continue(
    request: SubagentContinueRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentRunResult> {
    const { log } = (await this.logCtx(args, "continue", true)).for(
      this.continue
    );
    const childSessionId = nonEmpty(request?.childSessionId);
    if (!childSessionId) {
      throw new SubagentError(
        "A subagent continuation requires a child session id",
        "INVALID_REQUEST"
      );
    }
    const prompt = nonEmpty(request.prompt);
    if (!prompt) {
      throw new SubagentError(
        "A subagent continuation requires a non-empty prompt",
        "INVALID_REQUEST"
      );
    }
    let descriptor;
    try {
      descriptor = await this.descriptorOf(childSessionId, ...args);
    } catch {
      descriptor = undefined;
    }
    if (!descriptor) {
      throw new SubagentError(
        `Session "${childSessionId}" is not a continuable subagent child`,
        "INVALID_REQUEST"
      );
    }
    const provider = this.getProvider(descriptor.provider);
    if (!provider) {
      throw new SubagentError(
        `No subagent provider registered for "${descriptor.provider}"`,
        "NO_PROVIDER"
      );
    }
    if (provider.continuable !== true) {
      throw new SubagentError(
        `Subagent provider "${provider.name}" does not declare continuable children`,
        "UNSUPPORTED_CAPABILITY"
      );
    }
    if (this.active.has(childSessionId)) {
      throw new SubagentError(
        `Subagent "${childSessionId}" already has a turn in progress`,
        "CHILD_BUSY"
      );
    }

    let childModel = modelIdOf(request.model);
    let childExists = false;
    let child: Session | undefined;
    const controller = new AbortController();
    const detach = this.linkSignal(request.signal, controller);
    this.active.set(childSessionId, {
      controller,
      parentSessionId: descriptor.parentSessionId,
      label: descriptor.label,
      startedAt: Date.now(),
      detach,
    });
    this.notifyChange(descriptor.parentSessionId);

    log.info(`Continuing ${provider.name} subagent child`, {
      childSessionId,
      parentSessionId: descriptor.parentSessionId,
      depth: descriptor.depth,
    });

    try {
      try {
        child = await this.sessionLog.getSession(
          childSessionId,
          ...args
        );
        childModel = childModel ?? nonEmpty(child.model);
        childExists = true;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new SubagentError(
          `Subagent child "${childSessionId}" does not exist: ${message}`,
          "INVALID_REQUEST"
        );
      }

      const agentChild = Boolean(child?.agentProfileId);
      const options: AgentTurnOptions = { signal: controller.signal };
      if (!agentChild) {
        this.inherit(options, child, request.model, childModel);
      }
      if (request.llm) options.llm = request.llm;
      else if (this.llmRef) options.llm = this.llmRef;
      const maxSteps = request.maxSteps ?? this.maxStepsRef;
      if (maxSteps !== undefined) options.maxSteps = maxSteps;
      if (!agentChild) {
        if (request.systemPrompt !== undefined) {
          options.systemPrompt = request.systemPrompt;
        }
        if (request.toolNames !== undefined) {
          options.toolNames = request.toolNames;
        }
      }

      const turn = await this.agentLoop.runTurn(
        childSessionId,
        prompt,
        options,
        ...args
      );
      const content = responseText(turn.response);
      await this.sessionLog
        .append(
          childSessionId,
          SUBAGENT_END_EVENT_TYPE,
          {
            finishReason: turn.finishReason,
            steps: turn.steps,
            cancelled: turn.cancelled,
            continued: true,
          },
          ...args
        )
        .catch(() => undefined);
      log.info(`Settled continued subagent child "${childSessionId}"`, {
        finishReason: turn.finishReason,
        cancelled: turn.cancelled,
      });
      return {
        childSessionId,
        parentSessionId: descriptor.parentSessionId,
        provider: provider.name,
        depth: descriptor.depth,
        label: descriptor.label,
        finishReason: turn.finishReason,
        steps: turn.steps,
        cancelled: turn.cancelled,
        content,
      };
    } catch (error: unknown) {
      if (error instanceof SubagentError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      if (childExists) {
        await this.sessionLog
          .append(
            childSessionId,
            SUBAGENT_END_EVENT_TYPE,
            {
              finishReason: "error",
              steps: 0,
              cancelled: controller.signal.aborted,
              continued: true,
              error: message,
            },
            ...args
          )
          .catch(() => undefined);
      }
      throw new SubagentError(
        `Subagent child "${childSessionId}" continuation failed: ${message}`,
        "CHILD_FAILED"
      );
    } finally {
      this.active.delete(childSessionId);
      detach?.();
      this.notifyChange(descriptor.parentSessionId);
    }
  }

  async cancel(
    childSessionId: string,
    reason?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    const id = nonEmpty(childSessionId);
    if (!id) {
      throw new SubagentError(
        "cancel requires a child session id",
        "INVALID_REQUEST"
      );
    }
    const active = this.active.get(id);
    if (!active) return false;
    const detail = nonEmpty(reason) ?? "cancelled through the subagent control surface";
    active.controller.abort(detail);
    this.notifyChange(active.parentSessionId);
    await this.sessionLog
      .append(id, SUBAGENT_CANCELLED_EVENT_TYPE, { reason: detail }, ...args)
      .catch(() => undefined);
    log.info(`Cancelled subagent child "${id}"`, { reason: detail });
    return true;
  }

  isActive(childSessionId: string): boolean {
    return this.active.has(childSessionId);
  }

  activeChildIds(): string[] {
    return [...this.active.keys()];
  }

  /**
   * @description Subscribe to changes of the running child set
   * @summary The listener is called when a child starts, is continued, starts
   * being stopped or leaves the active set, with the ids of its parent session
   * and every active ancestor (the conversations whose task lists include it).
   * A failing listener never interrupts the child it reports.
   * @param {function(string[]): void} listener - called with the affected session ids after each change.
   * @return {function(): void} how to stop listening.
   */
  onChange(listener: (conversations: string[]) => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  /**
   * @description Running subagent descendants of one session, with their own names
   * @summary Walks the live active map through each child's parent link, so a
   * grandchild reports under a session even when its parent is active too.
   * @param {string} parentSessionId - session whose running descendants are asked for.
   * @return {{ id: string; label: string }[]} running child ids and their labels.
   */
  activeDescendants(parentSessionId: string): { id: string; label: string }[] {
    return this.descendantIds(parentSessionId).map((id) => ({
      id,
      label: this.active.get(id)?.label ?? id,
    }));
  }

  /**
   * @description Running subagent descendants with their start time and stop state
   * @summary Same walk as {@link activeDescendants}; a child is `stopping` while
   * its abort signal is aborted and until it leaves the active set.
   * @param {string} parentSessionId - session whose running descendants are asked for.
   * @return {{ id: string; label: string; startedAt: number; stopping: boolean }[]} running child rows.
   */
  activeDescendantTasks(
    parentSessionId: string
  ): { id: string; label: string; startedAt: number; stopping: boolean }[] {
    return this.descendantIds(parentSessionId).map((id) => {
      const child = this.active.get(id);
      return {
        id,
        label: child?.label ?? id,
        startedAt: child?.startedAt ?? 0,
        stopping: child?.controller.signal.aborted === true,
      };
    });
  }

  private descendantIds(parentSessionId: string): string[] {
    const found = new Set<string>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const [childId, child] of this.active) {
        if (found.has(childId)) continue;
        if (child.parentSessionId === parentSessionId || found.has(child.parentSessionId)) {
          found.add(childId);
          changed = true;
        }
      }
    }
    return [...found];
  }

  private notifyChange(parentSessionId: string): void {
    const conversations = new Set<string>();
    let cursor: string | undefined = parentSessionId;
    while (cursor && !conversations.has(cursor)) {
      conversations.add(cursor);
      cursor = this.active.get(cursor)?.parentSessionId;
    }
    const ids = [...conversations];
    for (const listener of [...this.changeListeners]) {
      try {
        listener(ids);
      } catch {
        // A listener failure must not break the child lifecycle.
      }
    }
  }

  /**
   * @description Running subagent descendants for every active or parent session
   * @summary Built once for a batch activity read so each session lookup is a
   * map access; the descendant lists keep their active-map order.
   * @return {Map<string, { id: string; label: string }[]>} descendants by ancestor id.
   */
  activeDescendantMap(): Map<string, { id: string; label: string }[]> {
    const parents = new Set<string>();
    for (const [id, child] of this.active) {
      parents.add(id);
      if (child.parentSessionId) parents.add(child.parentSessionId);
    }
    const map = new Map<string, { id: string; label: string }[]>();
    for (const parentId of parents) {
      const descendants = this.activeDescendants(parentId);
      if (descendants.length > 0) map.set(parentId, descendants);
    }
    return map;
  }

  async childrenOf(
    parentSessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentChildRecord[]> {
    const id = nonEmpty(parentSessionId);
    if (!id) {
      throw new SubagentError(
        "childrenOf requires a parent session id",
        "INVALID_REQUEST"
      );
    }
    const events = await this.sessionLog.history(id, ...args);
    return events
      .filter((event) => event.type === SUBAGENT_CHILD_EVENT_TYPE)
      .map((event) => asChildRecord(event.payload))
      .filter((record): record is SubagentChildRecord => record !== undefined);
  }

  async descriptorOf(
    childSessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<SubagentDescriptor | undefined> {
    const id = nonEmpty(childSessionId);
    if (!id) {
      throw new SubagentError(
        "descriptorOf requires a child session id",
        "INVALID_REQUEST"
      );
    }
    const events = await this.sessionLog.history(id, ...args);
    const event = events.find(
      (candidate) => candidate.type === SUBAGENT_DESCRIPTOR_EVENT_TYPE
    );
    return event ? asDescriptor(event.payload) : undefined;
  }

  async depthOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    const descriptor = await this.descriptorOf(sessionId, ...args);
    return descriptor?.depth ?? 0;
  }

  /**
   * @description Run a child turn on its session's provider, model and effort
   * @summary `source` is the parent at the start of a child and the child itself
   * when it continues. A model named by the request stays on that provider
   * unless it names one; with no requested model the agent loop reads the
   * child's stored pair.
   * @param {AgentTurnOptions} options - the turn options, completed in place.
   * @param {Object | undefined} source - the session the choice comes from.
   * @param {string | AgentModelSelection} [requested] - the model of the request.
   * @param {string} [childModel] - the model of the child, when known.
   * @return {void}
   * @private
   */
  private inherit(
    options: AgentTurnOptions,
    source: { provider?: string; reasoningEffort?: string } | undefined,
    requested: string | AgentModelSelection | undefined,
    childModel: string | undefined
  ): void {
    if (source?.reasoningEffort) {
      options.reasoningEffort = source.reasoningEffort as never;
    }
    if (typeof requested === "string" && source?.provider) {
      options.model = { provider: source.provider, model: requested };
    } else if (requested !== undefined) {
      options.model = requested;
    } else if (childModel && !source?.provider) {
      options.model = childModel;
    }
  }

  private expectProviderName(name: string): SubagentProvider {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new SubagentError(
        `No subagent provider registered for "${name}"`,
        "NO_PROVIDER"
      );
    }
    return provider;
  }

  private linkSignal(
    signal: AbortSignal | undefined,
    controller: AbortController
  ): (() => void) | undefined {
    if (!signal) return undefined;
    const forward = () => controller.abort(signal.reason);
    if (signal.aborted) {
      forward();
      return undefined;
    }
    signal.addEventListener("abort", forward, { once: true });
    return () => signal.removeEventListener("abort", forward);
  }
}
