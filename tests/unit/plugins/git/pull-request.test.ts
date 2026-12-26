import "reflect-metadata";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import {
  parseRemoteAddress,
  splitPullRequestSuggestion,
  suggestPullRequestTexts,
  validatePullRequestRequest,
} from "../../../../plugins/git/src/backend/pull-request";
import {
  GIT_PR_COMMITS_MAX,
  GIT_PR_TITLE_MAX,
} from "../../../../plugins/git/src/shared/contracts";
import {
  GITHUB_REMOTE_URL,
  git,
  initWorkspaces,
  installFakeGh,
  installGitOnlyPath,
  pullRequestService,
  seedRepo,
  type FakeGh,
  type GhAnswer,
  type Workspaces,
} from "./git-support";
import { describe, it, expect } from "vitest";

function answerGraph(data: Record<string, unknown>): GhAnswer {
  return { exit: 0, stdout: JSON.stringify({ data }) };
}

function graphRepository(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    nameWithOwner: "o/r",
    defaultBranchRef: { name: "main", target: { oid: null } },
    headRef: null,
    typedBaseRef: null,
    pullRequestTemplates: [],
    pullRequests: { nodes: [] },
    parent: null,
    ...overrides,
  };
}

function graphAnswer(overrides: Record<string, unknown> = {}): GhAnswer {
  return answerGraph({ repository: graphRepository(overrides) });
}

interface Ctx {
  workspaces: Workspaces;
  gh: FakeGh;
}

async function setup(answers: GhAnswer[] = [graphAnswer()]): Promise<Ctx> {
  const workspaces = await initWorkspaces();
  const gh = await installFakeGh(answers);
  return { workspaces, gh };
}

async function teardown(ctx: Ctx): Promise<void> {
  await ctx.gh.dispose();
  await ctx.workspaces.dispose();
}

interface GithubRepo {
  repo: string;
  bare: string;
  main: string;
  workspaceId: string;
}

async function githubRepo(
  workspaces: Workspaces,
  name: string,
  address: string = GITHUB_REMOTE_URL
): Promise<GithubRepo> {
  const bare = join(workspaces.root, `${name}.git`);
  git(workspaces.root, "init", "-q", "--bare", bare);
  const repo = await seedRepo(join(workspaces.root, name), { "a.txt": "a\n" });
  git(repo, "remote", "add", "origin", address);
  const main = git(repo, "rev-parse", "HEAD").trim();
  git(repo, "push", "-q", bare, "main:refs/heads/main");
  const workspaceId = await workspaces.create(repo);
  return { repo, bare, main, workspaceId };
}

function commitFile(
  repo: string,
  file: string,
  content: string,
  subject: string,
  body?: string
): string {
  writeFileSync(join(repo, file), content);
  git(repo, "add", file);
  git(
    repo,
    "commit",
    "-q",
    "-m",
    body === undefined ? subject : `${subject}\n\n${body}`
  );
  return git(repo, "rev-parse", "HEAD").trim();
}

function oid(repo: string, rev = "HEAD"): string {
  return git(repo, "rev-parse", rev).trim();
}

function isPidGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


