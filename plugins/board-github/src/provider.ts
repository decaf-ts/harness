import "reflect-metadata";
import {
  GithubService,
  type GithubIssue,
  type GithubServiceConfig,
} from "@decaf-ts/integrations/devops/github";
import { httpError } from "@decaf-ts/integrations/shared/http";
import {
  canonicalHost,
  environmentSecretResolver,
  safeBaseUrl,
} from "@decaf-ts/harness-plugin-sdk/source";
import type {
  BoardIntakeScope,
  BoardIntakeSecretResolver,
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Minimal GitHub issue-listing surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface GithubListClient
 */
export interface GithubListClient {
  listIssues?(options?: {
    state?: "open" | "closed" | "all";
    limit?: number;
    page?: number;
  }): Promise<unknown[]>;
  issuesPage?(input: {
    page: number;
    state: "open" | "closed" | "all";
    since?: number;
    labels?: string[];
  }): Promise<{ issues: GithubIssue[]; last: boolean }>;
  getRepository?(): Promise<unknown>;
  /** Adds a comment to one issue of the repository. */
  commentOnIssue?(input: {
    owner?: string;
    repo?: string;
    number: number;
    body: string;
  }): Promise<unknown>;
  /** Reads the state of one issue of the repository (`open` or `closed`). */
  issueState?(number: number): Promise<"open" | "closed" | undefined>;
  /** Changes the state of one issue of the repository. */
  setState?(
    number: number,
    state: "open" | "closed",
    reason?: "completed" | "not_planned" | "reopened"
  ): Promise<void>;
}

/**
 * @description GitHub service with one page of issue rows as the API answers it.
 * @summary `issuesPage` reads `/repos/<owner>/<repo>/issues` ordered by
 * updated desc, 100 per page, with `since` in ISO and `labels` joined by
 * commas, drops pull requests and maps each issue; `last` is true when the raw
 * answer had fewer than 100 rows before pull requests were taken out. `issueState` reads
 * `/repos/<owner>/<repo>/issues/<number>` for `open` or `closed`, and
 * `setState` PATCHes that issue with `{ state, state_reason }`.
 * @class BoardGithubService
 * @extends GithubService
 * @category Board
 */
export class BoardGithubService extends GithubService {
  /**
   * @description One page of GitHub issues, pull requests left out.
   * @param {{ page: number; state: "open" | "closed" | "all"; since?: number; labels?: string[] }} input - page number, state filter, last update epoch ms and the labels an issue must carry.
   * @returns {Promise<{ issues: GithubIssue[]; last: boolean }>} mapped issues and whether this was the last page.
   */
  async issuesPage(input: {
    page: number;
    state: "open" | "closed" | "all";
    since?: number;
    labels?: string[];
  }): Promise<{ issues: GithubIssue[]; last: boolean }> {
    try {
      const response = await this.client.get(`${this.repoPath()}/issues`, {
        params: {
          state: input.state,
          sort: "updated",
          direction: "desc",
          per_page: 100,
          page: input.page,
          ...(input.since !== undefined
            ? { since: new Date(input.since).toISOString() }
            : {}),
          ...(Array.isArray(input.labels) && input.labels.length
            ? { labels: input.labels.join(",") }
            : {}),
        },
      });
      const raw = Array.isArray(response.data)
        ? (response.data as Record<string, unknown>[])
        : [];
      const last = raw.length < 100;
      const issues = raw
        .filter((entry) => !entry["pull_request"])
        .map((entry) => this.mapIssue(entry, {}));
      return { issues, last };
    } catch (error) {
      throw httpError("GitHub", "list issues", error);
    }
  }

  /**
   * @description Reads the state of one GitHub issue
   * @summary `GET /repos/<owner>/<repo>/issues/<number>` and answers `open`,
   * `closed`, or `undefined` when the issue carries neither.
   * @param {number} number - issue number in the configured repository.
   * @returns {Promise<"open" | "closed" | undefined>} the issue state.
   */
  async issueState(number: number): Promise<"open" | "closed" | undefined> {
    try {
      const response = await this.client.get(
        `${this.repoPath()}/issues/${number}`
      );
      const state = asText(response.data?.state)?.toLowerCase();
      return state === "open" || state === "closed" ? state : undefined;
    } catch (error) {
      throw this.httpFailure("read issue", error);
    }
  }

  /**
   * @description Changes the state of one GitHub issue
   * @summary `PATCH /repos/<owner>/<repo>/issues/<number>` with `{ state,
   * state_reason }`.
   * @param {number} number - issue number in the configured repository.
   * @param {"open" | "closed"} state - the state to set.
   * @param {"completed" | "not_planned" | "reopened"} [reason] - the state
   * reason sent with the state.
   * @returns {Promise<void>} resolves when GitHub stored the new state.
   */
  async setState(
    number: number,
    state: "open" | "closed",
    reason?: "completed" | "not_planned" | "reopened"
  ): Promise<void> {
    try {
      await this.client.patch(`${this.repoPath()}/issues/${number}`, {
        state,
        ...(reason !== undefined ? { state_reason: reason } : {}),
      });
    } catch (error) {
      throw this.httpFailure("change issue state", error);
    }
  }

  /** Maps an HTTP failure while keeping its status code. */
  private httpFailure(action: string, error: unknown): unknown {
    const mapped = httpError("GitHub", action, error) as {
      code?: number;
      status?: number;
    };
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    if (typeof status === "number") {
      mapped.code = status;
      mapped.status = status;
    }
    return mapped;
  }
}

/**
 * @description Injection seams and hardening knobs for the GitHub provider.
 * @summary `secretResolver` decouples the provider from the concrete secret
 * store, and `createClient` lets tests observe the resolved client
 * configuration without standing up HTTP. The remaining fields widen the
 * default security posture and are meant only for trusted deployments.
 * @interface GithubBoardSourceProviderOptions
 */
export interface GithubBoardSourceProviderOptions {
  /** Replace the default environment-backed secret resolver. */
  secretResolver?: BoardIntakeSecretResolver;
  /** Build the list client from the resolved config (test seam). */
  createClient?: (config: GithubServiceConfig | undefined) => GithubListClient;
  /**
   * Secret-name prefixes the default resolver accepts. Defaults to
   * `GITHUB_`, `GH_`, and `HARNESS_GITHUB_`; a reference outside the set is
   * rejected before the environment is read.
   */
  allowedSecretPrefixes?: ReadonlyArray<string>;
  /**
   * Allow a plain `http:` scoped `baseUrl`. Defaults to `false`, so scoped
   * pulls require `https:`.
   */
  allowHttpBaseUrl?: boolean;
  /**
   * Allow a scoped `baseUrl` that targets a loopback, private, link-local, or
   * cloud-metadata host. Defaults to `false`, so those hosts are rejected.
   */
  allowPrivateBaseUrl?: boolean;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_PAGES = 10;
const GITHUB_SECRET_PREFIXES = ["GITHUB_", "GH_", "HARNESS_GITHUB_"] as const;

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Coerces a positive, finite number from scoped config.
 * @summary Accepts numbers and numeric strings; anything non-numeric, zero,
 * negative, or non-finite yields `undefined` so the caller can fall back to a
 * default.
 * @param {unknown} value - numeric value or numeric string.
 * @returns {number|undefined} the positive finite number, otherwise
 * `undefined`.
 * @function asNumber
 * @memberOf module:harness-board-github
 */
function asNumber(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

function mapState(state: unknown): TaskStatus {
  return asText(state)?.toLowerCase() === "closed" ? "done" : "todo";
}

function mapPriority(labels: unknown): TaskPriority | undefined {
  const names = Array.isArray(labels)
    ? labels.map((label) =>
        typeof label === "string"
          ? label
          : asText((label as { name?: unknown })?.name)
      )
    : [];
  const lower = names.filter(Boolean).map((name) => String(name).toLowerCase());
  if (lower.some((label) => /critical|p0|blocker/.test(label))) {
    return "critical";
  }
  if (lower.some((label) => /high|p1/.test(label))) return "high";
  if (lower.some((label) => /low|p3|minor/.test(label))) return "low";
  return undefined;
}

/**
 * @description GitHub-backed board-source provider.
 * @summary Pulls issues through {@link GithubService.listIssues} and
 * normalizes them into {@link ExternalTaskInput} rows.
 *
 * An unscoped `intake()` leaves `scope` undefined and uses the
 * `devops.github` environment slice exactly as before. A scoped
 * `intake(scope)` builds the client from `scope.integration.binding.config`,
 * mapping `baseUrl`, `owner`, `repo`, `state` (`open` by default, or
 * `closed`/`all`), `limit` (capped at 100), and `timeout`. It then resolves
 * `scope.credential.binding.secretRef` (`secretRef:NAME` or
 * `${credential:NAME}`) through the env-backed secret resolver and uses the
 * value as the GitHub token; the secret is never returned or logged.
 *
 * Scoped configuration is hardened by default: `baseUrl` must be `https:`,
 * must not embed a username or password, and must not target a loopback,
 * private, link-local, or cloud-metadata host. Host checks are
 * encoding-aware: they canonicalize trailing dots, IPv6 brackets, and zone ids,
 * and decode IPv4-mapped/translated/compatible and NAT64 IPv6 forms before
 * classifying the carried address. A best-effort DNS lookup additionally
 * rejects a public name that resolves to an unsafe address.
 * `allowHttpBaseUrl` and `allowPrivateBaseUrl` widen those rules explicitly.
 * The default resolver
 * only accepts provider-namespaced secret names (`GITHUB_`, `GH_`,
 * `HARNESS_GITHUB_`, or the constructor `allowedSecretPrefixes`) and fails
 * without echoing the requested name, so an unknown reference cannot be probed
 * for existence.
 *
 * A scoped call throws when the integration binding is missing or when its
 * `enabled` flag is `false`, so a scoped intake never silently falls through
 * to global settings. Constructor injection of `client`, `secretResolver`, or
 * `createClient` lets tests observe the resolved configuration without HTTP.
 * @class GithubBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-github
 * @example
 * ```typescript
 * import { GithubBoardSourceProvider } from "@decaf-ts/harness-board-github";
 *
 * const provider = new GithubBoardSourceProvider();
 * console.log((await provider.intake()).length);
 * ```
 */
function filterLabels(config: Record<string, unknown>): string[] {
  return labelsOf(config.labels);
}

function mergedConfig(scope?: BoardIntakeScope): Record<string, unknown> {
  return {
    ...((scope?.integration?.binding?.config ?? {}) as Record<string, unknown>),
    ...((scope?.config ?? {}) as unknown as Record<string, unknown>),
  };
}

function labelsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const labels: string[] = [];
  for (const entry of value) {
    const text =
      typeof entry === "string"
        ? asText(entry)
        : entry && typeof entry === "object"
          ? asText((entry as Record<string, unknown>).name)
          : undefined;
    if (text && !labels.includes(text)) labels.push(text);
  }
  return labels;
}

function timestampOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim().length) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function githubLink(
  link: string
): { owner: string; repo: string; number: number; host: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  let segments: string[];
  try {
    segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return undefined;
  }
  if (segments.length !== 4 || segments[2] !== "issues") return undefined;
  if (!/^\d+$/.test(segments[3])) return undefined;
  return {
    owner: segments[0],
    repo: segments[1],
    number: Number(segments[3]),
    host: canonicalHost(url.hostname),
  };
}

function hostOfBase(baseUrl?: string): string | undefined {
  if (!baseUrl) return undefined;
  try {
    return canonicalHost(new URL(baseUrl).hostname);
  } catch {
    return undefined;
  }
}

/**
 * @description Reads the owner, repository and issue number of a GitHub issue id
 * @summary Accepts the full id `<owner>/<repo>#<number>` and the bare number
 * of an older card; the repository of the binding fills what the id lacks.
 * @param {string} externalId - id of the issue in the card or in GitHub.
 * @returns {{ owner?: string; repo?: string; number: number } | undefined} the issue reference, or `undefined` when it is not one.
 * @function issueRefOf
 * @memberOf module:harness-board-github
 */
function issueRefOf(
  externalId: string
): { owner?: string; repo?: string; number: number } | undefined {
  const trimmed = externalId.trim();
  const full = /^([^/#]+)\/([^/#]+)#(\d+)$/.exec(trimmed);
  if (full) {
    return { owner: full[1], repo: full[2], number: Number(full[3]) };
  }
  const bare = /^#?(\d+)$/.exec(trimmed);
  if (bare) return { number: Number(bare[1]) };
  return undefined;
}

/**
 * @description Reads the HTTP status carried by a failure
 * @param {unknown} error - failure thrown by the client or its wrapper.
 * @returns {number | undefined} the status code, when the failure carries one.
 * @function statusOfError
 * @memberOf module:harness-board-github
 */
function statusOfError(error: unknown): number | undefined {
  const record = error as
    | { status?: unknown; code?: unknown; response?: { status?: unknown } }
    | null
    | undefined;
  const status = record?.response?.status ?? record?.status ?? record?.code;
  return typeof status === "number" ? status : undefined;
}

export class GithubBoardSourceProvider implements BoardSourceProvider {
  readonly id = "github";
  readonly title = "GitHub";
  readonly provider = "github";
  readonly source = "github" as const;
  readonly pluginId = "board.github";
  private lastBinding?: { host: string; owner?: string; repo?: string };

  constructor(
    private readonly client?: GithubListClient,
    private readonly options: GithubBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return mergedConfig(scope);
  }

  private stateOf(scope?: BoardIntakeScope): "open" | "closed" | "all" {
    const requested = asText(this.integrationConfig(scope).state)?.toLowerCase();
    return requested === "closed" || requested === "all" ? requested : "open";
  }

  private listOptions(scope?: BoardIntakeScope): {
    state: "open" | "closed" | "all";
    limit: number;
  } {
    const config = this.integrationConfig(scope);
    const limit = asNumber(config.limit);
    return {
      state: this.stateOf(scope),
      limit: limit
        ? Math.min(Math.max(1, Math.floor(limit)), MAX_LIMIT)
        : DEFAULT_LIMIT,
    };
  }

  private async resolveToken(
    scope: BoardIntakeScope
  ): Promise<string | undefined> {
    const secretRef = scope.credential?.binding?.secretRef;
    if (!secretRef) return undefined;
    const prefixes =
      this.options.allowedSecretPrefixes ?? GITHUB_SECRET_PREFIXES;
    const resolver =
      this.options.secretResolver ?? environmentSecretResolver(prefixes, "GitHub");
    return resolver.resolve(secretRef);
  }

  private async serviceConfig(
    scope?: BoardIntakeScope
  ): Promise<GithubServiceConfig | undefined> {
    if (!scope) {
      this.lastBinding = undefined;
      return undefined;
    }
    if (!scope.integration) {
      throw new Error(
        "A scoped GitHub intake requires an effective integration binding"
      );
    }
    if (scope.integration.binding?.enabled === false) {
      throw new Error(
        "A scoped GitHub intake requires an enabled integration binding"
      );
    }
    const config = this.integrationConfig(scope);
    const token = await this.resolveToken(scope);
    const baseUrl = await safeBaseUrl(config.baseUrl, {
      service: "GitHub",
      allowHttp: this.options.allowHttpBaseUrl === true,
      network:
        config.network === true || this.options.allowPrivateBaseUrl === true,
    });
    const owner = asText(config.owner);
    const repo = asText(config.repo);
    const host = hostOfBase(baseUrl) ?? "github.com";
    this.lastBinding = {
      host: host === "api.github.com" ? "github.com" : host,
      owner,
      repo,
    };
    return {
      baseUrl,
      token,
      owner,
      repo,
      timeout: asNumber(config.timeout),
    };
  }

  private async github(scope?: BoardIntakeScope): Promise<GithubListClient> {
    const config = await this.serviceConfig(scope);
    if (this.client) return this.client;
    if (this.options.createClient) return this.options.createClient(config);
    const service = new BoardGithubService();
    await service.initialize(config ?? {});
    return service;
  }

  private normalizeIssue(
    issue: Record<string, any>,
    owner?: string,
    repo?: string
  ): ExternalTaskInput | undefined {
    const number = issue?.number;
    if (number === undefined || number === null) return undefined;
    const numeric = String(number);
    const issueOwner = owner ?? asText(issue.owner);
    const issueRepo = repo ?? asText(issue.repo);
    const externalId =
      issueOwner && issueRepo
        ? `${issueOwner}/${issueRepo}#${numeric}`
        : numeric;
    const title = asText(issue.title) ?? `GitHub issue #${numeric}`;
    const state = asText(issue.state)?.toLowerCase();
    const labels = labelsOf(issue.labels);
    const externalUrl = asText(issue.htmlUrl) ?? asText(issue.html_url);
    const updated = timestampOf(issue.updatedAt ?? issue.updated_at);
    const rawComments = issue.comments;
    const comments =
      typeof rawComments === "number" &&
      Number.isFinite(rawComments) &&
      rawComments >= 0
        ? Math.floor(rawComments)
        : undefined;
    return {
      externalId,
      title,
      description: asText(issue.body),
      status: mapState(state),
      priority: mapPriority(issue.labels),
      ...(externalUrl ? { externalUrl } : {}),
      ...(state ? { externalStatus: state } : {}),
      ...(labels.length ? { labels } : {}),
      ...(comments !== undefined ? { comments } : {}),
      ...(updated !== undefined ? { updatedAt: updated } : {}),
    };
  }

  /**
   * @description Pull and normalize GitHub issues.
   * @summary Builds the client from the effective integration config for a
   * scoped pull (resolving the credential secret internally, the vault before
   * the environment), or from the global `devops.github` environment settings
   * when `scope` is omitted. Reads up to 10 pages of 100 issues through
   * `issuesPage`, passing the configured labels (an issue enters only with
   * all of them) and stopping at the last page. `externalId` is
   * `<owner>/<repo>#<number>` when the repository is known.
   * @param {BoardIntakeScope} [scope] - resolved project/workspace bindings
   * for a scoped pull; omitted for an unscoped pull.
   * @param {{ since?: number }} [options] - epoch ms of the last reading.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   * @throws {Error} when a scoped `scope` has no integration binding, when the
   * binding is `enabled: false`, or when the credential secret is missing.
   */
  async intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]> {
    const client = await this.github(scope);
    const config = this.integrationConfig(scope);
    const owner = asText(config.owner);
    const repo = asText(config.repo);
    const state = this.stateOf(scope);
    const labels = filterLabels(config);
    const tasks: ExternalTaskInput[] = [];
    if (typeof client.issuesPage === "function") {
      const since =
        typeof options?.since === "number" && Number.isFinite(options.since)
          ? options.since
          : undefined;
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const result = await client.issuesPage({
          page,
          state,
          ...(since !== undefined ? { since } : {}),
          ...(labels.length ? { labels } : {}),
        });
        const issues = Array.isArray(result?.issues) ? result.issues : [];
        for (const issue of issues as unknown as Array<Record<string, any>>) {
          const task = this.normalizeIssue(issue, owner, repo);
          if (task) tasks.push(task);
        }
        if (result?.last || issues.length === 0) break;
      }
      return tasks;
    }
    if (typeof client.listIssues !== "function") {
      throw new Error("The GitHub client cannot list issues");
    }
    const issues = (await client.listIssues(this.listOptions(scope))) as Array<
      Record<string, any>
    >;
    for (const issue of Array.isArray(issues) ? issues : []) {
      const task = this.normalizeIssue(issue, owner, repo);
      if (task) tasks.push(task);
    }
    return tasks;
  }

  /**
   * @description Test the connection of the source.
   * @summary Reads the repository with `getRepository`. Creates nothing.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when GitHub answers.
   */
  async check(scope?: BoardIntakeScope): Promise<void> {
    const client = await this.github(scope);
    if (typeof client.getRepository !== "function") {
      throw new Error("The GitHub client cannot check the repository");
    }
    await client.getRepository();
  }

  /** Resolves the binding host (the web host when the base is `api.github.com`), owner and repo of the scope. */
  private bindingOf(
    scope?: BoardIntakeScope
  ): { host: string; owner?: string; repo?: string } | undefined {
    if (!scope) return this.lastBinding;
    const config = this.integrationConfig(scope);
    const host = hostOfBase(asText(config.baseUrl)) ?? "github.com";
    return {
      host: host === "api.github.com" ? "github.com" : host,
      owner: asText(config.owner),
      repo: asText(config.repo),
    };
  }

  private matchesBinding(
    parsed: { host: string; owner: string; repo: string },
    binding?: { host: string; owner?: string; repo?: string }
  ): boolean {
    if (!binding?.owner || !binding.repo) return false;
    return (
      parsed.host === binding.host &&
      parsed.owner.toLowerCase() === binding.owner.toLowerCase() &&
      parsed.repo.toLowerCase() === binding.repo.toLowerCase()
    );
  }

  /**
   * @description Whether an address is an issue of the binding's repository.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings; the last scope seen is used when omitted.
   * @returns {boolean} `true` for `https://<host>/<owner>/<repo>/issues/<n>` on the binding repository and host.
   */
  knows(link: string, scope?: BoardIntakeScope): boolean {
    const parsed = githubLink(link);
    if (!parsed) return false;
    return this.matchesBinding(parsed, this.bindingOf(scope));
  }

  /**
   * @description Bring GitHub issues named by addresses.
   * @summary Goes through the pages with `state: "all"` until each issue is
   * found, else answers "Not among the last 1,000 issues".
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  async pick(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]> {
    const binding = this.bindingOf(scope);
    const parsed = links.map((link) => {
      const target = githubLink(link);
      return {
        link,
        target:
          target && this.matchesBinding(target, binding) ? target : undefined,
      };
    });
    const wanted = new Set(
      parsed
        .map((entry) => entry.target?.number)
        .filter((number): number is number => number !== undefined)
    );
    const client = await this.github(scope);
    const config = this.integrationConfig(scope);
    const owner = asText(config.owner);
    const repo = asText(config.repo);
    const found = new Map<number, ExternalTaskInput>();
    if (wanted.size && typeof client.issuesPage === "function") {
      for (let page = 1; page <= MAX_PAGES && found.size < wanted.size; page += 1) {
        const result = await client.issuesPage({
          page,
          state: "all",
        });
        const issues = Array.isArray(result?.issues) ? result.issues : [];
        for (const issue of issues as unknown as Array<Record<string, any>>) {
          const number = Number(issue?.number);
          if (!Number.isFinite(number) || !wanted.has(number)) continue;
          const item = this.normalizeIssue(issue, owner, repo);
          if (item) found.set(number, item);
        }
        if (result?.last || issues.length === 0) break;
      }
    }
    return parsed.map((entry) => {
      if (!entry.target) {
        return { link: entry.link, why: "Not a GitHub issue address" };
      }
      const item = found.get(entry.target.number);
      return item
        ? { link: entry.link, item }
        : { link: entry.link, why: "Not among the last 1,000 issues" };
    });
  }

  /**
   * @description Add a comment to a GitHub issue
   * @summary The owner and repository come from the id
   * `<owner>/<repo>#<number>`, or from the binding when the card holds only
   * the number.
   * @param {string} externalId - id of the issue, `<owner>/<repo>#<number>` or the number.
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when GitHub stored the comment.
   */
  async comment(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void> {
    const client = await this.github(scope);
    if (typeof client.commentOnIssue !== "function") {
      throw new Error("The GitHub client cannot comment on an issue");
    }
    const ref = issueRefOf(externalId);
    if (!ref) throw new Error("The issue address is not a GitHub issue");
    const config = this.integrationConfig(scope);
    const owner = ref.owner ?? asText(config.owner);
    const repo = ref.repo ?? asText(config.repo);
    if (!owner || !repo) {
      throw new Error("The GitHub repository is not configured");
    }
    await client.commentOnIssue({ owner, repo, number: ref.number, body: text });
  }

  /**
   * @description Write the state of a GitHub issue
   * @summary `to` is `open`, `closed` or `not planned` (trimmed, no
   * difference of case); another name answers `done: false` with "GitHub has
   * only open, closed and not planned". The repository of `externalId` must
   * be the one of the binding; another answers `done: false` with "The issue
   * is of another repository". The state is read first: when the issue is
   * already there nothing is sent; else `closed` asks for `completed`, `not
   * planned` for `not_planned` and `open` for `reopened`. A `403` or `404`
   * answers `done: false` with "The key may not change issues of this
   * repository". `externalStatus` afterwards is `open` or `closed`.
   * @param {string} externalId - id of the issue, `<owner>/<repo>#<number>` or the number.
   * @param {string} to - state to write: `open`, `closed` or `not planned`.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string; externalStatus?: string }>} whether the issue holds the state.
   */
  async writeStatus(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string; externalStatus?: string }> {
    const wanted = asText(to)?.toLowerCase();
    const plan =
      wanted === "open"
        ? { state: "open" as const, reason: "reopened" as const }
        : wanted === "closed"
          ? { state: "closed" as const, reason: "completed" as const }
          : wanted === "not planned"
            ? { state: "closed" as const, reason: "not_planned" as const }
            : undefined;
    if (!plan) {
      return {
        done: false,
        why: "GitHub has only open, closed and not planned",
      };
    }
    const ref = issueRefOf(externalId);
    if (!ref) throw new Error("The issue address is not a GitHub issue");
    const config = this.integrationConfig(scope);
    const owner = asText(config.owner);
    const repo = asText(config.repo);
    if (ref.owner !== undefined || ref.repo !== undefined) {
      if (
        !owner ||
        !repo ||
        ref.owner?.toLowerCase() !== owner.toLowerCase() ||
        ref.repo?.toLowerCase() !== repo.toLowerCase()
      ) {
        return { done: false, why: "The issue is of another repository" };
      }
    }
    const client = await this.github(scope);
    if (
      typeof client.issueState !== "function" ||
      typeof client.setState !== "function"
    ) {
      throw new Error("The GitHub client cannot change the state of an issue");
    }
    try {
      const now = asText(await client.issueState(ref.number))?.toLowerCase();
      if (now !== plan.state) {
        await client.setState(ref.number, plan.state, plan.reason);
      }
      return { done: true, externalStatus: plan.state };
    } catch (error: unknown) {
      const status = statusOfError(error);
      if (status === 403 || status === 404) {
        return {
          done: false,
          why: "The key may not change issues of this repository",
        };
      }
      throw error;
    }
  }
}
