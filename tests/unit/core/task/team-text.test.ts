import {
  TEAM_PHASES,
  TEAM_ROLE_PHASES,
  type TeamPhaseName,
  type TeamPosition,
} from "../../../../src/shared/agents";
import {
  teamText,
  type TeamTextInput,
} from "../../../../src/backend/core/task/teamText";
import { describe, expect, it } from "vitest";

const PHASE_LABELS: Record<TeamPhaseName, string> = {
  interview: "Interview",
  plan: "Plan",
  research: "Research",
  execute: "Execute",
  verify: "Verify",
  repair: "Repair",
  review: "Review",
};

function allPhases(skills: string[] = []) {
  return TEAM_PHASES.map((name) => ({
    name,
    instructions: `instructions of ${name}`,
    skills,
  }));
}

function baseInput(
  position: TeamPosition,
  overrides: Partial<TeamTextInput> = {}
): TeamTextInput {
  return {
    position,
    instructions: "You work on {title}.",
    phases: allPhases(),
    place: "Your place.",
    rules: "The rules of the team.",
    under: [],
    protectedBranches: "main, master",
    notes: "tool",
    values: { team: "Team", title: "Task", workspace: "Workspace" },
    ...overrides,
  };
}

describe("teamText", () => {
  it("each position hears its own phases", () => {
    const positions: TeamPosition[] = ["lead", "middle", "worker", "reviewer"];
    for (const position of positions) {
      const text = teamText(baseInput(position));
      const headings = [...text.matchAll(/^## Phase: (.+)$/gm)].map(
        (match) => match[1]
      );
      expect(headings, position).toEqual(
        TEAM_ROLE_PHASES[position].map((name) => PHASE_LABELS[name])
      );
    }
  });

  it("the parts come in their order, and an empty one is left out", () => {
    const text = teamText(
      baseInput("worker", {
        instructions: "First the instructions.",
        place: undefined,
        rules: "Then the rules of the team.",
      })
    );
    const order = [
      "First the instructions.",
      "## Phase: Execute",
      "Then the rules of the team.",
      "## Fixed rules of the program",
      "- Do only this task.",
    ];
    const indexes = order.map((part) => text.indexOf(part));
    for (const index of indexes) expect(index).toBeGreaterThanOrEqual(0);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    expect(text).not.toContain("Your place.");
    expect(text).not.toContain("\n\n\n\n");
  });

  it("fills the known names and leaves the others", () => {
    const text = teamText(
      baseInput("lead", {
        instructions:
          "Team {team} works on {title} in {workspace} from {baseBranch} with {unknown}.",
        values: { team: "The team", title: "The task", workspace: "The folder" },
      })
    );
    expect(text).toContain(
      "Team The team works on The task in The folder from {baseBranch} with {unknown}."
    );
  });

  it("no protected branch, no line", () => {
    const text = teamText(
      baseInput("worker", { protectedBranches: "  " })
    );
    expect(text).not.toContain("- Never commit to");
    const withBranches = teamText(baseInput("worker"));
    expect(withBranches).toContain(
      "- Never commit to, merge into, reset or push these branches: main, master."
    );
  });

  it("the line of the notes is the one of its program", () => {
    const tool = teamText(baseInput("worker", { notes: "tool" }));
    expect(tool).toContain(
      "- At each important step (a part is done, you change your way, a long command is about to start) leave a note with task_note, together with your next action: what you did, what comes next, what changed. One or two sentences, at most one each two minutes."
    );
    const line = teamText(baseInput("middle", { notes: "line" }));
    expect(line).toContain(
      "- At each important step (a part is done, you change your way, a long command is about to start) write, beside your next action, one line that begins with NOTE: and says what you did, what comes next and what changed. One or two sentences, at most one each two minutes."
    );
    expect(line).not.toContain("task_note");
    expect(tool).not.toContain("begins with NOTE:");
    const branches = line.indexOf("- Never commit to");
    const note = line.indexOf("- At each important step");
    expect(branches).toBeGreaterThanOrEqual(0);
    expect(note).toBeGreaterThan(branches);
    expect(teamText(baseInput("lead", { notes: "tool" }))).not.toContain(
      "At each important step"
    );
    expect(teamText(baseInput("reviewer", { notes: "line" }))).not.toContain(
      "At each important step"
    );
  });
});
