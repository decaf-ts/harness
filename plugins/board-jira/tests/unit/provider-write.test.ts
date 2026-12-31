/**
 * @module harness-board-jira/tests/unit/provider-write
 * @summary Unit coverage for writing a status back to a Jira issue: a step
 * that exists, none, and an issue that already holds that status.
 */
import { describe, expect, it } from "vitest";
import "reflect-metadata";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { JiraBoardSourceProvider } from "../../src/provider.js";

const fixedSecret = {
  async resolve(): Promise<string> {
    return "jira-token";
  },
};

function scope(): BoardIntakeScope {
  return {
    organizationId: "organization",
    projectId: "project-1",
    integration: {
      binding: {
        enabled: true,
        config: {
          baseUrl: "https://scoped.atlassian.example",
          username: "bot@example.com",
        },
      },
    },
    credential: {
      binding: { secretRef: "secretRef:JIRA_SCOPED_TOKEN" },
    },
  };
}

function client(overrides: {
  issue?: unknown;
  transitions?: unknown[];
}) {
  const calls = {
    getIssue: [] as Array<{ issueKey: string; fields?: string[] }>,
    getTransitions: [] as string[],
    transitionIssue: [] as Array<{ issueKey: string; transitionId: string }>,
    addComment: [] as Array<{ issueKey: string; body: string }>,
  };
  return {
    calls,
    client: {
      async search(): Promise<unknown> {
        return { issues: [] };
      },
      async getIssue(issueKey: string, fields?: string[]) {
        calls.getIssue.push({ issueKey, fields });
        return (
          overrides.issue ?? {
            key: issueKey,
            fields: { status: { name: "To Do" } },
          }
        );
      },
      async getTransitions(issueKey: string) {
        calls.getTransitions.push(issueKey);
        return { transitions: overrides.transitions ?? [] };
      },
      async transitionIssue(input: { issueKey: string; transitionId: string }) {
        calls.transitionIssue.push(input);
        return { transitioned: true };
      },
      async addComment(input: { issueKey: string; body: string }) {
        calls.addComment.push(input);
        return { id: "1" };
      },
    },
  };
}

describe("Jira board source provider write-back (unit)", () => {
  it("moves the ticket through the step whose target status matches", async () => {
    const double = client({
      issue: { key: "SAA-1", fields: { status: { name: "To Do" } } },
      transitions: [
        { id: "11", name: "Start", to: { name: "In Progress" } },
        { id: "21", name: "Finish", to: { name: "In Review" } },
      ],
    });
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus("SAA-1", "  in review ", scope());

    expect(result).toEqual({ done: true });
    expect(double.calls.getIssue).toEqual([
      { issueKey: "SAA-1", fields: ["status"] },
    ]);
    expect(double.calls.transitionIssue).toEqual([
      { issueKey: "SAA-1", transitionId: "21" },
    ]);
  });

  it("answers why when Jira has no step to that status", async () => {
    const double = client({
      issue: { key: "SAA-2", fields: { status: { name: "To Do" } } },
      transitions: [{ id: "11", name: "Start", to: { name: "In Progress" } }],
    });
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus("SAA-2", "Done", scope());

    expect(result).toEqual({
      done: false,
      why: 'Jira has no step to "Done" from "To Do"',
    });
    expect(double.calls.transitionIssue).toEqual([]);
  });

  it("answers done when the ticket already holds that status", async () => {
    const double = client({
      issue: { key: "SAA-3", fields: { status: { name: "Done" } } },
    });
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus("SAA-3", " done ", scope());

    expect(result).toEqual({ done: true });
    expect(double.calls.getTransitions).toEqual([]);
    expect(double.calls.transitionIssue).toEqual([]);
  });

  it("adds a comment to the issue", async () => {
    const double = client({});
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    await provider.comment("SAA-4", "Done in the board.", scope());

    expect(double.calls.addComment).toEqual([
      { issueKey: "SAA-4", body: "Done in the board." },
    ]);
  });

  it("turns the change and checks blocks into Jira code blocks", async () => {
    const double = client({});
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });
    const text = [
      "Fix login: done",
      "<details><summary>Change (1 files)</summary>",
      "",
      "```diff",
      "+const a = 1;",
      "```",
      "</details>",
      "<details><summary>Checks</summary>",
      "",
      "```text",
      "unit: ok",
      "```",
      "</details>",
    ].join("\n");

    await provider.comment("SAA-5", text, scope());

    expect(double.calls.addComment).toEqual([
      {
        issueKey: "SAA-5",
        body: [
          "Fix login: done",
          "Change (1 files)",
          "{code:diff}",
          "+const a = 1;",
          "{code}",
          "Checks",
          "{code}",
          "unit: ok",
          "{code}",
        ].join("\n"),
      },
    ]);
  });

  it("cuts a long comment at 30,000 characters", async () => {
    const double = client({});
    const provider = new JiraBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });
    const long = `Fix login: done\n${"x".repeat(35_000)}`;

    await provider.comment("SAA-6", long, scope());

    const body = double.calls.addComment[0].body;
    expect(body.length).toBe(30_000);
    expect(body.startsWith("Fix login: done\n")).toBe(true);
  });
});
