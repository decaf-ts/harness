/**
 * @module harness-board-gitlab/tests/unit/provider
 * @summary The GitLab provider and its service: normalized items, pages and
 * end, `since`, the base address with and without `/api/v4`, `knows`, `pick`,
 * state and comment.
 */
import "reflect-metadata";
import { describe, expect, it } from "vitest";
import type { GitlabServiceConfig } from "@decaf-ts/integrations/devops/gitlab";
import type { BoardIntakeScope } from "../../src/contracts";
import {
  BoardGitlabService,
  GitlabBoardSourceProvider,
  type GitlabListClient,
} from "../../src/provider";

const SECRET = "glpat-test-token";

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

function providerOf(
  client: GitlabListClient,
  configs: Array<GitlabServiceConfig | undefined> = []
): GitlabBoardSourceProvider {
  return new GitlabBoardSourceProvider(undefined, {
    secretResolver: { resolve: async () => SECRET },
    createClient(config) {
      configs.push(config);
      return client;
    },
  });
}

describe("BoardGitlabService", () => {
  it("reads updated desc with the filters, and says last from the raw page", async () => {
    const calls: Array<{ url: string; params: Record<string, unknown> }> = [];
    const responses: unknown[][] = [
      Array.from({ length: 100 }, (_, index) => ({ iid: index + 1, title: `Issue ${index + 1}` })),
      [{ iid: 101, title: "Last" }],
    ];
    const service = new BoardGitlabService();
    (service as unknown as { _config: unknown })._config = {
      projectId: "group/sub/app",
    };
    (service as unknown as { _client: unknown })._client = {
      async get(url: string, options?: { params?: Record<string, unknown> }) {
        calls.push({ url, params: options?.params ?? {} });
        return { data: responses[calls.length - 1] ?? [] };
      },
    };
    const first = await service.issuesPage({
      page: 1,
      state: "opened",
      since: Date.parse("2026-12-28T00:00:00.000Z"),
      labels: ["bug", "urgent"],
    });
    expect(calls[0].url).toBe("/projects/group%2Fsub%2Fapp/issues");
    expect(calls[0].params).toMatchObject({
      state: "opened",
      order_by: "updated_at",
      sort: "desc",
      scope: "all",
      per_page: 100,
      page: 1,
      updated_after: "2026-12-28T00:00:00.000Z",
      labels: "bug,urgent",
    });
    expect(first.last).toBe(false);
    expect(first.issues).toHaveLength(100);

    const second = await service.issuesPage({ page: 2, state: "all" });
    expect(second.last).toBe(true);
    expect(second.issues).toHaveLength(1);
    expect(calls[1].params).not.toHaveProperty("updated_after");
    expect(calls[1].params).not.toHaveProperty("labels");
  });
});

