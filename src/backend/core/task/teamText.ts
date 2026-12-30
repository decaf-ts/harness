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
  /** How the agent leaves a note: with the tool, or with a line of its text. */
  notes: "tool" | "line";
  /** Whether the agent has somebody it may ask with `task_talk`. */
  canAsk?: boolean;
  values: { team?: string; title?: string; workspace?: string; baseBranch?: string };
}

/**
 * @description Input of {@link talkText}
 * @summary The identity of the agent, who it answers in a talk, and whether it may ask
 * another agent.
 * @interface TalkTextInput
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export interface TalkTextInput {
  /** `main`: the main conversation of an agent with the person; `talk`: a request of another agent. */
  kind: "main" | "talk";
  /** Name of the agent that answers. */
  name: string;
  /** Name of the agent that asked, for a talk. */
  from?: string;
  /** Whether there is somebody it may ask with `task_talk`. */
  canAsk: boolean;
  /** Whether it may ask for a change of code with `task_code`. */
  canCode?: boolean;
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
const FIXED_NOTE_TOOL =
  "- At each important step (a part is done, you change your way, a long command is about to start) leave a note with task_note, together with your next action: what you did, what comes next, what changed. One or two sentences, at most one each two minutes.";
const FIXED_NOTE_LINE =
  "- At each important step (a part is done, you change your way, a long command is about to start) write, beside your next action, one line that begins with NOTE: and says what you did, what comes next and what changed. One or two sentences, at most one each two minutes.";
const FIXED_TALK =
  "- To ask something of another agent without giving it a task, use task_talk.";
const FIXED_CODE =
  "- To change code, use task_code: the change is made in a folder of its own, checked and reviewed. Do not edit files here.";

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
  if (
    input.canAsk &&
    (input.position === "lead" ||
      input.position === "middle" ||
      input.position === "worker")
  ) {
    lines.push(FIXED_TALK);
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
  if (input.position === "middle" || input.position === "worker") {
    lines.push(input.notes === "line" ? FIXED_NOTE_LINE : FIXED_NOTE_TOOL);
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

/**
 * @description Text of a main conversation of an agent, or of a talk it answers
 * @summary A main conversation says who the agent is and that it speaks to the
 * person; a talk repeats only the lines after that first one, since the prompt
 * already says who asks. The lines about asking another agent (`task_talk`) are
 * left out when there is nobody to ask.
 * @param {TalkTextInput} input - the kind of conversation, the agent, who asks and whether it may ask.
 * @returns {string} the text.
 * @function talkText
 * @category Tasks
 * @memberOf module:harness/core/task
 */
export function talkText(input: TalkTextInput): string {
  const lines: string[] = [];
  if (input.kind === "main") {
    lines.push(
      `You are ${input.name}. The person talks to you in this conversation, and it stays.`
    );
  }
  if (input.canAsk) {
    lines.push(
      "- When you need another agent, ask it with task_talk and end your turn, or go on with what does not need the answer. You are woken once, when everyone you asked has answered.",
      '- Use "consult" for a question and "talk" for work or an opinion that needs tools. The other agent sees only your message.'
    );
  }
  if (input.canCode) {
    lines.push(FIXED_CODE);
  }
  const to =
    input.kind === "main"
      ? "the person"
      : input.from && input.from.trim().length > 0
        ? input.from.trim()
        : "the person";
  lines.push(`- Give ${to} the result in your own words and say who gave it.`);
  return lines.join("\n");
}
