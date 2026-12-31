import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import type {
  AgentLoopService,
  AgentTurnOptions,
} from "../agent/AgentLoopService";
import {
  SESSION_EVENT_CHANNEL,
  type EventBus,
} from "../events/EventBus";
import { SESSION_LIVE_CHANNEL } from "../session/liveState";
import type { SessionLogService } from "../session/SessionLogService";
import { WORKSPACE_SESSION_ARCHIVED_CHANNEL } from "../workspace/WorkspaceRegistry";
import type { GoalService } from "./GoalService";
import {
  GOAL_CHANGED_EVENT,
  type GoalChanged,
  type GoalRound,
  type GoalView,
} from "./types";

export interface GoalRoundDriverDependencies {
  goals?: GoalService;
  agents?: AgentLoopService;
  /** Session log that tells whether a turn of the conversation runs. */
  sessions?: Pick<SessionLogService, "isTurnRunning" | "cancelRunningTurns"> &
    Partial<Pick<SessionLogService, "isClosing">>;
  /** Event bus whose goal changes and turn events wake the driver. */
  bus?: EventBus;
  /** Whether the Workspace registry lists a session as archived. */
  isArchived?: (sessionId: string) => boolean | Promise<boolean>;
  /** Whether some talk or card the conversation asked can still move by itself. */
  waitsForAgents?: (sessionId: string) => Promise<boolean>;
}

export interface GoalRoundRunOptions {
  /** Hard safety ceiling on rounds this call may execute. */
  maxRounds?: number;
  /** Per-turn agent options (model, LLM, limits, signal). */
  turn?: AgentTurnOptions;
}

export interface GoalRunResult {
  rounds: number;
  goal?: GoalView;
}

type RoundOutcome =
  | "continue"
  | "stale"
  | "yield"
  | "stopped"
  | "disarmed"
  | "error";

interface DriverState {
  requested: boolean;
  pumping: boolean;
  activeRound?: {
    goalId: string;
    revision: number;
    round: number;
    messageId: string;
    turnId?: string;
  };
}

/**
 * Continuation driver for an armed goal: one serialized driver per session.
 *
 * A goal change (create, resume, edit) and a turn ending wake the driver. It
 * reserves one round through {@link GoalService.nextRound}, runs it on the
 * agent loop, and stops when the goal leaves the active/armed state, makes no
 * round progress, reaches its configured cap (blocked by the goal service with
 * a `round-limit` reason), a round ends on max tokens (disarmed), a round
 * fails (disarmed, active kept), or a human turn is running (the next round
 * waits for idle). A cancelled round pauses the goal unless the goal revision
 * moved (an edit continues the new revision). A round ending on `max-steps`
 * continues to the next round. A cancelled or failed turn that is not the
 * driver's own disarms the goal, and archiving the session pauses an active
 * goal and blocks further rounds.
 *
 * {@link run} stays available for an explicit pull loop over the same
 * per-session queue.
 */
@service("harness-goal-round-driver")
export class GoalRoundDriverService extends Service {
  @service("harness-goals")
  protected injectedGoals!: GoalService;

  @service("harness-agents")
  protected injectedAgents!: AgentLoopService;

  private goalsRef?: GoalService;
  private agentsRef?: AgentLoopService;
  private sessionsRef?: GoalRoundDriverDependencies["sessions"];
  private busRef?: EventBus;
  private isArchivedRef?: (sessionId: string) => boolean | Promise<boolean>;
  private waitsForAgentsRef?: (sessionId: string) => Promise<boolean>;
  private readonly drivers = new Map<string, DriverState>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly disposers: Array<() => void> = [];
  private auto = false;
  private stopping = false;

  constructor() {
    super();
  }

