import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../src/backend/core/board/BoardSourceRegistry";
import type { BoardSourceRegistry } from "../../../src/backend/core/board/BoardSourceRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import boardBundle from "../../../plugins/board/src/index";
import boardJiraBundle from "../../../plugins/board-jira/src/index";
import boardGithubBundle from "../../../plugins/board-github/src/index";
import boardGitlabBundle from "../../../plugins/board-gitlab/src/index";
import boardLinearBundle from "../../../plugins/board-linear/src/index";
import boardZendeskBundle from "../../../plugins/board-zendesk/src/index";
import projectsBundle from "../../../plugins/projects/src/index";
import workspacesBundle from "../../../plugins/workspaces/src/index";
import { JiraBoardSourceProvider } from "../../../plugins/board-jira/src/provider";
import { GithubBoardSourceProvider } from "../../../plugins/board-github/src/provider";
import { GitlabBoardSourceProvider } from "../../../plugins/board-gitlab/src/provider";
import { LinearBoardSourceProvider } from "../../../plugins/board-linear/src/provider";
import { ZendeskBoardSourceProvider } from "../../../plugins/board-zendesk/src/provider";
import { describe, it, expect, beforeEach } from "vitest";

interface Contribution {
  kind: string;
  id: string;
  order?: number;
  [key: string]: unknown;
}

interface BundleLike {
  name: string;
  register(ctx: unknown): void | Promise<void>;
}

interface Activation {
  effects: Array<() => void>;
  dispose(): void;
}

function activate(
  bundle: BundleLike,
  pluginId: string,
  contributions: ContributionRegistry
): Activation {
  const effects: Array<() => void> = [];
  const ctx = {
    pluginId,
    registerModel: () => () => undefined,
    registerController: () => () => undefined,
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
    registerContribution(contribution: Contribution): () => void {
      return contributions.register(contribution as never, { pluginId });
    },
  };
  const registered = bundle.register(ctx);
  if (registered instanceof Promise) {
    throw new Error(`bundle ${bundle.name} returned a promise; expected sync`);
  }
  return {
    effects,
    dispose(): void {
      for (const dispose of effects.splice(0).reverse()) dispose();
    },
  };
}

function ids(contributions: Contribution[]): string[] {
  return contributions.map((contribution) => contribution.id).sort();
}

