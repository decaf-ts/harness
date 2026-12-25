import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import type {
  AgentLoopService,
  AgentTurnOptions,
} from "../agent/AgentLoopService";
import type { GoalService } from "./GoalService";
import type { GoalView } from "./types";

export interface GoalRoundDriverDependencies {
  goals?: GoalService;
  agents?: AgentLoopService;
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

/**
 * Pull-based continuation driver for an armed goal.
 *
 * Each iteration reserves one round through {@link GoalService.nextRound},
 * executes it through the agent loop, and stops when the goal leaves the
 * active/armed state, makes no round progress, or reaches its configured cap.
 * The cap is enforced by the goal service, which blocks an exhausted goal with
 * a `round-limit` reason.
 */
@service("harness-goal-round-driver")
export class GoalRoundDriverService extends Service {
  @service("harness-goals")
  protected injectedGoals!: GoalService;

  @service("harness-agents")
  protected injectedAgents!: AgentLoopService;

  private goalsRef?: GoalService;
  private agentsRef?: AgentLoopService;

  constructor() {
    super();
  }

  initialize(
    deps: GoalRoundDriverDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (deps.goals) this.goalsRef = deps.goals;
    if (deps.agents) this.agentsRef = deps.agents;
    log.info("Initialized harness goal-round driver");
    return () => {
      this.goalsRef = undefined;
      this.agentsRef = undefined;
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
    const goals = this.goalsService();
    const agents = this.agentsService();
    let rounds = 0;
    while (maxRounds === undefined || rounds < maxRounds) {
      const next = await goals.nextRound(sessionId, ...args);
      if (next === undefined) break;
      let turn: Awaited<ReturnType<AgentLoopService["runTurn"]>>;
      try {
        turn = await agents.runTurn(
          sessionId,
          {
            content: next.message.content,
            id: next.message.id,
            message: next.message,
          },
          options.turn ?? {},
          ...args
        );
      } catch (error: unknown) {
        await goals.disarm(sessionId, ...args).catch(() => undefined);
        throw error;
      }
      rounds += 1;
      // Stopped by the user: the goal waits for a resume.
      if (turn.cancelled) break;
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