  initialize(
    deps: GoalRoundDriverDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.disposeSubscriptions();
    this.stopping = false;
    if (deps.goals) this.goalsRef = deps.goals;
    if (deps.agents) this.agentsRef = deps.agents;
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.bus) this.busRef = deps.bus;
    if (deps.isArchived) this.isArchivedRef = deps.isArchived;
    if (deps.waitsForAgents) this.waitsForAgentsRef = deps.waitsForAgents;
    this.auto = Boolean(
      this.goalsRef && this.agentsRef && this.sessionsRef && this.busRef
    );
    if (this.auto && this.busRef) {
      const bus = this.busRef;
      this.disposers.push(
        bus.register<GoalChanged>(
          GOAL_CHANGED_EVENT,
          "emit",
          (payload) => this.onGoalChanged(payload),
          ...args
        ),
        bus.register<{ type?: string; sessionId?: string; payload?: Record<string, any> }>(
          SESSION_EVENT_CHANNEL,
          "emit",
          (event) => {
            if (
              event?.type === "turn/start" ||
              event?.type === "turn/end"
            ) {
              this.onSessionEvent(event);
            }
            if (event?.type === "turn/end" && event.sessionId) {
              this.requestDrive(event.sessionId);
            }
          },
          ...args
        ),
        bus.register<{ sessionId?: string }>(
          SESSION_LIVE_CHANNEL,
          "emit",
          (change) => {
            if (change?.sessionId) this.requestDrive(change.sessionId);
          },
          ...args
        ),
        bus.register<{ sessionId?: string }>(
          WORKSPACE_SESSION_ARCHIVED_CHANNEL,
          "parallel",
          (payload) => {
            if (payload?.sessionId) this.onSessionArchived(payload.sessionId);
          },
          ...args
        )
      );
    }
    log.info("Initialized harness goal-round driver", { auto: this.auto });
    return () => {
      this.stopping = true;
      this.disposeSubscriptions();
      this.drivers.clear();
      this.goalsRef = undefined;
      this.agentsRef = undefined;
      this.sessionsRef = undefined;
      this.busRef = undefined;
      this.isArchivedRef = undefined;
      this.waitsForAgentsRef = undefined;
      this.auto = false;
    };
  }

  async run(
    sessionId: string,
    options: GoalRoundRunOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GoalRunResult> {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError(
        "Goal round driver requires a session id",
        "GoalConfigError",
        400
      );
    }
    const maxRounds = options.maxRounds;
    if (
      maxRounds !== undefined &&
      (!Number.isSafeInteger(maxRounds) || maxRounds < 1)
    ) {
      throw new HarnessError(
        "maxRounds must be a positive safe integer",
        "GoalConfigError",
        400
      );
    }
    return this.serialize(sessionId, async () => {
      const goals = this.goalsService();
      let rounds = 0;
      while (maxRounds === undefined || rounds < maxRounds) {
        if (this.stopping) break;
        if (await this.archived(sessionId)) break;
        const next = await goals.nextRound(sessionId, ...args);
        if (next === undefined) break;
        const outcome = await this.runRound(
          sessionId,
          next,
          options.turn ?? {},
          ...args
        );
        rounds += 1;
        if (outcome === "stale") continue;
        if (outcome !== "continue") break;
        const after = await goals.get(sessionId, ...args);
        if (
          after === undefined ||
          after.phase !== "active" ||
          after.activation !== "armed"
        ) {
          break;
        }
        if (after.roundsStarted <= next.goal.roundsStarted) break;
      }
      return {
        rounds,
        goal: await goals.get(sessionId, ...args),
      };
    });
  }

  private onGoalChanged(payload: GoalChanged | undefined): void {
    const sessionId = payload?.sessionId;
    if (!sessionId) return;
    if (payload.operation === "pause") {
      const round = this.drivers.get(sessionId)?.activeRound;
      if (round && this.sessionsRef) {
        // A host pause aborts the live round of its exact goal revision.
        try {
          this.sessionsRef.cancelRunningTurns(
            sessionId,
            "goal paused",
            round.messageId
          );
        } catch {
          // The round may have settled meanwhile; the paused goal still stops the loop.
        }
      }
    }
    this.requestDrive(sessionId);
  }

  /**
   * Correlate the driver's own round with its turn and disarm on a foreign
   * cancelled, failed or max-tokens turn, as the reference does.
   */
  private onSessionEvent(event: {
    type?: string;
    sessionId?: string;
    payload?: Record<string, any>;
  }): void {
    const sessionId = event.sessionId;
    if (!sessionId) return;
    const round = this.drivers.get(sessionId)?.activeRound;
    if (event.type === "turn/start") {
      if (
        round &&
        event.payload?.["inputId"] === round.messageId &&
        typeof event.payload?.["turnId"] === "string"
      ) {
        round.turnId = event.payload["turnId"];
      }
      return;
    }
    if (event.type !== "turn/end") return;
    const own = Boolean(
      round?.turnId && event.payload?.["turnId"] === round.turnId
    );
    if (own) return;
    const status = event.payload?.["status"];
    const reason = event.payload?.["finishReason"];
    if (
      status === "cancelled" ||
      status === "failed" ||
      reason === "aborted" ||
      reason === "error" ||
      reason === "max-tokens"
    ) {
      void this.goalsService()
        .disarm(sessionId)
        .catch(() => undefined);
    }
  }

  /** Archiving pauses an active goal and stops any further round from starting. */
  private onSessionArchived(sessionId: string): void {
    void (async () => {
      try {
        const goal = await this.goalsService().getFresh(sessionId);
        if (goal?.phase !== "active") return;
        await this.goalsService().pause(sessionId, {
          id: goal.id,
          revision: goal.revision,
        });
      } catch {
        // The goal may already be paused, cleared or corrupt.
      }
    })();
    this.requestDrive(sessionId);
  }

  /** Queue one automatic drive pass for the session, coalescing repeated triggers. */
  private requestDrive(sessionId: string): void {
    if (!this.auto || this.stopping || this.sessionsRef?.isClosing?.()) return;
    const state = this.stateFor(sessionId);
    state.requested = true;
    if (state.pumping) return;
    void this.pump(sessionId);
  }

  private async pump(sessionId: string): Promise<void> {
    const state = this.stateFor(sessionId);
    if (state.pumping) return;
    state.pumping = true;
    const { log } = this.logCtx(withHarnessContext([]), this.pump);
    try {
      while (state.requested && !this.stopping) {
        state.requested = false;
        await this.serialize(sessionId, () => this.drive(sessionId));
      }
    } catch (error: unknown) {
      log.warn(`Goal round driver failed for session "${sessionId}"`, error);
      await this.goalsService().disarm(sessionId).catch(() => undefined);
    } finally {
      state.pumping = false;
      if (state.requested && !this.stopping) void this.pump(sessionId);
    }
  }

  /** Runs rounds at idle until the goal stops, yields to a running turn or needs no round. */
  private async drive(sessionId: string): Promise<void> {
    const goals = this.goalsService();
    while (!this.stopping) {
      if (await this.archived(sessionId)) return;
      if (this.turnRunning(sessionId)) return;
      if (await this.waitsForAgents(sessionId)) return;
      const goal = await goals.get(sessionId);
      if (
        goal === undefined ||
        goal.phase !== "active" ||
        goal.activation !== "armed"
      ) {
        return;
      }
      if (goal.roundsStarted >= goal.maxGoalRounds) {
        // nextRound records the round-limit block and returns no round.
        await goals.nextRound(sessionId);
        return;
      }
      const next = await goals.nextRound(sessionId);
      if (next === undefined) return;
      const outcome = await this.runRound(sessionId, next, {});
      if (outcome === "stale") continue;
      if (outcome !== "continue") return;
      // Let the settled turn, queued human work and goal events settle first.
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (this.turnRunning(sessionId)) return;
      if (await this.waitsForAgents(sessionId)) return;
    }
  }

  /** Runs one reserved round and classifies where the goal stands afterwards. */
  private async runRound(
    sessionId: string,
    next: GoalRound,
    turnOptions: AgentTurnOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<RoundOutcome> {
    const goals = this.goalsService();
    const agents = this.agentsService();
    const state = this.stateFor(sessionId);
    const { log } = this.logCtx(withHarnessContext(args), this.runRound);
    state.activeRound = {
      goalId: next.goal.id,
      revision: next.goal.revision,
      round: next.round,
      messageId: next.message.id,
    };
    let turn: Awaited<ReturnType<AgentLoopService["runTurn"]>>;
    try {
      turn = await agents.runTurn(
        sessionId,
        {
          content: next.message.content,
          id: next.message.id,
          message: next.message as any,
        },
        {
          ...turnOptions,
          inputGuard: async () => {
            if (await this.archived(sessionId)) return false;
            const current = await goals.getFresh(sessionId, ...args);
            return (
              current !== undefined &&
              current.phase === "active" &&
              current.activation === "armed" &&
              current.id === next.goal.id &&
              current.revision === next.goal.revision &&
              current.roundsStarted === next.round - 1
            );
          },
        },
        ...args
      );
    } catch (error: unknown) {
      state.activeRound = undefined;
      // A failed round is never retried by itself; the goal stays active for a resume.
      await goals.disarm(sessionId, ...args).catch(() => undefined);
      log.warn(`Goal round ${next.round} of "${next.goal.id}" failed`, error);
      return "error";
    }
    state.activeRound = undefined;
    if (turn.cancelled) {
      // The server closes, nobody stopped the goal: it stays as it is for the restart.
      if (this.sessionsRef?.isClosing?.()) return "stopped";
      const current = await goals.get(sessionId, ...args);
      if (
        current === undefined ||
        current.phase !== "active" ||
        current.activation !== "armed"
      ) {
        return "stopped";
      }
      if (
        current.id !== next.goal.id ||
        current.revision !== next.goal.revision
      ) {
        return "stale";
      }
      // Cancellation of this exact round (Stop) pauses the goal; a resume bumps the revision.
      try {
        await goals.pause(
          sessionId,
          { id: current.id, revision: current.revision },
          ...args
        );
      } catch {
        // Already paused or changed meanwhile.
      }
      return "stopped";
    }
    if (turn.finishReason === "max-tokens") {
      await goals.disarm(sessionId, ...args).catch(() => undefined);
      return "disarmed";
    }
    const current = await goals.get(sessionId, ...args);
    if (
      current === undefined ||
      current.phase !== "active" ||
      current.activation !== "armed"
    ) {
      return "stopped";
    }
    if (
      current.id !== next.goal.id ||
      current.revision !== next.goal.revision
    ) {
      return "stale";
    }
    if (current.roundsStarted <= next.goal.roundsStarted) {
      return "stopped";
    }
    if (this.turnRunning(sessionId)) return "yield";
    return "continue";
  }

  private stateFor(sessionId: string): DriverState {
    const existing = this.drivers.get(sessionId);
    if (existing) return existing;
    const state: DriverState = { requested: false, pumping: false };
    this.drivers.set(sessionId, state);
    return state;
  }

  private turnRunning(sessionId: string): boolean {
    try {
      return this.sessionsRef?.isTurnRunning(sessionId) ?? false;
    } catch {
      return false;
    }
  }

  private async archived(sessionId: string): Promise<boolean> {
    try {
      return Boolean(await this.isArchivedRef?.(sessionId));
    } catch {
      return false;
    }
  }

  private async waitsForAgents(sessionId: string): Promise<boolean> {
    try {
      return Boolean(await this.waitsForAgentsRef?.(sessionId));
    } catch {
      return false;
    }
  }

  private serialize<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(sessionId) ?? Promise.resolve();
    const result = previous.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(sessionId, tail);
    void tail.finally(() => {
      if (this.queues.get(sessionId) === tail) this.queues.delete(sessionId);
    });
    return result;
  }

  /**
   * @description Forget the driver bookkeeping of one conversation
   * @summary Called when the conversation is deleted for good.
   * @param {string} sessionId - conversation whose driver state leaves.
   * @return {void}
   * @method
   * @memberOf GoalRoundDriverService
   */
  forgetSession(sessionId: string): void {
    this.drivers.delete(sessionId);
    this.queues.delete(sessionId);
  }

  private disposeSubscriptions(): void {
    while (this.disposers.length) {
      const dispose = this.disposers.pop();
      try {
        dispose?.();
      } catch {
        // Re-initialization replaces a stale registration.
      }
    }
  }

  private goalsService(): GoalService {
    const goals = this.goalsRef ?? this.injectedGoals;
    if (!goals) {
      throw new HarnessError(
        "goal round driver requires the goal service",
        "GoalConfigError",
        500
      );
    }
    return goals;
  }

  private agentsService(): AgentLoopService {
    const agents = this.agentsRef ?? this.injectedAgents;
    if (!agents) {
      throw new HarnessError(
        "goal round driver requires the agent loop service",
        "GoalConfigError",
        500
      );
    }
    return agents;
  }
}
