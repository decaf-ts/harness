import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../tools/Tool";
import type { ToolRegistry } from "../tools/ToolRegistry";
import {
  GoalToolError,
  completionAuthority,
  requireDirectHuman,
} from "./authority";
import { GoalError } from "./errors";
import type { GoalService } from "./GoalService";
import type { GoalRef, GoalView } from "./types";

export const GET_GOAL = "get_goal";
export const CREATE_GOAL = "create_goal";
export const UPDATE_GOAL = "update_goal";

export interface GoalToolConfig {
  blockedAfterConsecutiveRounds?: number;
}

interface ResolvedGoalToolConfig {
  blockedAfterConsecutiveRounds: number;
}

type UpdateAction = "edit" | "pause" | "resume" | "complete" | "blocked";

const UPDATE_ACTIONS: UpdateAction[] = [
  "edit",
  "pause",
  "resume",
  "complete",
  "blocked",
];

function resolveConfig(config: GoalToolConfig = {}): ResolvedGoalToolConfig {
  const blockedAfter = config.blockedAfterConsecutiveRounds ?? 3;
  if (!Number.isSafeInteger(blockedAfter) || blockedAfter < 1) {
    throw new HarnessError(
      "blockedAfterConsecutiveRounds must be a positive safe integer",
      "GoalConfigError",
      400
    );
  }
  return { blockedAfterConsecutiveRounds: blockedAfter };
}

function hasText(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

function hasRoundCap(value: number | undefined): value is number {
  return value !== undefined && value !== 0;
}

function parseRef(goalId: unknown, revision: unknown): GoalRef {
  if (
    typeof goalId !== "string" ||
    goalId.length === 0 ||
    goalId !== goalId.trim()
  ) {
    throw new GoalToolError(
      "goal_id must be a non-empty trimmed string",
      "GOAL_TOOL_INVALID_UPDATE",
      400
    );
  }
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    throw new GoalToolError(
      "revision must be a positive safe integer",
      "GOAL_TOOL_INVALID_UPDATE",
      400
    );
  }
  return { id: goalId, revision };
}

function fail(code: string, message: string): ToolOutput {
  return {
    content: message,
    isError: true,
    error: { name: "GoalToolError", code, message },
  };
}

function goalValue(goal: GoalView | undefined): Record<string, unknown> {
  if (goal === undefined) return { goal: null };
  return {
    goal: {
      id: goal.id,
      revision: goal.revision,
      objective: goal.objective,
      phase: goal.phase,
      roundsStarted: goal.roundsStarted,
      maxGoalRounds: goal.maxGoalRounds,
      ...(goal.blockedReason === undefined
        ? {}
        : {
            blockedReason: {
              code: goal.blockedReason.code,
              message: goal.blockedReason.message,
            },
          }),
    },
    activation: goal.activation,
  };
}

function renderGoal(value: Record<string, unknown>): ToolOutput {
  return { content: JSON.stringify(value), meta: value };
}

abstract class GoalTool extends Tool {
  protected readonly config: ResolvedGoalToolConfig;

  constructor(
    protected readonly goals: GoalService,
    config: GoalToolConfig = {}
  ) {
    super();
    this.config = resolveConfig(config);
  }

  protected async run(
    body: () => Promise<ToolOutput>
  ): Promise<ToolOutput> {
    try {
      return await body();
    } catch (error: unknown) {
      if (error instanceof GoalToolError || error instanceof GoalError) {
        return fail(error.reason, error.message);
      }
      throw error;
    }
  }
}

export class GetGoalTool extends GoalTool {
  readonly name = GET_GOAL;
  readonly description =
    "Read the current session goal, including the id and revision that update_goal requires.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {},
    additionalProperties: false,
  };

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () =>
      renderGoal(goalValue(await this.goals.get(context.sessionId, ...ctxArgs)))
    );
  }
}

export class CreateGoalTool extends GoalTool {
  readonly name = CREATE_GOAL;
  readonly description =
    "Create a persisted goal that keeps this session working across automatic continuation rounds. " +
    "Use it when the direct human request is a long-running objective, even if the user did not say " +
    '"goal"; not for single-turn work.';
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      objective: {
        type: "string",
        description:
          "The concrete completion objective inferred from the direct human request.",
      },
      max_goal_rounds: {
        type: "number",
        description:
          "Optional positive safe-integer limit on automatic continuation rounds.",
      },
    },
    required: ["objective"],
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () => {
      const authority = await this.goals.turnAuthority(
        context.sessionId,
        ...ctxArgs
      );
      requireDirectHuman(authority);
      const goal = await this.goals.create(
        context.sessionId,
        {
          objective: args?.objective,
          ...(typeof args?.max_goal_rounds === "number"
            ? { maxGoalRounds: args.max_goal_rounds }
            : {}),
        },
        ...ctxArgs
      );
      return renderGoal(goalValue(goal));
    });
  }
}

