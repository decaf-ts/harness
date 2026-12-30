import { describe, expect, it } from "vitest";
import type { TeamRules } from "../../../../src/backend/core/hierarchy/types";
import { mayAskCode, mayTalk, talkReach } from "../../../../src/backend/core/task/talk";

/** A team tree: each key is an agent and its value the children directly under it. */
function team(id: string, tree: Record<string, string[]>): TeamRules {
  const members = Object.keys(tree);
  const under = (agentId: string): string[] => {
    const out: string[] = [];
    const visit = (current: string): void => {
      for (const child of tree[current] ?? []) {
        out.push(child);
        visit(child);
      }
    };
    visit(agentId);
    return out;
  };
  return {
    teamId: id,
    leadAgentId: members[0],
    under,
    members: () => [...members],
  } as unknown as TeamRules;
}

describe("talkReach: whom an agent may ask", () => {
  const oneTeam = team("one", {
    lead: ["mid", "other"],
    mid: ["leaf"],
    leaf: [],
    other: [],
  });
  const secondTeam = team("two", {
    alpha: ["beta"],
    beta: [],
  });
  const table: Array<{
    name: string;
    input: Parameters<typeof talkReach>[0];
    expected: string[];
  }> = [
    {
      name: "under asks the agents under it, in the order of the tree",
      input: {
        agentId: "lead",
        talk: "under",
        all: [],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: ["mid", "leaf", "other"],
    },
    {
      name: "under leaves out an agent with nobody under it",
      input: {
        agentId: "leaf",
        talk: "under",
        all: [],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: [],
    },
    {
      name: "team asks every member of the team but itself",
      input: {
        agentId: "mid",
        talk: "team",
        all: [],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: ["lead", "leaf", "other"],
    },
    {
      name: "any asks the members of the team and then every other agent",
      input: {
        agentId: "lead",
        talk: "any",
        all: ["lead", "mid", "other", "stranger", "second"],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: ["mid", "leaf", "other", "stranger", "second"],
    },
    {
      name: "any with no team asks every other agent",
      input: {
        agentId: "lead",
        talk: "any",
        all: ["lead", "mid", "stranger"],
        teams: [],
        named: [],
        waiting: [],
      },
      expected: ["mid", "stranger"],
    },
    {
      name: "any on a task of a team still asks every agent of the library",
      input: {
        agentId: "lead",
        talk: "any",
        all: ["lead", "mid", "leaf", "other", "stranger"],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: ["mid", "leaf", "other", "stranger"],
    },
    {
      name: "two teams add their agents in the order of the teams",
      input: {
        agentId: "lead",
        talk: "under",
        all: [],
        teams: [oneTeam, secondTeam],
        named: [],
        waiting: [],
      },
      expected: ["mid", "leaf", "other"],
    },
    {
      name: "on a task of one of two teams only that team counts",
      input: {
        agentId: "mid",
        talk: "team",
        all: [],
        teams: [oneTeam],
        named: [],
        waiting: [],
      },
      expected: ["lead", "leaf", "other"],
    },
    {
      name: "no team asks nobody",
      input: {
        agentId: "stranger",
        talk: "team",
        all: [],
        teams: [],
        named: [],
        waiting: [],
      },
      expected: [],
    },
    {
      name: "no team with a name of the person asks that agent",
      input: {
        agentId: "stranger",
        talk: "under",
        all: [],
        teams: [oneTeam],
        named: ["mid"],
        waiting: [],
      },
      expected: ["mid"],
    },
    {
      name: "named and waiting leaves out the agents that wait for its answer",
      input: {
        agentId: "lead",
        talk: "under",
        all: [],
        teams: [oneTeam],
        named: ["stranger", "mid", "other"],
        waiting: ["other", "stranger"],
      },
      expected: ["mid", "leaf"],
    },
    {
      name: "itself is never in the answer",
      input: {
        agentId: "lead",
        talk: "any",
        all: ["lead", "mid"],
        teams: [oneTeam],
        named: ["lead"],
        waiting: [],
      },
      expected: ["mid", "leaf", "other"],
    },
  ];

  it.each(table)("$name", ({ input, expected }) => {
    expect(talkReach(input)).toEqual(expected);
  });
});

describe("mayTalk with the value any", () => {
  const rules = team("one", { lead: ["mid"], mid: [] });
  it("takes any as team", () => {
    const decision = mayTalk(
      rules,
      "any",
      { agentId: "mid", requesterAgentId: "lead" },
      "lead"
    );
    expect(decision.allowed).toBe(true);
    expect(decision.targets).toEqual(["person", "lead"]);
  });
});

describe("who may ask for code", () => {
  const rules = team("one", { lead: ["mid"], mid: ["leaf"], leaf: [] });
  const table: Array<{
    name: string;
    agent: string;
    stored: boolean | undefined;
    teams: TeamRules[];
    expected: boolean;
  }> = [
    { name: "root with no stored choice asks", agent: "lead", stored: undefined, teams: [rules], expected: true },
    { name: "middle with no stored choice asks", agent: "mid", stored: undefined, teams: [rules], expected: true },
    { name: "leaf with no stored choice does not ask", agent: "leaf", stored: undefined, teams: [rules], expected: false },
    { name: "who is in no team and stored nothing does not ask", agent: "solo", stored: undefined, teams: [], expected: false },
    { name: "stored true lets a leaf ask", agent: "leaf", stored: true, teams: [rules], expected: true },
    { name: "stored true lets who is in no team ask", agent: "solo", stored: true, teams: [], expected: true },
    { name: "stored false stops a root", agent: "lead", stored: false, teams: [rules], expected: false },
    { name: "stored false stops a middle", agent: "mid", stored: false, teams: [rules], expected: false },
    { name: "stored false stops who is in no team", agent: "solo", stored: false, teams: [], expected: false },
  ];

  it.each(table)("$name", ({ agent, stored, teams, expected }) => {
    expect(mayAskCode(agent, stored, teams)).toBe(expected);
  });
});
