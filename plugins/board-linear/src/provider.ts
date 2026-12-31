import "reflect-metadata";
import { GraphqlService } from "@decaf-ts/integrations/io/graphql";
import {
  canonicalHost,
  environmentSecretResolver,
} from "@decaf-ts/harness-plugin-sdk/source";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  BoardIntakeScope,
  BoardIntakeSecretResolver,
  BoardSourceProvider,
  ExternalTaskInput,
  TaskPriority,
  TaskStatus,
} from "./contracts";

/**
 * @description Endpoint of the Linear GraphQL API.
 * @summary Linear has no address field of its own; the source always talks to this endpoint.
 * @const LINEAR_ENDPOINT
 * @memberOf module:harness-board-linear
 */
export const LINEAR_ENDPOINT = "https://api.linear.app/graphql";

/**
 * @description Minimal Linear GraphQL surface used by the provider.
 * @summary Kept structurally small so tests can inject a double without
 * standing up HTTP. The provider sends the personal key as the `Authorization`
 * header of each request.
 * @interface LinearClient
 */
export interface LinearClient {
  /**
   * @description Sends one GraphQL document to Linear.
   * @param {{ query: string; variables?: Record<string, unknown>; headers?: Record<string, string> }} input - document, variables and per-request headers.
   * @returns {Promise<{ data?: unknown; errors?: Array<{ message?: unknown }> }>} the GraphQL envelope.
   */
  request<T = unknown>(input: {
    query: string;
    variables?: Record<string, unknown>;
    headers?: Record<string, string>;
  }): Promise<{ data?: T; errors?: Array<{ message?: unknown }> }>;
}

/**
 * @description Configuration of the Linear GraphQL service.
 * @interface LinearServiceConfig
 */
export interface LinearServiceConfig {
  /** GraphQL endpoint; the public Linear endpoint when omitted. */
  endpoint?: string;
  /** Request timeout in milliseconds. */
  timeout?: number;
}

/**
 * @description Injection seams and hardening knobs for the Linear provider.
 * @summary `secretResolver` decouples the provider from the concrete secret
 * store, and `createClient` lets tests observe the requests without standing
 * up HTTP.
 * @interface LinearBoardSourceProviderOptions
 */
export interface LinearBoardSourceProviderOptions {
  /** Replace the default environment-backed secret resolver. */
  secretResolver?: BoardIntakeSecretResolver;
  /** Build the client from the resolved config (test seam). */
  createClient?: (config: LinearServiceConfig | undefined) => LinearClient;
  /**
   * Secret-name prefixes the default resolver accepts. Defaults to
   * `LINEAR_` and `HARNESS_LINEAR_`; a reference outside the set is rejected
   * before the environment is read.
   */
  allowedSecretPrefixes?: ReadonlyArray<string>;
}

const MAX_PAGES = 10;
const PAGE_SIZE = 100;
const LINEAR_SECRET_PREFIXES = ["LINEAR_", "HARNESS_LINEAR_"] as const;
const TEAM_KEY = /^[A-Z][A-Z0-9]{0,9}$/;
const ISSUE_IDENTIFIER = /^([A-Z][A-Z0-9]{0,9})-\d+$/;
const ISSUE_FIELDS =
  "id identifier title description url priority updatedAt state { name type } labels { nodes { name } } cycle { name number }";

const DETAILS_BLOCK =
  /<details><summary>([^<]*)<\/summary>\n\n(`{3,})([A-Za-z]*)\n([\s\S]*?)\n\2\n<\/details>/g;

/** One issue node as Linear answers it. */
export interface LinearIssueNode {
  id?: unknown;
  identifier?: unknown;
  title?: unknown;
  description?: unknown;
  url?: unknown;
  priority?: unknown;
  updatedAt?: unknown;
  state?: { name?: unknown; type?: unknown } | null;
  labels?: { nodes?: Array<{ name?: unknown }> } | null;
  cycle?: { name?: unknown; number?: unknown } | null;
}

/**
 * @description Linear GraphQL service fixed on the public endpoint.
 * @summary The personal key is sent by the provider as the `Authorization`
 * header of each request, so no bearer token is stored on the service.
 * @class BoardLinearService
 * @extends GraphqlService
 * @category Board
 */
export class BoardLinearService extends GraphqlService {
  /**
   * @description Default endpoint of the Linear GraphQL API.
   * @returns {string} `https://api.linear.app/graphql`.
   */
  protected override defaultBaseUrl(): string {
    return LINEAR_ENDPOINT;
  }
}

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

