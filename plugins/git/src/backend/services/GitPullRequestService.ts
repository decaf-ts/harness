import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  GIT_PR_COMMITS_MAX,
  isGitHash,
  type GitPullRequestCode,
  type GitPullRequestView,
} from "../../shared/contracts.js";
import { validateBranchName } from "../../shared/branch-name.js";
import {
  GitNotFoundError,
  GitValidationError,
} from "../../shared/errors.js";
import {
  GhFailedError,
  GhMissingError,
  GhTimeoutError,
  ManagedGhRunner,
  type GhRunOptions,
  type GhRunner,
} from "../gh-runner.js";
import type {
  GitEnvironmentBuilders,
  GitRunResult,
  GitRunner,
} from "../git-runner.js";
import {
  currentBranchArgv,
  isAncestorArgv,
  prPushDetailArgv,
  prPushListArgv,
  prRangeCommitsArgv,
  pushRemoteArgv,
  rangeCountArgv,
  remotePushUrlsArgv,
  remotesArgv,
  revListNotArgv,
  statusPorcelainZArgv,
  verifyCommitArgv,
} from "../git-parsers.js";
import {
  firstBlockingCode,
  isGitHubHost,
  isPullRequestUrl,
  parseRemoteAddress,
  suggestPullRequestTexts,
  type PullRequestCommitText,
} from "../pull-request.js";
import { resolveTarget, type GitTargetOptions } from "../workspace-gate.js";
import { parsePorcelainZ } from "../git-parsers.js";
import type { GitRepositoryService } from "./GitRepositoryService.js";

/** What a remote name may look like before it is passed as an argument. */
const SAFE_REMOTE = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;

/** Options of one pull-request read: the target selection plus the typed base. */
export interface GitPullRequestOptions extends GitTargetOptions {
  /** Base branch typed by the person; absent uses the default branch of the base repository. */
  base?: string;
}

/** Test seam: shortened time limits in milliseconds. */
export interface GitPullRequestTimeouts {
  ghMs?: number;
  pushMs?: number;
}

interface GqlRef {
  target?: { oid?: string } | null;
}

interface GqlPullRequestNode {
  number?: number;
  url?: string;
  headRefName?: string;
  headRepository?: { nameWithOwner?: string } | null;
}

interface GqlRepository {
  nameWithOwner?: string;
  defaultBranchRef?: { name?: string; target?: { oid?: string } } | null;
  headRef?: GqlRef | null;
  typedBaseRef?: GqlRef | null;
  pullRequestTemplates?: Array<{ filename?: string; body?: string }> | null;
  pullRequests?: { nodes?: GqlPullRequestNode[] | null } | null;
  parent?: GqlRepository | null;
}

const REPOSITORY_FIELDS = `
  nameWithOwner
  defaultBranchRef { name target { ... on Commit { oid } } }
  headRef: ref(qualifiedName: $headRef) { target { ... on Commit { oid } } }
  typedBaseRef: ref(qualifiedName: $baseRef) { target { ... on Commit { oid } } }
  pullRequestTemplates { filename body }
  pullRequests(headRefName: $branch, states: OPEN, first: 20) {
    nodes { number url headRefName headRepository { nameWithOwner } }
  }
`;

const PULL_REQUEST_QUERY = `query PullRequestState($owner: String!, $name: String!, $branch: String!, $headRef: String!, $baseRef: String!) {
  repository(owner: $owner, name: $name) {
    ${REPOSITORY_FIELDS}
    parent {
      ${REPOSITORY_FIELDS}
    }
  }
}`;

function parseCommitDetails(output: string): PullRequestCommitText[] {
  const commits: PullRequestCommitText[] = [];
  for (const raw of output.split("\x1e")) {
    const record = raw.replace(/^\n+/, "");
    if (record === "") continue;
    const [hash, subject, body] = record.split("\x1f");
    if (hash === undefined || subject === undefined) continue;
    commits.push({ hash, subject, body: body ?? "" });
  }
  return commits;
}

