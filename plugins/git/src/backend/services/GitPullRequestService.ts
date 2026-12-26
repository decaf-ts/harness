import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { Logger } from "@decaf-ts/logging";
import {
  GIT_PR_COMMITS_MAX,
  GIT_PUSH_TIMEOUT_MS,
  isGitHash,
  type GitPullRequestCode,
  type GitPullRequestCreateResult,
  type GitPullRequestRequest,
  type GitPullRequestView,
} from "../../shared/contracts.js";
import { validateBranchName } from "../../shared/branch-name.js";
import {
  GitNotFoundError,
  GitUnavailableError,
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
  GitRunOptions,
  GitRunner,
} from "../git-runner.js";
import {
  currentBranchArgv,
  isAncestorArgv,
  prPushDetailArgv,
  prPushListArgv,
  prRangeCommitsArgv,
  pushArgv,
  pushRemoteArgv,
  rangeCountArgv,
  remotePushUrlsArgv,
  remotesArgv,
  revListNotArgv,
  setUpstreamArgv,
  statusPorcelainZArgv,
  upstreamArgv,
  upstreamMergeConfigArgv,
  upstreamRemoteConfigArgv,
  verifyCommitArgv,
} from "../git-parsers.js";
import {
  classifyCreateFailure,
  classifyPushFailure,
  firstBlockingCode,
  isGitHubHost,
  isPullRequestUrl,
  parseRemoteAddress,
  saysAlreadyExists,
  suggestPullRequestTexts,
  validatePullRequestRequest,
  type PullRequestCommitText,
} from "../pull-request.js";
import { resolveTarget, type GitTargetOptions } from "../workspace-gate.js";
import { parsePorcelainZ } from "../git-parsers.js";
import type { GitRepositoryService } from "./GitRepositoryService.js";

/** What a remote name may look like before it is passed as an argument. */
const SAFE_REMOTE = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;

/** Words of an error output that mean `gh` needs a sign-in. */
const SIGN_OUT_PATTERN =
  /\bHTTP 401\b|requires authentication|not logged into|must authenticate|Bad credentials/i;

