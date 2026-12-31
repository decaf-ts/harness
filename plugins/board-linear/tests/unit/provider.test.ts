/**
 * @module harness-board-linear/tests/unit/provider
 * @summary The Linear provider: normalized items, pages and end, `since`,
 * `check`, `knows`, `pick`, state writing, comments, the key header and no key
 * in an error.
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import type { BoardIntakeScope } from "../../src/contracts";
import {
  LinearBoardSourceProvider,
  type LinearClient,
} from "../../src/provider";

const SECRET = "lin_api_test_token_0001";

function scopedScope(
  config: Record<string, unknown> = {},
  secretRef?: string
): BoardIntakeScope {
  const scope: BoardIntakeScope = {
    organizationId: "organization",
    projectId: "project-1",
    integration: { binding: { enabled: true, config } },
  };
  if (secretRef) scope.credential = { binding: { secretRef } };
  return scope;
}

function providerOf(client: LinearClient): LinearBoardSourceProvider {
  return new LinearBoardSourceProvider(client, {
    secretResolver: { async resolve() { return SECRET; } },
  });
}

interface Recorded {
  query: string;
  variables: Record<string, unknown>;
  headers?: Record<string, string>;
}

function recorder(
  answer: (input: Recorded) => unknown
): { client: LinearClient; calls: Recorded[] } {
  const calls: Recorded[] = [];
  return {
    calls,
    client: {
      async request<T = unknown>(input: Recorded): Promise<{
        data?: T;
        errors?: Array<{ message?: unknown }>;
      }> {
        calls.push(input);
        return answer(input) as { data?: T; errors?: Array<{ message?: unknown }> };
      },
    },
  };
}

describe("LinearBoardSourceProvider", () => {
  it("normalizes items with state, priority, cycle, labels and url", async () => {
    const { client, calls } = recorder(() => ({
      data: {
        issues: {
          nodes: [
            {
              id: "uuid-1",
              identifier: "ENG-7",
              title: "Fix the pipe",
              description: "details",
              url: "https://linear.app/acme/issue/ENG-7",
              priority: 2,
              updatedAt: "2026-12-29T12:00:00.000Z",
              state: { name: "In Progress", type: "started" },
              labels: { nodes: [{ name: "bug" }] },
              cycle: { name: "Sprint 4", number: 4 },
            },
            {
              id: "uuid-2",
              identifier: "ENG-8",
              title: "Done one",
              priority: 0,
              state: { name: "Done", type: "completed" },
              labels: { nodes: [] },
              cycle: { name: null, number: 9 },
            },
            {
              id: "uuid-3",
              identifier: "ENG-9",
              title: "Cancelled one",
              state: { name: "Canceled", type: "canceled" },
            },
            {
              id: "uuid-4",
              identifier: "ENG-10",
              title: "Backlog one",
              state: { name: "Triage", type: "triage" },
            },
            { title: "no identifier" },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    }));
    const rows = await providerOf(client).intake(
      scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN")
    );
    expect(calls[0].headers).toEqual({ Authorization: SECRET });
    expect(calls[0].headers?.Authorization?.startsWith("Bearer")).toBe(false);
    expect(calls[0].variables).toEqual({ keys: ["ENG"] });
    expect(calls[0].query).not.toContain("$since");
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "ENG-7",
        title: "Fix the pipe",
        description: "details",
        status: "in_progress",
        externalStatus: "In Progress",
        priority: "high",
        externalUrl: "https://linear.app/acme/issue/ENG-7",
        labels: ["bug", "sprint: Sprint 4"],
        updatedAt: Date.parse("2026-12-29T12:00:00.000Z"),
      }),
      expect.objectContaining({
        externalId: "ENG-8",
        status: "done",
        externalStatus: "Done",
        labels: ["sprint: Cycle 9"],
      }),
      expect.objectContaining({
        externalId: "ENG-9",
        status: "cancelled",
      }),
      expect.objectContaining({
        externalId: "ENG-10",
        status: "todo",
      }),
    ]);
    expect(rows[1]).not.toHaveProperty("priority");
    expect(rows[0]).not.toHaveProperty("comments");
  });

  it("reads pages until the cursor ends, passes since, and stops after 10 pages", async () => {
    const { client, calls } = recorder((input) => {
      if (!input.variables.after) {
        return {
          data: {
            issues: {
              nodes: [{ identifier: "ENG-1", title: "One" }],
              pageInfo: { hasNextPage: true, endCursor: "c1" },
            },
          },
        };
      }
      if (input.variables.after === "c1") {
        return {
          data: {
            issues: {
              nodes: [{ identifier: "ENG-2", title: "Two" }],
              pageInfo: { hasNextPage: true, endCursor: "c2" },
            },
          },
        };
      }
      return {
        data: {
          issues: {
            nodes: [{ identifier: "ENG-3", title: "Three" }],
            pageInfo: { hasNextPage: false, endCursor: "c3" },
          },
        },
      };
    });
    const since = Date.parse("2026-12-28T00:00:00.000Z");
    const rows = await providerOf(client).intake(
      scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN"),
      { since }
    );
    expect(calls[0].query).toContain("$since: DateTime");
    expect(calls[0].query).toContain("updatedAt: { gte: $since }");
    expect(calls[0].variables).toEqual({
      keys: ["ENG"],
      since: "2026-12-28T00:00:00.000Z",
    });
    expect(calls[0].variables).not.toHaveProperty("after");
    expect(rows.map((row) => row.title)).toEqual(["One", "Two", "Three"]);

    let pages = 0;
    const looping = recorder(() => {
      pages += 1;
      return {
        data: {
          issues: {
            nodes: [{ identifier: `ENG-${pages}`, title: `Issue ${pages}` }],
            pageInfo: { hasNextPage: true, endCursor: `c${pages}` },
          },
        },
      };
    });
    const capped = await providerOf(looping.client).intake(
      scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN")
    );
    expect(pages).toBe(10);
    expect(capped).toHaveLength(10);
  });

  it("checks the viewer and the configured teams", async () => {
    const { client, calls } = recorder(() => ({
      data: {
        viewer: { id: "user-1" },
        teams: { nodes: [{ key: "ENG" }] },
      },
    }));
    const provider = providerOf(client);
    await provider.check(
      scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN")
    );
    expect(calls[0].query).toContain("viewer { id }");
    expect(calls[0].query).toContain("teams(filter: { key: { in: $keys } })");
    expect(calls[0].variables).toEqual({ keys: ["ENG"] });

    const missing = providerOf(
      recorder(() => ({
        data: { viewer: { id: "user-1" }, teams: { nodes: [{ key: "ENG" }] } },
      })).client
    );
    await expect(
      missing.check(
        scopedScope({ teamKeys: ["ENG", "OPS"] }, "secretRef:LINEAR_TOKEN")
      )
    ).rejects.toThrow('Linear has no team "OPS"');
  });

  it("knows the addresses of the configured teams", () => {
    const provider = providerOf({
      async request() {
        return { data: {} };
      },
    });
    const scope = scopedScope(
      { teamKeys: ["ENG", "OPS"] },
      "secretRef:LINEAR_TOKEN"
    );
    expect(
      provider.knows("https://linear.app/acme/issue/ENG-7", scope)
    ).toBe(true);
    expect(
      provider.knows("https://linear.app/acme/issue/ENG-7-extra", scope)
    ).toBe(false);
    expect(
      provider.knows("https://linear.app/acme/issue/DEV-7", scope)
    ).toBe(false);
    expect(
      provider.knows("http://linear.app/acme/issue/ENG-7", scope)
    ).toBe(false);
    expect(
      provider.knows("https://other.example/acme/issue/ENG-7", scope)
    ).toBe(false);
    expect(provider.knows("https://linear.app/acme/issue/ENG-7")).toBe(false);
  });

  it("brings an issue by its address with pick", async () => {
    const { client, calls } = recorder(() => ({
      data: {
        issue: {
          id: "uuid-9",
          identifier: "ENG-9",
          title: "By address",
          state: { name: "Todo", type: "unstarted" },
        },
      },
    }));
    const provider = providerOf(client);
    const scope = scopedScope(
      { teamKeys: ["ENG"] },
      "secretRef:LINEAR_TOKEN"
    );
    const answers = await provider.pick(
      [
        "https://linear.app/acme/issue/ENG-9",
        "https://linear.app/acme/issue/OPS-3",
      ],
      scope
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].variables).toEqual({ identifier: "ENG-9" });
    expect(answers[0]).toMatchObject({
      link: "https://linear.app/acme/issue/ENG-9",
      item: { externalId: "ENG-9", title: "By address", externalStatus: "Todo" },
    });
    expect(answers[1]).toEqual({
      link: "https://linear.app/acme/issue/OPS-3",
      why: "Not a Linear issue address",
    });

    const missing = providerOf(
      recorder(() => ({ data: { issue: null } })).client
    );
    const notFound = await missing.pick(
      ["https://linear.app/acme/issue/ENG-4"],
      scope
    );
    expect(notFound).toEqual([
      { link: "https://linear.app/acme/issue/ENG-4", why: "Not found in Linear" },
    ]);
  });

  it("writes each state, leaves one already there, and refuses a missing one", async () => {
    const state = {
      current: "Todo",
      nodes: [
        { id: "s-todo", name: "Todo" },
        { id: "s-progress", name: "In Progress" },
        { id: "s-done", name: "Done" },
      ],
      updates: [] as Array<Record<string, unknown>>,
    };
    const { client } = recorder((input) => {
      if (input.query.includes("workflowStates")) {
        return { data: { workflowStates: { nodes: state.nodes } } };
      }
      if (input.query.includes("issueUpdate")) {
        state.updates.push(input.variables);
        state.current = String(
          state.nodes.find((node) => node.id === input.variables.stateId)?.name
        );
        return { data: { issueUpdate: { success: true } } };
      }
      return {
        data: {
          issue: {
            identifier: "ENG-7",
            state: { id: "x", name: state.current },
          },
        },
      };
    });
    const provider = providerOf(client);
    const scope = scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN");

    expect(await provider.writeStatus("ENG-7", "in progress", scope)).toEqual({
      done: true,
      externalStatus: "In Progress",
    });
    expect(state.updates).toEqual([
      { identifier: "ENG-7", stateId: "s-progress" },
    ]);

    expect(await provider.writeStatus("ENG-7", "In Progress", scope)).toEqual({
      done: true,
      externalStatus: "In Progress",
    });
    expect(state.updates).toHaveLength(1);

    expect(await provider.writeStatus("ENG-7", "Done", scope)).toEqual({
      done: true,
      externalStatus: "Done",
    });
    expect(state.updates).toEqual([
      { identifier: "ENG-7", stateId: "s-progress" },
      { identifier: "ENG-7", stateId: "s-done" },
    ]);

    expect(await provider.writeStatus("ENG-7", "Blocked", scope)).toEqual({
      done: false,
      why: 'Linear has no state "Blocked" in the team ENG',
    });
  });

  it("comments through the issue id with Markdown and no details", async () => {
    const { client, calls } = recorder((input) => {
      if (input.query.includes("commentCreate")) {
        return { data: { commentCreate: { success: true } } };
      }
      return { data: { issue: { id: "uuid-7" } } };
    });
    const provider = providerOf(client);
    const text =
      "ENG-7: ready for review\n<details><summary>Change (1 files)</summary>\n\n```diff\n+line\n```\n</details>";
    await provider.comment(
      "ENG-7",
      text,
      scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN")
    );
    const mutation = calls.find((call) => call.query.includes("commentCreate"))!;
    expect(mutation.variables.issueId).toBe("uuid-7");
    expect(String(mutation.variables.body)).toContain("**Change (1 files)**");
    expect(String(mutation.variables.body)).toContain("+line");
    expect(String(mutation.variables.body)).not.toContain("<details>");
  });

  it("fails on GraphQL errors with the first message and never shows the key", async () => {
    const { client } = recorder(() => ({
      errors: [{ message: `Bad key ${SECRET}` }, { message: "second" }],
    }));
    const error = await providerOf(client)
      .intake(scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TOKEN"))
      .then(
        () => undefined,
        (reason: unknown) => reason
      );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("Bad key");
    expect((error as Error).message).not.toContain(SECRET);
    expect((error as Error).message).not.toContain("second");
  });

  it("resolves the key from the Linear secret namespace only", async () => {
    const provider = new LinearBoardSourceProvider(
      {
        async request() {
          return { data: { issues: { nodes: [], pageInfo: {} } } };
        },
      }
    );
    await expect(
      provider.intake(
        scopedScope({ teamKeys: ["ENG"] }, "secretRef:DATABASE_URL")
      )
    ).rejects.toThrow(/permitted secret namespace/i);
    process.env.LINEAR_TEST_TOKEN = SECRET;
    try {
      const { client, calls } = recorder(() => ({
        data: { issues: { nodes: [], pageInfo: {} } },
      }));
      const live = new LinearBoardSourceProvider(client);
      await live.intake(
        scopedScope({ teamKeys: ["ENG"] }, "secretRef:LINEAR_TEST_TOKEN")
      );
      expect(calls[0].headers).toEqual({ Authorization: SECRET });
    } finally {
      delete process.env.LINEAR_TEST_TOKEN;
    }
  });
});