function mergedConfig(scope?: BoardIntakeScope): Record<string, unknown> {
  return {
    ...((scope?.integration?.binding?.config ?? {}) as Record<string, unknown>),
    ...((scope?.config ?? {}) as unknown as Record<string, unknown>),
  };
}

function teamKeysOf(config: Record<string, unknown>): string[] {
  const raw = config.teamKeys;
  if (!Array.isArray(raw)) return [];
  const keys: string[] = [];
  for (const entry of raw) {
    const key = asText(entry);
    if (key && TEAM_KEY.test(key) && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

function labelsOf(value: unknown): string[] {
  const nodes =
    value && typeof value === "object" && Array.isArray((value as { nodes?: unknown }).nodes)
      ? ((value as { nodes: unknown[] }).nodes ?? [])
      : [];
  const labels: string[] = [];
  for (const entry of nodes) {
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

function mapState(type: string | undefined): TaskStatus | undefined {
  if (!type) return undefined;
  switch (type) {
    case "completed":
      return "done";
    case "canceled":
      return "cancelled";
    case "started":
      return "in_progress";
    default:
      return "todo";
  }
}

function mapPriority(value: unknown): TaskPriority | undefined {
  switch (Number(value)) {
    case 1:
      return "critical";
    case 2:
      return "high";
    case 3:
      return "medium";
    case 4:
      return "low";
    default:
      return undefined;
  }
}

function sprintOf(cycle: { name?: unknown; number?: unknown } | null | undefined): string | undefined {
  if (!cycle || typeof cycle !== "object") return undefined;
  const name = asText(cycle.name);
  if (name) return name;
  if (cycle.number === undefined || cycle.number === null) return undefined;
  const number = String(cycle.number).trim();
  return number.length ? `Cycle ${number}` : undefined;
}

/**
 * @description Reads the team key and identifier of a Linear issue id
 * @summary Accepts `<KEY-1>`; the team key is validated before it is sent in a query.
 * @param {string} externalId - identifier of the issue in the card.
 * @returns {{ teamKey: string; identifier: string } | undefined} the issue reference, or `undefined` when it is not one.
 * @function identifierOf
 * @memberOf module:harness-board-linear
 */
function identifierOf(
  externalId: string
): { teamKey: string; identifier: string } | undefined {
  const trimmed = externalId.trim();
  const match = ISSUE_IDENTIFIER.exec(trimmed);
  if (!match) return undefined;
  return { teamKey: match[1], identifier: trimmed };
}

function linearLink(
  link: string
): { teamKey: string; identifier: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  if (canonicalHost(url.hostname) !== "linear.app") return undefined;
  let segments: string[];
  try {
    segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return undefined;
  }
  if (segments.length !== 3 || segments[1] !== "issue") return undefined;
  const ref = identifierOf(segments[2]);
  return ref;
}

/**
 * @description Renders a Linear comment body in Markdown
 * @summary Removes the `<details>` blocks of a result comment, keeping each
 * summary as a heading line and its fenced code block.
 * @param {string} text - comment text, in English and already masked.
 * @returns {string} the Markdown body for the Linear comment.
 * @function linearComment
 * @memberOf module:harness-board-linear
 */
function linearComment(text: string): string {
  return text.replace(
    DETAILS_BLOCK,
    (
      _match: string,
      title: string,
      fence: string,
      language: string,
      body: string
    ) => `**${title}**\n\n${fence}${language}\n${body}\n${fence}`
  );
}

/**
 * @description Linear-backed board-source provider.
 * @summary Pulls issues through the Linear GraphQL API and normalizes them into
 * {@link ExternalTaskInput} rows. `externalId` is the issue `identifier`,
 * `externalStatus` is `state.name`, the guessed `status` follows `state.type`
 * (`completed` → `done`, `canceled` → `cancelled`, `started` → `in_progress`,
 * else `todo`), `priority` maps 1 to `critical` through 4 to `low` (0 none),
 * the cycle name (or `Cycle <number>`) becomes the label `sprint: <value>`,
 * labels come from `labels.nodes` and `externalUrl` from `url`. The team keys
 * of the config filter the issues read.
 *
 * The personal key is resolved from the credential reference of the scope
 * through the shared secret guard (`LINEAR_` and `HARNESS_LINEAR_` prefixes)
 * and sent as the `Authorization` header of each request, with no `Bearer`.
 * A GraphQL answer carrying `errors` is a failure whose message is the first
 * error message, masked; the key never appears in an error.
 * @class LinearBoardSourceProvider
 * @implements {BoardSourceProvider}
 * @memberOf module:harness-board-linear
 */
export class LinearBoardSourceProvider implements BoardSourceProvider {
  readonly id = "linear";
  readonly title = "Linear";
  readonly provider = "linear";
  readonly source = "linear" as const;
  readonly pluginId = "board.linear";
  private lastTeamKeys?: string[];

  constructor(
    private readonly client?: LinearClient,
    private readonly options: LinearBoardSourceProviderOptions = {}
  ) {}

  private integrationConfig(scope?: BoardIntakeScope): Record<string, unknown> {
    return mergedConfig(scope);
  }

  private async resolveKey(
    scope: BoardIntakeScope
  ): Promise<string | undefined> {
    const secretRef = scope.credential?.binding?.secretRef;
    if (!secretRef) return undefined;
    const prefixes =
      this.options.allowedSecretPrefixes ?? LINEAR_SECRET_PREFIXES;
    const resolver =
      this.options.secretResolver ??
      environmentSecretResolver(prefixes, "Linear");
    return resolver.resolve(secretRef);
  }

  private serviceConfig(scope?: BoardIntakeScope): LinearServiceConfig {
    const config = scope ? this.integrationConfig(scope) : {};
    return {
      endpoint: LINEAR_ENDPOINT,
      timeout: asNumber(config.timeout),
    };
  }

  private async clientOf(scope?: BoardIntakeScope): Promise<LinearClient> {
    if (scope) {
      if (!scope.integration) {
        throw new Error(
          "A scoped Linear intake requires an effective integration binding"
        );
      }
      if (scope.integration.binding?.enabled === false) {
        throw new Error(
          "A scoped Linear intake requires an enabled integration binding"
        );
      }
    }
    if (this.client) return this.client;
    const config = this.serviceConfig(scope);
    if (this.options.createClient) return this.options.createClient(config);
    const service = new BoardLinearService();
    await service.initialize({
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      ...(config.timeout !== undefined ? { timeout: config.timeout } : {}),
    });
    return service;
  }

  private masked(text: string, key?: string): string {
    let output = text;
    if (key && key.length) output = output.split(key).join("***");
    return redactSecrets(output);
  }

  private async run<T>(
    client: LinearClient,
    key: string | undefined,
    query: string,
    variables: Record<string, unknown>
  ): Promise<T> {
    let answer: { data?: T; errors?: Array<{ message?: unknown }> };
    try {
      answer = await client.request<T>({
        query,
        variables,
        ...(key ? { headers: { Authorization: key } } : {}),
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(this.masked(message, key), { cause: error });
    }
    const errors = Array.isArray(answer?.errors) ? answer.errors : [];
    if (errors.length) {
      const first =
        asText(errors[0]?.message) ?? "Linear refused the request";
      throw new Error(this.masked(first, key));
    }
    if (answer?.data === undefined || answer?.data === null) {
      throw new Error("Linear answered without data");
    }
    return answer.data;
  }

  private normalizeIssue(
    issue: LinearIssueNode | null | undefined
  ): ExternalTaskInput | undefined {
    const identifier = asText(issue?.identifier);
    if (!identifier) return undefined;
    const stateName = asText(issue?.state?.name);
    const stateType = asText(issue?.state?.type)?.toLowerCase();
    const labels = labelsOf(issue?.labels);
    const sprint = sprintOf(issue?.cycle);
    if (sprint && !labels.includes(`sprint: ${sprint}`)) {
      labels.push(`sprint: ${sprint}`);
    }
    const priority = mapPriority(issue?.priority);
    const updated = timestampOf(issue?.updatedAt);
    const externalUrl = asText(issue?.url);
    return {
      externalId: identifier,
      title: asText(issue?.title) ?? identifier,
      description: asText(issue?.description),
      status: mapState(stateType),
      ...(priority ? { priority } : {}),
      ...(externalUrl ? { externalUrl } : {}),
      ...(stateName ? { externalStatus: stateName } : {}),
      ...(labels.length ? { labels } : {}),
      ...(updated !== undefined ? { updatedAt: updated } : {}),
    };
  }

  /**
   * @description Pull and normalize Linear issues.
   * @summary Reads up to 10 pages of 100 issues ordered by `updatedAt`,
   * filtered by the configured team keys and, when given, `updatedAt >=
   * since`; without `since` the filter and the variable are left out.
   * @param {BoardIntakeScope} [scope] - resolved bindings for a scoped pull.
   * @param {{ since?: number }} [options] - epoch ms of the last reading.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  async intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]> {
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    const keys = teamKeysOf(this.integrationConfig(scope));
    this.lastTeamKeys = keys;
    const since =
      typeof options?.since === "number" && Number.isFinite(options.since)
        ? options.since
        : undefined;
    const filter =
      since !== undefined
        ? "filter: { team: { key: { in: $keys } }, updatedAt: { gte: $since } }"
        : "filter: { team: { key: { in: $keys } } }";
    const query = `query Issues($after: String, $keys: [String!]${
      since !== undefined ? ", $since: DateTime" : ""
    }) {
  issues(first: ${PAGE_SIZE}, after: $after, orderBy: updatedAt, ${filter}) {
    nodes { ${ISSUE_FIELDS} }
    pageInfo { hasNextPage endCursor }
  }
}`;
    const variables: Record<string, unknown> = {
      keys,
      ...(since !== undefined ? { since: new Date(since).toISOString() } : {}),
    };
    const tasks: ExternalTaskInput[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const data = await this.run<{
        issues?: {
          nodes?: LinearIssueNode[];
          pageInfo?: { hasNextPage?: unknown; endCursor?: unknown };
        };
      }>(client, key, query, {
        ...variables,
        ...(after ? { after } : {}),
      });
      const nodes = Array.isArray(data?.issues?.nodes)
        ? data.issues.nodes
        : [];
      for (const node of nodes) {
        const task = this.normalizeIssue(node);
        if (task) tasks.push(task);
      }
      const info = data?.issues?.pageInfo;
      const cursor = asText(info?.endCursor);
      if (info?.hasNextPage !== true || !cursor) break;
      after = cursor;
    }
    return tasks;
  }

  /**
   * @description Test the connection of the source.
   * @summary Reads the viewer and the teams of the config; a team key that is
   * missing answers `Linear has no team "<key>"`. Creates nothing.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when Linear answers and every key exists.
   */
  async check(scope?: BoardIntakeScope): Promise<void> {
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    const keys = teamKeysOf(this.integrationConfig(scope));
    const query = `query Teams($keys: [String!]) {
  viewer { id }
  teams(filter: { key: { in: $keys } }) { nodes { key } }
}`;
    const data = await this.run<{
      viewer?: { id?: unknown };
      teams?: { nodes?: Array<{ key?: unknown }> };
    }>(client, key, query, { keys });
    const found = new Set(
      (Array.isArray(data?.teams?.nodes) ? data.teams.nodes : [])
        .map((node) => asText(node?.key))
        .filter((value): value is string => Boolean(value))
    );
    for (const teamKey of keys) {
      if (!found.has(teamKey)) {
        throw new Error(`Linear has no team "${teamKey}"`);
      }
    }
  }

  /**
   * @description Whether an address is an issue of a team of the config.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings; the last scope seen is used when omitted.
   * @returns {boolean} `true` for `https://linear.app/<any>/issue/<KEY-1>` whose team is in the config.
   */
  knows(link: string, scope?: BoardIntakeScope): boolean {
    const parsed = linearLink(link);
    if (!parsed) return false;
    const keys = scope
      ? teamKeysOf(this.integrationConfig(scope))
      : (this.lastTeamKeys ?? []);
    return keys.includes(parsed.teamKey);
  }

  /**
   * @description Bring Linear issues named by addresses.
   * @summary Reads each issue with `issue(id: $identifier)`; any other address
   * answers "Not a Linear issue address", and an issue Linear does not answer
   * "Not found in Linear".
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  async pick(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]> {
    const keys = scope ? teamKeysOf(this.integrationConfig(scope)) : [];
    const parsed = links.map((link) => {
      const target = linearLink(link);
      return {
        link,
        target: target && keys.includes(target.teamKey) ? target : undefined,
      };
    });
    const client =
      parsed.some((entry) => entry.target) || this.client
        ? await this.clientOf(scope)
        : undefined;
    const key = scope ? await this.resolveKey(scope) : undefined;
    const answers: { link: string; item?: ExternalTaskInput; why?: string }[] =
      [];
    for (const entry of parsed) {
      if (!entry.target) {
        answers.push({ link: entry.link, why: "Not a Linear issue address" });
        continue;
      }
      if (!client) throw new Error("The Linear client cannot read an issue");
      try {
        const data = await this.run<{ issue?: LinearIssueNode | null }>(
          client,
          key,
          `query Issue($identifier: String!) { issue(id: $identifier) { ${ISSUE_FIELDS} } }`,
          { identifier: entry.target.identifier }
        );
        const item = this.normalizeIssue(data?.issue);
        answers.push(
          item
            ? { link: entry.link, item }
            : { link: entry.link, why: "Not found in Linear" }
        );
      } catch {
        answers.push({ link: entry.link, why: "Not found in Linear" });
      }
    }
    return answers;
  }

  /**
   * @description Write a state to a Linear issue
   * @summary Reads the issue state first; when it already holds `to`
   * (trimmed, no difference of case) answers `done`. Otherwise lists the
   * workflow states of the team of the identifier and updates the issue to
   * the one whose name is `to`; none answers `done: false` with
   * `Linear has no state "<to>" in the team <key>`. `externalStatus`
   * afterwards is the state name found.
   * @param {string} externalId - identifier of the issue (`KEY-1`).
   * @param {string} to - name of the target state in Linear.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string; externalStatus?: string }>} whether the issue holds the state.
   */
  async writeStatus(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string; externalStatus?: string }> {
    const ref = identifierOf(externalId);
    if (!ref) throw new Error("The issue address is not a Linear issue");
    const target = asText(to);
    if (!target) return { done: false, why: "A Linear state name is required" };
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    const read = await this.run<{
      issue?: { identifier?: unknown; state?: { id?: unknown; name?: unknown } | null } | null;
    }>(
      client,
      key,
      "query IssueState($identifier: String!) { issue(id: $identifier) { identifier state { id name } } }",
      { identifier: ref.identifier }
    );
    if (!read?.issue) return { done: false, why: "Not found in Linear" };
    const current = asText(read.issue.state?.name);
    if (current && current.toLowerCase() === target.toLowerCase()) {
      return { done: true, externalStatus: current };
    }
    const states = await this.run<{
      workflowStates?: { nodes?: Array<{ id?: unknown; name?: unknown }> };
    }>(
      client,
      key,
      "query States($key: String!) { workflowStates(filter: { team: { key: { eq: $key } } }) { nodes { id name } } }",
      { key: ref.teamKey }
    );
    const nodes = Array.isArray(states?.workflowStates?.nodes)
      ? states.workflowStates.nodes
      : [];
    const found = nodes.find(
      (node) => asText(node?.name)?.toLowerCase() === target.toLowerCase()
    );
    const stateId =
      found?.id === undefined || found?.id === null
        ? ""
        : String(found.id).trim();
    const stateName = asText(found?.name);
    if (!stateId || !stateName) {
      return {
        done: false,
        why: `Linear has no state "${target}" in the team ${ref.teamKey}`,
      };
    }
    const updated = await this.run<{ issueUpdate?: { success?: unknown } }>(
      client,
      key,
      "mutation UpdateState($identifier: String!, $stateId: String!) { issueUpdate(id: $identifier, input: { stateId: $stateId }) { success } }",
      { identifier: ref.identifier, stateId }
    );
    if (updated?.issueUpdate?.success !== true) {
      return { done: false, why: "Linear did not change the state" };
    }
    return { done: true, externalStatus: stateName };
  }

  /**
   * @description Add a comment to a Linear issue
   * @summary Reads the internal `id` of the issue by its identifier and
   * creates the comment with `commentCreate`; the body is Markdown with no
   * `<details>` blocks.
   * @param {string} externalId - identifier of the issue (`KEY-1`).
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when Linear stored the comment.
   */
  async comment(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void> {
    const ref = identifierOf(externalId);
    if (!ref) throw new Error("The issue address is not a Linear issue");
    const client = await this.clientOf(scope);
    const key = scope ? await this.resolveKey(scope) : undefined;
    const read = await this.run<{ issue?: { id?: unknown } | null }>(
      client,
      key,
      "query IssueId($identifier: String!) { issue(id: $identifier) { id } }",
      { identifier: ref.identifier }
    );
    const issueId = asText(read?.issue?.id);
    if (!issueId) throw new Error("Not found in Linear");
    const answer = await this.run<{ commentCreate?: { success?: unknown } }>(
      client,
      key,
      "mutation Comment($issueId: String!, $body: String!) { commentCreate(input: { issueId: $issueId, body: $body }) { success } }",
      { issueId, body: linearComment(text) }
    );
    if (answer?.commentCreate?.success === false) {
      throw new Error("Linear did not store the comment");
    }
  }
}
