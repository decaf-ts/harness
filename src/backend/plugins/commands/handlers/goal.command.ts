import { describeError } from "../../../../shared/errors";
import type { CommandInvocation, CommandResult } from "../types";
import { GoalError } from "../../../core/goal/errors";
import type {
  GoalPhase,
  GoalRef,
  GoalView,
} from "../../../core/goal/types";

/**
 * @description Usage line shown when the goal grammar needs a correction
 * @const GOAL_USAGE
 * @category Commands
 */
export const GOAL_USAGE =
  "Usage: /goal [<objective>|clear|edit <objective>|pause|resume]";

/**
 * @description Parsed `/goal` grammar branch
 * @typedef GoalCommand
 * @category Commands
 */
export type GoalCommand =
  | { readonly kind: "show" }
  | { readonly kind: "create"; readonly objective: string }
  | { readonly kind: "edit"; readonly objective: string }
  | { readonly kind: "invalid-edit" }
  | { readonly kind: "pause" }
  | { readonly kind: "resume" }
  | { readonly kind: "clear" };

/**
 * @description Parse only the grammar owned by `/goal`
 * @summary Control words count only when they are the whole trimmed input;
 * arbitrary other input is an objective. `edit` alone is an invalid edit and
 * `edit <objective>` requires the whitespace separator.
 * @param {string} rawInput - exact input after the command name.
 * @return {GoalCommand} the parsed branch.
 * @function parseGoalCommand
 * @category Commands
 */
export function parseGoalCommand(rawInput: string): GoalCommand {
  const input = rawInput.trim();
  if (input.length === 0) return { kind: "show" };
  const control = input.toLowerCase();
  if (control === "clear") return { kind: "clear" };
  if (control === "pause") return { kind: "pause" };
  if (control === "resume") return { kind: "resume" };
  if (control === "edit") return { kind: "invalid-edit" };
  if (/^edit(?=\s)/iu.test(input)) {
    return { kind: "edit", objective: input.slice(4).trim() };
  }
  return { kind: "create", objective: input };
}

function phaseLabel(phase: GoalPhase): string {
  switch (phase) {
    case "active":
      return "active";
    case "paused":
      return "paused";
    case "blocked":
      return "blocked";
    case "complete":
      return "complete";
    default:
      throw new TypeError(`unknown goal phase: ${String(phase)}`);
  }
}

function commandHint(goal: GoalView): string {
  if (goal.phase === "active") {
    return goal.activation === "armed"
      ? "/goal edit <objective>, /goal pause, /goal clear"
      : "/goal edit <objective>, /goal resume, /goal clear";
  }
  switch (goal.phase) {
    case "paused":
    case "blocked":
      return "/goal edit <objective>, /goal resume, /goal clear";
    case "complete":
      return "/goal <objective>, /goal clear";
    default:
      return "";
  }
}

function renderGoal(title: string, goal: GoalView): CommandResult {
  const reason = goal.phase === "blocked" ? goal.blockedReason : undefined;
  const blocker =
    reason === undefined ? [] : [`Blocker: ${reason.code}: ${reason.message}`];
  return {
    kind: "success",
    text: [
      title,
      `Status: ${phaseLabel(goal.phase)}`,
      ...blocker,
      `Objective: ${goal.objective}`,
      `Rounds: ${goal.roundsStarted}/${goal.maxGoalRounds}`,
      `Activation: ${goal.activation}`,
      "",
      `Commands: ${commandHint(goal)}`,
    ].join("\n"),
  };
}

function goalRef(goal: GoalView): GoalRef {
  return { id: goal.id, revision: goal.revision };
}

function missingGoal(action: string): CommandResult {
  return {
    kind: "error",
    text: `No goal is currently set; /goal ${action} requires one. ${GOAL_USAGE}`,
  };
}

/**
 * @description Session goal operations the `/goal` handler depends on
 * @interface GoalCommandGoals
 * @category Commands
 */
export interface GoalCommandGoals {
  get(sessionId: string, ...args: any[]): Promise<GoalView | undefined>;
  create(
    sessionId: string,
    request: { objective: string },
    ...args: any[]
  ): Promise<GoalView>;
  edit(
    sessionId: string,
    ref: GoalRef,
    request: { objective: string },
    ...args: any[]
  ): Promise<GoalView>;
  pause(sessionId: string, ref: GoalRef, ...args: any[]): Promise<GoalView>;
  resume(sessionId: string, ref: GoalRef, ...args: any[]): Promise<GoalView>;
  clear(sessionId: string, ref: GoalRef, ...args: any[]): Promise<GoalRef>;
  /** Recover a corrupt log with a clear tombstone when supported. */
  clearCorrupt?(sessionId: string, ...args: any[]): Promise<GoalRef>;
}

/**
 * @description Attachment operations the `/goal` handler depends on
 * @interface GoalCommandAttachments
 * @category Commands
 */
export interface GoalCommandAttachments {
  get(id: string, ...args: any[]): Promise<unknown>;
  composeUserMessage(
    input: { text?: string; attachmentIds: readonly string[]; id?: string },
    ...args: any[]
  ): Promise<Record<string, any>>;
}

/**
 * @description Collaborators of {@link createGoalCommandHandler}
 * @interface GoalCommandDependencies
 * @category Commands
 */
export interface GoalCommandDependencies {
  goals: GoalCommandGoals;
  sessions?: {
    append(
      sessionId: string,
      type: string,
      payload: Record<string, any>,
      ...args: any[]
    ): Promise<unknown>;
  };
  attachments?: GoalCommandAttachments;
  context?: unknown;
}

