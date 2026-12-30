import { describe, it, expect } from "vitest";
import { readPullRequestState } from "../../../../plugins/git/src/backend/pull-request-state";

type Json = Record<string, unknown>;

function answer(pullRequest: Json | null): unknown {
  return { data: { repository: { pullRequest } } };
}

function contextNode(overrides: Json = {}): Json {
  return {
    __typename: "CheckRun",
    databaseId: 222,
    name: "test",
    status: "COMPLETED",
    conclusion: "SUCCESS",
    startedAt: "2026-12-29T10:00:00Z",
    detailsUrl: "https://github.com/o/r/actions/runs/1/job/222",
    title: "Tests",
    summary: "All passed",
    checkSuite: { app: { slug: "github-actions" } },
    workflowRun: { workflow: { name: "CI" } },
    ...overrides,
  };
}

function statusNode(overrides: Json = {}): Json {
  return {
    __typename: "StatusContext",
    context: "ci/check",
    state: "SUCCESS",
    targetUrl: "https://github.com/o/r/pull/12/checks",
    description: "Done",
    createdAt: "2026-12-29T10:00:00Z",
    ...overrides,
  };
}

function pullRequest(overrides: Json = {}): Json {
  return {
    number: 12,
    url: "https://github.com/o/r/pull/12",
    state: "OPEN",
    mergeable: "MERGEABLE",
    reviewDecision: null,
    headRefOid: "a".repeat(40),
    baseRefName: "main",
    author: { login: "alice" },
    mergeCommit: null,
    reviews: { nodes: [] },
    comments: { nodes: [] },
    reviewThreads: { nodes: [] },
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              contexts: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [],
              },
            },
          },
        },
      ],
    },
    ...overrides,
  };
}

function withChecks(nodes: Json[], pageInfo: Json = {}): Json {
  return pullRequest({
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: {
              contexts: {
                pageInfo: { hasNextPage: false, endCursor: null, ...pageInfo },
                nodes,
              },
            },
          },
        },
      ],
    },
  });
}

function comment(overrides: Json = {}): Json {
  return {
    id: "c1",
    body: "A comment",
    url: "https://github.com/o/r/pull/12#discussion_r1",
    isMinimized: false,
    authorAssociation: "OWNER",
    author: { __typename: "User", login: "alice" },
    ...overrides,
  };
}

function review(overrides: Json = {}): Json {
  return {
    id: "r1",
    state: "COMMENTED",
    body: "A review",
    url: "https://github.com/o/r/pull/12#pullrequestreview-1",
    authorAssociation: "MEMBER",
    author: { __typename: "User", login: "bob" },
    ...overrides,
  };
}