describe("M2 plugin bundles (unit)", () => {
  let sources: BoardSourceRegistry;

  beforeEach(() => {
    const cache = (
      Injectables.getRegistry() as unknown as {
        cache: Record<symbol, { instance?: unknown }>;
      }
    ).cache;
    const entry = cache[Symbol.for("harness-board-sources")];
    if (entry) entry.instance = undefined;
    sources = Service.get<BoardSourceRegistry>("harness-board-sources");
  });

  it("board bundle contributes the board page, six columns, and the local source", () => {
    const contributions = new ContributionRegistry();
    const activation = activate(boardBundle, "board", contributions);

    expect(boardBundle.name).toBe("board");
    expect(ids(contributions.contributionsOfKind("page"))).toEqual(["board"]);
    expect(
      contributions.contributionsOfKind("boardColumn").map((entry) => entry.id)
    ).toEqual([
      "backlog",
      "todo",
      "in_progress",
      "in_review",
      "blocked",
      "done",
    ]);
    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "local",
    ]);
    expect(sources.list()).toEqual([]);

    activation.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("projects and workspaces bundles contribute and dispose their own surfaces", () => {
    const contributions = new ContributionRegistry();

    const projects = activate(projectsBundle, "projects", contributions);
    expect(ids(contributions.contributionsOfKind("page"))).toEqual(["projects"]);
    expect(contributions.contributionsOfKind("settingsSection")).toEqual([]);
    projects.dispose();
    expect(contributions.contributions()).toEqual([]);

    const workspaces = activate(workspacesBundle, "workspaces", contributions);
    expect(ids(contributions.contributionsOfKind("page"))).toEqual([
      "workspaces",
    ]);
    expect(contributions.contributionsOfKind("inspectorTab")).toEqual([]);
    workspaces.dispose();
    expect(contributions.contributions()).toEqual([]);
  });

  it("jira and github bundles register their catalog entries and intake providers, and unwinding removes only their own", () => {
    const contributions = new ContributionRegistry();
    const jira = activate(boardJiraBundle, "board.jira", contributions);
    const github = activate(boardGithubBundle, "board.github", contributions);

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "github",
      "jira",
    ]);
    expect(ids(sources.list())).toEqual(["github", "jira"]);
    expect(sources.get("jira")).toMatchObject({
      id: "jira",
      provider: "jira",
      source: "jira",
    });
    expect(sources.get("github")).toMatchObject({
      id: "github",
      provider: "github",
      source: "github",
    });

    jira.dispose();
    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "github",
    ]);
    expect(ids(sources.list())).toEqual(["github"]);
    expect(sources.get("jira")).toBeUndefined();
    expect(sources.get("github")).toBeDefined();

    github.dispose();
    expect(contributions.contributions()).toEqual([]);
    expect(sources.list()).toEqual([]);
  });

  it("disabling one board-source plugin keeps local and the other source listed", () => {
    const contributions = new ContributionRegistry();
    const board = activate(boardBundle, "board", contributions);
    const jira = activate(boardJiraBundle, "board.jira", contributions);
    const github = activate(boardGithubBundle, "board.github", contributions);

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "github",
      "jira",
      "local",
    ]);
    expect(ids(sources.list())).toEqual(["github", "jira"]);

    jira.dispose();

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "github",
      "local",
    ]);
    expect(ids(sources.list())).toEqual(["github"]);
    expect(sources.get("jira")).toBeUndefined();

    expect(contributions.contributionsOfKind("boardColumn")).toHaveLength(6);
    expect(ids(contributions.contributionsOfKind("page"))).toEqual(["board"]);

    github.dispose();
    board.dispose();
    expect(contributions.contributions()).toEqual([]);
    expect(sources.list()).toEqual([]);
  });

  it("the bundle of GitLab registers its catalog entry and intake provider", () => {
    const contributions = new ContributionRegistry();
    const gitlab = activate(boardGitlabBundle, "board.gitlab", contributions);

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "gitlab",
    ]);
    expect(ids(sources.list())).toEqual(["gitlab"]);
    expect(sources.get("gitlab")).toBeInstanceOf(GitlabBoardSourceProvider);
    expect(sources.get("gitlab")).toMatchObject({
      id: "gitlab",
      title: "GitLab",
      provider: "gitlab",
      source: "gitlab",
      pluginId: "board.gitlab",
    });

    gitlab.dispose();
    expect(contributions.contributions()).toEqual([]);
    expect(sources.list()).toEqual([]);
  });

  it("the bundle of Linear registers its catalog entry and intake provider", () => {
    const contributions = new ContributionRegistry();
    const linear = activate(boardLinearBundle, "board.linear", contributions);

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "linear",
    ]);
    expect(ids(sources.list())).toEqual(["linear"]);
    expect(sources.get("linear")).toBeInstanceOf(LinearBoardSourceProvider);
    expect(sources.get("linear")).toMatchObject({
      id: "linear",
      title: "Linear",
      provider: "linear",
      source: "linear",
      pluginId: "board.linear",
    });

    linear.dispose();
    expect(contributions.contributions()).toEqual([]);
    expect(sources.list()).toEqual([]);
  });

  it("the bundle of Zendesk registers its catalog entry and intake provider", () => {
    const contributions = new ContributionRegistry();
    const zendesk = activate(boardZendeskBundle, "board.zendesk", contributions);

    expect(ids(contributions.contributionsOfKind("boardSource"))).toEqual([
      "zendesk",
    ]);
    expect(ids(sources.list())).toEqual(["zendesk"]);
    expect(sources.get("zendesk")).toBeInstanceOf(ZendeskBoardSourceProvider);
    expect(sources.get("zendesk")).toMatchObject({
      id: "zendesk",
      title: "Zendesk",
      provider: "zendesk",
      source: "zendesk",
      pluginId: "board.zendesk",
    });

    zendesk.dispose();
    expect(contributions.contributions()).toEqual([]);
    expect(sources.list()).toEqual([]);
  });

  it("maps Jira search results into normalized external tasks", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const client = {
      async search(input: {
        jql: string;
        maxResults?: number;
        fields?: string[];
      }): Promise<unknown> {
        calls.push(input as unknown as Record<string, unknown>);
        return {
          issues: [
            {
              key: "JIRA-1",
              fields: {
                summary: "Fix the board",
                description: "details",
                status: { name: "In Progress" },
                priority: { name: "High" },
                assignee: { displayName: "Ada" },
              },
            },
            {
              id: "2",
              fields: {
                summary: "   ",
                status: { name: "Done" },
                priority: { name: "Highest" },
              },
            },
            { fields: { summary: "no identity" } },
          ],
        };
      },
    };

    const rows = await new JiraBoardSourceProvider(client).intake();

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ maxResults: 100 });
    expect(calls[0].fields).toContain("summary");

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      externalId: "JIRA-1",
      title: "Fix the board",
      description: "details",
      status: "in_progress",
      priority: "high",
      assignee: "Ada",
    });
    expect(rows[1]).toMatchObject({
      externalId: "2",
      title: "2",
      status: "done",
      priority: "critical",
    });
  });

  it("maps GitHub issues into normalized external tasks", async () => {
    const client = {
      async listIssues(): Promise<unknown[]> {
        return [
          {
            number: 7,
            title: "Bug in board",
            body: "body text",
            state: "open",
            labels: [{ name: "high" }],
            html_url: "https://github.example/7",
          },
          {
            number: 8,
            title: "Closed issue",
            state: "closed",
            labels: ["critical"],
          },
          { title: "no number" },
        ];
      },
    };

    const rows = await new GithubBoardSourceProvider(client).intake();

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      externalId: "7",
      title: "Bug in board",
      description: "body text",
      status: "todo",
      priority: "high",
      externalUrl: "https://github.example/7",
    });
    expect(rows[1]).toMatchObject({
      externalId: "8",
      title: "Closed issue",
      status: "done",
      priority: "critical",
    });
  });

  it("preserves prototype intake() when a class provider is registered", async () => {
    const github = new GithubBoardSourceProvider({
      async listIssues(): Promise<unknown[]> {
        return [
          { number: 9, title: "Prototype GitHub row", state: "open" },
        ];
      },
    });
    const jira = new JiraBoardSourceProvider({
      async search(): Promise<unknown> {
        return {
          issues: [
            {
              key: "JIRA-PROTO",
              fields: { summary: "Prototype Jira row" },
            },
          ],
        };
      },
    });

    // Class methods live on the prototype, so a shallow spread at registration
    // would silently drop intake() and leave the stored provider uncallable.
    expect(typeof github.intake).toBe("function");
    expect(typeof jira.intake).toBe("function");

    const disposeGithub = sources.register(github);
    const disposeJira = sources.register(jira);

    expect(typeof sources.get("github")?.intake).toBe("function");
    expect(typeof sources.get("jira")?.intake).toBe("function");

    expect(await sources.intake("github")).toMatchObject([
      { externalId: "9", title: "Prototype GitHub row" },
    ]);
    expect(await sources.intake("jira")).toMatchObject([
      { externalId: "JIRA-PROTO", title: "Prototype Jira row" },
    ]);

    disposeGithub();
    disposeJira();
  });
});
