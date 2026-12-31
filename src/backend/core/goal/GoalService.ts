import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import {
  SESSION_EVENT_CHANNEL,
  type EventBus,
} from "../events/EventBus";
import type { SessionEvent } from "../../../shared/session/models";
import type { AgentLoopService } from "../agent/AgentLoopService";
import type { SessionLogService } from "../session/SessionLogService";
import { GoalError } from "./errors";
import { normalizeGoalSnapshot } from "./models";
import { renderGoalRoundPrompt } from "./prompt";
import {
  foldGoal,
  goalChangeRef,
  lastValidGoalState,
  registerGoalEventType,
  resolveTurnAuthority,
} from "./state";
import {
  DEFAULT_MAX_GOAL_ROUNDS,
  GOAL_ACTIVATION_EVENT,
  GOAL_CHANGE_EVENT,
  GOAL_CHANGE_VERSION,
  GOAL_CHANGED_EVENT,
  type CreateGoalRequest,
  type EditGoalRequest,
  type FoldedGoal,
  type GoalActivation,
  type GoalBlockReason,
  type GoalClearChange,
  type GoalProjection,
  type GoalRef,
  type GoalRound,
  type GoalServiceConfig,
  type GoalSnapshot,
  type GoalSnapshotChange,
  type GoalTurnAuthority,
  type GoalView,
  type GoalPhase,
  type ResolvedGoalServiceConfig,
} from "./types";

export interface GoalServiceDependencies {
  sessions?: SessionLogService;
  bus?: EventBus;
  /** Agent loop, used to tell whether an arm happened before the first agent exists. */
  agents?: Pick<AgentLoopService, "getAgent">;
}

function resolveGoalServiceConfig(
  config: GoalServiceConfig = {}
): ResolvedGoalServiceConfig {
  const unknown = Object.keys(config).filter(
    (key) => key !== "defaultMaxGoalRounds"
  );
  if (unknown.length > 0) {
    throw new HarnessError(
      `GoalServiceConfig has unknown key(s) ${unknown.join(
        ", "
      )} — config is { defaultMaxGoalRounds }`,
      "GoalConfigError",
      400
    );
  }
  const value = config.defaultMaxGoalRounds;
  if (value === undefined) {
    return { defaultMaxGoalRounds: DEFAULT_MAX_GOAL_ROUNDS };
  }
  return { defaultMaxGoalRounds: resolveMaxGoalRounds(value) };
}

function resolveMaxGoalRounds(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new GoalError(
      "maxGoalRounds must be a positive safe integer",
      "GOAL_INVALID_MAX_ROUNDS"
    );
  }
  return value;
}

function resolveObjective(value: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new GoalError(
      "goal objective must be a non-empty string",
      "GOAL_INVALID_OBJECTIVE"
    );
  }
  return value.trim();
}

function resolveBlockReason(reason: unknown): GoalBlockReason {
  const record =
    typeof reason === "object" && reason !== null && !Array.isArray(reason)
      ? (reason as Record<string, unknown>)
      : undefined;
  const code = record?.code;
  const message = record?.message;
  if (
    typeof code !== "string" ||
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(code) ||
    typeof message !== "string" ||
    message.trim().length === 0
  ) {
    throw new GoalError(
      "goal block reason requires a lower-kebab-case code and a non-empty message",
      "GOAL_INVALID_BLOCK_REASON"
    );
  }
  return { code, message: message.trim() };
}

/**
 * Durable, session-scoped goal lifecycle.
 *
 * The session log is the only durable authority: every mutation appends a
 * `goal/change` event carrying the complete post-mutation snapshot, and
 * admitted continuation rounds are `user/message` events attributed to the
 * exact goal revision. Activation (whether automatic continuation is allowed)
 * is process-local and never persisted.
 */
