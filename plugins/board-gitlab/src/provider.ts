import "reflect-metadata";
import {
  GitlabService,
  type GitlabIssue,
  type GitlabServiceConfig,
} from "@decaf-ts/integrations/devops/gitlab";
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

/** One raw issue row as GitLab answers it. */
export interface GitlabIssueRow {
  iid?: unknown;
  title?: unknown;
  description?: unknown;
  state?: unknown;
  web_url?: unknown;
  references?: { full?: unknown; short?: unknown } | null;
  labels?: unknown;
  milestone?: { title?: unknown } | null;
  user_notes_count?: unknown;
  updated_at?: unknown;
}

/**
 * @description Minimal GitLab issue surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP.
 * @interface GitlabListClient
 */
export interface GitlabListClient {
  /** Lists one page of issues of the configured project. */
  issuesPage?(input: {
    page: number;
    state: "opened" | "closed" | "all";
    since?: number;
    labels?: string[];
  }): Promise<{ issues: GitlabIssueRow[]; last: boolean }>;
  /** Legacy single-page listing of the GitLab service. */
  listIssues?(options?: {
    state?: "opened" | "closed" | "all";
    limit?: number;
    page?: number;
    labels?: string;
  }): Promise<GitlabIssue[]>;
  /** Reads the project of the configured binding. */
  getProject?(): Promise<unknown>;
  /** Reads one issue of the project. */
  issue?(iid: number): Promise<Record<string, unknown> | undefined>;
  /** Closes or opens one issue of the project. */
  setState?(iid: number, event: "close" | "reopen"): Promise<void>;
  /** Adds a comment to one issue of the project. */
  commentOnIssue?(input: {
    projectId?: string;
    iid: number;
    body: string;
  }): Promise<unknown>;
}

/**
 * @description GitLab service with one page of issue rows as the API answers it.
 * @summary `issuesPage` reads `<projectPath>/issues` ordered by `updated_at`
 * desc, 100 per page, with `updated_after` when `since` is given and `labels`
 * joined by commas; `last` is true when the raw answer had fewer than 100
 * rows. `issue` reads `<projectPath>/issues/<iid>` and `setState` sends
 * `state_event` (`close` or `reopen`) on that issue.
 * @class BoardGitlabService
 * @extends GitlabService
 * @category Board
 */
export class BoardGitlabService extends GitlabService {
  /**
   * @description One page of GitLab issues.
   * @param {{ page: number; state: "opened" | "closed" | "all"; since?: number; labels?: string[] }} input - page number, state filter, last update epoch ms and the labels an issue must carry.
   * @returns {Promise<{ issues: GitlabIssueRow[]; last: boolean }>} raw issue rows and whether this was the last page.
   */
  async issuesPage(input: {
    page: number;
    state: "opened" | "closed" | "all";
    since?: number;
    labels?: string[];
  }): Promise<{ issues: GitlabIssueRow[]; last: boolean }> {
    try {
      const response = await this.client.get(`${this.projectPath()}/issues`, {
        params: {
          state: input.state,
          order_by: "updated_at",
          sort: "desc",
          scope: "all",
          per_page: 100,
          page: input.page,
          ...(input.since !== undefined
            ? { updated_after: new Date(input.since).toISOString() }
            : {}),
          ...(Array.isArray(input.labels) && input.labels.length
            ? { labels: input.labels.join(",") }
            : {}),
        },
      });
      const raw = Array.isArray(response.data)
        ? (response.data as GitlabIssueRow[])
        : [];
      return { issues: raw, last: raw.length < 100 };
    } catch (error) {
      throw httpError("GitLab", "list issues", error);
    }
  }

  /**
   * @description Reads one GitLab issue.
   * @param {number} iid - project-scoped issue number.
   * @returns {Promise<Record<string, unknown> | undefined>} the raw issue row.
   */
  async issue(iid: number): Promise<Record<string, unknown> | undefined> {
    try {
      const response = await this.client.get(
        `${this.projectPath()}/issues/${iid}`
      );
      return response.data as Record<string, unknown> | undefined;
    } catch (error) {
      throw this.httpFailure("read issue", error);
    }
  }

  /**
   * @description Closes or opens one GitLab issue.
   * @param {number} iid - project-scoped issue number.
   * @param {"close" | "reopen"} event - the state event sent with the issue.
   * @returns {Promise<void>} resolves when GitLab stored the new state.
   */
  async setState(iid: number, event: "close" | "reopen"): Promise<void> {
    try {
      await this.client.put(`${this.projectPath()}/issues/${iid}`, {
        state_event: event,
      });
    } catch (error) {
      throw this.httpFailure("change issue state", error);
    }
  }

