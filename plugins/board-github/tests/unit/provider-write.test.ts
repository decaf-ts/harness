/**
 * @module harness-board-github/tests/unit/provider-write
 * @summary Unit coverage for writing back to a GitHub issue: its comments and
 * the state written with the card.
 */
import { describe, expect, it } from "vitest";
import "reflect-metadata";
import type { BoardIntakeScope } from "../../src/contracts.js";
import {
  BoardGithubService,
  GithubBoardSourceProvider,
} from "../../src/provider.js";

const fixedSecret = {
  async resolve(): Promise<string> {
    return "github-token";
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
          baseUrl: "https://scoped.github.example",
          owner: "configured-owner",
          repo: "configured-repo",
        },
      },
    },
    credential: {
      binding: { secretRef: "secretRef:GITHUB_SCOPED_TOKEN" },
    },
  };
}

function stateClient(options: { state?: string; fail?: unknown } = {}) {
  const calls = {
    setState: [] as Array<{
      number: number;
      state: "open" | "closed";
      reason?: string;
    }>,
  };
  let state = options.state ?? "open";
  return {
    calls,
    client: {
      async issueState(): Promise<"open" | "closed" | undefined> {
        return state === "closed" ? "closed" : "open";
      },
      async setState(
        number: number,
        next: "open" | "closed",
        reason?: "completed" | "not_planned" | "reopened"
      ): Promise<void> {
        calls.setState.push({
          number,
          state: next,
          ...(reason !== undefined ? { reason } : {}),
        });
        if (options.fail) throw options.fail;
        state = next;
      },
    },
  };
}

describe("GitHub board source provider write-back (unit)", () => {
  it("comments on the issue named by the full id", async () => {
    const calls: Array<{
      owner?: string;
      repo?: string;
      number: number;
      body: string;
    }> = [];
    const client = {
      async listIssues(): Promise<unknown[]> {
        return [];
      },
      async commentOnIssue(input: {
        owner?: string;
        repo?: string;
        number: number;
        body: string;
      }) {
        calls.push(input);
        return { id: 1 };
      },
    };
    const provider = new GithubBoardSourceProvider(client, {
      secretResolver: fixedSecret,
    });

    await provider.comment("acme/app#7", "Ready for review.", scope());

    expect(calls).toEqual([
      {
        owner: "acme",
        repo: "app",
        number: 7,
        body: "Ready for review.",
      },
    ]);
  });

  it("closes an open issue as completed", async () => {
    const double = stateClient({ state: "open" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#7",
      "closed",
      scope()
    );

    expect(result).toEqual({ done: true, externalStatus: "closed" });
    expect(double.calls.setState).toEqual([
      { number: 7, state: "closed", reason: "completed" },
    ]);
  });

  it("opens a closed issue again as reopened", async () => {
    const double = stateClient({ state: "closed" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#8",
      "  Open ",
      scope()
    );

    expect(result).toEqual({ done: true, externalStatus: "open" });
    expect(double.calls.setState).toEqual([
      { number: 8, state: "open", reason: "reopened" },
    ]);
  });

  it("closes an issue as not planned", async () => {
    const double = stateClient({ state: "open" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#9",
      "Not Planned",
      scope()
    );

    expect(result).toEqual({ done: true, externalStatus: "closed" });
    expect(double.calls.setState).toEqual([
      { number: 9, state: "closed", reason: "not_planned" },
    ]);
  });

  it("sends nothing when the issue already holds the state", async () => {
    const double = stateClient({ state: "closed" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#10",
      "closed",
      scope()
    );

    expect(result).toEqual({ done: true, externalStatus: "closed" });
    expect(double.calls.setState).toEqual([]);
  });

  it("refuses a name GitHub does not have", async () => {
    const double = stateClient({ state: "open" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#11",
      "done",
      scope()
    );

    expect(result).toEqual({
      done: false,
      why: "GitHub has only open, closed and not planned",
    });
    expect(double.calls.setState).toEqual([]);
  });

  it("refuses an issue of another repository", async () => {
    const double = stateClient({ state: "open" });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "other-owner/other-repo#12",
      "closed",
      scope()
    );

    expect(result).toEqual({
      done: false,
      why: "The issue is of another repository",
    });
    expect(double.calls.setState).toEqual([]);
  });

  it("answers why when the key may not change the issue", async () => {
    const double = stateClient({
      state: "open",
      fail: { response: { status: 403 } },
    });
    const provider = new GithubBoardSourceProvider(double.client, {
      secretResolver: fixedSecret,
    });

    const result = await provider.writeStatus(
      "configured-owner/configured-repo#13",
      "closed",
      scope()
    );

    expect(result).toEqual({
      done: false,
      why: "The key may not change issues of this repository",
    });
  });

  it("reads and changes the state of an issue through the GitHub service", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const service = new BoardGithubService();
    await service.initialize({
      baseUrl: "https://api.github.test",
      owner: "acme",
      repo: "app",
      token: "github-token",
    });
    (service as unknown as { _client: unknown })._client = {
      async get(url: string) {
        calls.push({ method: "get", url });
        return { data: { state: "open" } };
      },
      async patch(url: string, body: Record<string, unknown>) {
        calls.push({ method: "patch", url, body });
        return { data: {} };
      },
    };

    expect(await service.issueState(5)).toBe("open");
    await service.setState(5, "closed", "not_planned");

    expect(calls).toEqual([
      { method: "get", url: "/repos/acme/app/issues/5" },
      {
        method: "patch",
        url: "/repos/acme/app/issues/5",
        body: { state: "closed", state_reason: "not_planned" },
      },
    ]);
  });


  it("answers why when the service refuses the issue with 403 or 404", async () => {
    for (const status of [403, 404]) {
      const service = new BoardGithubService();
      await service.initialize({
        baseUrl: "https://api.github.test",
        owner: "configured-owner",
        repo: "configured-repo",
        token: "github-token",
      });
      (service as unknown as { _client: unknown })._client = {
        async get() {
          throw { response: { status, data: {} } };
        },
      };
      const provider = new GithubBoardSourceProvider(service, {
        secretResolver: fixedSecret,
        allowPrivateBaseUrl: true,
      });

      const result = await provider.writeStatus(
        "configured-owner/configured-repo#14",
        "closed",
        scope()
      );

      expect(result).toEqual({
        done: false,
        why: "The key may not change issues of this repository",
      });
    }
  });
});