function parsePushList(output: string): { hash: string; subject: string }[] {
  const rows: { hash: string; subject: string }[] = [];
  for (const line of output.split("\n")) {
    if (line === "") continue;
    const [hash, subject] = line.split("\x1f");
    if (hash === undefined || subject === undefined) continue;
    rows.push({ hash, subject });
  }
  return rows;
}

function countOf(result: GitRunResult): number {
  const value = Number(result.stdout.trim());
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

/**
 * @description Pull-request state, push and creation of the git plugin
 * @summary Registered as `harness-git-pull-request`. Reads one view of the
 * branch against GitHub through `gh api graphql` (JSON on standard input),
 * pushes the confirmed commit through the git runner of `harness-git-repository`
 * and creates the pull request through `gh api repos/<owner>/<name>/pulls`.
 * Nothing is stored; GitHub is asked each time. Errors of git and `gh` never
 * leave the service: only a stable code does.
 * @class GitPullRequestService
 * @extends Service
 */
@service("harness-git-pull-request")
export class GitPullRequestService extends Service {
  private _ghRunner: GhRunner;
  private environment?: GitEnvironmentBuilders;
  private timeouts: GitPullRequestTimeouts = {};

  constructor(runner?: GhRunner) {
    super();
    this._ghRunner = runner ?? new ManagedGhRunner();
  }

  /**
   * @description Set the command environment builders for new `gh` runners
   * @param {GitEnvironmentBuilders | undefined} environment - the host builders.
   * @return {void}
   * @method
   */
  configureEnvironment(environment?: GitEnvironmentBuilders): void {
    this.environment = environment;
  }

  /**
   * @description Install a fresh `gh` runner (used when the plugin is enabled again)
   * @return {void}
   * @method
   */
  resetRunner(): void {
    this._ghRunner = new ManagedGhRunner(this.environment);
  }

  /**
   * @description Replace the `gh` runner (test and embedding seam)
   * @param {GhRunner} runner - the runner to use from now on.
   * @return {void}
   * @method
   */
  useGhRunner(runner: GhRunner): void {
    this._ghRunner = runner;
  }

  /**
   * @description Shorten the time limits of `gh` and of the push (tests)
   * @param {GitPullRequestTimeouts} timeouts - milliseconds; absent fields keep the defaults.
   * @return {void}
   * @method
   */
  useTimeouts(timeouts: GitPullRequestTimeouts): void {
    this.timeouts = { ...timeouts };
  }

  /**
   * @description Abort every `gh` command in flight
   * @return {void}
   * @method
   */
  dispose(): void {
    this._ghRunner.dispose();
  }

  private repository(): GitRepositoryService {
    return Service.get<GitRepositoryService>("harness-git-repository");
  }

  private gitRunner(): GitRunner {
    return this.repository().gitRunner;
  }

  private ghOptions(options: GhRunOptions = {}): GhRunOptions {
    return this.timeouts.ghMs !== undefined
      ? { ...options, timeoutMs: this.timeouts.ghMs }
      : options;
  }

  private read(
    runner: GitRunner,
    argv: readonly string[],
    cwd: string,
    signal?: AbortSignal
  ): Promise<GitRunResult> {
    return runner.run(argv, cwd, {
      read: true,
      ...(signal !== undefined ? { signal } : {}),
    });
  }

  /**
   * @description Read where the branch stands against GitHub
   * @summary Resolves the target, branch and head; the remote by
   * `%(push:remotename)`, else `origin`, else the only one; the push address
   * and its host and repository; asks `gh` (auth first for a host that is not
   * `github.com` nor under `.ghe.com`) for the repository, its parent, the
   * default base, the branch head, open pull requests and templates; and
   * answers one view with at most one blocking code, the first of the table
   * that holds.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestOptions} [options] - target selection and typed base.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPullRequestView>} the view; `blocked` when not ready.
   * @throws {GitValidationError} (400) for a base that is not a branch name.
   * @throws {GitNotFoundError} (404) outside a repository or for an unknown workspace.
   * @method
   */
  async view(
    workspaceId: string,
    options: GitPullRequestOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPullRequestView> {
    const { log } = (await this.logCtx(args, "view", true)).for(this.view);
    const typedBase =
      options.base === undefined || options.base === ""
        ? undefined
        : options.base;
    if (typedBase !== undefined) {
      const problem = validateBranchName(typedBase);
      if (problem !== null) {
        throw new GitValidationError(
          `base is not a valid branch name (${problem})`
        );
      }
    }
    const runner = this.gitRunner();
    const signal = options.signal;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const cwd = target.checkoutRoot;
    const verdict = (
      view: GitPullRequestView,
      signals: Partial<Record<GitPullRequestCode, boolean>>
    ): GitPullRequestView => {
      const blocked = firstBlockingCode(signals);
      if (blocked !== undefined) view.blocked = blocked;
      log.debug("Read pull request state", {
        blocked: blocked ?? null,
        existing: view.existing !== undefined,
      });
      return view;
    };

    const statusResult = await this.read(
      runner,
      statusPorcelainZArgv(),
      cwd,
      signal
    );
    const uncommitted =
      statusResult.exitCode === 0
        ? parsePorcelainZ(statusResult.stdout).length
        : 0;

    const branchResult = await this.read(
      runner,
      currentBranchArgv(),
      cwd,
      signal
    );
    const branchName =
      branchResult.exitCode === 0 ? branchResult.stdout.trim() : "";
    if (branchName === "" || validateBranchName(branchName) !== null) {
      return verdict(
        { uncommitted, title: "", description: "" },
        { detached: true }
      );
    }
    const view: GitPullRequestView = {
      branch: branchName,
      uncommitted,
      title: "",
      description: "",
    };

    const headResult = await this.read(
      runner,
      verifyCommitArgv(`refs/heads/${branchName}`),
      cwd,
      signal
    );
    const head =
      headResult.exitCode === 0 ? headResult.stdout.trim() || undefined : undefined;
    if (head !== undefined) view.head = head;

    const pushRemoteResult = await this.read(
      runner,
      pushRemoteArgv(branchName),
      cwd,
      signal
    );
    let remote =
      pushRemoteResult.exitCode === 0
        ? (pushRemoteResult.stdout.split("\n")[0] ?? "").trim()
        : "";
    if (remote === "") {
      const remotesResult = await this.read(runner, remotesArgv(), cwd, signal);
      const names =
        remotesResult.exitCode === 0
          ? remotesResult.stdout
              .split("\n")
              .map((name) => name.trim())
              .filter((name) => name !== "")
          : [];
      if (names.includes("origin")) remote = "origin";
      else if (names.length === 1) remote = names[0]!;
    }
    if (remote === "" || !SAFE_REMOTE.test(remote)) {
      return verdict(view, { "no-remote": true });
    }
    view.remote = remote;

    const urlsResult = await this.read(
      runner,
      remotePushUrlsArgv(remote),
      cwd,
      signal
    );
    const urls =
      urlsResult.exitCode === 0
        ? urlsResult.stdout
            .split("\n")
            .map((url) => url.trim())
            .filter((url) => url !== "")
        : [];
    if (urls.length !== 1) return verdict(view, { "remote-not-github": true });
    const parsed = parseRemoteAddress(urls[0]!);
    if (parsed === null) return verdict(view, { "remote-not-github": true });
    const { host } = parsed;
    const [owner, name] = parsed.repository.split("/") as [string, string];
    view.host = host;

    if (!isGitHubHost(host)) {
      let authOk: boolean;
      try {
        const auth = await this._ghRunner.run(
          ["auth", "status", "--hostname", host],
          this.ghOptions({ ...(signal !== undefined ? { signal } : {}) })
        );
        authOk = auth.exitCode === 0;
      } catch {
        authOk = false;
      }
      if (!authOk) return verdict(view, { "remote-not-github": true });
    }

    let read: GitRunResult;
    try {
      read = await this._ghRunner.run(
        ["api", "--hostname", host, "graphql", "--input", "-"],
        this.ghOptions({
          stdin: JSON.stringify({
            query: PULL_REQUEST_QUERY,
            variables: {
              owner,
              name,
              branch: branchName,
              headRef: `refs/heads/${branchName}`,
              baseRef: `refs/heads/${typedBase ?? branchName}`,
            },
          }),
          ...(signal !== undefined ? { signal } : {}),
        })
      );
    } catch (error: unknown) {
      if (error instanceof GhMissingError) {
        return verdict(view, { "gh-missing": true });
      }
      if (error instanceof GhTimeoutError) {
        return verdict(view, { "github-unreachable": true });
      }
      if (error instanceof GhFailedError) {
        return verdict(view, { "github-unreachable": true });
      }
      return verdict(view, { "github-unreachable": true });
    }

    const combined = `${read.stderr}\n${read.stdout}`;
    if (read.exitCode === 4 || /\bHTTP 401\b|requires authentication|not logged into/i.test(combined)) {
      return verdict(view, { "gh-signed-out": true });
    }
    let envelope: {
      data?: { repository?: GqlRepository | null } | null;
      errors?: Array<{ type?: string; message?: string; path?: unknown[] }>;
    } | undefined;
    try {
      envelope = JSON.parse(read.stdout) as typeof envelope;
    } catch {
      envelope = undefined;
    }
    if (envelope === undefined) {
      if (/Could not resolve to a Repository|HTTP 404/i.test(combined)) {
        return verdict(view, { "repository-not-found": true });
      }
      return verdict(view, { "github-unreachable": true });
    }
    const errors = envelope.errors ?? [];
    if (errors.length > 0) {
      if (
        errors.some(
          (error) =>
            error.type === "NOT_FOUND" ||
            /Could not resolve to a Repository/i.test(error.message ?? "")
        )
      ) {
        return verdict(view, { "repository-not-found": true });
      }
      if (
        errors.some((error) =>
          /requires authentication|must authenticate|Bad credentials/i.test(
            error.message ?? ""
          )
        )
      ) {
        return verdict(view, { "gh-signed-out": true });
      }
      return verdict(view, { "github-unreachable": true });
    }
    if (read.exitCode !== 0) {
      if (/Could not resolve to a Repository|HTTP 404/i.test(combined)) {
        return verdict(view, { "repository-not-found": true });
      }
      return verdict(view, { "github-unreachable": true });
    }
    const repo = envelope.data?.repository;
    if (repo === undefined || repo === null) {
      return verdict(view, { "repository-not-found": true });
    }

    const repositoryName = repo.nameWithOwner ?? parsed.repository;
    const parent = repo.parent ?? null;
    const baseRepo = parent ?? repo;
    const baseRepositoryName = baseRepo.nameWithOwner ?? repositoryName;
    view.repository = repositoryName;
    view.baseRepository = baseRepositoryName;
    view.remoteHead = repo.headRef?.target?.oid ?? null;

    const baseDefault = baseRepo.defaultBranchRef;
    const base = typedBase ?? baseDefault?.name;
    const baseHeadOid = typedBase
      ? baseRepo.typedBaseRef?.target?.oid
      : baseDefault?.target?.oid;
    if (base !== undefined) view.base = base;
    const baseNotFound = base === undefined || baseHeadOid === undefined;

    const existingNodes = baseRepo.pullRequests?.nodes ?? [];
    const existingNode = existingNodes.find(
      (node) =>
        node.headRefName === branchName &&
        node.headRepository?.nameWithOwner === repositoryName &&
        typeof node.number === "number" &&
        isPullRequestUrl(node.url)
    );
    if (existingNode !== undefined) {
      view.existing = {
        number: existingNode.number as number,
        url: existingNode.url as string,
      };
      const template =
        (baseRepo.pullRequestTemplates ?? [])
          .map((entry) => entry.body ?? "")
          .find((body) => body.trim() !== "") ?? undefined;
      const proposed = suggestPullRequestTexts({
        branch: branchName,
        commits: [],
        ...(template !== undefined ? { template } : {}),
      });
      view.title = proposed.title;
      view.description = proposed.description;
      return verdict(view, {});
    }

    const knownHere = async (oid: string): Promise<boolean> => {
      if (!isGitHash(oid)) return false;
      const result = await this.read(
        runner,
        verifyCommitArgv(oid),
        cwd,
        signal
      );
      return result.exitCode === 0;
    };
    const remoteHead = view.remoteHead ?? null;
    const remoteHeadKnown = remoteHead !== null && (await knownHere(remoteHead));
    const baseHeadKnown =
      baseHeadOid !== undefined && (await knownHere(baseHeadOid));

    let excluded: string[];
    if (remoteHeadKnown && baseHeadKnown) {
      excluded = [remoteHead as string, baseHeadOid as string];
    } else if (remoteHeadKnown) {
      excluded = [remoteHead as string];
    } else if (baseHeadKnown) {
      excluded = [baseHeadOid as string];
    } else {
      excluded = [`--remotes=${remote}`];
    }

    const behind =
      head !== undefined &&
      remoteHead !== null &&
      (await this.read(
        runner,
        isAncestorArgv(remoteHead, head),
        cwd,
        signal
      )).exitCode !== 0;

    let from: string | undefined;
    if (baseHeadKnown) from = baseHeadOid as string;
    else if (base !== undefined) {
      const local = await this.read(
        runner,
        verifyCommitArgv(`refs/remotes/${remote}/${base}`),
        cwd,
        signal
      );
      if (local.exitCode === 0 && local.stdout.trim() !== "") {
        from = local.stdout.trim();
      }
    }
    if (from !== undefined) view.from = from;

    if (head !== undefined && remoteHead !== head) {
      const totalResult = await this.read(
        runner,
        revListNotArgv(head, excluded),
        cwd,
        signal
      );
      const listResult = await this.read(
        runner,
        prPushListArgv(head, excluded, GIT_PR_COMMITS_MAX),
        cwd,
        signal
      );
      view.push = {
        total: countOf(totalResult),
        commits: listResult.exitCode === 0 ? parsePushList(listResult.stdout) : [],
      };
    }

    let branchCommits = 0;
    if (head !== undefined) {
      const countResult =
        from !== undefined
          ? await this.read(runner, rangeCountArgv(from, head), cwd, signal)
          : await this.read(
              runner,
              revListNotArgv(head, excluded),
              cwd,
              signal
            );
      branchCommits = countOf(countResult);
    }

    const template =
      (baseRepo.pullRequestTemplates ?? [])
        .map((entry) => entry.body ?? "")
        .find((body) => body.trim() !== "") ?? undefined;
    let commitsForText: PullRequestCommitText[] = [];
    if (head !== undefined) {
      const logResult =
        from !== undefined
          ? await this.read(runner, prRangeCommitsArgv(from, head), cwd, signal)
          : await this.read(
              runner,
              prPushDetailArgv(head, excluded, GIT_PR_COMMITS_MAX),
              cwd,
              signal
            );
      if (logResult.exitCode === 0) {
        commitsForText = parseCommitDetails(logResult.stdout);
      }
    }
    const proposed = suggestPullRequestTexts({
      branch: branchName,
      commits: commitsForText,
      ...(template !== undefined ? { template } : {}),
    });
    view.title = proposed.title;
    view.description = proposed.description;

    const signals: Partial<Record<GitPullRequestCode, boolean>> = {};
    if (baseNotFound) signals["base-not-found"] = true;
    if (
      repositoryName === baseRepositoryName &&
      base !== undefined &&
      branchName === base
    ) {
      signals["on-base"] = true;
    }
    if (behind) signals.behind = true;
    if (head === undefined || branchCommits === 0) signals["no-commits"] = true;
    return verdict(view, signals);
  }

}
