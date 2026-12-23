import type { GoalView } from "./types";

/**
 * Render the model-visible instruction for one admitted goal round.
 *
 * The text is retained in session history as the round's user message.
 */
export function renderGoalRoundPrompt(goal: GoalView, round: number): string {
  return (
    "<goal_round>\n" +
    `Objective: ${JSON.stringify(goal.objective)}\n` +
    `Round: ${round}/${goal.maxGoalRounds}\n\n` +
    "Continue working toward the objective in this same session. Treat the " +
    "current workspace, tool results, and durable session state as authoritative; " +
    "inspect them instead of assuming earlier narration is still current. Make " +
    "concrete progress and verify the result. Before claiming completion, gather " +
    "evidence that the whole objective is achieved, read the current goal, and mark " +
    "it complete. If work remains, leave the goal active for the next round. Follow " +
    "the configured goal-tool policy before reporting a blocker.\n" +
    "</goal_round>"
  );
}