describe("GitlabBoardSourceProvider", () => {
  it("normalizes items with their reference, milestone, labels, notes and date", async () => {
    const client: GitlabListClient = {
      async issuesPage() {
        return {
          last: true,
          issues: [
            {
              iid: 7,
              title: "Fix the pipe",
              description: "details",
              state: "opened",
              web_url: "https://gitlab.example/group/sub/app/-/issues/7",
              references: { full: "group/sub/app#7" },
              labels: ["bug"],
              milestone: { title: "v1" },
              user_notes_count: 4,
              updated_at: "2026-12-29T12:00:00.000Z",
            },
            {
              iid: 8,
              title: "Closed",
              state: "closed",
              references: { full: "group/sub/app#8" },
            },
          ],
        };
      },
    };
    const rows = await providerOf(client).intake(
      scopedScope({ projectPath: "group/sub/app", baseUrl: "https://gitlab.example" })
    );
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "group/sub/app#7",
        title: "Fix the pipe",
        description: "details",
        status: "todo",
        externalStatus: "open",
        externalUrl: "https://gitlab.example/group/sub/app/-/issues/7",
        labels: ["bug", "sprint: v1"],
        comments: 4,
        updatedAt: Date.parse("2026-12-29T12:00:00.000Z"),
      }),
      expect.objectContaining({
        externalId: "group/sub/app#8",
        status: "done",
        externalStatus: "closed",
      }),
    ]);
  });

  it("reads pages until last and passes since", async () => {
    const calls: Array<{ page: number; state: string; since?: number }> = [];
    const client: GitlabListClient = {
      async issuesPage(input) {
        calls.push(input);
        if (input.page === 1) {
          return {
            last: false,
            issues: [{ iid: 1, title: "One", state: "opened" }],
          };
        }
        return {
          last: true,
          issues: [{ iid: 2, title: "Two", state: "closed" }],
        };
      },
    };
    const since = Date.parse("2026-12-28T00:00:00.000Z");
    const rows = await providerOf(client).intake(
      scopedScope({ projectPath: "group/app", baseUrl: "https://gitlab.example" }),
      { since }
    );
    expect(calls).toEqual([
      { page: 1, state: "opened", since },
      { page: 2, state: "opened", since },
    ]);
    expect(rows.map((row) => row.title)).toEqual(["One", "Two"]);
  });

  it("stops after 10 pages", async () => {
    let pages = 0;
    const client: GitlabListClient = {
      async issuesPage() {
        pages += 1;
        return {
          last: false,
          issues: [{ iid: pages, title: `Issue ${pages}`, state: "opened" }],
        };
      },
    };
    const rows = await providerOf(client).intake(
      scopedScope({ projectPath: "group/app" })
    );
    expect(pages).toBe(10);
    expect(rows).toHaveLength(10);
  });

  it("uses the public API address or adds /api/v4 once", async () => {
    const client: GitlabListClient = {
      async issuesPage() {
        return { issues: [], last: true };
      },
    };
    const configs: Array<GitlabServiceConfig | undefined> = [];
    const provider = providerOf(client, configs);
    await provider.intake(scopedScope({ projectPath: "group/app" }));
    expect(configs[0]?.baseUrl).toBe("https://gitlab.com/api/v4");
    expect(configs[0]?.projectId).toBe("group/app");

    await provider.intake(
      scopedScope({ projectPath: "group/app", baseUrl: "https://gitlab.example" })
    );
    expect(configs[1]?.baseUrl).toBe("https://gitlab.example/api/v4");

    await provider.intake(
      scopedScope({
        projectPath: "group/app",
        baseUrl: "https://gitlab.example/api/v4/",
      })
    );
    expect(configs[2]?.baseUrl).toBe("https://gitlab.example/api/v4");

    await provider.intake(
      scopedScope({ projectPath: "group/app", baseUrl: "https://gitlab.example/api/" })
    );
    expect(configs[3]?.baseUrl).toBe("https://gitlab.example/api/v4");
  });

  it("passes the labels of the person, joined by commas, on each page", async () => {
    const calls: Array<{ page: number; labels?: string[] }> = [];
    const client: GitlabListClient = {
      async issuesPage(input) {
        calls.push({ page: input.page, labels: input.labels });
        return { issues: [], last: true };
      },
    };
    await providerOf(client).intake(
      scopedScope({ projectPath: "group/app", labels: ["bug", "urgent"] })
    );
    expect(calls).toEqual([{ page: 1, labels: ["bug", "urgent"] }]);
  });

  it("knows the addresses of the binding project and its host only", () => {
    const provider = providerOf({ async issuesPage() { return { issues: [], last: true }; } });
    const scope = scopedScope({
      projectPath: "group/sub/app",
      baseUrl: "https://gitlab.example",
    });
    expect(
      provider.knows("https://gitlab.example/group/sub/app/-/issues/7", scope)
    ).toBe(true);
    expect(
      provider.knows(
        "https://gitlab.example/group/sub/app/-/work_items/9",
        scope
      )
    ).toBe(true);
    expect(
      provider.knows("https://gitlab.example/group/sub/app/-/issues/7")
    ).toBe(false);
    expect(
      provider.knows("http://gitlab.example/group/sub/app/-/issues/7", scope)
    ).toBe(false);
    expect(
      provider.knows("https://gitlab.example/other/app/-/issues/7", scope)
    ).toBe(false);
    expect(
      provider.knows("https://other.example/group/sub/app/-/issues/7", scope)
    ).toBe(false);
  });

  it("brings an issue by its address with pick", async () => {
    const asked: number[] = [];
    const client: GitlabListClient = {
      async issue(iid) {
        asked.push(iid);
        return {
          iid,
          title: "By address",
          state: "opened",
          web_url: "https://gitlab.example/group/sub/app/-/work_items/9",
          references: { full: "group/sub/app#9" },
        };
      },
    };
    const answers = await providerOf(client).pick(
      [
        "https://gitlab.example/group/sub/app/-/work_items/9",
        "https://gitlab.example/group/sub/app/-/issues/10",
        "https://other.example/x/-/issues/1",
      ],
      scopedScope({
        projectPath: "group/sub/app",
        baseUrl: "https://gitlab.example",
      })
    );
    expect(asked).toEqual([9, 10]);
    expect(answers[0]).toMatchObject({
      link: "https://gitlab.example/group/sub/app/-/work_items/9",
      item: { externalId: "group/sub/app#9", title: "By address", externalStatus: "open" },
    });
    expect(answers[1]).toMatchObject({
      link: "https://gitlab.example/group/sub/app/-/issues/10",
    });
    expect(answers[2]).toEqual({
      link: "https://other.example/x/-/issues/1",
      why: "Not a GitLab issue address",
    });
  });

  it("reads the state first and closes or reopens the issue", async () => {
    const events: Array<{ iid: number; event: string }> = [];
    let state = "opened";
    const client: GitlabListClient = {
      async issue() {
        return { iid: 7, state };
      },
      async setState(iid, event) {
        events.push({ iid, event });
        state = event === "close" ? "closed" : "opened";
      },
    };
    const provider = providerOf(client);
    const scope = scopedScope({ projectPath: "group/sub/app" });
    expect(await provider.writeStatus("group/sub/app#7", "closed", scope)).toEqual({
      done: true,
      externalStatus: "closed",
    });
    expect(events).toEqual([{ iid: 7, event: "close" }]);
    expect(await provider.writeStatus("group/sub/app#7", "closed", scope)).toEqual({
      done: true,
      externalStatus: "closed",
    });
    expect(events).toHaveLength(1);
    expect(await provider.writeStatus("group/sub/app#7", "open", scope)).toEqual({
      done: true,
      externalStatus: "open",
    });
    expect(events).toEqual([
      { iid: 7, event: "close" },
      { iid: 7, event: "reopen" },
    ]);
    expect(await provider.writeStatus("group/sub/app#7", "not planned", scope)).toEqual({
      done: false,
      why: "GitLab has only open and closed",
    });
    expect(await provider.writeStatus("other/app#7", "open", scope)).toEqual({
      done: false,
      why: "The issue is of another project",
    });
  });

  it("answers not done on a key that may not change the issue", async () => {
    const client: GitlabListClient = {
      async issue() {
        const error = new Error("forbidden") as Error & { status?: number };
        error.status = 403;
        throw error;
      },
      async setState() {
        throw new Error("unreachable");
      },
    };
    expect(
      await providerOf(client).writeStatus(
        "group/sub/app#7",
        "closed",
        scopedScope({ projectPath: "group/sub/app" })
      )
    ).toEqual({
      done: false,
      why: "The key may not change issues of this project",
    });
  });

  it("comments on the issue by its reference text", async () => {
    const comments: Array<{ projectId?: string; iid: number; body: string }> = [];
    const client: GitlabListClient = {
      async commentOnIssue(input) {
        comments.push(input);
      },
    };
    const provider = providerOf(client);
    const scope = scopedScope({ projectPath: "group/sub/app" });
    await provider.comment("group/sub/app#7", "ready for review", scope);
    expect(comments).toEqual([
      { projectId: "group/sub/app", iid: 7, body: "ready for review" },
    ]);
  });

  it("checks the project and creates nothing", async () => {
    let checked = 0;
    let listed = 0;
    const client: GitlabListClient = {
      async getProject() {
        checked += 1;
        return { id: 1 };
      },
      async issuesPage() {
        listed += 1;
        return { issues: [], last: true };
      },
    };
    await providerOf(client).check(scopedScope({ projectPath: "group/app" }));
    expect(checked).toBe(1);
    expect(listed).toBe(0);
  });

  it("resolves the key from the GitLab secret namespace only", async () => {
    const provider = new GitlabBoardSourceProvider(undefined, {
      createClient() {
        return { async issuesPage() { return { issues: [], last: true }; } };
      },
    });
    await expect(
      provider.intake(
        scopedScope({ projectPath: "group/app" }, "secretRef:DATABASE_URL")
      )
    ).rejects.toThrow(/permitted secret namespace/i);
    process.env.GITLAB_TEST_TOKEN = SECRET;
    try {
      const configs: Array<GitlabServiceConfig | undefined> = [];
      const live = new GitlabBoardSourceProvider(undefined, {
        createClient(config) {
          configs.push(config);
          return { async issuesPage() { return { issues: [], last: true }; } };
        },
      });
      await live.intake(
        scopedScope({ projectPath: "group/app" }, "secretRef:GITLAB_TEST_TOKEN")
      );
      expect(configs[0]?.token).toBe(SECRET);
    } finally {
      delete process.env.GITLAB_TEST_TOKEN;
    }
  });
});
