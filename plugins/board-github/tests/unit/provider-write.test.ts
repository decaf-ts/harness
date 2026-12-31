/**
 * @module harness-board-github/tests/unit/provider-write
 * @summary Unit coverage for commenting on a GitHub issue.
 */
import { describe, expect, it } from "vitest";
import "reflect-metadata";
import type { BoardIntakeScope } from "../../src/contracts.js";
import { GithubBoardSourceProvider } from "../../src/provider.js";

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

  it("has no status write-back", () => {
    const provider = new GithubBoardSourceProvider();
    expect(typeof provider.writeStatus).toBe("undefined");
    expect(typeof provider.comment).toBe("function");
  });
});