describe("pull-request rules (unit)", () => {
  it("PR2 the remote is one repository of a host", async () => {
    const accepted: Array<[string, string, string]> = [
      ["git@github.com:o/r.git", "github.com", "o/r"],
      ["git@github.com:o/r", "github.com", "o/r"],
      ["ssh://git@github.com/o/r.git", "github.com", "o/r"],
      ["ssh://git@github.com/o/r", "github.com", "o/r"],
      ["ssh://git@ssh.github.com:443/o/r.git", "github.com", "o/r"],
      ["ssh://git@ssh.github.com:443/o/r", "github.com", "o/r"],
      ["https://user:password@github.com/o/r.git", "github.com", "o/r"],
      ["https://user:password@github.com/o/r", "github.com", "o/r"],
      ["https://github.com/o/r.git", "github.com", "o/r"],
    ];
    for (const [address, host, repository] of accepted) {
      expect({ address, parsed: parseRemoteAddress(address) }).toEqual({
        address,
        parsed: { host, repository },
      });
    }
    for (const address of [
      "/local/path/repo.git",
      "file:///local/o/r.git",
      "https://github.com;evil/o/r.git",
      "https://github.com/o/r/extra.git",
      "https://github.com/onlyone",
      "https://gitlab.com/o/r.git;x",
    ]) {
      expect({ address, parsed: parseRemoteAddress(address) }).toEqual({
        address,
        parsed: null,
      });
    }
    expect(parseRemoteAddress("https://gitlab.com/o/r.git")).toEqual({
      host: "gitlab.com",
      repository: "o/r",
    });

    const ctx = await setup();
    try {
      const local = await githubRepo(ctx.workspaces, "local-remote");
      git(local.repo, "remote", "set-url", "origin", "/tmp/o/r.git");
      const localView = await pullRequestService().view(local.workspaceId);
      expect(localView.blocked).toBe("remote-not-github");
      expect(localView.host).toBeUndefined();
      expect(await ctx.gh.calls()).toHaveLength(0);

      const doubled = await githubRepo(ctx.workspaces, "double-remote");
      git(
        doubled.repo,
        "remote",
        "set-url",
        "--push",
        "origin",
        "https://github.com/a/b.git"
      );
      git(
        doubled.repo,
        "remote",
        "set-url",
        "--push",
        "--add",
        "origin",
        "https://github.com/c/d.git"
      );
      const doubledView = await pullRequestService().view(doubled.workspaceId);
      expect(doubledView.blocked).toBe("remote-not-github");
      expect(doubledView.host).toBeUndefined();

      const semicolon = await githubRepo(
        ctx.workspaces,
        "semicolon",
        "https://github.com;evil/o/r.git"
      );
      const semicolonView = await pullRequestService().view(
        semicolon.workspaceId
      );
      expect(semicolonView.blocked).toBe("remote-not-github");
      expect(semicolonView.host).toBeUndefined();
      expect(await ctx.gh.calls()).toHaveLength(0);

      const pushed = await githubRepo(
        ctx.workspaces,
        "push-wins",
        "https://github.com/fetch/repo.git"
      );
      git(
        pushed.repo,
        "remote",
        "set-url",
        "--push",
        "origin",
        "https://github.com/push/repo.git"
      );
      git(pushed.repo, "checkout", "-q", "-b", "feature/x");
      const head = commitFile(pushed.repo, "b.txt", "b\n", "feat: b");
      await ctx.gh.setAnswers([
        graphAnswer({
          nameWithOwner: "push/repo",
          defaultBranchRef: { name: "main", target: { oid: pushed.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const pushedView = await pullRequestService().view(pushed.workspaceId);
      expect(pushedView.host).toBe("github.com");
      expect(pushedView.repository).toBe("push/repo");
      expect(pushedView.head).toBe(head);
    } finally {
      await teardown(ctx);
    }
  });

  it("PR9 proposes title and description", async () => {
    const one = suggestPullRequestTexts({
      branch: "feature/one",
      commits: [{ hash: "a", subject: "feat: add thing", body: "Body paragraph here" }],
    });
    expect(one).toEqual({ title: "feat: add thing", description: "Body paragraph here" });
    const three = suggestPullRequestTexts({
      branch: "feature/add-login",
      commits: [
        { hash: "a", subject: "first" },
        { hash: "b", subject: "second" },
        { hash: "c", subject: "third" },
      ],
    });
    expect(three).toEqual({
      title: "Feature add login",
      description: "- first\n- second\n- third",
    });
    const templated = suggestPullRequestTexts({
      branch: "feature/add-login",
      commits: [
        { hash: "a", subject: "first" },
        { hash: "b", subject: "second" },
      ],
      template: "Template body\n",
    });
    expect(templated.description).toBe("Template body");
    expect(
      splitPullRequestSuggestion("feat: title\n\nBody line\nMore")
    ).toEqual({ title: "feat: title", description: "Body line\nMore" });
    expect(splitPullRequestSuggestion("")).toEqual({ title: "", description: "" });

    const ctx = await setup();
    try {
      const single = await githubRepo(ctx.workspaces, "one-commit");
      git(single.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(single.repo, "b.txt", "b\n", "feat: single subject", "Single body");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: single.main } },
        }),
      ]);
      const singleView = await pullRequestService().view(single.workspaceId);
      expect(singleView.blocked).toBeUndefined();
      expect(singleView.title).toBe("feat: single subject");
      expect(singleView.description).toBe("Single body");

      const triple = await githubRepo(ctx.workspaces, "three-commits");
      git(triple.repo, "checkout", "-q", "-b", "feature/add-login");
      commitFile(triple.repo, "b.txt", "b\n", "first commit");
      commitFile(triple.repo, "c.txt", "c\n", "second commit");
      commitFile(triple.repo, "d.txt", "d\n", "third commit");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: triple.main } },
        }),
      ]);
      const tripleView = await pullRequestService().view(triple.workspaceId);
      expect(tripleView.title).toBe("Feature add login");
      expect(tripleView.description).toBe(
        "- first commit\n- second commit\n- third commit"
      );

      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: triple.main } },
          pullRequestTemplates: [
            { filename: "PULL_REQUEST_TEMPLATE.md", body: "From the template" },
          ],
        }),
      ]);
      const templatedView = await pullRequestService().view(triple.workspaceId);
      expect(templatedView.description).toBe("From the template");

      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: single.main } },
          pullRequestTemplates: [
            { filename: "PULL_REQUEST_TEMPLATE.md", body: "Single template" },
          ],
        }),
      ]);
      const singleTemplated = await pullRequestService().view(single.workspaceId);
      expect(singleTemplated.description).toBe("Single template");
    } finally {
      await teardown(ctx);
    }
  });

  it("PR18 refuses a request that is not valid", () => {
    const base = {
      remote: "origin",
      repository: "o/r",
      baseRepository: "o/r",
      branch: "feature/x",
      base: "main",
      head: "a".repeat(40),
      remoteHead: null as string | null,
      title: "A title",
      description: "A description",
      draft: false,
    };
    expect(validatePullRequestRequest(base).title).toBe("A title");
    const invalid: Record<string, unknown>[] = [
      { ...base, title: "" },
      { ...base, title: "line\nbreak" },
      { ...base, title: "a".repeat(GIT_PR_TITLE_MAX + 1) },
      { ...base, description: "d".repeat(65537) },
      { ...base, draft: "yes" },
      { ...base, head: "--all" },
      { ...base, base: "-x" },
      { ...base, branch: "-x" },
      { ...base, remote: "--upload-pack=x" },
      { ...base, remoteHead: "--all" },
    ];
    for (const body of invalid) {
      expect(() => validatePullRequestRequest(body)).toThrowError(
        expect.objectContaining({ code: 400 })
      );
    }
    expect(GIT_PR_COMMITS_MAX).toBe(50);
  });
});

