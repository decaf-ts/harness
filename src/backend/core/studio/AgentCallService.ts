import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { EventBus, type NextHandler } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";
import { DELEGATED_SESSION_ORIGINS } from "../../../shared/session/models";
import { agentCallName, agentCallNames, scanAgentCalls } from "../../../shared/agents";
import { AgentProfileService } from "./AgentProfileService";

/**
 * @description One agent that can be called by name from a conversation
 * @summary Carries the call name computed by the shared agent call-name
 * helpers, the display name and description of the profile, and the profile id
 * used to mark the conversation and start the delegated run.
 * @interface AgentCallEntry
 * @category Studio
 */
export interface AgentCallEntry {
  /** The call name used after `@agent:` and in the tool `agent` argument. */
  readonly callName: string;
  /** Display name of the agent profile. */
  readonly name: string;
  /** One-line description when the profile has one. */
  readonly description?: string;
  /** Id of the agent profile row. */
  readonly agentProfileId: string;
}

/**
 * @description Collaborators of {@link AgentCallService}
 * @interface AgentCallDependencies
 * @category Studio
 */
export interface AgentCallDependencies {
  /** Agent profile roster used to build the callable list. */
  profiles?: AgentProfileService;
  /** Session log receiving the durable marks and read for idempotency. */
  sessions?: SessionLogService;
  /** Event bus whose `user/message` channel drives the marks. */
  bus?: EventBus;
}

interface UserMessageFrame {
  sessionId?: string;
  id?: unknown;
  content?: unknown;
  source?: unknown;
  message?: { id?: unknown };
  [key: string]: any;
}

function firstTextBlock(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  for (const block of content) {
    if (typeof block === "string") return block;
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, unknown>;
    const type = record["type"];
    if (
      typeof record["text"] === "string" &&
      (type === undefined || String(type).includes("text"))
    ) {
      return record["text"];
    }
  }
  return undefined;
}