@service("harness-goals")
export class GoalService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  private sessionsRef?: SessionLogService;
  private busRef?: EventBus;
  private agentsRef?: Pick<AgentLoopService, "getAgent">;
  private config: ResolvedGoalServiceConfig = {
    defaultMaxGoalRounds: DEFAULT_MAX_GOAL_ROUNDS,
  };
  private readonly states = new Map<string, GoalProjection | null>();
  private readonly hydrated = new Set<string>();
  private readonly activations = new Map<string, GoalActivation>();
  /** Sessions armed before their first agent existed in this process. */
  private readonly awaitingAgent = new Set<string>();
  private readonly disposers: Array<() => void> = [];

  constructor() {
    super();
  }

  initialize(
    deps: GoalServiceDependencies = {},
    config: GoalServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.config = resolveGoalServiceConfig(config);
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.bus) this.busRef = deps.bus;
    if (deps.agents) this.agentsRef = deps.agents;
    this.dispose();

    this.disposers.push(registerGoalEventType());

    const bus = this.busService();
    if (bus) {
      this.disposers.push(
        bus.register<SessionEvent>(
          SESSION_EVENT_CHANNEL,
          "emit",
          (event) => this.onSessionEvent(event),
          ...args
        )
      );
      this.disposers.push(
        bus.register<{ sessionId?: string }>(
          "agent/created",
          "emit",
          (payload) => {
            if (payload?.sessionId) {
              // An arm made before the session's first agent exists (a `/goal`
              // in a new conversation) is not a fresh agent adopting an old one.
              if (this.awaitingAgent.delete(payload.sessionId)) return;
              if (this.setActivation(payload.sessionId, "disarmed")) {
                this.emitActivation(payload.sessionId, "disarmed");
              }
            }
          },
          ...args
        )
      );
    }

    log.info("Initialized harness goal service", {
      defaultMaxGoalRounds: this.config.defaultMaxGoalRounds,
    });
    return () => this.dispose();
  }

  async get(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView | undefined> {
    this.assertSessionId(sessionId);
    const projection = await this.hydrate(sessionId, ...args);
    if (!projection) return undefined;
    return this.view(projection, this.activationOf(sessionId));
  }

  /**
   * Read the goal by folding the durable log afresh, bypassing the hydrate cache.
   *
   * Used by a continuation guard running inside the session's append queue, so
   * it sees a goal change committed while the cache invalidation event is still
   * in flight.
   *
   * @param {string} sessionId - the session to read.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<GoalView | undefined>} the fresh view, or undefined when no goal is current.
   * @method
   * @memberOf GoalService
   */
  async getFresh(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView | undefined> {
    this.assertSessionId(sessionId);
    const events = await this.history(sessionId, ...args);
    const projection = this.projectionOfEvents(events);
    this.states.set(sessionId, projection);
    this.hydrated.add(sessionId);
    return projection === null
      ? undefined
      : this.view(projection, this.activationOf(sessionId));
  }

  async replay(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<FoldedGoal> {
    this.assertSessionId(sessionId);
    const events = await this.history(sessionId, ...args);
    return foldGoal(events);
  }

  async turnAuthority(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalTurnAuthority | undefined> {
    this.assertSessionId(sessionId);
    const events = await this.history(sessionId, ...args);
    return resolveTurnAuthority(events);
  }

  async create(
    sessionId: string,
    request: CreateGoalRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const session = await this.sessionLog()
      .getSession(sessionId, ...args)
      .catch(() => undefined);
    if (session?.room) {
      throw new HarnessError(
        "A room answers through its agents: name one with @.",
        "RoomTurnError",
        409
      );
    }
    const spec = {
      objective: resolveObjective(request?.objective),
      maxGoalRounds: resolveMaxGoalRounds(
        request?.maxGoalRounds ?? this.config.defaultMaxGoalRounds
      ),
    };
    return this.mutateSnapshot(
      sessionId,
      (current) => {
        const existing = current?.goal;
        if (existing !== undefined && existing.phase !== "complete") {
          throw new GoalError(
            `goal "${existing.id}" already exists with phase "${existing.phase}"`,
            "GOAL_ALREADY_EXISTS"
          );
        }
        const now = Date.now();
        return {
          operation: "create",
          goal: normalizeGoalSnapshot({
            id: `goal-${randomUUID()}`,
            revision: 1,
            objective: spec.objective,
            phase: "active",
            maxGoalRounds: spec.maxGoalRounds,
          }),
          roundsStarted: 0,
          createdAt: now,
          updatedAt: now,
          activation: "armed",
        };
      },
      ...args
    );
  }

  async edit(
    sessionId: string,
    ref: GoalRef,
    request: EditGoalRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    if (
      request?.objective === undefined &&
      request?.maxGoalRounds === undefined
    ) {
      throw new GoalError(
        "goal edit requires objective and/or maxGoalRounds",
        "GOAL_INVALID_EDIT"
      );
    }
    return this.mutateSnapshot(
      sessionId,
      (current) => {
        const state = this.expectCurrent(current, ref);
        const goal = normalizeGoalSnapshot({
          ...state.goal,
          revision: state.goal.revision + 1,
          ...(request.objective === undefined
            ? {}
            : { objective: resolveObjective(request.objective) }),
          ...(request.maxGoalRounds === undefined
            ? {}
            : { maxGoalRounds: resolveMaxGoalRounds(request.maxGoalRounds) }),
        });
        return {
          operation: "edit",
          goal,
          roundsStarted: state.roundsStarted,
          createdAt: state.createdAt,
          updatedAt: this.nextMutationTime(state),
          activation: this.activationOf(sessionId),
        };
      },
      ...args
    );
  }

  async pause(
    sessionId: string,
    ref: GoalRef,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    return this.transition(
      sessionId,
      ref,
      "pause",
      ["active"],
      "paused",
      "disarmed",
      ...args
    );
  }

  async resume(
    sessionId: string,
    ref: GoalRef,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    return this.mutateSnapshot(
      sessionId,
      (current) => {
        const state = this.expectCurrent(current, ref);
        const resumable: readonly GoalPhase[] = ["active", "paused", "blocked"];
        if (!resumable.includes(state.goal.phase)) {
          throw this.transitionError(state.goal, "resume", resumable);
        }
        if (
          state.goal.phase === "active" &&
          this.activationOf(sessionId) === "armed"
        ) {
          throw new GoalError(
            `goal "${state.goal.id}" is already active and armed`,
            "GOAL_INVALID_TRANSITION"
          );
        }
        if (state.roundsStarted >= state.goal.maxGoalRounds) {
          throw new GoalError(
            `goal "${state.goal.id}" exhausted ${state.goal.maxGoalRounds} goal rounds; increase maxGoalRounds before resuming`,
            "GOAL_INVALID_TRANSITION"
          );
        }
        return {
          operation: "resume",
          goal: normalizeGoalSnapshot({
            id: state.goal.id,
            revision: state.goal.revision + 1,
            objective: state.goal.objective,
            phase: "active",
            maxGoalRounds: state.goal.maxGoalRounds,
          }),
          roundsStarted: state.roundsStarted,
          createdAt: state.createdAt,
          updatedAt: this.nextMutationTime(state),
          activation: "armed",
        };
      },
      ...args
    );
  }

  async complete(
    sessionId: string,
    ref: GoalRef,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    return this.transition(
      sessionId,
      ref,
      "complete",
      ["active", "paused", "blocked"],
      "complete",
      "disarmed",
      ...args
    );
  }

  async block(
    sessionId: string,
    ref: GoalRef,
    reason: GoalBlockReason,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const blockedReason = resolveBlockReason(reason);
    return this.mutateSnapshot(
      sessionId,
      (current) => {
        const state = this.expectCurrent(current, ref);
        if (state.goal.phase !== "active") {
          throw this.transitionError(state.goal, "block", ["active"]);
        }
        return {
          operation: "block",
          goal: normalizeGoalSnapshot({
            id: state.goal.id,
            revision: state.goal.revision + 1,
            objective: state.goal.objective,
            phase: "blocked",
            maxGoalRounds: state.goal.maxGoalRounds,
            blockedReason,
          }),
          roundsStarted: state.roundsStarted,
          createdAt: state.createdAt,
          updatedAt: this.nextMutationTime(state),
          activation: "disarmed",
        };
      },
      ...args
    );
  }

  async clear(
    sessionId: string,
    ref: GoalRef,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRef> {
    return this.mutateClear(
      sessionId,
      (events) => {
        const state = this.expectCurrent(
          this.projectionOfEvents(events),
          ref
        );
        return {
          tombstone: {
            id: state.goal.id,
            revision: state.goal.revision + 1,
          },
          clearedAt: this.nextMutationTime(state),
        };
      },
      ...args
    );
  }

  /**
   * Clear an already corrupt goal log with a recovery tombstone.
   *
   * Appends one durable `clear` event advancing the last valid goal revision;
   * replay skips the corrupt tail up to that tombstone, so `/goal clear` and a
   * new goal work again without deleting any event of the log.
   *
   * @param {string} sessionId - the session whose corrupt goal to clear.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<GoalRef>} the tombstone ref of the cleared goal.
   * @throws {GoalError} `GOAL_STATE_CORRUPT` when no valid goal precedes the corruption.
   * @method
   * @memberOf GoalService
   */
  async clearCorrupt(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRef> {
    return this.mutateClear(
      sessionId,
      (events) => {
        const last = lastValidGoalState(events);
        if (!last) {
          throw new GoalError(
            "goal replay has no valid state to clear",
            "GOAL_STATE_CORRUPT"
          );
        }
        return {
          tombstone: {
            id: last.goal.id,
            revision: last.goal.revision + 1,
          },
          clearedAt: Math.max(Date.now(), last.updatedAt),
        };
      },
      ...args
    );
  }

  async disarm(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView | undefined> {
    this.assertSessionId(sessionId);
    if (this.setActivation(sessionId, "disarmed")) {
      this.emitActivation(sessionId, "disarmed", ...args);
    }
    return this.get(sessionId, ...args);
  }

  /**
   * Reserve the next continuation round without mutating durable state.
   *
   * Returns `undefined` when the goal is not active/armed, and blocks the goal
   * with a `round-limit` reason when the round cap is reached.
   */
  async nextRound(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRound | undefined> {
    const goal = await this.getFresh(sessionId, ...args);
    if (
      goal === undefined ||
      goal.phase !== "active" ||
      goal.activation !== "armed"
    ) {
      return undefined;
    }
    if (goal.roundsStarted >= goal.maxGoalRounds) {
      await this.block(
        sessionId,
        { id: goal.id, revision: goal.revision },
        {
          code: "round-limit",
          message: `Goal reached its configured limit of ${goal.maxGoalRounds} rounds.`,
        },
        ...args
      );
      return undefined;
    }
    const round = goal.roundsStarted + 1;
    return {
      goal,
      round,
      message: {
        id: `goal-round-${goal.id}-${round}`,
        role: "user",
        content: renderGoalRoundPrompt(goal, round),
        source: {
          kind: "goal",
          goalId: goal.id,
          revision: goal.revision,
          round,
        },
      },
    };
  }

  /**
   * @description Drop the in-memory goal state of one conversation
   * @summary Called when the conversation is deleted for good; it touches no
   * durable log.
   * @param {string} sessionId - conversation whose cached state leaves.
   * @return {void}
   * @method
   * @memberOf GoalService
   */
  forgetSession(sessionId: string): void {
    this.states.delete(sessionId);
    this.hydrated.delete(sessionId);
    this.activations.delete(sessionId);
    this.awaitingAgent.delete(sessionId);
  }

  dispose(): void {
    while (this.disposers.length) {
      const dispose = this.disposers.pop();
      try {
        dispose?.();
      } catch {
        // Re-initialization replaces a stale registration.
      }
    }
    this.states.clear();
    this.hydrated.clear();
    this.activations.clear();
    this.awaitingAgent.clear();
  }

  private async transition(
    sessionId: string,
    ref: GoalRef,
    operation: "pause" | "complete",
    allowed: readonly GoalPhase[],
    phase: GoalPhase,
    activation: GoalActivation,
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    return this.mutateSnapshot(
      sessionId,
      (current) => {
        const state = this.expectCurrent(current, ref);
        if (!allowed.includes(state.goal.phase)) {
          throw this.transitionError(state.goal, operation, allowed);
        }
        return {
          operation,
          goal: normalizeGoalSnapshot({
            id: state.goal.id,
            revision: state.goal.revision + 1,
            objective: state.goal.objective,
            phase,
            maxGoalRounds: state.goal.maxGoalRounds,
          }),
          roundsStarted: state.roundsStarted,
          createdAt: state.createdAt,
          updatedAt: this.nextMutationTime(state),
          activation,
        };
      },
      ...args
    );
  }

  /**
   * Read, validate, append and fold one snapshot mutation inside the session's
   * append queue, so no round message can interleave between the read and write.
   */
  private async mutateSnapshot(
    sessionId: string,
    build: (current: GoalProjection | null) => {
      operation: GoalSnapshotChange["operation"];
      goal: GoalSnapshot;
      roundsStarted: number;
      createdAt: number;
      updatedAt: number;
      activation: GoalActivation;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<GoalView> {
    const { change, view } = await this.sessionLog().runInAppendQueue(
      sessionId,
      async (append) => {
        const events = await this.history(sessionId, ...args);
        const current = this.projectionOfEvents(events);
        const plan = build(current);
        const change: GoalSnapshotChange = {
          kind: "goal/change",
          version: GOAL_CHANGE_VERSION,
          operation: plan.operation,
          goal: plan.goal,
          roundsStarted: plan.roundsStarted,
          createdAt: plan.createdAt,
          updatedAt: plan.updatedAt,
        };
        const event = await append(GOAL_CHANGE_EVENT, {
          ...change,
        } as Record<string, any>);
        const next = this.projectionOfFolded(
          foldGoal([...events, event])
        );
        if (!next) {
          throw new GoalError(
            "goal mutation lost its durable snapshot",
            "GOAL_STATE_CORRUPT"
          );
        }
        this.states.set(sessionId, next);
        this.hydrated.add(sessionId);
        this.setActivation(sessionId, plan.activation);
        this.applyAwaitingAgent(sessionId, plan.activation);
        return { change, view: this.view(next, plan.activation) };
      },
      ...args
    );
    this.emitChanged(
      sessionId,
      change.operation,
      goalChangeRef(change),
      view,
      ...args
    );
    return view;
  }

  /**
   * Read, validate, append and fold one clear tombstone inside the session's
   * append queue, including recovery of an already corrupt log.
   */
  private async mutateClear(
    sessionId: string,
    build: (events: SessionEvent[]) => {
      tombstone: GoalRef;
      clearedAt: number;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRef> {
    const { tombstone } = await this.sessionLog().runInAppendQueue(
      sessionId,
      async (append) => {
        const events = await this.history(sessionId, ...args);
        const plan = build(events);
        const change: GoalClearChange = {
          kind: "goal/change",
          version: GOAL_CHANGE_VERSION,
          operation: "clear",
          cleared: plan.tombstone,
          clearedAt: plan.clearedAt,
        };
        const event = await append(GOAL_CHANGE_EVENT, {
          ...change,
        } as Record<string, any>);
        const next = foldGoal([...events, event]);
        if (next.goal !== undefined) {
          throw new GoalError(
            "goal clear did not clear the goal",
            "GOAL_STATE_CORRUPT"
          );
        }
        this.states.set(sessionId, null);
        this.hydrated.add(sessionId);
        this.setActivation(sessionId, "disarmed");
        this.awaitingAgent.delete(sessionId);
        return { change, tombstone: plan.tombstone };
      },
      ...args
    );
    this.emitChanged(sessionId, "clear", { ...tombstone }, undefined, ...args);
    return { ...tombstone };
  }

  private applyAwaitingAgent(
    sessionId: string,
    activation: GoalActivation
  ): void {
    if (activation === "armed") {
      if (this.agentsRef && !this.agentsRef.getAgent(sessionId)) {
        this.awaitingAgent.add(sessionId);
      } else {
        this.awaitingAgent.delete(sessionId);
      }
    } else {
      this.awaitingAgent.delete(sessionId);
    }
  }

  private async hydrate(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<GoalProjection | null> {
    this.assertSessionId(sessionId);
    if (this.hydrated.has(sessionId)) {
      return this.states.get(sessionId) ?? null;
    }
    let events: readonly Pick<SessionEvent, "type" | "payload">[] = [];
    try {
      events = await this.sessionLog().history(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof SessionNotFoundError)) throw error;
    }
    const projection = this.projectionOfEvents(events);
    this.states.set(sessionId, projection);
    this.hydrated.add(sessionId);
    return projection;
  }

  private projectionOfEvents(
    events: readonly Pick<SessionEvent, "type" | "payload">[]
  ): GoalProjection | null {
    return this.projectionOfFolded(foldGoal(events));
  }

  private projectionOfFolded(
    folded: ReturnType<typeof foldGoal>
  ): GoalProjection | null {
    if (folded.goal === undefined) return null;
    if (folded.createdAt === undefined || folded.updatedAt === undefined) {
      throw new GoalError(
        "goal replay produced a snapshot without timestamps",
        "GOAL_STATE_CORRUPT"
      );
    }
    return {
      goal: folded.goal,
      roundsStarted: folded.roundsStarted,
      createdAt: folded.createdAt,
      updatedAt: folded.updatedAt,
    };
  }

  private expectCurrent(
    projection: GoalProjection | null,
    ref: GoalRef
  ): GoalProjection {
    if (projection === null) {
      throw new GoalError("no current goal", "GOAL_NOT_FOUND");
    }
    const current = projection.goal;
    if (ref?.id !== current.id || ref?.revision !== current.revision) {
      throw new GoalError(
        `stale goal ref "${ref?.id}" revision ${ref?.revision}; current is "${current.id}" revision ${current.revision}`,
        "GOAL_STALE_REVISION"
      );
    }
    return projection;
  }

  private nextMutationTime(projection: GoalProjection): number {
    return Math.max(Date.now(), projection.updatedAt);
  }

  private transitionError(
    goal: GoalSnapshot,
    operation: string,
    allowed: readonly GoalPhase[]
  ): GoalError {
    return new GoalError(
      `cannot ${operation} goal "${goal.id}" from phase "${goal.phase}"; expected ${allowed.join(
        " or "
      )}`,
      "GOAL_INVALID_TRANSITION"
    );
  }

  private view(
    projection: GoalProjection,
    activation: GoalActivation
  ): GoalView {
    return {
      ...projection.goal,
      roundsStarted: projection.roundsStarted,
      createdAt: projection.createdAt,
      updatedAt: projection.updatedAt,
      activation,
    };
  }

  private activationOf(sessionId: string): GoalActivation {
    return this.activations.get(sessionId) ?? "disarmed";
  }

  private setActivation(
    sessionId: string,
    activation: GoalActivation
  ): boolean {
    const changed = this.activationOf(sessionId) !== activation;
    this.activations.set(sessionId, activation);
    return changed;
  }

  private onSessionEvent(event: SessionEvent): void {
    if (!event?.sessionId) return;
    if (event.type === GOAL_CHANGE_EVENT) {
      this.hydrated.delete(event.sessionId);
      return;
    }
    if (
      event.type === "user/message" &&
      event.payload?.source?.kind === "goal"
    ) {
      this.hydrated.delete(event.sessionId);
    }
  }

  private emitChanged(
    sessionId: string,
    operation: string,
    ref: GoalRef,
    goal: GoalView | undefined,
    ...args: MaybeContextualArg<any>[]
  ): void {
    const bus = this.busService();
    if (!bus) return;
    void bus
      .dispatch(
        GOAL_CHANGED_EVENT,
        { sessionId, operation, ref, ...(goal ? { goal } : {}) },
        ...args
      )
      .catch(() => undefined);
  }

  private emitActivation(
    sessionId: string,
    activation: GoalActivation,
    ...args: MaybeContextualArg<any>[]
  ): void {
    const bus = this.busService();
    if (!bus) return;
    void bus
      .dispatch(
        GOAL_ACTIVATION_EVENT,
        { sessionId, activation },
        ...args
      )
      .catch(() => undefined);
  }

  private async history(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<SessionEvent[]> {
    try {
      return await this.sessionLog().history(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) return [];
      throw error;
    }
  }

  private assertSessionId(sessionId: string): void {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError("Goal requires a session id", "GoalConfigError", 400);
    }
  }

  private sessionLog(): SessionLogService {
    const sessions = this.sessionsRef ?? this.injectedSessions;
    if (!sessions) {
      throw new GoalError(
        "goal service requires the harness session log",
        "GOAL_STATE_CORRUPT"
      );
    }
    return sessions;
  }

  private busService(): EventBus | undefined {
    return this.busRef ?? this.injectedBus;
  }
}