describe("pull-request view against GitHub (unit)", () => {
  it("PR1 one code for each state of the branch", async () => {
    const ctx = await setup();
    try {
      // detached wins over the missing remote
      const detached = await githubRepo(ctx.workspaces, "detached");
      git(detached.repo, "checkout", "-q", "--detach");
      const detachedView = await pullRequestService().view(detached.workspaceId);
      expect(detachedView.blocked).toBe("detached");

      const noRemote = await githubRepo(ctx.workspaces, "no-remote");
      git(noRemote.repo, "remote", "remove", "origin");
      const noRemoteView = await pullRequestService().view(noRemote.workspaceId);
      expect(noRemoteView.blocked).toBe("no-remote");

      const notGithub = await githubRepo(
        ctx.workspaces,
        "not-github",
        "https://git.example.test/o/r.git"
      );
      await ctx.gh.setAnswers([{ exit: 1, stderr: "not logged in" }]);
      const notGithubView = await pullRequestService().view(notGithub.workspaceId);
      expect(notGithubView.blocked).toBe("remote-not-github");
      expect(notGithubView.host).toBe("git.example.test");

      const signedOut = await githubRepo(ctx.workspaces, "signed-out");
      await ctx.gh.setAnswers([{ exit: 4, stderr: "gh auth login required" }]);
      const signedOutView = await pullRequestService().view(signedOut.workspaceId);
      expect(signedOutView.blocked).toBe("gh-signed-out");

      const unreachable = await githubRepo(ctx.workspaces, "unreachable");
      await ctx.gh.setAnswers([{ exit: 1, stderr: "HTTP 500: Internal Server Error" }]);
      const unreachableView = await pullRequestService().view(unreachable.workspaceId);
      expect(unreachableView.blocked).toBe("github-unreachable");

      const missingRepo = await githubRepo(ctx.workspaces, "missing-repo");
      await ctx.gh.setAnswers([
        {
          exit: 1,
          stdout: JSON.stringify({
            errors: [
              { type: "NOT_FOUND", path: ["repository"], message: "Could not resolve to a Repository with the name 'o/r'." },
            ],
          }),
        },
      ]);
      const missingRepoView = await pullRequestService().view(missingRepo.workspaceId);
      expect(missingRepoView.blocked).toBe("repository-not-found");

      const emptyGithub = await githubRepo(ctx.workspaces, "empty-github");
      await ctx.gh.setAnswers([graphAnswer({ defaultBranchRef: null })]);
      const emptyView = await pullRequestService().view(emptyGithub.workspaceId);
      expect(emptyView.blocked).toBe("base-not-found");

      const mainRepo = await githubRepo(ctx.workspaces, "on-main");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: mainRepo.main } },
        }),
      ]);
      const onBaseView = await pullRequestService().view(mainRepo.workspaceId);
      expect(onBaseView.blocked).toBe("on-base");

      const feature = await githubRepo(ctx.workspaces, "feature");
      git(feature.repo, "checkout", "-q", "-b", "feature/x");
      const featureHead = commitFile(feature.repo, "b.txt", "b\n", "feat: b");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: feature.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const readyView = await pullRequestService().view(feature.workspaceId);
      expect(readyView.blocked).toBeUndefined();
      expect(readyView.branch).toBe("feature/x");
      expect(readyView.base).toBe("main");
      expect(readyView.head).toBe(featureHead);
      expect(readyView.repository).toBe("o/r");

      // an upstream of origin/main does not make feature/x the base
      git(feature.repo, "update-ref", "refs/remotes/origin/main", feature.main);
      git(feature.repo, "branch", "--set-upstream-to=origin/main", "feature/x");
      const upstreamView = await pullRequestService().view(feature.workspaceId);
      expect(upstreamView.blocked).toBeUndefined();
      expect(upstreamView.branch).toBe("feature/x");

      // a typed base equal to the branch is on-base
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: feature.main } },
          typedBaseRef: { target: { oid: featureHead } },
        }),
      ]);
      const typedSame = await pullRequestService().view(feature.workspaceId, {
        base: "feature/x",
      });
      expect(typedSame.blocked).toBe("on-base");

      // a typed base that is not on GitHub is base-not-found
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: feature.main } },
          typedBaseRef: null,
        }),
      ]);
      const typedMissing = await pullRequestService().view(feature.workspaceId, {
        base: "release",
      });
      expect(typedMissing.blocked).toBe("base-not-found");

      // behind: GitHub has a commit that is not in the history of the local head
      const ahead = await githubRepo(ctx.workspaces, "behind");
      git(ahead.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(ahead.repo, "b.txt", "b\n", "feat: b");
      const unknown = "f".repeat(40);
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: ahead.main } },
          headRef: { target: { oid: unknown } },
        }),
      ]);
      const behindView = await pullRequestService().view(ahead.workspaceId);
      expect(behindView.blocked).toBe("behind");

      // no-commits: the branch has nothing the base does not have
      const noCommits = await githubRepo(ctx.workspaces, "no-commits");
      git(noCommits.repo, "checkout", "-q", "-b", "feature/x");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: noCommits.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const noCommitsView = await pullRequestService().view(noCommits.workspaceId);
      expect(noCommitsView.blocked).toBe("no-commits");

      // a fork on its main against the parent's main is ready
      const fork = await githubRepo(ctx.workspaces, "fork");
      commitFile(fork.repo, "fork.txt", "fork\n", "fork work");
      const forkHead = oid(fork.repo);
      await ctx.gh.setAnswers([
        graphAnswer({
          nameWithOwner: "me/r",
          defaultBranchRef: { name: "main", target: { oid: forkHead } },
          headRef: { target: { oid: null } },
          parent: graphRepository({
            nameWithOwner: "up/r",
            defaultBranchRef: { name: "main", target: { oid: fork.main } },
          }),
        }),
      ]);
      const forkView = await pullRequestService().view(fork.workspaceId);
      expect(forkView.blocked).toBeUndefined();
      expect(forkView.repository).toBe("me/r");
      expect(forkView.baseRepository).toBe("up/r");
      expect(forkView.base).toBe("main");

      // gh missing: a PATH with only git
      const onlyGit = await installGitOnlyPath();
      try {
        const noGh = await githubRepo(ctx.workspaces, "gh-missing");
        git(noGh.repo, "checkout", "-q", "-b", "feature/x");
        commitFile(noGh.repo, "b.txt", "b\n", "feat: b");
        const noGhView = await pullRequestService().view(noGh.workspaceId);
        expect(noGhView.blocked).toBe("gh-missing");
      } finally {
        await onlyGit.dispose();
      }

      // the first of the table wins: no remote before gh missing
      const onlyGitAgain = await installGitOnlyPath();
      try {
        const noRemoteFirst = await githubRepo(ctx.workspaces, "first-wins");
        git(noRemoteFirst.repo, "remote", "remove", "origin");
        const firstView = await pullRequestService().view(
          noRemoteFirst.workspaceId
        );
        expect(firstView.blocked).toBe("no-remote");
      } finally {
        await onlyGitAgain.dispose();
      }
    } finally {
      await teardown(ctx);
    }
  });

  it("PR3 asks nothing of a host gh does not know", async () => {
    const ctx = await setup([
      { exit: 1, stderr: "You are not logged into git.example.test" },
    ]);
    try {
      const repo = await githubRepo(
        ctx.workspaces,
        "enterprise",
        "https://git.example.test/o/r.git"
      );
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(repo.repo, "b.txt", "b\n", "feat: b");
      const view = await pullRequestService().view(repo.workspaceId);
      expect(view.blocked).toBe("remote-not-github");
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.argv).toEqual([
        "auth",
        "status",
        "--hostname",
        "git.example.test",
      ]);

      await ctx.gh.setAnswers([
        { exit: 0, stdout: "Logged in to git.example.test" },
        graphAnswer({
          nameWithOwner: "o/r",
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
        }),
      ]);
      const ok = await pullRequestService().view(repo.workspaceId);
      expect(ok.blocked).toBeUndefined();
      const done = await ctx.gh.calls();
      expect(done).toHaveLength(2);
      expect(done[1]!.argv).toEqual([
        "api",
        "--hostname",
        "git.example.test",
        "graphql",
        "--input",
        "-",
      ]);
    } finally {
      await teardown(ctx);
    }
  });

  it("PR4 missing, signed out and silent gh", async () => {
    const ctx = await setup();
    try {
      const repo = await githubRepo(ctx.workspaces, "gh-states");
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(repo.repo, "b.txt", "b\n", "feat: b");

      await ctx.gh.setAnswers([{ exit: 4, stderr: "gh auth login required" }]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "gh-signed-out"
      );

      await ctx.gh.setAnswers([
        { exit: 1, stderr: "HTTP 401: Bad credentials (https://api.github.com/graphql)" },
      ]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "gh-signed-out"
      );

      await ctx.gh.setAnswers([{ exit: 1, stderr: "HTTP 500: Internal Server Error" }]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "github-unreachable"
      );

      await ctx.gh.setAnswers([{ exit: 0, stdout: "this is not json" }]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "github-unreachable"
      );

      await ctx.gh.setAnswers([{ exit: 0, delayMs: 60000 }]);
      pullRequestService().useTimeouts({ ghMs: 300 });
      const slow = await pullRequestService().view(repo.workspaceId);
      expect(slow.blocked).toBe("github-unreachable");
      const calls = await ctx.gh.calls();
      const pid = calls[calls.length - 1]!.pid;
      let gone = false;
      for (let attempt = 0; attempt < 60 && !gone; attempt += 1) {
        gone = isPidGone(pid);
        if (!gone) await sleep(50);
      }
      expect(gone).toBe(true);
      pullRequestService().useTimeouts({});

      const onlyGit = await installGitOnlyPath();
      try {
        expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
          "gh-missing"
        );
      } finally {
        await onlyGit.dispose();
      }
    } finally {
      await teardown(ctx);
    }
  });

  it("PR5 a fork proposes to its parent", async () => {
    const ctx = await setup();
    try {
      const repo = await githubRepo(ctx.workspaces, "fork-pr");
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(repo.repo, "b.txt", "b\n", "feat: b");
      const forkGraph = graphAnswer({
        nameWithOwner: "me/r",
        defaultBranchRef: { name: "main", target: { oid: null } },
        headRef: { target: { oid: null } },
        parent: graphRepository({
          nameWithOwner: "up/r",
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
        }),
      });
      await ctx.gh.setAnswers([forkGraph]);
      const view = await pullRequestService().view(repo.workspaceId);
      expect(view.repository).toBe("me/r");
      expect(view.baseRepository).toBe("up/r");
      expect(view.base).toBe("main");
      expect(view.blocked).toBeUndefined();
    } finally {
      await teardown(ctx);
    }
  });

  it("PR6 finds the pull request of this branch only", async () => {
    const ctx = await setup();
    try {
      const repo = await githubRepo(ctx.workspaces, "existing");
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      const head = commitFile(repo.repo, "b.txt", "b\n", "feat: b");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
          headRef: { target: { oid: head } },
          pullRequests: {
            nodes: [
              {
                number: 12,
                url: "https://github.com/o/r/pull/12",
                headRefName: "feature/x",
                headRepository: { nameWithOwner: "o/r" },
              },
            ],
          },
        }),
      ]);
      const existing = await pullRequestService().view(repo.workspaceId);
      expect(existing.existing).toEqual({
        number: 12,
        url: "https://github.com/o/r/pull/12",
      });
      expect(existing.blocked).toBeUndefined();

      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
          headRef: { target: { oid: null } },
          pullRequests: {
            nodes: [
              {
                number: 99,
                url: "https://github.com/o/r/pull/99",
                headRefName: "feature/x",
                headRepository: { nameWithOwner: "other/r" },
              },
            ],
          },
        }),
      ]);
      const otherFork = await pullRequestService().view(repo.workspaceId);
      expect(otherFork.existing).toBeUndefined();
      expect(otherFork.blocked).toBeUndefined();
    } finally {
      await teardown(ctx);
    }
  });

  it("PR7 never proposes over commits that are not here", async () => {
    const ctx = await setup();
    try {
      const repo = await githubRepo(ctx.workspaces, "behind-cases");
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(repo.repo, "b.txt", "b\n", "feat: b");
      // a commit made on another branch, known here
      git(repo.repo, "checkout", "-q", "-b", "other", repo.main);
      const other = commitFile(repo.repo, "o.txt", "o\n", "other commit");
      git(repo.repo, "checkout", "-q", "feature/x");
      const graphWith = (remoteHead: string): GhAnswer =>
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
          headRef: { target: { oid: remoteHead } },
        });

      await ctx.gh.setAnswers([graphWith(other)]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "behind"
      );
      // an unknown commit here
      await ctx.gh.setAnswers([graphWith("e".repeat(40))]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "behind"
      );
      // a commit ahead of the local head
      git(repo.repo, "checkout", "-q", "-b", "later", "feature/x");
      const later = commitFile(repo.repo, "l.txt", "l\n", "later commit");
      git(repo.repo, "checkout", "-q", "feature/x");
      await ctx.gh.setAnswers([graphWith(later)]);
      expect((await pullRequestService().view(repo.workspaceId)).blocked).toBe(
        "behind"
      );
      // GitHub behind the local head is ready
      await ctx.gh.setAnswers([graphWith(repo.main)]);
      const ready = await pullRequestService().view(repo.workspaceId);
      expect(ready.blocked).toBeUndefined();
    } finally {
      await teardown(ctx);
    }
  });

  it("PR8 lists what will be pushed", async () => {
    const ctx = await setup();
    try {
      const many = await githubRepo(ctx.workspaces, "many");
      git(many.repo, "checkout", "-q", "-b", "feature/x");
      for (let index = 1; index <= 60; index += 1) {
        git(many.repo, "commit", "-q", "--allow-empty", "-m", `c${index}`);
      }
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: many.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const manyView = await pullRequestService().view(many.workspaceId);
      expect(manyView.push?.total).toBe(60);
      expect(manyView.push?.commits).toHaveLength(GIT_PR_COMMITS_MAX);
      expect(manyView.push?.commits[0]?.subject).toBe("c60");
      expect(manyView.push?.commits[49]?.subject).toBe("c11");

      // a deleted branch whose old reference is still here
      const stale = await githubRepo(ctx.workspaces, "stale-ref");
      git(stale.repo, "checkout", "-q", "-b", "feature/x");
      const first = commitFile(stale.repo, "b.txt", "b\n", "first");
      commitFile(stale.repo, "c.txt", "c\n", "second");
      git(stale.repo, "update-ref", "refs/remotes/origin/feature/x", first);
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: stale.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const staleView = await pullRequestService().view(stale.workspaceId);
      expect(staleView.push?.total).toBe(2);
      expect(staleView.push?.commits.map((commit) => commit.subject)).toEqual([
        "second",
        "first",
      ]);

      // the base known here takes its own commits out
      const withBase = await githubRepo(ctx.workspaces, "base-known");
      git(withBase.repo, "checkout", "-q", "-b", "feature/x");
      commitFile(withBase.repo, "b.txt", "b\n", "branch one");
      commitFile(withBase.repo, "c.txt", "c\n", "branch two");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: withBase.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const withBaseView = await pullRequestService().view(withBase.workspaceId);
      expect(withBaseView.push?.total).toBe(2);
      expect(withBaseView.from).toBe(withBase.main);

      // the same head on both sides gives no push
      const head = oid(withBase.repo);
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: withBase.main } },
          headRef: { target: { oid: head } },
        }),
      ]);
      const sameHead = await pullRequestService().view(withBase.workspaceId);
      expect(sameHead.push).toBeUndefined();
      expect(sameHead.blocked).toBeUndefined();

      // three files not committed
      writeFileSync(join(withBase.repo, "b.txt"), "changed\n");
      writeFileSync(join(withBase.repo, "u1.txt"), "one\n");
      writeFileSync(join(withBase.repo, "u2.txt"), "two\n");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: withBase.main } },
          headRef: { target: { oid: head } },
        }),
      ]);
      const dirty = await pullRequestService().view(withBase.workspaceId);
      expect(dirty.uncommitted).toBe(3);
    } finally {
      await teardown(ctx);
    }
  });

  it("PR10 neither the answer nor the log holds a secret", async () => {
    const saved: Record<string, string | undefined> = {};
    const names = ["GH_REPO", "GH_HOST", "GH_DEBUG", "DEBUG", "GH_TOKEN"];
    for (const name of names) saved[name] = process.env[name];
    process.env.GH_REPO = "o/r";
    process.env.GH_HOST = "github.com";
    process.env.GH_DEBUG = "1";
    process.env.DEBUG = "1";
    process.env.GH_TOKEN = "ghp_secret_token_value";
    const savedLevel = process.env.LEVEL;
    process.env.LEVEL = "debug";
    const ctx = await setup();
    try {
      const secret = "fake-secret-pw";
      const repo = await githubRepo(
        ctx.workspaces,
        "secret",
        `https://user:${secret}@github.com/o/r.git`
      );
      git(repo.repo, "checkout", "-q", "-b", "feature/x");
      const head = commitFile(repo.repo, "b.txt", "b\n", "feat: b");
      await ctx.gh.setAnswers([
        graphAnswer({
          defaultBranchRef: { name: "main", target: { oid: repo.main } },
          headRef: { target: { oid: null } },
        }),
      ]);
      const logged: string[] = [];
      const spies = (["debug", "info", "warn", "error", "log"] as const).map(
        (method) =>
          vi
            .spyOn(console, method)
            .mockImplementation((...args: unknown[]) => {
              logged.push(args.map((arg) => String(arg)).join(" "));
            })
      );
      let view;
      try {
        view = await pullRequestService().view(repo.workspaceId);
      } finally {
        for (const spy of spies) spy.mockRestore();
      }
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain(secret);
      expect(serialized).not.toContain("https://");
      const calls = await ctx.gh.calls();
      expect(calls).toHaveLength(1);
      const argv = calls[0]!.argv;
      expect(argv.some((arg) => arg.toLowerCase().includes("token"))).toBe(false);
      expect(argv.some((arg) => arg.includes("--show-token"))).toBe(false);
      for (const name of ["GH_REPO", "GH_HOST", "GH_DEBUG", "DEBUG", "GH_TOKEN"]) {
        expect({ name, present: calls[0]!.env.includes(name) }).toEqual({
          name,
          present: false,
        });
      }
      expect(calls[0]!.env).toContain("GH_PROMPT_DISABLED");
      expect(calls[0]!.stdin).not.toContain(secret);
      expect(head).toMatch(/^[0-9a-f]{40}$/);
      expect(logged.length).toBeGreaterThan(0);
      for (const line of logged) {
        expect(line).not.toContain(secret);
        expect(line).not.toContain("https://");
        expect(line).not.toContain("A title");
      }
    } finally {
      await teardown(ctx);
      for (const name of names) {
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
      }
      if (savedLevel === undefined) delete process.env.LEVEL;
      else process.env.LEVEL = savedLevel;
    }
  });
});