function callArgs(context: unknown): any[] {
  return context === undefined ? [] : [context];
}

/**
 * @description Build the `/goal` command handler over {@link GoalService}
 * @summary Implements the dsh grammar: bare shows the goal or usage, an
 * objective creates, `edit` edits, and `pause`/`resume`/`clear` call the goal
 * service. Attachments are admitted only for create or edit: their ids are
 * checked before any mutation and one `user/message` composed by
 * `AttachmentService.composeUserMessage` is appended afterwards. A `GoalError`
 * other than a corrupt state becomes an error result without ids or revisions;
 * a corrupt state is rethrown, except `/goal clear`, which calls the optional
 * `clearCorrupt` recovery when the goal surface provides it.
 * @param {GoalCommandDependencies} deps - goal, session and attachment collaborators.
 * @return {function(CommandInvocation): Promise<CommandResult>} the handler.
 * @function createGoalCommandHandler
 * @category Commands
 */
export function createGoalCommandHandler(
  deps: GoalCommandDependencies
): (invocation: CommandInvocation) => Promise<CommandResult> {
  return async (invocation) => {
    const sessionId = invocation.sessionId;
    if (!sessionId) {
      return { kind: "error", text: "The goal command requires a session." };
    }
    const args = callArgs(deps.context);
    const command = parseGoalCommand(invocation.rawInput);
    const attachmentIds = invocation.attachments.map((entry) => entry.id);
    if (
      attachmentIds.length > 0 &&
      command.kind !== "create" &&
      command.kind !== "edit"
    ) {
      return {
        kind: "error",
        text: "Attachments only accompany a goal objective: /goal <objective> or /goal edit <objective>.",
      };
    }
    if (attachmentIds.length > 0) {
      if (!deps.attachments) {
        return {
          kind: "error",
          text: "Attachments are unavailable for the goal objective.",
        };
      }
      for (const id of attachmentIds) {
        try {
          await deps.attachments.get(id, ...args);
        } catch (error: unknown) {
          return {
            kind: "error",
            text: describeError(error),
          };
        }
      }
    }
    const submitObjectiveAttachments = async (): Promise<void> => {
      if (attachmentIds.length === 0) return;
      if (!deps.attachments || !deps.sessions) return;
      const message = await deps.attachments.composeUserMessage(
        {
          attachmentIds,
          text: "Reference attachments for the goal objective.",
        },
        ...args
      );
      await deps.sessions.append(sessionId, "user/message", message, ...args);
    };
    try {
      let current: GoalView | undefined;
      let corruptCleared = false;
      try {
        current = await deps.goals.get(sessionId, ...args);
      } catch (error: unknown) {
        if (
          command.kind === "clear" &&
          error instanceof GoalError &&
          error.reason === "GOAL_STATE_CORRUPT" &&
          deps.goals.clearCorrupt
        ) {
          await deps.goals.clearCorrupt(sessionId, ...args);
          corruptCleared = true;
        } else {
          throw error;
        }
      }
      if (corruptCleared) {
        return { kind: "success", text: "Goal cleared." };
      }
      switch (command.kind) {
        case "show":
          return current === undefined
            ? {
                kind: "success",
                text: `No goal is currently set.\n${GOAL_USAGE}`,
              }
            : renderGoal("Goal", current);
        case "invalid-edit":
          return {
            kind: "error",
            text: `Goal editing requires a replacement objective.\n${GOAL_USAGE}`,
          };
        case "create": {
          if (current !== undefined && current.phase !== "complete") {
            return {
              kind: "error",
              text: `A goal is already ${phaseLabel(current.phase)}. Use /goal edit <objective> to change it or /goal clear before replacing it.`,
            };
          }
          const created = await deps.goals.create(
            sessionId,
            { objective: command.objective },
            ...args
          );
          await submitObjectiveAttachments();
          return renderGoal("Goal created", created);
        }
        case "edit": {
          if (current === undefined) return missingGoal("edit");
          if (current.phase === "complete") {
            const replaced = await deps.goals.create(
              sessionId,
              { objective: command.objective },
              ...args
            );
            await submitObjectiveAttachments();
            return renderGoal("Goal created", replaced);
          }
          const edited = await deps.goals.edit(
            sessionId,
            goalRef(current),
            { objective: command.objective },
            ...args
          );
          await submitObjectiveAttachments();
          return renderGoal("Goal updated", edited);
        }
        case "pause":
          if (current === undefined) return missingGoal("pause");
          return renderGoal(
            "Goal paused",
            await deps.goals.pause(sessionId, goalRef(current), ...args)
          );
        case "resume":
          if (current === undefined) return missingGoal("resume");
          return renderGoal(
            "Goal resumed",
            await deps.goals.resume(sessionId, goalRef(current), ...args)
          );
        case "clear":
          if (current === undefined) {
            return { kind: "success", text: "No goal to clear." };
          }
          await deps.goals.clear(sessionId, goalRef(current), ...args);
          return { kind: "success", text: "Goal cleared." };
        default:
          throw new TypeError(`unknown goal command: ${String(command)}`);
      }
    } catch (error: unknown) {
      if (error instanceof GoalError && error.reason !== "GOAL_STATE_CORRUPT") {
        return {
          kind: "error",
          text: "The goal command is not valid for the current state. Run /goal to view available commands.",
        };
      }
      throw error;
    }
  };
}