  /** Maps an HTTP failure while keeping its status code. */
  private httpFailure(action: string, error: unknown): unknown {
    const mapped = httpError("GitLab", action, error) as {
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
 * @description Injection seams and hardening knobs for the GitLab provider.
 * @summary `secretResolver` decouples the provider from the concrete secret
 * store, and `createClient` lets tests observe the resolved client
 * configuration without standing up HTTP. The remaining fields widen the
 * default security posture and are meant only for trusted deployments.
 * @interface GitlabBoardSourceProviderOptions
 */
export interface GitlabBoardSourceProviderOptions {
  /** Replace the default environment-backed secret resolver. */
  secretResolver?: BoardIntakeSecretResolver;
  /** Build the client from the resolved config (test seam). */
  createClient?: (config: GitlabServiceConfig | undefined) => GitlabListClient;
  /**
   * Secret-name prefixes the default resolver accepts. Defaults to
   * `GITLAB_` and `HARNESS_GITLAB_`; a reference outside the set is rejected
   * before the environment is read.
   */
  allowedSecretPrefixes?: ReadonlyArray<string>;
  /** Allow a plain `http:` scoped `baseUrl`. Defaults to `false`. */
  allowHttpBaseUrl?: boolean;
  /** Allow a scoped `baseUrl` that targets a loopback, private or link-local host. Defaults to `false`. */
  allowPrivateBaseUrl?: boolean;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_PAGES = 10;
const DEFAULT_BASE_URL = "https://gitlab.com/api/v4";
const GITLAB_SECRET_PREFIXES = ["GITLAB_", "HARNESS_GITLAB_"] as const;

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function asNumber(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

function timestampOf(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim().length) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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

/**
 * @description Normalizes the address of a GitLab server.
 * @summary Empty gives the public `https://gitlab.com/api/v4`; an address
 * whose path does not end in `/api/` gains `/api/v4` (an `/api` end gains
 * `/v4`).
 * @param {string} [baseUrl] - validated address typed by the person.
 * @returns {string} the API base address.
 * @function gitlabBaseUrl
 * @memberOf module:harness-board-gitlab
 */
function gitlabBaseUrl(baseUrl?: string): string {
  if (!baseUrl) return DEFAULT_BASE_URL;
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (/\/api\/v4$/.test(trimmed)) return trimmed;
  if (/\/api$/.test(trimmed)) return `${trimmed}/v4`;
  return `${trimmed}/api/v4`;
}

function mapState(state: unknown, present: boolean): TaskStatus | undefined {
  if (!present) return undefined;
  return asText(state)?.toLowerCase() === "opened" ? "todo" : "done";
}

function mapPriority(labels: unknown): TaskPriority | undefined {
  const names = labelsOf(labels);
  const lower = names.map((name) => name.toLowerCase());
  if (lower.some((label) => /critical|p0|blocker/.test(label))) {
    return "critical";
  }
  if (lower.some((label) => /high|p1/.test(label))) return "high";
  if (lower.some((label) => /low|p3|minor/.test(label))) return "low";
  return undefined;
}

function gitlabLink(
  link: string
): { path: string; iid: number; host: string } | undefined {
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
  if (segments.length < 4) return undefined;
  const marker = segments[segments.length - 3];
  const kind = segments[segments.length - 2];
  const number = segments[segments.length - 1];
  if (marker !== "-") return undefined;
  if (kind !== "issues" && kind !== "work_items") return undefined;
  if (!/^\d+$/.test(number)) return undefined;
  const path = segments.slice(0, -3).join("/");
  if (!path) return undefined;
  return {
    path,
    iid: Number(number),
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
 * @description Reads the project path and issue number of a GitLab issue id
 * @summary Accepts `<path>#<iid>` and the bare number of an older card; the
 * project of the binding fills what the id lacks.
 * @param {string} externalId - id of the issue in the card or in GitLab.
 * @returns {{ path?: string; iid: number } | undefined} the issue reference, or `undefined` when it is not one.
 * @function issueRefOf
 * @memberOf module:harness-board-gitlab
 */
function issueRefOf(
  externalId: string
): { path?: string; iid: number } | undefined {
  const trimmed = externalId.trim();
  const full = /^(.+)#(\d+)$/.exec(trimmed);
  if (full) {
    return { path: full[1], iid: Number(full[2]) };
  }
  const bare = /^#?(\d+)$/.exec(trimmed);
  if (bare) return { iid: Number(bare[1]) };
  return undefined;
}

function statusOfError(error: unknown): number | undefined {
  const record = error as
    | { status?: unknown; code?: unknown; response?: { status?: unknown } }
    | null
    | undefined;
  const status = record?.response?.status ?? record?.status ?? record?.code;
  return typeof status === "number" ? status : undefined;
}

function mergedConfig(scope?: BoardIntakeScope): Record<string, unknown> {
  return {
    ...((scope?.integration?.binding?.config ?? {}) as Record<string, unknown>),
    ...((scope?.config ?? {}) as unknown as Record<string, unknown>),
  };
}

function filterLabels(config: Record<string, unknown>): string[] {
  return labelsOf(config.labels);
}

/**
 * @description GitLab-backed board-source provider.
 * @summary Pulls issues through {@link BoardGitlabService.issuesPage} and
 * normalizes them into {@link ExternalTaskInput} rows. `externalId` is the
 * issue reference (`<path>#<iid>`, from `references.full`), `externalStatus`
 * is `open` for `opened` and `closed` otherwise, the milestone title becomes
 * the label `sprint: <title>`, `comments` is `user_notes_count`, `updatedAt`
 * comes from `updated_at` and `externalUrl` from `web_url`.
 *
 * Scoped configuration is hardened by default with the shared guard: `baseUrl`
 * must be `https:` and must not target a loopback, private, link-local or
 * metadata host unless the person said the server is inside their network
 * (`network: true`). The default resolver only accepts `GITLAB_` and
 * `HARNESS_GITLAB_` secret names and fails without echoing the requested name.
 * @class GitlabBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-gitlab
 */
export class GitlabBoardSourceProvider implements BoardSourceProvider {
  readonly id = "gitlab";
  readonly title = "GitLab";
  readonly provider = "gitlab";
  readonly source = "gitlab" as const;
  readonly pluginId = "board.gitlab";
  private lastBinding?: { host: string; projectPath?: string };

  constructor(
    private readonly client?: GitlabListClient,
    private readonly options: GitlabBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return mergedConfig(scope);
  }

  private stateOf(scope?: BoardIntakeScope): "opened" | "closed" | "all" {
    const requested = asText(this.integrationConfig(scope).state)?.toLowerCase();
    if (requested === "all" || requested === "closed") return requested;
    return "opened";
  }

  private async resolveToken(
    scope: BoardIntakeScope
  ): Promise<string | undefined> {
    const secretRef = scope.credential?.binding?.secretRef;
    if (!secretRef) return undefined;
    const prefixes =
      this.options.allowedSecretPrefixes ?? GITLAB_SECRET_PREFIXES;
    const resolver =
      this.options.secretResolver ??
      environmentSecretResolver(prefixes, "GitLab");
    return resolver.resolve(secretRef);
  }

  private async serviceConfig(
    scope?: BoardIntakeScope
  ): Promise<GitlabServiceConfig | undefined> {
    if (!scope) {
      this.lastBinding = undefined;
      return undefined;
    }
    if (!scope.integration) {
      throw new Error(
        "A scoped GitLab intake requires an effective integration binding"
      );
    }
    if (scope.integration.binding?.enabled === false) {
      throw new Error(
        "A scoped GitLab intake requires an enabled integration binding"
      );
    }
    const config = this.integrationConfig(scope);
    const token = await this.resolveToken(scope);
    const validated = await safeBaseUrl(config.baseUrl, {
      service: "GitLab",
      allowHttp: this.options.allowHttpBaseUrl === true,
      network:
        config.network === true || this.options.allowPrivateBaseUrl === true,
    });
    const baseUrl = gitlabBaseUrl(validated);
    const projectPath = asText(config.projectPath);
    const host = hostOfBase(validated) ?? "gitlab.com";
    this.lastBinding = { host, projectPath };
    return {
      baseUrl,
      token,
      projectId: projectPath,
      timeout: asNumber(config.timeout),
    };
  }

  private async gitlab(scope?: BoardIntakeScope): Promise<GitlabListClient> {
    const config = await this.serviceConfig(scope);
    if (this.client) return this.client;
    if (this.options.createClient) return this.options.createClient(config);
    const service = new BoardGitlabService();
    await service.initialize(config ?? {});
    return service;
  }

  private normalizeIssue(
    issue: GitlabIssueRow,
    projectPath?: string
  ): ExternalTaskInput | undefined {
    const iid = Number(issue?.iid);
    if (!Number.isFinite(iid) || iid <= 0) return undefined;
    const numeric = String(iid);
    const reference = asText(issue.references?.full);
    const externalId =
      reference ?? (projectPath ? `${projectPath}#${numeric}` : numeric);
    const title = asText(issue.title) ?? `GitLab issue #${numeric}`;
    const statePresent = asText(issue.state) !== undefined;
    const state = asText(issue.state)?.toLowerCase();
    const labels = labelsOf(issue.labels);
    const milestone = asText(issue.milestone?.title);
    if (milestone && !labels.includes(`sprint: ${milestone}`)) {
      labels.push(`sprint: ${milestone}`);
    }
    const externalUrl = asText(issue.web_url);
    const updated = timestampOf(issue.updated_at);
    const rawComments = issue.user_notes_count;
    const comments =
      typeof rawComments === "number" &&
      Number.isFinite(rawComments) &&
      rawComments >= 0
        ? Math.floor(rawComments)
        : undefined;
    const externalStatus = statePresent
      ? state === "opened"
        ? "open"
        : "closed"
      : undefined;
    return {
      externalId,
      title,
      description: asText(issue.description),
      status: mapState(state, statePresent),
      priority: mapPriority(labels),
      ...(externalUrl ? { externalUrl } : {}),
      ...(externalStatus ? { externalStatus } : {}),
      ...(labels.length ? { labels } : {}),
      ...(comments !== undefined ? { comments } : {}),
      ...(updated !== undefined ? { updatedAt: updated } : {}),
    };
  }

  /**
   * @description Pull and normalize GitLab issues.
   * @summary Reads up to 10 pages of 100 issues through `issuesPage`,
   * stopping at the last one; passes `since` as `updated_after` and the
   * configured labels (an issue enters only with all of them). `externalId`
   * is `<path>#<iid>` from `references.full`, else from the binding project.
   * @param {BoardIntakeScope} [scope] - resolved bindings for a scoped pull; omitted for an unscoped pull.
   * @param {{ since?: number }} [options] - epoch ms of the last reading.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  async intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]> {
    const client = await this.gitlab(scope);
    const config = this.integrationConfig(scope);
    const projectPath = asText(config.projectPath);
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
        for (const issue of issues) {
          const task = this.normalizeIssue(issue, projectPath);
          if (task) tasks.push(task);
        }
        if (result?.last || issues.length === 0) break;
      }
      return tasks;
    }
    if (typeof client.listIssues !== "function") {
      throw new Error("The GitLab client cannot list issues");
    }
    const limit = asNumber(config.limit);
    const issues = await client.listIssues({
      state,
      limit: limit
        ? Math.min(Math.max(1, Math.floor(limit)), MAX_LIMIT)
        : DEFAULT_LIMIT,
      ...(labels.length ? { labels: labels.join(",") } : {}),
    });
    for (const issue of Array.isArray(issues) ? issues : []) {
      const task = this.normalizeIssue(
        issue as unknown as GitlabIssueRow,
        projectPath
      );
      if (task) tasks.push(task);
    }
    return tasks;
  }

  /**
   * @description Test the connection of the source.
   * @summary Reads the project with `getProject`. Creates nothing.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when GitLab answers.
   */
  async check(scope?: BoardIntakeScope): Promise<void> {
    const client = await this.gitlab(scope);
    if (typeof client.getProject !== "function") {
      throw new Error("The GitLab client cannot check the project");
    }
    await client.getProject();
  }

  private bindingOf(
    scope?: BoardIntakeScope
  ): { host: string; projectPath?: string } | undefined {
    if (!scope) return this.lastBinding;
    const config = this.integrationConfig(scope);
    const host = hostOfBase(asText(config.baseUrl)) ?? "gitlab.com";
    return { host, projectPath: asText(config.projectPath) };
  }

  private matchesBinding(
    parsed: { host: string; path: string },
    binding?: { host: string; projectPath?: string }
  ): boolean {
    if (!binding?.projectPath) return false;
    return (
      parsed.host === binding.host &&
      parsed.path.toLowerCase() === binding.projectPath.toLowerCase()
    );
  }

  /**
   * @description Whether an address is an issue of the binding's project.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings; the last scope seen is used when omitted.
   * @returns {boolean} `true` for `https://<host>/<path>/-/issues/<n>` or `/-/work_items/<n>` on the binding project and host.
   */
  knows(link: string, scope?: BoardIntakeScope): boolean {
    const parsed = gitlabLink(link);
    if (!parsed) return false;
    return this.matchesBinding(parsed, this.bindingOf(scope));
  }

  /**
   * @description Bring GitLab issues named by addresses.
   * @summary Reads each matching issue with `issue(iid)`; any other address
   * answers "Not a GitLab issue address", and an issue GitLab does not answer
   * "Not found in GitLab".
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  async pick(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]> {
    const binding = this.bindingOf(scope);
    const config = this.integrationConfig(scope);
    const projectPath = asText(config.projectPath);
    const parsed = links.map((link) => {
      const target = gitlabLink(link);
      return {
        link,
        target:
          target && this.matchesBinding(target, binding) ? target : undefined,
      };
    });
    const client =
      parsed.some((entry) => entry.target) || this.client
        ? await this.gitlab(scope)
        : undefined;
    const answers: { link: string; item?: ExternalTaskInput; why?: string }[] =
      [];
    for (const entry of parsed) {
      if (!entry.target) {
        answers.push({ link: entry.link, why: "Not a GitLab issue address" });
        continue;
      }
      if (!client || typeof client.issue !== "function") {
        throw new Error("The GitLab client cannot read an issue");
      }
      try {
        const issue = await client.issue(entry.target.iid);
        const item = issue
          ? this.normalizeIssue(issue as GitlabIssueRow, projectPath)
          : undefined;
        answers.push(
          item
            ? { link: entry.link, item }
            : { link: entry.link, why: "Not found in GitLab" }
        );
      } catch {
        answers.push({ link: entry.link, why: "Not found in GitLab" });
      }
    }
    return answers;
  }

  /**
   * @description Add a comment to a GitLab issue
   * @summary The project comes from the id `<path>#<iid>`, or from the
   * binding when the card holds only the number.
   * @param {string} externalId - id of the issue, `<path>#<iid>` or the number.
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when GitLab stored the comment.
   */
  async comment(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void> {
    const client = await this.gitlab(scope);
    if (typeof client.commentOnIssue !== "function") {
      throw new Error("The GitLab client cannot comment on an issue");
    }
    const ref = issueRefOf(externalId);
    if (!ref) throw new Error("The issue address is not a GitLab issue");
    const config = this.integrationConfig(scope);
    const projectPath = ref.path ?? asText(config.projectPath);
    if (!projectPath) {
      throw new Error("The GitLab project is not configured");
    }
    await client.commentOnIssue({
      projectId: projectPath,
      iid: ref.iid,
      body: text,
    });
  }

  /**
   * @description Write the state of a GitLab issue
   * @summary `to` is `open` or `closed` (trimmed, no difference of case);
   * another name answers `done: false` with "GitLab has only open and closed".
   * The project of `externalId` must be the one of the binding; another
   * answers `done: false` with "The issue is of another project". The state
   * is read first: when the issue is already there nothing is sent; else
   * `setState` sends `close` or `reopen`. A `403` or `404` answers
   * `done: false` with "The key may not change issues of this project".
   * `externalStatus` afterwards is `open` or `closed`.
   * @param {string} externalId - id of the issue, `<path>#<iid>` or the number.
   * @param {string} to - state to write: `open` or `closed`.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string; externalStatus?: string }>} whether the issue holds the state.
   */
  async writeStatus(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string; externalStatus?: string }> {
    const wanted = asText(to)?.toLowerCase();
    if (wanted !== "open" && wanted !== "closed") {
      return { done: false, why: "GitLab has only open and closed" };
    }
    const ref = issueRefOf(externalId);
    if (!ref) throw new Error("The issue address is not a GitLab issue");
    const config = this.integrationConfig(scope);
    const configured = asText(config.projectPath);
    if (ref.path !== undefined) {
      if (!configured || ref.path.toLowerCase() !== configured.toLowerCase()) {
        return { done: false, why: "The issue is of another project" };
      }
    }
    const client = await this.gitlab(scope);
    if (
      typeof client.issue !== "function" ||
      typeof client.setState !== "function"
    ) {
      throw new Error("The GitLab client cannot change the state of an issue");
    }
    try {
      const raw = await client.issue(ref.iid);
      const state = asText(raw?.state)?.toLowerCase();
      const now =
        state === "opened" ? "open" : state === "closed" ? "closed" : undefined;
      if (now !== wanted) {
        await client.setState(ref.iid, wanted === "closed" ? "close" : "reopen");
      }
      return { done: true, externalStatus: wanted };
    } catch (error: unknown) {
      const status = statusOfError(error);
      if (status === 403 || status === 404) {
        return {
          done: false,
          why: "The key may not change issues of this project",
        };
      }
      throw error;
    }
  }
}