function tryService<T>(key: string): T | undefined {
  try {
    return Service.get<any>(key) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description The callable agents of a conversation's messages
 * @summary Decaf service `harness-agent-calls`. Keeps in memory the callable
 * roster computed with the shared call-name helpers for synchronous tool
 * schemas, renews it when an agent profile changes or a message arrives, and
 * marks each person message that names a registered agent with one durable
 * `developer/message` and `source: { kind: "agent", name, agentProfileId }`.
 * Delegated conversations are left alone and a repeated turn input does not
 * add a second mark.
 * @class AgentCallService
 * @extends Service
 * @category Studio
 */
@service("harness-agent-calls")
export class AgentCallService extends Service {
  private profilesRef?: AgentProfileService;
  private sessionsRef?: SessionLogService;
  private entries: AgentCallEntry[] = [];
  private byCallName = new Map<string, AgentCallEntry>();
  private loaded = false;
  private refreshSequence = 0;
  private disposers: Array<() => void> = [];

  constructor() {
    super();
  }

  /**
   * @description Subscribe to person messages and profile changes, and load the roster
   * @summary Registers one `user/message` handler in the channel's existing mode
   * (or `emit` when unbound), follows the profile service's change notifications,
   * and awaits the first roster load so a tool schema can read it synchronously.
   * Replaces any earlier subscription and returns an idempotent disposer.
   * @param {AgentCallDependencies} deps - profile roster, session log and event bus.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<function(): void>} a disposer that unsubscribes and clears the cache.
   * @category Studio
   */
  async initialize(
    deps: AgentCallDependencies = {},
    ...args: MaybeContextualArg<any>
  ): Promise<() => void> {
    const { log } = (
      await this.logCtx(args, "initialize", true)
    ).for(this.initialize);
    this.dispose();
    this.profilesRef = deps.profiles;
    this.sessionsRef = deps.sessions;
    const profiles = this.profileService();
    if (profiles && typeof profiles.onChange === "function") {
      this.disposers.push(
        profiles.onChange(() => this.reload(...args).catch(() => undefined))
      );
    }
    const bus = deps.bus ?? tryService<EventBus>("harness-event-bus");
    if (bus) {
      const mode = bus.modeOf("user/message", ...args) ?? "emit";
      const handler = async (
        payload: UserMessageFrame,
        next: NextHandler<UserMessageFrame>
      ): Promise<UserMessageFrame | void> => {
        try {
          await this.invoke(payload, ...args);
        } catch (error: unknown) {
          log.error("Failed to resolve an @agent call invocation", error);
        }
        if (mode === "waterfall") return next();
        return undefined;
      };
      this.disposers.push(bus.register("user/message", mode, handler, ...args));
    }
    try {
      await this.reload(...args);
    } catch (error: unknown) {
      log.warn("Could not load the callable agent roster at startup", error);
    }
    log.info("Agent call handler registered on user/message");
    return () => this.dispose();
  }

  /**
   * @description Dispose the message subscription and profile listener
   * @return {void}
   * @category Studio
   */
  dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.entries = [];
    this.byCallName.clear();
    this.loaded = false;
  }

  /**
   * @description Renew the in-memory roster from the agent profile service
   * @summary Recomputes every call name through the shared helpers and replaces
   * the cache only when this is the newest load. A store without the profile
   * service yields an empty roster.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after the roster was renewed.
   * @category Studio
   */
  async reload(...args: MaybeContextualArg<any>[]): Promise<void> {
    const profiles = this.profileService();
    const sequence = ++this.refreshSequence;
    if (!profiles) {
      if (sequence === this.refreshSequence) {
        this.entries = [];
        this.byCallName = new Map();
        this.loaded = true;
      }
      return;
    }
    const views = await profiles.list(...args);
    if (sequence !== this.refreshSequence) return;
    const names = agentCallNames(
      views.map((view) => ({
        id: view.id,
        name: view.name,
        createdAt: view.createdAt,
      }))
    );
    const entries: AgentCallEntry[] = views.map((view) => ({
      callName: names.get(view.id) ?? agentCallName(view.name),
      name: view.name,
      ...(view.description !== undefined
        ? { description: view.description }
        : {}),
      agentProfileId: view.id,
    }));
    this.entries = entries;
    this.byCallName = new Map(entries.map((entry) => [entry.callName, entry]));
    this.loaded = true;
  }

  /**
   * @description The callable agents, in profile order
   * @return {AgentCallEntry[]} a fresh copy of the cached roster.
   * @category Studio
   */
  list(): AgentCallEntry[] {
    return [...this.entries];
  }

  /**
   * @description Find one callable agent by its call name
   * @param {string} callName - call name computed by the shared helpers.
   * @return {AgentCallEntry | undefined} the entry, or undefined.
   * @category Studio
   */
  find(callName: string): AgentCallEntry | undefined {
    return this.byCallName.get(String(callName ?? ""));
  }

  /**
   * @description Find one callable agent, refreshing the roster first
   * @param {string} callName - call name computed by the shared helpers.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<AgentCallEntry | undefined>} the current entry, or undefined.
   * @category Studio
   */
  async resolve(
    callName: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<AgentCallEntry | undefined> {
    await this.reload(...args).catch(() => undefined);
    return this.find(callName);
  }

  private profileService(): AgentProfileService | undefined {
    if (this.profilesRef) return this.profilesRef;
    return tryService<AgentProfileService>("harness-agent-profiles");
  }

  private sessionLog(): SessionLogService | undefined {
    if (this.sessionsRef) return this.sessionsRef;
    return tryService<SessionLogService>("harness-sessions");
  }

  private async invoke(
    payload: UserMessageFrame,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "invoke", true)).for(
      this.invoke
    );
    const sessionId = payload?.sessionId;
    const sessions = this.sessionLog();
    if (!sessionId || !sessions) return;
    const session = await sessions
      .getSession(sessionId, ...args)
      .catch(() => undefined);
    if (
      !session ||
      session.room ||
      DELEGATED_SESSION_ORIGINS.has(session.origin ?? "")
    ) {
      return;
    }
    const source = payload?.source;
    if (
      source &&
      typeof source === "object" &&
      typeof (source as Record<string, unknown>)["kind"] === "string" &&
      (source as Record<string, unknown>)["kind"] !== "user"
    ) {
      return;
    }
    const text = firstTextBlock(payload?.content);
    if (text === undefined) return;
    const mentioned = new Set<string>();
    for (const call of scanAgentCalls(text)) mentioned.add(call.callName);
    if (mentioned.size === 0) return;
    await this.reload(...args).catch(() => undefined);
    const history = await sessions
      .history(sessionId, ...args)
      .catch(() => [] as Array<{ type: string; payload?: Record<string, any> }>);
    const existing = new Set<string>();
    for (const event of history) {
      if (event.type !== "developer/message") continue;
      const id = (event.payload as Record<string, any> | undefined)?.message?.id;
      if (typeof id === "string" && id.length > 0) existing.add(id);
    }
    const userMessageId =
      typeof payload?.id === "string" && payload.id.length > 0
        ? payload.id
        : typeof payload?.message?.id === "string" &&
            payload.message.id.length > 0
          ? payload.message.id
          : undefined;
    for (const callName of mentioned) {
      const entry = this.find(callName);
      if (!entry) continue;
      const messageId = userMessageId
        ? `agent-call-${userMessageId}-${entry.agentProfileId}`
        : `agent-call-${randomUUID()}`;
      if (userMessageId && existing.has(messageId)) continue;
      const content =
        session.agentMain || session.orchestration
          ? `The person named the agent "${entry.name}" (@agent:${entry.callName}). ` +
            `Ask it with task_talk, with agent "${entry.callName}" and all it needs to know. ` +
            "After its answer, answer the person."
          : `The person named the agent "${entry.name}" (@agent:${entry.callName}). ` +
            `Give this work to that agent by calling subagent_spawn with agent "${entry.callName}" ` +
            "and a prompt that carries the person's request. " +
            "After the tool returns the agent's result, answer the person with it.";
      await sessions.append(
        sessionId,
        "developer/message",
        {
          message: {
            id: messageId,
            role: "user",
            content,
          },
          source: {
            kind: "agent",
            name: entry.name,
            agentProfileId: entry.agentProfileId,
          },
        },
        ...args
      );
      existing.add(messageId);
      if (typeof log?.debug === "function") {
        log.debug(`Marked @agent:${entry.callName} in session "${sessionId}"`, {
          agentProfileId: entry.agentProfileId,
        });
      }
    }
  }
}