export class UpdateGoalTool extends GoalTool {
  readonly name = UPDATE_GOAL;
  readonly description = "Update the current goal.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      goal_id: {
        type: "string",
        description: "Exact id returned by get_goal.",
      },
      revision: {
        type: "number",
        description:
          "Exact positive revision returned by get_goal.",
      },
      action: {
        type: "string",
        enum: UPDATE_ACTIONS,
        description:
          "edit, pause, and resume require a direct top-level human request. complete and blocked are " +
          "also allowed during an automatic continuation of this goal; blocked is rejected before the " +
          "configured minimum round count.",
      },
      objective: {
        type: "string",
        description: "Replacement objective; valid only with action edit.",
      },
      max_goal_rounds: {
        type: "number",
        description: "Replacement cap; valid only with action edit.",
      },
      blocked_reason: {
        type: "string",
        description:
          "Required only with action blocked: the concrete condition that persisted across rounds " +
          "and blocks progress.",
      },
    },
    required: ["goal_id", "revision", "action"],
    additionalProperties: false,
  };

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    return this.run(async () => {
      const action = args?.action as UpdateAction;
      if (!UPDATE_ACTIONS.includes(action)) {
        throw new GoalToolError(
          `action must be one of ${UPDATE_ACTIONS.join(", ")}`,
          "GOAL_TOOL_INVALID_UPDATE",
          400
        );
      }
      const ref = parseRef(args.goal_id, args.revision);
      const authority = await this.goals.turnAuthority(
        context.sessionId,
        ...ctxArgs
      );

      if (action === "edit" || action === "pause") {
        requireDirectHuman(authority);
        if (action === "edit") {
          const goal = await this.goals.edit(
            context.sessionId,
            ref,
            {
              ...(hasText(args.objective)
                ? { objective: args.objective }
                : {}),
              ...(hasRoundCap(args.max_goal_rounds)
                ? { maxGoalRounds: args.max_goal_rounds }
                : {}),
            },
            ...ctxArgs
          );
          return renderGoal(goalValue(goal));
        }
        const goal = await this.goals.pause(context.sessionId, ref, ...ctxArgs);
        return renderGoal(goalValue(goal));
      }

      if (action === "resume") {
        requireDirectHuman(authority);
        const current = await this.goals.get(context.sessionId, ...ctxArgs);
        if (
          current?.id === ref.id &&
          current.revision === ref.revision &&
          current.phase === "paused"
        ) {
          throw new GoalToolError(
            "the model cannot resume a paused goal; the user must resume it",
            "GOAL_TOOL_RESUME_PAUSED"
          );
        }
        const goal = await this.goals.resume(context.sessionId, ref, ...ctxArgs);
        return renderGoal(goalValue(goal));
      }

      const current = await this.goals.get(context.sessionId, ...ctxArgs);
      if (current === undefined) {
        throw new GoalError("no current goal", "GOAL_NOT_FOUND");
      }
      const granted = completionAuthority(authority, current);

      if (action === "complete") {
        const goal = await this.goals.complete(
          context.sessionId,
          ref,
          ...ctxArgs
        );
        return renderGoal(goalValue(goal));
      }

      const blockedReason = args?.blocked_reason;
      if (typeof blockedReason !== "string" || blockedReason.trim().length === 0) {
        throw new GoalToolError(
          "blocked_reason is required with action blocked",
          "GOAL_TOOL_INVALID_UPDATE",
          400
        );
      }
      if (
        granted.kind === "goal-round" &&
        current.roundsStarted < this.config.blockedAfterConsecutiveRounds
      ) {
        throw new GoalToolError(
          `blocked requires at least ${this.config.blockedAfterConsecutiveRounds} consecutive goal rounds; ` +
            `current round is ${current.roundsStarted}`,
          "GOAL_TOOL_BLOCK_THRESHOLD"
        );
      }
      const goal = await this.goals.block(
        context.sessionId,
        ref,
        { code: "model-reported", message: blockedReason },
        ...ctxArgs
      );
      return renderGoal(goalValue(goal));
    });
  }
}

export interface GoalToolsDependencies {
  goals: GoalService;
  config?: GoalToolConfig;
}

/** Register the model-facing goal tools on a registry. */
export function registerGoalTools(
  registry: ToolRegistry,
  dependencies: GoalToolsDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  if (!dependencies?.goals) {
    throw new HarnessError(
      "registerGoalTools requires the goal service",
      "GoalConfigError",
      400
    );
  }
  const disposers = [
    registry.register(new GetGoalTool(dependencies.goals, dependencies.config), ...args),
    registry.register(
      new CreateGoalTool(dependencies.goals, dependencies.config),
      ...args
    ),
    registry.register(
      new UpdateGoalTool(dependencies.goals, dependencies.config),
      ...args
    ),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
