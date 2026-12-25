import type { MaybeContextualArg } from "@decaf-ts/core";
import {
  InteractionCancelledError,
  InteractionDelegatedError,
  QuestionUnavailableError,
} from "../interaction/errors";
import type { InteractionService } from "../interaction/InteractionService";
import type { InteractionQuestion } from "../interaction/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../tools/Tool";
import type { ToolRegistry } from "../tools/ToolRegistry";
import { PlanModeError } from "./errors";
import type { PlanModeService } from "./PlanModeService";
import {
  EXIT_PLAN_MODE,
  PLAN_APPROVE_LABEL,
  PLAN_KEEP_PLANNING_LABEL,
  PLAN_REVIEW_ID,
  type PlanModeErrorCode,
} from "./types";

const EXIT_DESCRIPTION =
  "Use only in plan mode. Present your completed plan for the user's review and, on approval, leave plan mode. " +
  "The user may approve (plan mode exits and you carry out the plan from your next step) or keep planning " +
  "(their feedback returns in the tool result; revise the plan and present it again).";

const PLAN_HEADING = /^#\s+\S/;

function planFailure(code: PlanModeErrorCode | string, message: string): ToolOutput {
  return {
    content: message,
    isError: true,
    error: { name: "PlanModeError", code, message },
  };
}

/**
 * @description Model-facing reviewed exit from plan mode
 * @summary Decaf tool `exit_plan_mode`. It refuses to run outside plan mode,
 * requires a markdown plan that starts with a `#` heading, and opens a durable
 * ask-user review interaction whose labels are {@link PLAN_APPROVE_LABEL} and
 * {@link PLAN_KEEP_PLANNING_LABEL}. Only a clean single `Approve` selection
 * leaves plan mode; anything else (keep planning, custom feedback alongside
 * approve, multiple selections) returns a `PLAN_REVISION_REQUESTED` failure so
 * the model revises and presents again. A timeout or server stop returns
 * `PLAN_REVIEW_INTERRUPTED` with its own text. With no surface that can answer
 * (headless, SDK, ACP) it returns `PLAN_REVIEW_UNAVAILABLE` at once and plan mode
 * stays on: an unreviewed plan is never carried out. A delegated sub-agent gets
 * `DELEGATED_CALLER`.
 * @class ExitPlanModeTool
 * @category Plan
 * @extends {Tool}
 */
export class ExitPlanModeTool extends Tool {
  readonly name = EXIT_PLAN_MODE;
  readonly description = EXIT_DESCRIPTION;
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      plan: {
        type: "string",
        description:
          "The complete plan, as markdown, starting with a # heading that names it.",
      },
    },
    required: ["plan"],
    additionalProperties: false,
  };
  override readonly requiresApproval = false;

  constructor(
    private readonly planMode: PlanModeService,
    private readonly interactions?: InteractionService
  ) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput | string> {
    const plan = typeof args?.plan === "string" ? args.plan : "";
    const state = await this.planMode.get(context.sessionId, ...ctxArgs);
    if (!state.active) {
      return planFailure(
        "PLAN_NOT_ACTIVE",
        `${EXIT_PLAN_MODE} is only available in plan mode`
      );
    }
    if (!PLAN_HEADING.test(plan.trim())) {
      return planFailure(
        "PLAN_INVALID",
        `${EXIT_PLAN_MODE} requires a non-empty markdown plan starting with a # heading`
      );
    }
    const interactions = this.interactions;
    if (!interactions) {
      return planFailure(
        "PLAN_REVIEW_UNAVAILABLE",
        "no user-questions channel is available to review the plan; leave plan mode directly instead"
      );
    }

    const question: InteractionQuestion = {
      id: PLAN_REVIEW_ID,
      header: "Plan review",
      question: `Approve this plan and leave plan mode?\n\n${plan}`,
      options: [
        {
          label: PLAN_APPROVE_LABEL,
          description:
            "Leave plan mode; the plan is carried out from the next step.",
        },
        {
          label: PLAN_KEEP_PLANNING_LABEL,
          description: "Stay in plan mode; feedback goes back to the model.",
        },
      ],
    };

    let result: { answers: Array<{ id?: string; selected: string[]; custom?: string }> };
    try {
      result = await interactions.askQuestions(
        context.sessionId,
        [question],
        context.signal ? { signal: context.signal } : {},
        ...ctxArgs
      );
    } catch (error: unknown) {
      if (error instanceof InteractionDelegatedError) {
        return {
          content: error.message,
          isError: true,
          error: {
            name: "UserQuestionError",
            code: "DELEGATED_CALLER",
            message: error.message,
          },
        };
      }
      if (error instanceof QuestionUnavailableError) {
        return planFailure(
          "PLAN_REVIEW_UNAVAILABLE",
          "Nobody can review the plan in this run: no user interface is attached. Plan mode remains active, so carry out nothing. Do not present the plan again: give the complete plan as your final answer and say what you assumed."
        );
      }
      if (error instanceof InteractionCancelledError) {
        if (context.signal?.aborted) throw error;
        if (error.reason === "timed_out") {
          return planFailure(
            "PLAN_REVIEW_INTERRUPTED",
            "The plan review timed out; plan mode remains active. Present the plan again."
          );
        }
        if (error.reason === "stopped") {
          return planFailure(
            "PLAN_REVIEW_INTERRUPTED",
            "The server stopped before the plan review was answered; plan mode remains active. Present the plan again."
          );
        }
        return {
          content:
            "The user dismissed the plan review to reply in their own words; plan mode remains active.",
          meta: { approved: false, dismissed: true },
        };
      }
      throw error;
    }

    const answer =
      result.answers.find((entry) => entry.id === PLAN_REVIEW_ID) ??
      result.answers[0];
    const approved =
      answer?.selected.length === 1 &&
      answer.selected[0] === PLAN_APPROVE_LABEL &&
      answer.custom === undefined;
    if (approved) {
      await this.planMode.exit(context.sessionId, ...ctxArgs);
      return {
        content:
          "Plan approved — plan mode exited; carry out the plan starting with your next step.",
        meta: { approved: true },
      };
    }

    const feedback = answer?.custom ?? "";
    const message =
      feedback === ""
        ? "The user chose to keep planning; revise the plan and present it again."
        : `The user chose to keep planning; their feedback: ${feedback}`;
    return planFailure("PLAN_REVISION_REQUESTED", message);
  }
}

/**
 * @description Dependencies for {@link registerPlanModeTools}
 * @interface PlanModeToolsDependencies
 * @category Plan
 */
export interface PlanModeToolsDependencies {
  /** Plan state and prompt seam the exit tool reads. */
  planMode: PlanModeService;
  /** Review interaction channel; omit to make the reviewed exit fail closed. */
  interactions?: InteractionService;
}

/**
 * @description Register the plan-mode tools on a registry
 * @summary Installs `exit_plan_mode`. Returns the registry's own idempotent
 * disposer so a bundle can collect it through `effect(...)`.
 * @param {ToolRegistry} registry - the target registry.
 * @param {PlanModeToolsDependencies} dependencies - the plan service and review channel.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {function(): void} the registration disposer.
 * @function registerPlanModeTools
 * @category Plan
 */
export function registerPlanModeTools(
  registry: ToolRegistry,
  dependencies: PlanModeToolsDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  if (!dependencies?.planMode) {
    throw new PlanModeError(
      "registerPlanModeTools requires the plan mode service",
      "PLAN_STATE_UNAVAILABLE"
    );
  }
  return registry.register(
    new ExitPlanModeTool(dependencies.planMode, dependencies.interactions),
    ...args
  );
}