/** Words of an error output that mean the account does not see the repository. */
const NOT_FOUND_PATTERN = /Could not resolve to a Repository|HTTP 404/i;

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
  private readonly pending = new Map<string, Promise<void>>();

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
    return this.readState(workspaceId, options, args);
  }

  /**
   * @description Read where the branch stands, keeping the push address for a confirmation
   * @summary The one decision of the pull-request state; a confirmation goes through
   * it again and compares the push address this read validated with the one read
   * once more right before the push, refusing `changed` when it is another.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestOptions} options - target selection and typed base.
   * @param {MaybeContextualArg<any>[]} args - trailing decaf contextual arguments.
   * @param {{ pushAddress?: string }} [capture] - receives the single validated push address.
   * @return {Promise<GitPullRequestView>} the view; `blocked` when not ready.
   * @method
   */
  private async readState(
    workspaceId: string,
    options: GitPullRequestOptions,
    args: MaybeContextualArg<any>[],
    capture?: { pushAddress?: string }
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
    if (capture !== undefined) capture.pushAddress = urls[0]!;
    const { host } = parsed;
    const [owner, name] = parsed.repository.split("/") as [string, string];
    view.host = host;

    if (!isGitHubHost(host)) {
      try {
        const auth = await this._ghRunner.run(
          ["auth", "status", "--hostname", host],
          this.ghOptions({ ...(signal !== undefined ? { signal } : {}) })
        );
        if (auth.exitCode !== 0) {
          return verdict(view, { "remote-not-github": true });
        }
      } catch (error: unknown) {
        if (error instanceof GhMissingError) {
          return verdict(view, { "gh-missing": true });
        }
        if (error instanceof GhTimeoutError) {
          return verdict(view, { "github-unreachable": true });
        }
        return verdict(view, { "remote-not-github": true });
      }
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

    // gh says with code 4 that a sign-in is needed.
    if (read.exitCode === 4) {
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
    const errors = envelope?.errors ?? [];
    if (errors.length > 0) {
      // The words of a GraphQL error are read as error output; the repository
      // text (templates and all) never is.
      if (
        errors.some((error) =>
          SIGN_OUT_PATTERN.test(error.message ?? "")
        )
      ) {
        return verdict(view, { "gh-signed-out": true });
      }
      if (
        errors.some(
          (error) =>
            error.type === "NOT_FOUND" ||
            NOT_FOUND_PATTERN.test(error.message ?? "")
        )
      ) {
        return verdict(view, { "repository-not-found": true });
      }
      return verdict(view, { "github-unreachable": true });
    }
    if (read.exitCode !== 0) {
      // A failed command is read by its error output only: stderr and errors[].
      if (SIGN_OUT_PATTERN.test(read.stderr)) {
        return verdict(view, { "gh-signed-out": true });
      }
      if (NOT_FOUND_PATTERN.test(read.stderr)) {
        return verdict(view, { "repository-not-found": true });
      }
      return verdict(view, { "github-unreachable": true });
    }
    // Exit 0: trust only the JSON answer.
    if (envelope === undefined) {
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
        isPullRequestUrl(node.url, host)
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

    // Without a base commit known here, commits cannot be counted against the
    // base: the branch is not called empty; GitHub answers for it.
    let noCommits = head === undefined;
    if (head !== undefined && from !== undefined) {
      const countResult = await this.read(
        runner,
        rangeCountArgv(from, head),
        cwd,
        signal
      );
      noCommits = countOf(countResult) === 0;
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
    if (noCommits) signals["no-commits"] = true;
    return verdict(view, signals);
  }


  private async existingOf(
    workspaceId: string,
    options: GitPullRequestOptions,
    base: string,
    args: MaybeContextualArg<any>[]
  ): Promise<{ number: number; url: string } | undefined> {
    try {
      const again = await this.view(workspaceId, { ...options, base }, ...args);
      return again.existing;
    } catch {
      return undefined;
    }
  }

  /**
   * @description Push the confirmed commit and create the pull request
   * @summary Validates the confirmation, reads the state again for the typed
   * base, answers an existing pull request, refuses `changed` when one of the
   * eight confirmed fields (`host`, `remote`, `repository`, `baseRepository`,
   * `branch`, `base`, `head`, `remoteHead`) differs from what is there now, pushes only when
   * the branch head on GitHub is not the confirmed commit (never forced, no
   * tag, no submodule), sets an upstream when `branch.<name>.remote` or
   * `branch.<name>.merge` is missing (one missing counts as none), and
   * creates the pull request with its texts on standard input. A late answer
   * or "already exists" reads the state again before answering. The push goes
   * by the name of the remote after its push address is read again right before
   * it and must equal the confirmed one, which also keeps the remote-tracking
   * reference up to date; a change of the remote configuration in the
   * milliseconds between that read and the start of `git push` stays outside
   * this check. A branch counts as having an upstream only when both
   * `branch.<name>.remote` and `branch.<name>.merge` are configured.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - the confirmed fields of `GitPullRequestRequest`.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPullRequestCreateResult>} the created pull request or a refusal code with whether a push happened.
   * @throws {GitValidationError} (400) for an invalid confirmation, before any command.
   * @throws {GitNotFoundError} (404) outside a repository or for an unknown workspace.
   * @method
   */
  async create(
    workspaceId: string,
    body: unknown,
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPullRequestCreateResult> {
    const { log } = (await this.logCtx(args, "create", true)).for(this.create);
    const request: GitPullRequestRequest = validatePullRequestRequest(body);
    const key = `${workspaceId}|${options.repo ?? ""}|${options.worktree ?? ""}`;
    return this.serialize(
      key,
      () => this.confirmCreate(workspaceId, request, options, args, log)
    );
  }

  /** One confirmation at a time per workspace and checkout: the second waits and reads the state again. */
  private serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.pending.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    const settled = next.then(
      () => undefined,
      () => undefined
    );
    this.pending.set(key, settled);
    void settled.then(() => {
      if (this.pending.get(key) === settled) this.pending.delete(key);
    });
    return next;
  }

  private async confirmCreate(
    workspaceId: string,
    request: GitPullRequestRequest,
    options: GitTargetOptions,
    args: MaybeContextualArg<any>[],
    log: Logger
  ): Promise<GitPullRequestCreateResult> {
    const runner = this.gitRunner();
    const signal = options.signal;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const cwd = target.checkoutRoot;

    const capture: { pushAddress?: string } = {};
    const view = await this.readState(
      workspaceId,
      { ...options, base: request.base },
      args,
      capture
    );
    if (view.blocked !== undefined) {
      // A base that no longer serves is a state that changed since the confirmation.
      const code: GitPullRequestCode =
        view.blocked === "base-not-found" ? "changed" : view.blocked;
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed: false };
    }
    if (view.existing !== undefined) {
      return {
        ok: true,
        number: view.existing.number,
        url: view.existing.url,
        created: false,
      };
    }
    const same =
      view.host === request.host &&
      view.remote === request.remote &&
      view.repository === request.repository &&
      view.baseRepository === request.baseRepository &&
      view.branch === request.branch &&
      view.base === request.base &&
      view.head === request.head &&
      (view.remoteHead ?? null) === request.remoteHead;
    if (!same) {
      log.info("Pull request not created", { code: "changed" });
      return { ok: false, code: "changed", pushed: false };
    }

    const head = view.head as string;
    const remoteHead = view.remoteHead ?? null;
    const host = request.host;
    let pushed = false;

    if (remoteHead !== head) {
      const confirmedAddress = capture.pushAddress;
      if (confirmedAddress === undefined) {
        log.info("Pull request not created", { code: "changed" });
        return { ok: false, code: "changed", pushed: false };
      }
      // Read the push address once more right before the push: a remote whose
      // address changed since the confirmation is refused as changed and the
      // push goes by the name of the remote (no second URL rewrite, and git
      // keeps the tracking reference up to date).
      const currentUrls = await this.read(
        runner,
        remotePushUrlsArgv(request.remote),
        cwd,
        signal
      );
      const current =
        currentUrls.exitCode === 0
          ? currentUrls.stdout
              .split("\n")
              .map((url) => url.trim())
              .filter((url) => url !== "")
          : [];
      if (current.length !== 1 || current[0] !== confirmedAddress) {
        log.info("Pull request not created", { code: "changed" });
        return { ok: false, code: "changed", pushed: false };
      }
      const [upstream, remoteConfig, mergeConfig] = await Promise.all([
        this.read(runner, upstreamArgv(), cwd, signal),
        this.read(runner, upstreamRemoteConfigArgv(request.branch), cwd, signal),
        this.read(runner, upstreamMergeConfigArgv(request.branch), cwd, signal),
      ]);
      const hadUpstream =
        (upstream.exitCode === 0 && upstream.stdout.trim() !== "") ||
        (remoteConfig.exitCode === 0 &&
          remoteConfig.stdout.trim() !== "" &&
          mergeConfig.exitCode === 0 &&
          mergeConfig.stdout.trim() !== "");
      const pushOptions: GitRunOptions = {
        read: false,
        timeoutMs: this.timeouts.pushMs ?? GIT_PUSH_TIMEOUT_MS,
        env: { GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
        ...(signal !== undefined ? { signal } : {}),
      };
      let pushResult: GitRunResult;
      try {
        pushResult = await runner.run(
          pushArgv(request.remote, head, request.branch),
          cwd,
          pushOptions
        );
      } catch (error: unknown) {
        const code: GitPullRequestCode =
          error instanceof GitUnavailableError && /timed out/i.test(error.message)
            ? "push-timeout"
            : "push-refused";
        log.info("Pull request not pushed", { code });
        return { ok: false, code, pushed: false };
      }
      if (pushResult.exitCode !== 0) {
        const code = classifyPushFailure(
          `${pushResult.stderr}\n${pushResult.stdout}`
        );
        log.info("Pull request not pushed", { code });
        return { ok: false, code, pushed: false };
      }
      pushed = true;
      if (!hadUpstream) {
        try {
          await runner.run(setUpstreamArgv(request.remote, request.branch), cwd, {
            read: false,
            ...(signal !== undefined ? { signal } : {}),
          });
        } catch {
          // Setting the upstream is a convenience: its failure does not fail the delivery.
        }
      }
    }

    const [owner, name] = request.baseRepository.split("/") as [string, string];
    const [headOwner, headName] = request.repository.split("/") as [
      string,
      string,
    ];
    const fork = request.repository !== request.baseRepository;
    const payload: Record<string, unknown> = {
      title: request.title,
      body: request.description,
      base: request.base,
      head: fork ? `${headOwner}:${request.branch}` : request.branch,
      draft: request.draft,
    };
    if (fork) payload["head_repo"] = headName;

    const endpoint = `repos/${owner}/${name}/pulls`;
    let result: GitRunResult;
    try {
      result = await this._ghRunner.run(
        ["api", "--hostname", host, endpoint, "--input", "-"],
        this.ghOptions({
          stdin: JSON.stringify(payload),
          ...(signal !== undefined ? { signal } : {}),
        })
      );
    } catch (error: unknown) {
      if (error instanceof GhTimeoutError) {
        const existing = await this.existingOf(
          workspaceId,
          options,
          request.base,
          args
        );
        if (existing !== undefined) {
          return {
            ok: true,
            number: existing.number,
            url: existing.url,
            created: false,
          };
        }
        log.info("Pull request not created", { code: "create-failed" });
        return { ok: false, code: "create-failed", pushed };
      }
      const code = classifyCreateFailure(
        error instanceof Error ? error.message : ""
      );
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed };
    }

    const combined = `${result.stderr}\n${result.stdout}`;
    if (result.exitCode !== 0) {
      if (saysAlreadyExists(combined)) {
        const existing = await this.existingOf(
          workspaceId,
          options,
          request.base,
          args
        );
        if (existing !== undefined) {
          return {
            ok: true,
            number: existing.number,
            url: existing.url,
            created: false,
          };
        }
      }
      const code = classifyCreateFailure(combined);
      log.info("Pull request not created", { code });
      return { ok: false, code, pushed };
    }
    let created: { number?: unknown; html_url?: unknown } | undefined;
    try {
      created = JSON.parse(result.stdout) as typeof created;
    } catch {
      created = undefined;
    }
    if (
      created !== undefined &&
      typeof created.number === "number" &&
      isPullRequestUrl(created.html_url, request.host)
    ) {
      log.info("Created a pull request", { number: created.number });
      return {
        ok: true,
        number: created.number,
        url: created.html_url as string,
        created: true,
      };
    }
    if (saysAlreadyExists(combined)) {
      const existing = await this.existingOf(
        workspaceId,
        options,
        request.base,
        args
      );
      if (existing !== undefined) {
        return {
          ok: true,
          number: existing.number,
          url: existing.url,
          created: false,
        };
      }
    }
    log.info("Pull request not created", { code: "create-failed" });
    return { ok: false, code: "create-failed", pushed };
  }

}
