import {
  TEAM_ROLE_PHASES,
  type TeamPhaseName,
  type TeamPosition,
} from "../../../shared/agents";

/**
 * @description Input of {@link teamText}
 * @summary Everything the text of an agent of a team is made of; every part with
 * nothing is left out.
 * @interface TeamTextInput
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export interface TeamTextInput {
  position: TeamPosition;
  /** The instructions of the settings for this position; an agent `middle` or `worker` takes the ones of the worker. */
  instructions: string;
  phases: { name: TeamPhaseName; instructions?: string; skills: string[] }[];
  place?: string;
  rules?: string;
  /** Agents under it, as "<call name> (<model>): <description>". */
  under: string[];
  protectedBranches: string;
  values: { team?: string; title?: string; workspace?: string; baseBranch?: string };
}

const PHASE_LABELS: Record<TeamPhaseName, string> = {
  interview: "Interview",
  plan: "Plan",
  research: "Research",
  execute: "Execute",
  verify: "Verify",
  repair: "Repair",
  review: "Review",
};

const FIXED_LEAD_COORDINATE =
  "- You coordinate. You do not edit files, commit, merge or push. Work that changes something goes to a task.";
const FIXED_WORK_ONLY =
  "- Do only this task. Do not push, do not open a pull request, do not merge, do not change the configuration of git or its remotes.";
const FIXED_BRANCH =
  "- The program chose the branch and the folder. Never create, change or name a branch, and never ask another agent to.";
const FIXED_SAME_FILES =
  "- Two tasks at the same time never change the same files.";
const FIXED_AFTER_PLAN =
  "- After task_plan, say in one sentence what you started and end your turn. The program starts each task, checks it, reviews it and merges it. You are woken when all of them ended, or at once when one asks, fails or is blocked. Never ask for their state in a loop.";
const FIXED_WOKEN =
  "- When you are woken you receive one line for each task. Open a report with task_read only when the line is not enough. Then add tasks, or say what was done, how it was verified and what is left.";
const FIXED_STOPPED =
  "- An agent that the person stopped waits for the person. What you tell it is kept until then. Do not cancel it for being stopped.";

function fillText(
  text: string,
  values: TeamTextInput["values"]
): string {
  const lookup = values as Record<string, string | undefined>;
  return text.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (match, name: string) => {
    const value = lookup[name];
    return typeof value === "string" && value.length > 0 ? value : match;
  });
}

function fixedLines(input: TeamTextInput): string[] {
  const lines: string[] = [];
  if (input.position === "lead") {
    lines.push(FIXED_LEAD_COORDINATE, FIXED_BRANCH);
    lines.push(FIXED_SAME_FILES, FIXED_AFTER_PLAN, FIXED_WOKEN, FIXED_STOPPED);
    if (input.under.length > 0) {
      lines.push(`- Agents under you: ${input.under.join("; ")}.`);
    }
  } else if (input.position === "middle") {
    lines.push(FIXED_WORK_ONLY, FIXED_BRANCH);
    lines.push(FIXED_SAME_FILES, FIXED_AFTER_PLAN, FIXED_WOKEN);
    if (input.under.length > 0) {
      lines.push(`- Agents under you: ${input.under.join("; ")}.`);
    }
  } else if (input.position === "worker") {
    lines.push(FIXED_WORK_ONLY, FIXED_BRANCH);
  }
  const branches = input.protectedBranches.trim();
  if (
    branches.length > 0 &&
    (input.position === "lead" ||
      input.position === "middle" ||
      input.position === "worker")
  ) {
    lines.push(
      `- Never commit to, merge into, reset or push these branches: ${branches}.`
    );
  }
  return lines;
}

/**
 * @description Text of an agent of a team, in the order of the criteria
 * @summary The instructions of the settings with the known names in braces filled,
 * each phase with its instructions and skills, the place, the rules of the team and
 * the fixed rules of the program. A part with nothing is left out; edited text can
 * never take a fixed rule out.
 * @param {TeamTextInput} input - what the text is made of.
 * @returns {string} the text.
 * @function teamText
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export function teamText(input: TeamTextInput): string {
  const parts: string[] = [];
  const instructions = input.instructions.trim();
  if (instructions.length > 0) {
    parts.push(fillText(instructions, input.values));
  }
  const heard: readonly TeamPhaseName[] = TEAM_ROLE_PHASES[input.position] ?? [];
  for (const phase of input.phases) {
    if (!heard.includes(phase.name)) continue;
    const lines: string[] = [`## Phase: ${PHASE_LABELS[phase.name] ?? phase.name}`];
    const phaseInstructions = phase.instructions?.trim() ?? "";
    if (phaseInstructions.length > 0) {
      lines.push(fillText(phaseInstructions, input.values));
    }
    if (phase.skills.length > 0) {
      lines.push(
        `Load these skills with the tool "skill" before this part: ${phase.skills.join(", ")}.`
      );
    }
    if (lines.length > 1) parts.push(lines.join("\n"));
  }
  const place = input.place?.trim() ?? "";
  if (place.length > 0) parts.push(place);
  const rules = input.rules?.trim() ?? "";
  if (rules.length > 0) parts.push(rules);
  const fixed = fixedLines(input);
  if (fixed.length > 0) {
    parts.push(`## Fixed rules of the program\n${fixed.join("\n")}`);
  }
  return parts.join("\n\n");
}