describe("pull-request state (unit)", () => {
  it("reads a merged, a closed and an open one", () => {
    const open = readPullRequestState(
      answer(
        pullRequest({
          state: "OPEN",
          mergeable: "MERGEABLE",
          reviewDecision: "APPROVED",
          headRefOid: "b".repeat(40),
          baseRefName: "develop",
        })
      )
    );
    expect(open.state).toEqual({
      number: 12,
      url: "https://github.com/o/r/pull/12",
      state: "open",
      head: "b".repeat(40),
      base: "develop",
      conflict: "no",
      decision: "approved",
      checks: [],
      reviews: [],
      comments: [],
    });

    const merged = readPullRequestState(
      answer(
        pullRequest({
          state: "MERGED",
          mergeable: "CONFLICTING",
          reviewDecision: "CHANGES_REQUESTED",
          mergeCommit: { oid: "c".repeat(40) },
        })
      )
    );
    expect(merged.state?.state).toBe("merged");
    expect(merged.state?.mergedCommit).toBe("c".repeat(40));
    expect(merged.state?.conflict).toBe("yes");
    expect(merged.state?.decision).toBe("changes");

    const closed = readPullRequestState(
      answer(pullRequest({ state: "CLOSED", mergeable: "UNKNOWN" }))
    );
    expect(closed.state?.state).toBe("closed");
    expect(closed.state?.conflict).toBe("unknown");
    expect(closed.state?.decision).toBeUndefined();

    expect(readPullRequestState(answer(null))).toEqual({});
    expect(readPullRequestState({ data: { repository: null } })).toEqual({});
    expect(readPullRequestState("nope")).toEqual({});

    const more = readPullRequestState(
      answer(
        withChecks([contextNode()], {
          hasNextPage: true,
          endCursor: "cursor-2",
        })
      )
    );
    expect(more.next).toBe("cursor-2");
    const last = readPullRequestState(answer(withChecks([contextNode()])));
    expect(last.next).toBeUndefined();
  });

  it("one result for each name of each workflow, the last that started", () => {
    const state = readPullRequestState(
      answer(
        withChecks([
          contextNode({
            name: "test",
            conclusion: "FAILURE",
            startedAt: "2026-12-29T10:00:00Z",
          }),
          contextNode({
            name: "test",
            conclusion: "SUCCESS",
            startedAt: "2026-12-29T10:05:00Z",
          }),
          contextNode({
            name: "test",
            conclusion: "FAILURE",
            workflowRun: { workflow: { name: "Nightly" } },
            startedAt: "2026-12-29T09:00:00Z",
          }),
          contextNode({
            name: "build",
            conclusion: "CANCELLED",
            startedAt: "2026-12-29T10:01:00Z",
          }),
          contextNode({
            name: "build",
            conclusion: "SUCCESS",
            startedAt: "2026-12-29T10:02:00Z",
          }),
          // no date loses to a date, later in the list wins with two equal
          contextNode({ name: "lint", conclusion: "FAILURE", startedAt: null }),
          contextNode({
            name: "lint",
            conclusion: "SUCCESS",
            startedAt: "2026-12-29T08:00:00Z",
          }),
          contextNode({
            name: "docs",
            conclusion: "FAILURE",
            startedAt: "2026-12-29T07:00:00Z",
          }),
          contextNode({
            name: "docs",
            conclusion: "SUCCESS",
            startedAt: "2026-12-29T07:00:00Z",
          }),
          statusNode({
            context: "legacy",
            state: "FAILURE",
            createdAt: "2026-12-29T06:00:00Z",
          }),
          statusNode({
            context: "legacy",
            state: "SUCCESS",
            createdAt: "2026-12-29T06:30:00Z",
          }),
        ])
      )
    );
    const byKey = (state.state?.checks ?? []).map((check) => ({
      workflow: check.workflow,
      name: check.name,
      result: check.result,
    }));
    expect(byKey).toEqual([
      { workflow: "CI", name: "test", result: "pass" },
      { workflow: "Nightly", name: "test", result: "fail" },
      { workflow: "CI", name: "build", result: "pass" },
      { workflow: "CI", name: "lint", result: "pass" },
      { workflow: "CI", name: "docs", result: "pass" },
      { workflow: undefined, name: "legacy", result: "pass" },
    ]);
    expect(state.state?.checks).toHaveLength(6);
    const check = state.state?.checks.find(
      (entry) => entry.name === "test" && entry.workflow === "CI"
    );
    expect(check?.job).toBe("222");
    expect(check?.conclusion).toBe("success");
  });

  it("the table of the results", () => {
    const table: Array<[string, Json, "pass" | "fail" | "pending", string]> = [
      ["status pending", contextNode({ status: "IN_PROGRESS" }), "pending", "in_progress"],
      ["queued", contextNode({ status: "QUEUED" }), "pending", "queued"],
      ["success", contextNode({ conclusion: "SUCCESS" }), "pass", "success"],
      ["neutral", contextNode({ conclusion: "NEUTRAL" }), "pass", "neutral"],
      ["skipped", contextNode({ conclusion: "SKIPPED" }), "pass", "skipped"],
      ["failure", contextNode({ conclusion: "FAILURE" }), "fail", "failure"],
      ["timed out", contextNode({ conclusion: "TIMED_OUT" }), "fail", "timed_out"],
      ["cancelled", contextNode({ conclusion: "CANCELLED" }), "fail", "cancelled"],
      [
        "startup failure",
        contextNode({ conclusion: "STARTUP_FAILURE" }),
        "fail",
        "startup_failure",
      ],
      [
        "action required",
        contextNode({ conclusion: "ACTION_REQUIRED" }),
        "pending",
        "action_required",
      ],
      ["status success", statusNode({ state: "SUCCESS" }), "pass", "success"],
      ["status failure", statusNode({ state: "FAILURE" }), "fail", "failure"],
      ["status error", statusNode({ state: "ERROR" }), "fail", "error"],
      ["status pending", statusNode({ state: "PENDING" }), "pending", "pending"],
      ["status unknown", statusNode({ state: "EXPECTED" }), "pending", "expected"],
    ];
    for (const [label, node, result, conclusion] of table) {
      const state = readPullRequestState(answer(withChecks([node])));
      const check = state.state?.checks[0];
      expect({ label, result: check?.result, conclusion: check?.conclusion }).toEqual({
        label,
        result,
        conclusion,
      });
    }
    const run = readPullRequestState(answer(withChecks([contextNode()])));
    expect(run.state?.checks[0]).toEqual({
      name: "test",
      workflow: "CI",
      result: "pass",
      conclusion: "success",
      url: "https://github.com/o/r/actions/runs/1/job/222",
      summary: "All passed",
      job: "222",
    });
    const noJob = readPullRequestState(
      answer(
        withChecks([
          contextNode({ checkSuite: { app: { slug: "other" } } }),
          contextNode({
            name: "other",
            databaseId: "not-a-number",
            checkSuite: { app: { slug: "github-actions" } },
          }),
        ])
      )
    );
    expect(noJob.state?.checks.every((check) => check.job === undefined)).toBe(true);
  });

  it("who is trusted, by association and by application", () => {
    const nodes = [
      comment({ id: "owner", authorAssociation: "OWNER" }),
      comment({ id: "member", authorAssociation: "MEMBER" }),
      comment({ id: "collaborator", authorAssociation: "COLLABORATOR" }),
      comment({ id: "stranger", authorAssociation: "NONE" }),
      comment({
        id: "app",
        authorAssociation: "NONE",
        author: { __typename: "Bot", login: "dependabot" },
      }),
      comment({
        id: "gone",
        authorAssociation: "NONE",
        author: { __typename: "Mannequin", login: null },
      }),
    ];
    const state = readPullRequestState(
      answer(pullRequest({ comments: { nodes } }))
    );
    const rows = (state.state?.comments ?? []).map((entry) => ({
      id: entry.id,
      trusted: entry.trusted,
      app: entry.app,
      author: entry.author,
    }));
    expect(rows).toEqual([
      { id: "owner", trusted: true, app: false, author: "alice" },
      { id: "member", trusted: true, app: false, author: "alice" },
      { id: "collaborator", trusted: true, app: false, author: "alice" },
      { id: "stranger", trusted: false, app: false, author: "alice" },
      { id: "app", trusted: true, app: true, author: "dependabot" },
      { id: "gone", trusted: false, app: false, author: "ghost" },
    ]);
    const author = (state.state?.comments ?? []).map((entry) => entry.byAuthor);
    expect(author).toEqual([true, true, true, true, false, false]);

    const reviews = readPullRequestState(
      answer(
        pullRequest({
          reviews: {
            nodes: [
              review({ id: "r1", state: "CHANGES_REQUESTED" }),
              review({
                id: "r2",
                state: "COMMENTED",
                authorAssociation: "NONE",
              }),
              review({
                id: "r3",
                state: "COMMENTED",
                authorAssociation: "NONE",
                author: { __typename: "Bot", login: "review-bot" },
              }),
              review({ id: "r4", state: "APPROVED" }),
              review({ id: "r5", state: "COMMENTED", body: "   " }),
              review({ id: "r6", state: "COMMENTED", authorAssociation: "NONE", author: null }),
            ],
          },
        })
      )
    );
    expect(
      (reviews.state?.reviews ?? []).map((entry) => ({
        id: entry.id,
        state: entry.state,
        trusted: entry.trusted,
        author: entry.author,
      }))
    ).toEqual([
      { id: "r1", state: "changes", trusted: true, author: "bob" },
      { id: "r2", state: "comment", trusted: false, author: "bob" },
      { id: "r3", state: "comment", trusted: true, author: "review-bot" },
      { id: "r6", state: "comment", trusted: false, author: "ghost" },
    ]);
  });

  it("solved and hidden comments are left out", () => {
    const state = readPullRequestState(
      answer(
        pullRequest({
          reviewThreads: {
            nodes: [
              {
                id: "solved",
                isResolved: true,
                path: "a.ts",
                line: 1,
                originalLine: 1,
                comments: { nodes: [comment({ id: "in-solved" })] },
              },
              {
                id: "open",
                isResolved: false,
                path: "a.ts",
                line: 4,
                originalLine: 5,
                comments: {
                  nodes: [
                    comment({ id: "visible" }),
                    comment({ id: "hidden", isMinimized: true }),
                  ],
                },
              },
            ],
          },
          comments: {
            nodes: [
              comment({ id: "general-hidden", isMinimized: true }),
              comment({ id: "general-visible" }),
            ],
          },
        })
      )
    );
    expect((state.state?.comments ?? []).map((entry) => entry.id)).toEqual([
      "visible",
      "general-visible",
    ]);
  });

  it("the first comment of a conversation and the answers", () => {
    const state = readPullRequestState(
      answer(
        pullRequest({
          reviewThreads: {
            nodes: [
              {
                id: "thread-1",
                isResolved: false,
                path: "src/a.ts",
                line: null,
                originalLine: 17,
                comments: {
                  nodes: [
                    comment({ id: "first", replyTo: null }),
                    comment({ id: "answer", replyTo: { id: "first" } }),
                  ],
                },
              },
            ],
          },
          comments: { nodes: [comment({ id: "general" })] },
        })
      )
    );
    expect(state.state?.comments).toEqual([
      {
        id: "first",
        kind: "line",
        thread: "thread-1",
        author: "alice",
        trusted: true,
        app: false,
        byAuthor: true,
        opens: true,
        file: "src/a.ts",
        line: 17,
        text: "A comment",
        url: "https://github.com/o/r/pull/12#discussion_r1",
      },
      {
        id: "answer",
        kind: "line",
        thread: "thread-1",
        author: "alice",
        trusted: true,
        app: false,
        byAuthor: true,
        opens: false,
        file: "src/a.ts",
        line: 17,
        text: "A comment",
        url: "https://github.com/o/r/pull/12#discussion_r1",
      },
      {
        id: "general",
        kind: "general",
        author: "alice",
        trusted: true,
        app: false,
        byAuthor: true,
        opens: false,
        text: "A comment",
        url: "https://github.com/o/r/pull/12#discussion_r1",
      },
    ]);
  });

  it("an address of another host is left out", () => {
    const state = readPullRequestState(
      answer(
        pullRequest({
          comments: {
            nodes: [
              comment({ id: "other", url: "https://other.example/o/r/pull/12" }),
              comment({ id: "plain", url: "http://github.com/o/r/pull/12" }),
              comment({ id: "good" }),
            ],
          },
          reviews: {
            nodes: [
              review({ id: "r-other", url: "https://other.example/o/r/12" }),
              review({ id: "r-good" }),
            ],
          },
        })
      )
    );
    expect((state.state?.comments ?? []).map((entry) => entry.id)).toEqual(["good"]);
    expect((state.state?.reviews ?? []).map((entry) => entry.id)).toEqual(["r-good"]);

    const checks = readPullRequestState(
      answer(
        withChecks([
          contextNode({ name: "external", detailsUrl: "https://ci.example.test/job/1" }),
          contextNode({ name: "plain", detailsUrl: "http://ci.example.test/job/2" }),
        ])
      )
    );
    const byName = (checks.state?.checks ?? []).map((check) => ({
      name: check.name,
      url: check.url,
    }));
    expect(byName).toEqual([
      { name: "external", url: "https://ci.example.test/job/1" },
      { name: "plain", url: undefined },
    ]);
  });
});
